// The faraway background: thousands of stars, a Milky Way band, and faint nebula clouds.
import * as THREE from 'three';
import { createNoise3D, fbm, glowTexture, mulberry32 } from './textures.js';
import { kelvinToRgb } from './state.js';

const RADIUS = 2000;

export function createStarfield(pixelRatio, withNebula = true) {
  const group = new THREE.Group();
  const rnd = mulberry32(424242);
  const dot = glowTexture(64, [[0, 1], [0.25, 0.85], [0.5, 0.2], [1, 0]]);

  function layer(count, size, brightness, inBand) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      if (inBand) {
        // Concentrate stars near a great circle, like our galaxy seen edge-on.
        const theta = rnd() * Math.PI * 2;
        const spread = (rnd() + rnd() + rnd() - 1.5) * 0.16;
        v.set(Math.cos(theta), spread, Math.sin(theta)).normalize();
      } else {
        const u = rnd() * 2 - 1, theta = rnd() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        v.set(s * Math.cos(theta), u, s * Math.sin(theta));
      }
      v.multiplyScalar(RADIUS);
      pos.set([v.x, v.y, v.z], i * 3);
      const [r, g, b] = kelvinToRgb(3200 + rnd() ** 2 * 11000);
      const k = brightness * (0.25 + 0.75 * rnd() ** 2.2);
      c.setRGB((r / 255) * k, (g / 255) * k, (b / 255) * k, THREE.SRGBColorSpace);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: size * pixelRatio,
      sizeAttenuation: false,
      vertexColors: true,
      map: dot,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    return new THREE.Points(geo, mat);
  }

  group.add(layer(9000, 2.2, 0.9, false));
  group.add(layer(1400, 3.4, 1.0, false));
  group.add(layer(160, 5.5, 1.2, false));
  group.add(layer(22000, 1.8, 0.45, true));
  if (withNebula) group.add(createNebula());

  group.rotation.set(1.05, 0.3, 0.45);
  return group;
}

function createNebula() {
  const W = 512, H = 256;
  const n = createNoise3D(9001);
  const n2 = createNoise3D(1234);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI;
    const cy = Math.cos(lat), py = Math.sin(lat);
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * Math.PI * 2;
      const px = cy * Math.cos(lon), pz = cy * Math.sin(lon);
      // Brighter near the galactic band (py near 0).
      const band = Math.exp(-(py * py) / 0.04);
      const dust = Math.max(0, fbm(n, px * 2.5, py * 2.5, pz * 2.5, 5) + 0.1);
      const hue = fbm(n2, px * 1.2, py * 1.2, pz * 1.2, 3);
      const k = (band * 0.55 + dust * 0.35) * dust;
      const i = (y * W + x) * 4;
      img.data[i] = Math.min(255, (40 + hue * 60) * k * 1.6);
      img.data[i + 1] = Math.min(255, 30 * k * 1.6);
      img.data[i + 2] = Math.min(255, (70 - hue * 30) * k * 1.6);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS * 1.1, 64, 32),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }),
  );
  mesh.renderOrder = -1;
  return mesh;
}
