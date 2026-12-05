// One planet in 3D: its surface, clouds, air glow, rings, moons, orbit path and name tag.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { generateRingTexture, generateSurface, hexToRgb01, mulberry32 } from './textures.js';
import { hasClouds, surfaceExtra } from './state.js';

const sphereGeo = new THREE.SphereGeometry(1, 128, 64);
const moonGeo = new THREE.SphereGeometry(1, 48, 24);

// Orbit speed: closer planets go faster (like Kepler's law). A planet 30 away takes ~20 s per lap at 1×.
const ORBIT_K = ((Math.PI * 2) / 20) * Math.pow(30, 1.5);

// How strongly the air glows from space: thin air is a faint rim, thick air a bright, wide halo.
export const airGlow = (a) => 1.6 * (1 - Math.exp(-1.3 * a)) + 0.15 * a;
const airScale = (a) => 1.015 + 0.02 * Math.min(a, 5);

const atmoVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN;
varying vec3 vWP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;
const atmoFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec3 vN;
varying vec3 vWP;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vWP);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  float lit = smoothstep(-0.25, 0.6, dot(n, normalize(-vWP)));  // the sun is at the center
  gl_FragColor = vec4(uColor * fres * lit * uStrength, 1.0);
}`;

let moonTextures = null;
function getMoonTextures() {
  if (!moonTextures) {
    moonTextures = [
      generateSurface('rocky', '#9b958e', 11, 256).map,
      generateSurface('rocky', '#a08a74', 22, 256).map,
      generateSurface('ice', '#b9c4cc', 33, 256).map,
    ];
  }
  return moonTextures;
}

// A tiny round picture of the planet (the middle of its painted map), for the list on the left.
function planetThumb(img) {
  const S = 48;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, img.width * 0.25, img.height * 0.05, img.width * 0.5, img.height * 0.9, 0, 0, S, S);
  return c.toDataURL();
}

export class PlanetView {
  constructor(scene, data) {
    this.scene = scene;
    this.data = data;
    this.angle = data.angle ?? 0;
    this.radius = 0;

    this.anchor = new THREE.Group();   // moves around the orbit
    this.tiltGroup = new THREE.Group(); // leans the planet over
    this.spinGroup = new THREE.Group(); // turns day and night
    this.anchor.add(this.tiltGroup);
    this.tiltGroup.add(this.spinGroup);

    this.material = new THREE.MeshStandardMaterial({ color: data.color, roughness: 0.9, metalness: 0 });
    this.body = new THREE.Mesh(sphereGeo, this.material);
    this.body.userData.pick = { kind: 'planet', id: data.id };
    this.spinGroup.add(this.body);

    this.moonGroup = new THREE.Group();
    this.anchor.add(this.moonGroup);
    this.moons = [];

    this.orbitLine = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x86a8d8, transparent: true, opacity: 0.18, depthWrite: false }),
    );

    this.labelEl = document.createElement('div');
    this.labelEl.className = 'label';
    this.label = new CSS2DObject(this.labelEl);
    this.anchor.add(this.label);

    scene.add(this.anchor, this.orbitLine);
    this.last = {};
    this.textures = null;
    this.texDirtyAt = 0;
    this.apply(true);
  }

  // Make the 3D planet match its data, only redoing the parts that changed.
  apply(force = false) {
    const d = this.data, L = this.last;
    const sizeChanged = force || d.size !== L.size;
    const typeChanged = force || d.type !== L.type;
    const ringsChanged = force || d.rings !== L.rings || d.ringColor !== L.ringColor || d.seed !== L.seed;
    const recipe = JSON.stringify(surfaceExtra(d));
    const recipeChanged = recipe !== this.lastRecipe;
    this.lastRecipe = recipe;

    if (typeChanged || recipeChanged || d.color !== L.color || d.seed !== L.seed) {
      this.texDirtyAt = performance.now(); // repainted shortly, by main.js
      if (!this.textures) this.material.color.set(d.color);
    }
    if (typeChanged || (recipeChanged && !!this.clouds !== hasClouds(d))) this.buildClouds();
    if (typeChanged || sizeChanged || d.atmosphere !== L.atmosphere || d.atmoColor !== L.atmoColor) this.updateAir();
    if (sizeChanged) {
      this.body.scale.setScalar(d.size);
      if (this.clouds) this.clouds.scale.setScalar(d.size * 1.012);
    }
    if (ringsChanged || sizeChanged) this.buildRing();
    if (force || d.moons !== L.moons || sizeChanged || ringsChanged) this.buildMoons();

    this.tiltGroup.rotation.z = THREE.MathUtils.degToRad(d.tilt);
    this.moonGroup.rotation.z = THREE.MathUtils.degToRad(d.tilt) * 0.5;
    this.label.position.set(0, d.size * (d.rings ? 1.6 : 1.25) + 0.6, 0);
    this.labelEl.textContent = d.name;
    this.last = { ...d };
  }

  regenTextures() {
    const d = this.data;
    const tex = generateSurface(d.type, d.color, d.seed, 1024, surfaceExtra(d));
    this.disposeTextures();
    this.textures = tex;
    this.thumb = planetThumb(tex.map.image);
    this.onLook?.();
    const m = this.material;
    m.color.set(0xffffff);
    m.map = tex.map;
    m.bumpMap = tex.bump;
    m.bumpScale = d.type === 'gas' ? 0 : 2.5;
    m.roughnessMap = tex.rough;
    m.roughness = 1;
    m.emissiveMap = tex.glow;
    m.emissive.set(tex.glow ? 0xffffff : 0x000000);
    m.emissiveIntensity = tex.glow ? 1.5 : 0;
    m.needsUpdate = true;
    if (this.clouds) {
      this.clouds.material.map = tex.clouds;
      this.clouds.material.opacity = 1;
      this.clouds.material.needsUpdate = true;
    }
    this.texDirtyAt = 0;
  }

  buildClouds() {
    const d = this.data;
    if (this.clouds) { this.spinGroup.remove(this.clouds); this.clouds.material.dispose(); this.clouds = null; }

    if (hasClouds(d)) {
      this.clouds = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({
        map: this.textures?.clouds ?? null, transparent: true, depthWrite: false, roughness: 1, opacity: this.textures?.clouds ? 1 : 0,
      }));
      this.clouds.scale.setScalar(d.size * 1.012);
      this.clouds.userData.pick = { kind: 'planet', id: d.id };
      this.spinGroup.add(this.clouds);
    }
  }

  // The glowing layer of air, from the planet's own thickness and color settings.
  updateAir() {
    const d = this.data;
    const a = Math.max(0, d.atmosphere || 0);
    if (a <= 0.001) {
      if (this.atmo) { this.tiltGroup.remove(this.atmo); this.atmo.material.dispose(); this.atmo = null; }
      return;
    }
    if (!this.atmo) {
      this.atmo = new THREE.Mesh(sphereGeo, new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uStrength: { value: 1 } },
        vertexShader: atmoVertex,
        fragmentShader: atmoFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      this.tiltGroup.add(this.atmo);
    }
    this.atmo.material.uniforms.uColor.value.setRGB(...hexToRgb01(d.atmoColor), THREE.SRGBColorSpace);
    this.atmo.material.uniforms.uStrength.value = airGlow(a);
    this.atmo.scale.setScalar(d.size * airScale(a));
  }

  buildRing() {
    const d = this.data;
    if (this.ring) {
      this.tiltGroup.remove(this.ring);
      this.ring.geometry.dispose();
      this.ring.material.map?.dispose();
      this.ring.material.dispose();
      this.ring = null;
    }
    if (!d.rings) return;
    const inner = d.size * 1.4, outer = d.size * 2.5;
    const geo = new THREE.RingGeometry(inner, outer, 180, 1);
    // Point the texture outward from the planet, so the bands become circles.
    const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
    }
    const ringTex = generateRingTexture(d.ringColor, d.seed);
    // A little glow of its own: real rings let sunlight through, so the shady side isn't pitch black.
    this.ring = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: ringTex, emissiveMap: ringTex, emissive: 0xffffff, emissiveIntensity: 0.3,
      transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.85,
    }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.userData.pick = { kind: 'planet', id: d.id };
    this.tiltGroup.add(this.ring);
  }

  buildMoons() {
    const d = this.data;
    for (const m of this.moons) { this.moonGroup.remove(m.pivot); m.mesh.material.dispose(); }
    this.moons = [];
    const rnd = mulberry32(d.seed + 404);
    const textures = d.moons > 0 ? getMoonTextures() : [];
    let orbit = d.size * (d.rings ? 2.8 : 1.9);
    for (let i = 0; i < d.moons; i++) {
      const size = d.size * (0.13 + rnd() * 0.12);
      orbit += size * 2 + d.size * 0.45;
      const mesh = new THREE.Mesh(moonGeo, new THREE.MeshStandardMaterial({ map: textures[i % 3], roughness: 1 }));
      mesh.scale.setScalar(size);
      mesh.position.x = orbit;
      mesh.userData.pick = { kind: 'planet', id: d.id };
      const pivot = new THREE.Group();
      pivot.rotation.x = (rnd() - 0.5) * 0.35;
      const spin = new THREE.Group();
      spin.rotation.y = rnd() * Math.PI * 2;
      spin.add(mesh);
      pivot.add(spin);
      this.moonGroup.add(pivot);
      this.moons.push({ pivot, spin, mesh, speed: 1.4 * Math.pow((d.size * 2) / orbit, 1.5) });
    }
    this.moonReach = orbit;
  }

  setOrbitRadius(r) {
    if (r === this.radius) return;
    this.radius = r;
    const pts = [];
    for (let i = 0; i < 256; i++) {
      const a = (i / 256) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    this.orbitLine.geometry.setFromPoints(pts);
  }

  update(simDt) {
    this.angle += (ORBIT_K / Math.pow(this.radius, 1.5)) * simDt;
    this.data.angle = this.angle;
    this.anchor.position.set(Math.cos(this.angle) * this.radius, 0, -Math.sin(this.angle) * this.radius);
    this.spinGroup.rotation.y += simDt * 0.35;
    if (this.clouds) this.clouds.rotation.y += simDt * 0.02;
    for (const m of this.moons) m.spin.rotation.y += m.speed * simDt;
  }

  setSelected(on) {
    this.labelEl.classList.toggle('selected', on);
    this.orbitLine.material.opacity = on ? 0.55 : 0.18;
    this.orbitLine.material.color.set(on ? 0xffc46e : 0x86a8d8);
  }

  // How far the planet plus its rings and moons reaches (used for camera framing and spacing).
  get reach() {
    return Math.max(this.data.size * (this.data.rings ? 2.5 : 1), this.moonReach ?? 0);
  }

  disposeTextures() {
    if (!this.textures) return;
    for (const t of Object.values(this.textures)) t?.dispose();
    this.textures = null;
  }

  dispose() {
    this.scene.remove(this.anchor, this.orbitLine);
    this.disposeTextures();
    this.material.dispose();
    this.orbitLine.geometry.dispose();
    this.orbitLine.material.dispose();
    this.clouds?.material.dispose();
    this.atmo?.material.dispose();
    if (this.ring) { this.ring.geometry.dispose(); this.ring.material.map?.dispose(); this.ring.material.dispose(); }
    for (const m of this.moons) m.mesh.material.dispose();
    this.label.element.remove();
  }
}
