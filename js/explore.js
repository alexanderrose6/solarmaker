// Explore mode: stand on a planet and walk around it in first person.
// The ground is a real round planet, built from the same math that paints it in space,
// so the continents, colors and mountains you saw from above are the ones you walk on.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createNoise3D, fbm, generateRingTexture, generateSurface, hexToRgb01, makeSurfaceSampler, mulberry32 } from './textures.js';
import { createStarfield } from './starfield.js';
import { starColor } from './sun.js';
import { hasClouds, hasSea, isGassy, surfaceExtra } from './state.js';
import { themeLabel, themeTraits } from './themes.js';
import { creatureModel, isSharedLifePart } from './life.js';
import { TREASURES, isSharedTreasurePart, treasureModel } from './treasures.js';

// The sky comes from each planet's own air settings (thickness and color). No air = black sky, like our Moon.
const FACTS = {
  rocky: 'Rocky ground under a sky made by its air.',
  ice: 'Frozen solid. Brrr!',
  lava: "That orange glow is melted rock. Don't step in it!",
  desert: 'Dust in the air colors the sky, like on Mars.',
  earth: 'Walk far enough and the sun will set. Look for the stars at night!',
  ocean: 'Almost all water. Swim around to find an island!',
  gas: "Gas giants have no ground at all, so you're floating on the clouds!",
  custom: 'A planet made from your own recipe!',
};

const HILLS = { rocky: 0.07, desert: 0.05, earth: 0.06, ocean: 0.05, ice: 0.05, lava: 0.06, gas: 0.006 };

const EYE = 1.7;

// Fine bumpy detail pattern for the ground, so it doesn't look smooth up close. Tiles seamlessly.
function makeDetailTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const rnd = mulberry32(5150);
  const layers = [4, 8, 16, 32, 64].map((k) => ({ k, g: Float32Array.from({ length: k * k }, rnd) }));
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0, amp = 1, norm = 0;
      for (const { k, g } of layers) {
        const fx = (x / S) * k, fy = (y / S) * k;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = sm(fx - x0), ty = sm(fy - y0);
        const at = (i, j) => g[((j + k) % k) * k + ((i + k) % k)];
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
        const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
        v += (top + (bot - top) * ty) * amp;
        norm += amp;
        amp *= 0.6;
      }
      const i = (y * S + x) * 4;
      const val = Math.max(0, Math.min(255, (v / norm - 0.5) * 2.2 * 255 + 128));
      img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

let moonTex = null;
function moonTextures() {
  moonTex ??= [
    generateSurface('rocky', '#9b958e', 11, 512).map,
    generateSurface('rocky', '#a08a74', 22, 512).map,
    generateSurface('ice', '#b9c4cc', 33, 512).map,
  ];
  return moonTex;
}

const skyVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;
const skyFragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uUp;
uniform float uStrength;
uniform float uSunSize;
varying vec3 vDir;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vDir);
  float h = dot(d, uUp);
  float sunH = dot(uSunDir, uUp);
  float day = smoothstep(-0.2, 0.25, sunH);
  float t = pow(clamp(h, 0.0, 1.0), 0.45);
  vec3 sky = mix(uHorizon, uZenith, t) * day * uStrength;
  float sd = max(dot(d, uSunDir), 0.0);
  // Warm glow around the sun, strongest at sunrise and sunset.
  float lowSun = 1.0 - smoothstep(0.0, 0.5, abs(sunH));
  sky += uSunColor * pow(sd, 6.0) * uStrength * (0.25 + 0.5 * lowSun) * smoothstep(-0.3, 0.05, sunH);
  // The sun itself (visible with or without air).
  float disc = smoothstep(cos(uSunSize), cos(uSunSize * 0.8), sd);
  sky += uSunColor * disc * 14.0;
  sky += uSunColor * pow(sd, 400.0) * 2.0;
  gl_FragColor = vec4(sky, 1.0);
}`;

export class Explorer {
  constructor(renderer, pixelRatio) {
    this.renderer = renderer;
    this.pixelRatio = pixelRatio;
    this.active = false;
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 1e7);
    this.detailTex = makeDetailTexture();
    this.keys = new Set();
    this.dragging = false;
    this.onExit = null;
    this.setupInput();
  }

  setupInput() {
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', () => {
      if (!this.active) return;
      this.dragging = true;
      // Lock the mouse so moving it looks around (Esc gives it back). If the browser refuses, dragging still works.
      try { el.requestPointerLock?.()?.catch?.(() => {}); } catch { /* fine: drag to look instead */ }
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (document.pointerLockElement === el || this.dragging) this.look(e.movementX, e.movementY);
    });
    // Touch: drag a finger to look around.
    let lastTouch = null;
    el.addEventListener('touchstart', (e) => { if (this.active) lastTouch = e.touches[0]; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!this.active || !lastTouch) return;
      const t = e.touches[0];
      this.look(t.clientX - lastTouch.clientX, t.clientY - lastTouch.clientY);
      lastTouch = t;
    }, { passive: true });
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  look(dx, dy) {
    this.fwd.applyAxisAngle(this.up, -dx * 0.0024);
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy * 0.0024));
  }

  /** Land on a planet. `orbitRadius` is how far it is from the star (sets how big the star looks). */
  enter(planet, sun, orbitRadius, cloudsTexture) {
    this.planet = planet;
    const type = planet.type;
    const R = (this.R = Math.max(110, Math.min(450, 90 + planet.size * 55)));
    const scene = (this.scene = new THREE.Scene());

    // ----- Ground height and color, from the planet's own surface math -----
    const sampler = makeSurfaceSampler(type, planet.color, planet.seed, surfaceExtra(planet));
    const traits = type === 'theme' ? themeTraits(planet.theme) : null;
    const detailNoise = createNoise3D(planet.seed + 77);
    const gassy = (this.gassy = isGassy(planet));
    const amp = (traits ? traits.hills : type === 'custom' ? (gassy ? 0.006 : 0.035 + 0.06 * (planet.custom?.mountains ?? 0)) : HILLS[type]) * R;
    const detailF = R * 0.08;
    const o = {};
    this.sample = (x, y, z) => {
      sampler(x, y, z, o);
      let e = o.elev;
      if (!gassy && !traits?.terrace) e += fbm(detailNoise, x * detailF, y * detailF, z * detailF, 3) * (traits ? 0.02 : 0.06);
      o.radius = R + e * amp;
      return o;
    };
    this.hasSea = hasSea(planet);

    // ----- The round ground (a "cube-sphere": six squares puffed out into a ball) -----
    const terrain = new THREE.Mesh(this.buildTerrain(R, 160), this.groundMaterial(type));
    scene.add(terrain);

    // ----- Water -----
    if (this.hasSea) {
      const waterColor = type === 'ocean'
        ? new THREE.Color().setRGB(...hexToRgb01(planet.color).map((v) => v * 0.55), THREE.SRGBColorSpace)
        : new THREE.Color(0x0e4766);
      scene.add(new THREE.Mesh(
        new THREE.SphereGeometry(R, 256, 128),
        new THREE.MeshStandardMaterial({ color: waterColor, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.85 }),
      ));
    }

    // ----- Where you land, then rocks and trees (keeping a little clearing where you land) -----
    const spawn = this.findSpawn(planet.seed);
    this.spawnDir = spawn;
    this.addScenery(scene, type, planet, spawn);
    this.addLife(scene, planet, spawn);
    this.addTreasures(scene, planet, spawn);

    // ----- Light: the star, plus soft light from the sky so night is never pitch black -----
    const sColor = starColor(sun.temp);
    this.up = spawn.clone();
    this.fwd = new THREE.Vector3(0, 1, 0).cross(this.up);
    if (this.fwd.lengthSq() < 1e-4) this.fwd.set(1, 0, 0);
    this.fwd.normalize();
    const right = new THREE.Vector3().crossVectors(this.fwd, this.up);
    // Put the star partway up the sky, a little ahead and to the side, so you start in daylight.
    this.sunDir = this.up.clone().multiplyScalar(0.55).addScaledVector(this.fwd, 0.7).addScaledVector(right, 0.45).normalize();

    const sunLight = new THREE.DirectionalLight(sColor.clone().lerp(new THREE.Color(1, 1, 1), 0.4), 3.2);
    sunLight.position.copy(this.sunDir).multiplyScalar(1000);
    scene.add(sunLight);

    // Air: thicker = brighter, hazier sky; the color is whatever Theo picked.
    const air = (this.air = Math.max(0, planet.atmosphere || 0));
    const strength = 1 - Math.exp(-1.6 * air);
    const airColor = new THREE.Color().setRGB(...hexToRgb01(planet.atmoColor || '#5c9cf5'), THREE.SRGBColorSpace);
    const tint = sColor.clone().lerp(new THREE.Color(1, 1, 1), 0.6);
    this.zenith = airColor.clone().multiplyScalar(0.85).multiply(tint);
    this.horizon = airColor.clone().lerp(new THREE.Color(1, 1, 1), 0.55).multiply(tint);
    this.skyStrength = strength;

    const neutral = new THREE.Color(0.35, 0.38, 0.48);
    this.hemi = new THREE.HemisphereLight(neutral.clone().lerp(this.horizon, strength), new THREE.Color(0.25, 0.2, 0.15), 1.5);
    scene.add(this.hemi);

    // ----- Sky dome, stars, the star in the sky -----
    this.stars = createStarfield(this.pixelRatio, false);
    scene.add(this.stars);
    const sunAngle = Math.max(0.012, Math.min(0.11, Math.atan(sun.size / Math.max(orbitRadius, 1)) * 1.5));
    this.skyUniforms = {
      uZenith: { value: this.zenith }, uHorizon: { value: this.horizon },
      uSunDir: { value: this.sunDir }, uSunColor: { value: sColor },
      uUp: { value: this.up.clone() }, uStrength: { value: strength }, uSunSize: { value: sunAngle },
    };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 64, 32), new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, vertexShader: skyVertex, fragmentShader: skyFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    scene.add(this.sky);
    // Haze grows with thickness (capped so you can always see a few steps ahead).
    if (air > 0) scene.fog = new THREE.FogExp2(this.horizon.clone(), (0.7 / R) * Math.min(air, 8) * (type === 'gas' ? 0.45 : 1));

    // ----- Clouds overhead -----
    this.cloudMat = null;
    if (hasClouds(planet) && air > 0.05) {
      const tex = cloudsTexture ?? generateSurface(type, planet.color, planet.seed, 1024, surfaceExtra(planet)).clouds;
      this.cloudMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.08, 128, 64), this.cloudMat));
    }

    // ----- The planet's rings and moons, up in the sky -----
    const tilt = new THREE.Group();
    tilt.rotation.z = THREE.MathUtils.degToRad(planet.tilt);
    scene.add(tilt);
    if (planet.rings) {
      const inner = R * 1.6, outer = R * 2.9;
      const geo = new THREE.RingGeometry(inner, outer, 256, 1);
      const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5); }
      const tex = generateRingTexture(planet.ringColor, planet.seed);
      const ring = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.3,
        transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.85, fog: false,
      }));
      ring.rotation.x = -Math.PI / 2;
      tilt.add(ring);
    }
    this.moonGroup = new THREE.Group();
    tilt.add(this.moonGroup);
    const rnd = mulberry32(planet.seed + 404);
    const mt = planet.moons > 0 ? moonTextures() : [];
    for (let i = 0; i < planet.moons; i++) {
      const dist = R * (5 + i * 2.5);
      const size = R * (0.3 + rnd() * 0.35);
      const a = rnd() * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 64, 32), new THREE.MeshStandardMaterial({ map: mt[i % 3], roughness: 1, fog: false }));
      m.position.set(Math.cos(a) * dist, (rnd() - 0.5) * dist * 0.15, Math.sin(a) * dist);
      this.moonGroup.add(m);
    }

    // ----- Player -----
    this.dir = spawn.clone();
    this.r = this.sample(spawn.x, spawn.y, spawn.z).radius + 2;
    this.vr = 0;
    this.pitch = 0.05;
    this.grounded = false;
    this.swimming = false;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.keys.clear();
    this.active = true;
    this.update(0);
    if (air <= 0) return 'No air here, so the sky is black even in the daytime!';
    if (air >= 2.5) return 'Super thick air! Everything far away fades into the haze.';
    if (type === 'theme') return themeTraits(planet.theme).fact ?? `Welcome to your ${themeLabel(planet.theme)} planet!`;
    return FACTS[type];
  }

  buildTerrain(R, N) {
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const verts = 6 * (N + 1) * (N + 1);
    const pos = new Float32Array(verts * 3), col = new Float32Array(verts * 3), glow = new Float32Array(verts * 3);
    const idx = [];
    const lin = (c) => Math.pow(c, 2.2); // sRGB → linear
    let k = 0;
    for (const n of faces) {
      const u = [n[1], n[2], n[0]];
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const base = k;
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          const a = (i / N) * 2 - 1, b = (j / N) * 2 - 1;
          const x = n[0] + u[0] * a + v[0] * b, y = n[1] + u[1] * a + v[1] * b, z = n[2] + u[2] * a + v[2] * b;
          // Spread points evenly over the ball (avoids squashed squares near cube corners).
          const x2 = x * x, y2 = y * y, z2 = z * z;
          let sx = x * Math.sqrt(1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3);
          let sy = y * Math.sqrt(1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3);
          let sz = z * Math.sqrt(1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3);
          const l = Math.hypot(sx, sy, sz); sx /= l; sy /= l; sz /= l;
          const s = this.sample(sx, sy, sz);
          pos[k * 3] = sx * s.radius; pos[k * 3 + 1] = sy * s.radius; pos[k * 3 + 2] = sz * s.radius;
          col[k * 3] = lin(s.r); col[k * 3 + 1] = lin(s.g); col[k * 3 + 2] = lin(s.b);
          glow[k * 3] = lin(s.er); glow[k * 3 + 1] = lin(s.eg); glow[k * 3 + 2] = lin(s.eb);
          k++;
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = base + j * (N + 1) + i;
          idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1);
        }
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('glow', new THREE.BufferAttribute(glow, 3));
    geo.setIndex(idx);
    geo = mergeVertices(geo, 1e-3); // join the six squares' edges so there are no seams
    geo.computeVertexNormals();
    return geo;
  }

  groundMaterial(type) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: type === 'ice' ? 0.45 : 0.95,
      metalness: 0,
    });
    const detail = this.detailTex;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: detail };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 glow;\nvarying vec3 vGlow;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uDetail;
varying vec3 vGlow;
varying vec3 vWPos;
varying vec3 vWNrm;
float tri(vec3 p, vec3 w) { return texture2D(uDetail, p.yz).r * w.x + texture2D(uDetail, p.xz).r * w.y + texture2D(uDetail, p.xy).r * w.z; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 bw = pow(abs(normalize(vWNrm)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
diffuseColor.rgb *= (0.72 + 0.56 * tri(vWPos * 0.35, bw)) * (0.8 + 0.4 * tri(vWPos * 0.035, bw));`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * 2.5;');
    };
    return mat;
  }

  addScenery(scene, type, planet, spawn) {
    const clearing = Math.cos(9 / this.R); // nothing within ~9 steps of where you land
    if (this.gassy) return;
    const rnd = mulberry32(planet.seed + 5);
    const traits = type === 'theme' ? themeTraits(planet.theme) : null;
    const up = new THREE.Vector3(0, 1, 0);
    const d = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const randomDir = () => {
      const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      return d.set(r * Math.cos(t), u, r * Math.sin(t));
    };
    const place = (mesh, i, dir, radius, scale, spin) => {
      q.setFromUnitVectors(up, dir);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(up, spin));
      mesh.setMatrixAt(i, m.compose(p.copy(dir).multiplyScalar(radius), q, s.setScalar(scale)));
    };

    // Theme planets get their own props (gumballs, blocks) or none.
    if (traits) return this.addThemeProps(scene, traits.props, rnd, randomDir, place);

    // Rocks (or ice chunks), colored like the ground they sit on.
    const ROCKS = 2600;
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    rockGeo.scale(1, 0.7, 1.2);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ flatShading: true, roughness: type === 'ice' ? 0.4 : 0.95 }), ROCKS);
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < ROCKS * 2 && n < ROCKS; i++) {
      const dir = randomDir();
      const smp = this.sample(dir.x, dir.y, dir.z);
      if (this.hasSea && smp.radius < this.R + 0.3) continue;
      if (dir.dot(spawn) > clearing) continue;
      const size = 0.25 + Math.pow(rnd(), 4) * 3.5;
      place(rocks, n, dir, smp.radius - size * 0.25, size, rnd() * 6.28);
      const k = 0.55 + rnd() * 0.25;
      rocks.setColorAt(n, c.setRGB(smp.r * k, smp.g * k, smp.b * k, THREE.SRGBColorSpace));
      n++;
    }
    rocks.count = n;
    scene.add(rocks);

    // Trees where there are plants: a trunk and a pointy crown, tinted from the land color.
    const plants = type === 'earth' || type === 'ocean' || (type === 'custom' && (planet.custom?.plants ?? 0) > 0.3);
    if (!plants) return;
    const TREES = 7000;
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.22, 1.8, 6).translate(0, 0.9, 0);
    const crownGeo = new THREE.ConeGeometry(1.1, 3.6, 7).translate(0, 3.4, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 1 }), TREES);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), TREES);
    n = 0;
    for (let i = 0; i < TREES * 4 && n < TREES; i++) {
      const dir = randomDir();
      const smp = this.sample(dir.x, dir.y, dir.z);
      if (!smp.land || (this.hasSea && smp.radius < this.R + 0.4)) continue;
      if (dir.dot(spawn) > clearing) continue;
      const size = 0.7 + rnd() * 1.1;
      const spin = rnd() * 6.28;
      place(trunks, n, dir, smp.radius - 0.2, size, spin);
      place(crowns, n, dir, smp.radius - 0.2, size, spin);
      const k = 0.7 + rnd() * 0.3;
      crowns.setColorAt(n, c.setRGB(smp.r * k, smp.g * k * 1.1, smp.b * k, THREE.SRGBColorSpace));
      n++;
    }
    trunks.count = crowns.count = n;
    scene.add(trunks, crowns);
  }

  addThemeProps(scene, props, rnd, randomDir, place) {
    if (!props) return;
    const COUNT = 2500;
    const geo = props === 'blocks' ? new THREE.BoxGeometry(1.6, 1.6, 1.6).translate(0, 0.8, 0) : new THREE.SphereGeometry(1, 20, 12).translate(0, 0.7, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: props === 'blocks' ? 0.9 : 0.25 }), COUNT);
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < COUNT * 2 && n < COUNT; i++) {
      const dir = randomDir();
      const smp = this.sample(dir.x, dir.y, dir.z);
      if (this.hasSea && smp.radius < this.R + 0.3) continue;
      if (dir.dot(this.spawnDir) > Math.cos(9 / this.R)) continue;
      const size = props === 'blocks' ? 1 : 0.5 + rnd() * 1.2;
      place(mesh, n, dir, smp.radius - 0.05, size, rnd() * 6.28);
      if (props === 'blocks') { const k = 0.8 + rnd() * 0.3; c.setRGB(smp.r * k, smp.g * k, smp.b * k, THREE.SRGBColorSpace); }
      else c.setHSL(rnd(), 0.8, 0.6);
      mesh.setColorAt(n, c);
      n++;
    }
    mesh.count = n;
    scene.add(mesh);
  }

  findSpawn(seed) {
    const rnd = mulberry32(seed + 9);
    const d = new THREE.Vector3();
    let fallback = null;
    for (let i = 0; i < 600; i++) {
      const u = rnd() * 1.4 - 0.7, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u); // avoid the poles
      d.set(r * Math.cos(t), u, r * Math.sin(t));
      const s = this.sample(d.x, d.y, d.z);
      fallback ??= d.clone();
      if (!this.hasSea) return d.clone();
      if (s.radius > this.R + 0.5) return d.clone();
    }
    return fallback;
  }

  update(dt) {
    const k = this.keys;
    const gas = this.gassy;

    // Keep "forward" flat along the ground as you walk around the ball.
    this.up.copy(this.dir);
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
    const right = new THREE.Vector3().crossVectors(this.fwd, this.up).normalize();

    const ahead = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (ahead || side) {
      const run = k.has('ShiftLeft') || k.has('ShiftRight');
      const speed = (run ? 18 : 7) * (this.swimming ? 0.55 : 1);
      const move = this.fwd.clone().multiplyScalar(ahead).addScaledVector(right, side).normalize().multiplyScalar(speed * dt);
      const newDir = this.dir.clone().multiplyScalar(this.r).add(move).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(this.dir, newDir);
      this.fwd.applyQuaternion(turn);
      this.dir.copy(newDir);
      this.up.copy(newDir);
    }

    // Gravity, jumping, and standing on the ground (or swimming at the surface).
    const ground = this.sample(this.dir.x, this.dir.y, this.dir.z).radius;
    this.swimming = this.hasSea && ground < this.R - 0.6;
    const floor = this.swimming ? this.R - 1.1 : ground;
    const gravity = gas ? 4 : 16;
    if (k.has('Space') && (this.grounded || this.swimming)) this.vr = gas ? 9 : 7;
    this.vr -= gravity * dt;
    this.r += this.vr * dt;
    if (this.grounded && this.vr <= 0 && this.r - floor < 0.8) this.r = floor; // stick to the ground going downhill
    this.grounded = this.r <= floor;
    if (this.grounded) { this.r = floor; this.vr = Math.max(0, this.vr); }

    // Camera at eye height, looking where you face.
    const eye = this.dir.clone().multiplyScalar(this.r + EYE);
    this.camera.position.copy(eye);
    this.camera.up.copy(this.up);
    const look = this.fwd.clone().multiplyScalar(Math.cos(this.pitch)).addScaledVector(this.up, Math.sin(this.pitch));
    this.camera.lookAt(eye.add(look));

    // Sky brightness depends on where the star is from where you stand (sunset when you walk far!).
    const day = THREE.MathUtils.smoothstep(this.sunDir.dot(this.up), -0.2, 0.25);
    this.skyUniforms.uUp.value.copy(this.up);
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    const starFade = 1 - day * Math.min(1, this.skyStrength) * 0.95;
    for (const s of this.stars.children) if (s.material) s.material.opacity = starFade;
    if (this.scene.fog) this.scene.fog.color.copy(this.horizon).multiplyScalar(0.08 + 0.92 * day * this.skyStrength);
    if (this.cloudMat) this.cloudMat.color.setScalar(0.15 + 0.85 * day);
    this.moonGroup.rotation.y += dt * 0.01;
    this.updateLife(dt);
    this.updateTreasures(dt);
  }

  // A random spot between minDist and maxDist steps from `center`, on land or in water.
  placeNear(center, rnd, want, minDist, maxDist) {
    const e1 = new THREE.Vector3(0, 1, 0).cross(center);
    if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
    e1.normalize();
    const e2 = new THREE.Vector3().crossVectors(center, e1);
    let dir = center.clone();
    for (let tries = 0; tries < 40; tries++) {
      const a = (minDist + rnd() * (maxDist - minDist)) / this.R;
      const th = rnd() * Math.PI * 2;
      const t = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
      dir = center.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)).normalize();
      if (!want) return dir;
      const wet = this.hasSea && this.sample(dir.x, dir.y, dir.z).radius < this.R + 0.3;
      if ((want === 'water') === wet) return dir;
    }
    return dir;
  }

  // ----- Living things you drew -----
  addLife(scene, planet, spawn) {
    this.critters = [];
    const rnd = mulberry32(planet.seed + 99);
    for (const life of planet.life ?? []) {
      const model = creatureModel(life);
      if (!model) continue;
      const size = Math.max(0.05, life.size || 1);
      const n = Math.min(150, Math.max(1, Math.round(life.count || 1)));
      let move = life.move;
      if (move === 'swim' && !this.hasSea) move = 'walk'; // no water here: swimmers walk
      if (this.gassy && move !== 'fly') move = move === 'still' ? 'still' : 'hop';
      for (let i = 0; i < n; i++) {
        const dir = this.placeNear(spawn, rnd, move === 'swim' ? 'water' : 'land', 6 + size, 45 + size * 3 + n * 0.4);
        const obj = i === 0 ? model : model.clone();
        obj.scale.setScalar(size);
        scene.add(obj);
        const head = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
        head.addScaledVector(dir, -head.dot(dir)).normalize();
        this.critters.push({
          obj, dir, head, size, move,
          phase: rnd() * 10, wait: rnd() * 2, walkFor: 2 + rnd() * 5,
          speed: (move === 'fly' ? 2.4 : move === 'hop' ? 1.8 : move === 'swim' ? 1.3 : 1.1) * Math.sqrt(size) * (0.8 + rnd() * 0.4),
        });
      }
    }
  }

  updateLife(dt) {
    if (!this.critters?.length) return;
    const basis = new THREE.Matrix4(), right = new THREE.Vector3(), roll = new THREE.Quaternion(), turn = new THREE.Quaternion();
    const Z = new THREE.Vector3(0, 0, 1);
    const me = this.dir.clone().multiplyScalar(this.r);
    const leash = Math.cos(110 / this.R);
    for (const c of this.critters) {
      c.phase += dt;
      let moving = false;
      if (c.move !== 'still') {
        c.wait -= dt;
        if (c.wait < -c.walkFor) { c.wait = 0.5 + Math.random() * 2.5; c.walkFor = 2 + Math.random() * 6; c.head.applyAxisAngle(c.dir, (Math.random() - 0.5) * 3); }
        moving = c.wait <= 0;
      }
      const near = c.dir.clone().multiplyScalar(this.R).distanceTo(me) < 7 + c.size * 2;
      if (moving) {
        // Wander back if it strays too far from where you landed.
        if (c.dir.dot(this.spawnDir) < leash) {
          const home = this.spawnDir.clone().addScaledVector(c.dir, -this.spawnDir.dot(c.dir)).normalize();
          c.head.lerp(home, Math.min(1, dt * 2)).normalize();
        }
        const step = c.head.clone().multiplyScalar(c.speed * dt);
        const next = c.dir.clone().multiplyScalar(this.R).add(step).normalize();
        const wet = this.hasSea && this.sample(next.x, next.y, next.z).radius < this.R + 0.2;
        if (c.move !== 'fly' && wet !== (c.move === 'swim')) {
          c.head.negate(); // don't walk into the sea (or swim onto land)
        } else {
          turn.setFromUnitVectors(c.dir, next);
          c.head.applyQuaternion(turn);
          c.dir.copy(next);
        }
      } else if (near && c.move !== 'still') {
        // Curious: turn to look at you.
        const toMe = me.clone().sub(c.dir.clone().multiplyScalar(this.R));
        toMe.addScaledVector(c.dir, -toMe.dot(c.dir));
        if (toMe.lengthSq() > 1e-4) c.head.lerp(toMe.normalize(), Math.min(1, dt * 3));
      }
      c.head.addScaledVector(c.dir, -c.head.dot(c.dir)).normalize();

      const ground = this.sample(c.dir.x, c.dir.y, c.dir.z).radius;
      let h = ground - 0.03 * c.size, wobble = 0, squash = 1;
      if (c.move === 'swim') h = this.R - c.size * 0.35 + Math.sin(c.phase * 2) * 0.05 * c.size;
      else if (c.move === 'fly') h = ground + 2 + c.size * 1.5 + Math.sin(c.phase * 2) * 0.4;
      else if (c.move === 'hop' && moving) { const s = Math.abs(Math.sin(c.phase * 5)); h += s * 0.6 * c.size; squash = 0.85 + s * 0.2; }
      else if (c.move === 'walk' && moving) { h += Math.abs(Math.sin(c.phase * 8)) * 0.05 * c.size; wobble = Math.sin(c.phase * 8) * 0.12; }
      else if (c.move === 'still') wobble = Math.sin(c.phase * 1.3) * 0.04; // sway in the breeze
      else squash = 1 + Math.sin(c.phase * 2.5) * 0.025; // breathing

      right.crossVectors(c.dir, c.head);
      basis.makeBasis(right, c.dir, c.head);
      c.obj.quaternion.setFromRotationMatrix(basis).multiply(roll.setFromAxisAngle(Z, wobble));
      c.obj.position.copy(c.dir).multiplyScalar(h);
      c.obj.scale.set(c.size / Math.sqrt(squash), c.size * squash, c.size / Math.sqrt(squash));
    }
  }

  // ----- Treasures: walk into them to collect -----
  addTreasures(scene, planet, spawn) {
    this.treasures = [];
    if (this.gassy) return; // nothing to stand on
    const rnd = mulberry32(planet.seed + 333);
    for (const t of TREASURES) {
      const n = Math.min(300, Math.max(0, Math.round(planet.treasures?.[t.id] ?? 0)));
      if (!n) continue;
      const variants = [0, 1, 2, 3].map((v) => treasureModel(t, planet.seed + v * 31 + t.id.length));
      for (let i = 0; i < n; i++) {
        const dir = this.placeNear(spawn, rnd, 'land', 4, 40 + n * 0.6);
        const obj = variants[i % 4].clone();
        const size = 0.8 + rnd() * 0.7;
        obj.scale.setScalar(size);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        obj.quaternion.copy(q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28)));
        obj.position.copy(dir).multiplyScalar(this.sample(dir.x, dir.y, dir.z).radius - 0.08);
        scene.add(obj);
        this.treasures.push({ obj, kind: t.id, tw: obj.children.at(-1), phase: rnd() * 10, size });
      }
    }
  }

  updateTreasures(dt) {
    if (!this.treasures?.length) return;
    const feet = this.dir.clone().multiplyScalar(this.r);
    for (let i = this.treasures.length - 1; i >= 0; i--) {
      const t = this.treasures[i];
      t.phase += dt;
      t.tw.scale.setScalar(0.35 + Math.max(0, Math.sin(t.phase * 2.2)) * 0.6);
      if (t.obj.position.distanceTo(feet) < 1.3 + t.size * 0.4) {
        this.scene.remove(t.obj);
        this.treasures.splice(i, 1);
        this.onCollect?.(t.kind, this.treasures.length);
      }
    }
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  exit() {
    this.active = false;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    this.scene.traverse((o) => {
      if (!isSharedLifePart(o.geometry)) o.geometry?.dispose();
      const mats = [].concat(o.material ?? []);
      for (const m of mats) {
        if (isSharedLifePart(m) || isSharedTreasurePart(m.map)) continue;
        if (m.map && !moonTex?.includes(m.map) && m !== this.cloudMat) m.map.dispose();
        m.dispose();
      }
    });
    this.scene = null;
    this.critters = [];
    this.treasures = [];
    this.onExit?.();
  }
}
