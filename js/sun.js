// The star in the middle: a boiling glowing surface, a soft halo, and the light that lights every planet.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { kelvinToRgb } from './state.js';
import { glowTexture } from './textures.js';

const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}`;

const vertexShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vPos = position;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
#include <logdepthbuf_pars_fragment>
${NOISE_GLSL}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vPos);
  // Big slow swirls, medium cells, and fine "granulation" like the real Sun's surface.
  float big = snoise(p * 2.0 + vec3(0.0, uTime * 0.03, uTime * 0.02));
  float cells = snoise(p * 9.0 + vec3(uTime * 0.08));
  float grain = snoise(p * 32.0 - vec3(uTime * 0.15));
  float n = big * 0.45 + cells * 0.35 + grain * 0.2;
  float spots = smoothstep(0.68, 0.82, snoise(p * 5.0 + 17.0 + uTime * 0.01));
  float mu = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
  float limb = 0.35 + 0.65 * pow(mu, 0.45);   // edges look darker, like a real star
  vec3 hot = mix(uColor, vec3(1.0), 0.2);
  vec3 col = mix(uColor * 0.85, hot, 0.5 + 0.5 * n) * (1.25 + n * 0.45) * limb;
  col *= 1.0 - spots * 0.45;
  gl_FragColor = vec4(col, 1.0);
}`;

// Star color from temperature. Real star colors are very pale; push them away from white
// so a "yellow star" reads as yellow on screen.
export function starColor(temp) {
  const [r, g, b] = kelvinToRgb(temp);
  const vivid = (v) => Math.max(0.22, 1 - (1 - v / 255) * 2.2);
  return new THREE.Color().setRGB(vivid(r), vivid(g), vivid(b), THREE.SRGBColorSpace);
}

export class SunView {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color() } };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 64),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader }),
    );
    this.mesh.userData.pick = { kind: 'sun' };
    this.group.add(this.mesh);

    const halo = glowTexture();
    const spriteMat = (opacity) => new THREE.SpriteMaterial({
      map: halo, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.glow = new THREE.Sprite(spriteMat(0.55));
    this.corona = new THREE.Sprite(spriteMat(0.12));
    this.group.add(this.glow, this.corona);

    // decay 0 = light doesn't fade with distance, so far planets are still visible.
    this.light = new THREE.PointLight(0xffffff, 4, 0, 0);
    this.group.add(this.light);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.035);
    scene.add(this.ambient);

    this.labelEl = document.createElement('div');
    this.labelEl.className = 'label';
    this.label = new CSS2DObject(this.labelEl);
    this.group.add(this.label);
  }

  apply(sun) {
    this.mesh.scale.setScalar(sun.size);
    const color = starColor(sun.temp);
    this.uniforms.uColor.value.copy(color);
    this.glow.material.color.copy(color);
    this.corona.material.color.copy(color);
    this.glow.scale.setScalar(sun.size * 4.2);
    this.corona.scale.setScalar(sun.size * 9);
    // Light keeps some white so planet colors still show, even under a red sun.
    this.light.color.copy(color).lerp(new THREE.Color(1, 1, 1), 0.45);
    this.light.intensity = 3.6 + Math.min(1.5, (sun.temp - 5800) / 8000);
    this.label.position.set(0, sun.size * 1.25 + 1, 0);
    this.labelEl.textContent = sun.name;
  }

  update(dt) {
    this.uniforms.uTime.value += dt;
  }

  setSelected(on) {
    this.labelEl.classList.toggle('selected', on);
  }
}
