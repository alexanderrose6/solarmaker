// Procedural textures: every planet surface is painted by math (noise), so each one is unique
// and nothing needs to be downloaded. The same seed always paints the same planet.
import * as THREE from 'three';
import { decorateTheme, makeThemeSampler, themeTraits } from './themes.js';

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRAD3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
]);

// 3D simplex noise (after Stefan Gustavson). Returns roughly -1..1.
export function createNoise3D(seed) {
  const rnd = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const r = Math.floor(rnd() * (i + 1));
    const t = p[i]; p[i] = p[r]; p[r] = t;
  }
  const perm = new Uint8Array(512);
  const pm12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
  const F3 = 1 / 3, G3 = 1 / 6;

  return function noise(xin, yin, zin) {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 > 0) {
      const g = pm12[ii + perm[jj + perm[kk]]] * 3;
      t0 *= t0; n += t0 * t0 * (GRAD3[g] * x0 + GRAD3[g + 1] * y0 + GRAD3[g + 2] * z0);
    }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 > 0) {
      const g = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3;
      t1 *= t1; n += t1 * t1 * (GRAD3[g] * x1 + GRAD3[g + 1] * y1 + GRAD3[g + 2] * z1);
    }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 > 0) {
      const g = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3;
      t2 *= t2; n += t2 * t2 * (GRAD3[g] * x2 + GRAD3[g + 1] * y2 + GRAD3[g + 2] * z2);
    }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 > 0) {
      const g = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3;
      t3 *= t3; n += t3 * t3 * (GRAD3[g] * x3 + GRAD3[g + 1] * y3 + GRAD3[g + 2] * z3);
    }
    return 32 * n;
  };
}

// Layered noise: big shapes plus finer and finer detail.
export function fbm(noise, x, y, z, octaves) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
// Smooth ramp from a to b (works in either direction).
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function hexToRgb01(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTexture(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/**
 * The math that decides what a planet looks like at any point on it.
 * Used both to paint the planet seen from space and to build the ground you walk on,
 * so the two always match. Call sample(px, py, pz, out) with a point on the unit sphere.
 */
export function makeSurfaceSampler(type, hex, seed, custom) {
  if (type === 'custom') return makeCustomSampler(hex, seed, custom ?? {});
  if (type === 'theme') return makeThemeSampler(hex, seed, custom ?? {});
  const n = createNoise3D(seed);
  const n2 = createNoise3D(seed + 1013);
  const rnd = mulberry32(seed + 7);
  const [br, bg, bb] = hexToRgb01(hex);

  // Gas giant storm (a "great spot") and band phases.
  const stormLon = rnd() * Math.PI * 2;
  const stormLat = (rnd() - 0.5) * 0.9;
  const phase1 = rnd() * 10, phase2 = rnd() * 10;
  const bandFreq = 20 + rnd() * 14;
  const cream = [0.93, 0.88, 0.78];

  return function sample(px, py, pz, out) {
    const alat = Math.abs(py);
    const lat = Math.asin(Math.max(-1, Math.min(1, py)));
    let r, g, b, height = 0.5, rough = 0.9, er = 0, eg = 0, eb = 0, cloud = 0;
    let elev = 0, land = false, water = false;

    if (type === 'gas') {
      const turb = fbm(n, px * 2.0, py * 7.0, pz * 2.0, 5);
      const t = py + turb * 0.035;
      const b1 = 0.5 + 0.5 * Math.sin(t * bandFreq + phase1);
      const b2 = 0.5 + 0.5 * Math.sin(t * bandFreq * 0.43 + phase2 + turb * 2.5);
      const streak = fbm(n2, px * 3, py * 50, pz * 3, 3);
      r = lerp(br * 0.42, br, b1); g = lerp(bg * 0.42, bg, b1); b = lerp(bb * 0.42, bb, b1);
      r = lerp(r, lerp(br, cream[0], 0.6), b2 * 0.55);
      g = lerp(g, lerp(bg, cream[1], 0.6), b2 * 0.55);
      b = lerp(b, lerp(bb, cream[2], 0.6), b2 * 0.55);
      const k = 0.92 + streak * 0.18;
      r *= k; g *= k; b *= k;
      // Storm spot: an oval that swirls a darker, redder color.
      let dLon = Math.atan2(pz, px) - stormLon;
      dLon = Math.atan2(Math.sin(dLon), Math.cos(dLon));
      const e = (dLon * Math.cos(stormLat) / 0.22) ** 2 + ((lat - stormLat) / 0.11) ** 2;
      if (e < 1.6) {
        const s = smooth(1.6, 0.2, e + turb * 0.6);
        const ring = smooth(0.5, 0.9, e) * smooth(1.4, 0.9, e);
        r = lerp(r, br * 0.75 + 0.22, s * 0.85) * (1 - ring * 0.15);
        g = lerp(g, bg * 0.6 + 0.06, s * 0.85) * (1 - ring * 0.15);
        b = lerp(b, bb * 0.5, s * 0.85) * (1 - ring * 0.15);
      }
      rough = 1;
      elev = turb * 0.3;
    } else {
      // Shared landscape height with "warping" so shapes look natural, not blobby.
      const w = fbm(n, px * 1.3 + 3.1, py * 1.3 - 1.7, pz * 1.3 + 0.4, 3);

      if (type === 'earth' || type === 'ocean') {
        const isEarth = type === 'earth';
        const f = isEarth ? 1.1 : 1.6;
        const hc = fbm(n, px * f + w * 0.8, py * f + w * 0.8, pz * f + w * 0.8, 6);
        const sea = isEarth ? 0.02 : 0.26;
        if (hc < sea) {
          const depth = clamp01((sea - hc) * (isEarth ? 4 : 2.5));
          if (isEarth) {
            r = lerp(0.07, 0.01, depth); g = lerp(0.33, 0.05, depth); b = lerp(0.45, 0.19, depth);
          } else {
            r = lerp(br * 0.9 + 0.08, br * 0.18, depth);
            g = lerp(bg * 0.9 + 0.12, bg * 0.2, depth);
            b = lerp(bb * 0.9 + 0.1, bb * 0.3, depth);
          }
          rough = 0.28; height = 0.4; water = true;
        } else {
          const e = clamp01((hc - sea) * (isEarth ? 3 : 5));
          const detail = 0.85 + 0.3 * fbm(n2, px * 12, py * 12, pz * 12, 2);
          if (isEarth) {
            const dry = smooth(-0.05, 0.3, fbm(n2, px * 1.7 + 7, py * 1.7, pz * 1.7, 3) + (0.3 - Math.abs(alat - 0.35)) * 0.4);
            r = lerp(br, 0.58, dry * 0.8); g = lerp(bg, 0.48, dry * 0.8); b = lerp(bb, 0.32, dry * 0.8);
            const m = smooth(0.35, 0.7, e);
            r = lerp(r, 0.36, m); g = lerp(g, 0.33, m); b = lerp(b, 0.3, m);
            const snow = smooth(0.78, 0.92, e);
            r = lerp(r, 0.93, snow); g = lerp(g, 0.95, snow); b = lerp(b, 0.97, snow);
          } else {
            r = lerp(0.76, 0.22, smooth(0.05, 0.4, e));
            g = lerp(0.7, 0.42, smooth(0.05, 0.4, e));
            b = lerp(0.5, 0.16, smooth(0.05, 0.4, e));
          }
          r *= detail; g *= detail; b *= detail;
          rough = 0.85; height = 0.45 + e * 0.55; land = e < 0.75;
        }
        // Ice caps at the poles.
        const capEdge = isEarth ? 0.8 : 0.9;
        const cap = smooth(capEdge, capEdge + 0.06, alat + fbm(n2, px * 4, py * 4, pz * 4, 3) * 0.08);
        r = lerp(r, 0.92, cap); g = lerp(g, 0.95, cap); b = lerp(b, 0.98, cap);
        rough = lerp(rough, 0.55, cap);
        // Clouds (stretched a little sideways like real weather).
        const c = fbm(n2, px * 2.2 + w * 1.5 + 30, py * 3.6 + w, pz * 2.2 + w * 1.5, 5);
        cloud = smooth(isEarth ? 0.08 : 0.12, 0.45, c) * 0.85;
        elev = hc - sea;
        if (cap > 0.5) land = false;
      } else {
        const h = fbm(n, px * 1.8 + w * 0.7, py * 1.8 + w * 0.7, pz * 1.8 + w * 0.7, 6);
        const s0 = clamp01(0.5 + h);

        if (type === 'rocky') {
          const d = fbm(n2, px * 7, py * 7, pz * 7, 3);
          const ridge = 1 - Math.abs(n2(px * 3 + 9, py * 3, pz * 3));
          const s = clamp01(0.5 + h * 0.9 + d * 0.15 + (ridge - 0.7) * 0.2);
          const v = fbm(n2, px * 1.2 + 40, py * 1.2, pz * 1.2, 2) * 0.14;
          const k = 0.35 + 0.85 * s;
          r = br * k + v; g = bg * k + v * 0.9; b = bb * k + v * 0.8;
          height = s; rough = 0.95; elev = s - 0.5;
        } else if (type === 'desert') {
          const dune = Math.sin(px * 26 + pz * 17 + w * 8) * 0.5 + 0.5;
          const canyon = smooth(0.9, 0.985, 1 - Math.abs(n2(px * 2.5 + w, py * 2.5 + w, pz * 2.5 + w)));
          const s = clamp01(0.55 + h * 0.8 + (dune - 0.5) * 0.08);
          const k = (0.55 + 0.6 * s) * (1 - canyon * 0.5);
          r = br * k; g = bg * k; b = bb * k;
          height = s - canyon * 0.4; rough = 0.95; elev = height - 0.5;
        } else if (type === 'ice') {
          r = lerp(br, 0.94, 0.35 + 0.3 * s0);
          g = lerp(bg, 0.97, 0.35 + 0.3 * s0);
          b = lerp(bb, 1.0, 0.35 + 0.3 * s0);
          const cr = 1 - Math.abs(fbm(n2, px * 4 + w, py * 4 + w, pz * 4 + w, 2));
          const crack = smooth(0.93, 0.99, cr);
          r = lerp(r, br * 0.45, crack * 0.8); g = lerp(g, bg * 0.5, crack * 0.8); b = lerp(b, bb * 0.6, crack * 0.8);
          height = 0.5 + s0 * 0.4 - crack * 0.4; rough = 0.3 + crack * 0.4; elev = height - 0.7;
        } else {
          // lava
          const rock = 0.05 + 0.13 * s0 + 0.05 * fbm(n2, px * 8, py * 8, pz * 8, 2);
          r = rock * 1.05; g = rock * 0.95; b = rock * 0.9;
          const cr = 1 - Math.abs(n2(px * 3 + w * 2, py * 3 + w * 2, pz * 3 + w * 2));
          let glow = smooth(0.9, 0.99, cr) * (1 - s0 * 0.7);
          glow = Math.max(glow, smooth(0.3, 0.22, s0));
          er = br * glow; eg = bg * glow; eb = bb * glow;
          r = lerp(r, br * 0.6, glow); g = lerp(g, bg * 0.6, glow); b = lerp(b, bb * 0.6, glow);
          height = s0 * (1 - glow); rough = 0.9; elev = s0 - 0.5 - glow * 0.03;
        }
      }
    }

    out.r = clamp01(r); out.g = clamp01(g); out.b = clamp01(b);
    out.height = height; out.rough = rough; out.cloud = cloud;
    out.er = er; out.eg = eg; out.eb = eb;
    out.elev = elev; out.land = land; out.water = water;
    return out;
  };
}

/**
 * Paint a planet surface. Returns textures for color, bumps, shininess,
 * and (for some types) glow and clouds.
 */
export function generateSurface(type, hex, seed, width = 1024, custom = null) {
  const W = width, H = width / 2;
  const sample = makeSurfaceSampler(type, hex, seed, custom);
  const hasClouds = type === 'earth' || type === 'ocean' || (type === 'custom' && (custom?.clouds ?? 0) > 0);
  const hasGlow = type === 'lava' || (type === 'custom' && (custom?.lava ?? 0) > 0) || (type === 'theme' && !!themeTraits(custom).glow);

  const mapC = canvas(W, H), bumpC = canvas(W, H), roughC = canvas(W, H);
  const mapI = mapC.getContext('2d').createImageData(W, H);
  const bumpI = bumpC.getContext('2d').createImageData(W, H);
  const roughI = roughC.getContext('2d').createImageData(W, H);
  let glowC, glowI, cloudC, cloudI;
  if (hasGlow) { glowC = canvas(W, H); glowI = glowC.getContext('2d').createImageData(W, H); }
  if (hasClouds) { cloudC = canvas(W, H); cloudI = cloudC.getContext('2d').createImageData(W, H); }

  const cosLon = new Float32Array(W), sinLon = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const lon = ((x + 0.5) / W) * Math.PI * 2;
    cosLon[x] = Math.cos(lon); sinLon[x] = Math.sin(lon);
  }
  const o = {};
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI;
    const cy = Math.cos(lat), py = Math.sin(lat);
    for (let x = 0; x < W; x++) {
      sample(cy * cosLon[x], py, cy * sinLon[x], o);
      const i = (y * W + x) * 4;
      mapI.data[i] = o.r * 255; mapI.data[i + 1] = o.g * 255; mapI.data[i + 2] = o.b * 255; mapI.data[i + 3] = 255;
      const hv = clamp01(o.height) * 255;
      bumpI.data[i] = hv; bumpI.data[i + 1] = hv; bumpI.data[i + 2] = hv; bumpI.data[i + 3] = 255;
      const rv = clamp01(o.rough) * 255;
      roughI.data[i] = rv; roughI.data[i + 1] = rv; roughI.data[i + 2] = rv; roughI.data[i + 3] = 255;
      if (hasGlow) {
        glowI.data[i] = clamp01(o.er) * 255; glowI.data[i + 1] = clamp01(o.eg) * 255; glowI.data[i + 2] = clamp01(o.eb) * 255; glowI.data[i + 3] = 255;
      }
      if (hasClouds) {
        cloudI.data[i] = 255; cloudI.data[i + 1] = 255; cloudI.data[i + 2] = 255; cloudI.data[i + 3] = o.cloud * 255;
      }
    }
  }

  mapC.getContext('2d').putImageData(mapI, 0, 0);
  if (type === 'theme') decorateTheme(mapC.getContext('2d'), W, H, custom ?? {});
  bumpC.getContext('2d').putImageData(bumpI, 0, 0);
  roughC.getContext('2d').putImageData(roughI, 0, 0);
  const out = {
    map: toTexture(mapC, true),
    bump: toTexture(bumpC, false),
    rough: toTexture(roughC, false),
    glow: null,
    clouds: null,
  };
  if (hasGlow) { glowC.getContext('2d').putImageData(glowI, 0, 0); out.glow = toTexture(glowC, true); }
  if (hasClouds) { cloudC.getContext('2d').putImageData(cloudI, 0, 0); out.clouds = toTexture(cloudC, true); }
  return out;
}

// "Mix your own": every ingredient is a dial from 0 to 1, layered on one landscape.
function makeCustomSampler(hex, seed, m) {
  const n = createNoise3D(seed);
  const n2 = createNoise3D(seed + 1013);
  const rnd = mulberry32(seed + 7);
  const [lr, lg, lb] = hexToRgb01(hex);
  const [wr, wg, wb] = hexToRgb01(m.waterColor || '#1b5f8f');
  const [vr, vg, vb] = hexToRgb01(m.lavaColor || '#ff6a1a');
  const water = clamp01(m.water || 0), mtn = clamp01(m.mountains || 0), ice = clamp01(m.ice || 0);
  const lava = clamp01(m.lava || 0), dunes = clamp01(m.dunes || 0), bands = clamp01(m.bands || 0);
  const clouds = clamp01(m.clouds || 0), plants = clamp01(m.plants || 0);
  const relief = (0.35 + 0.9 * mtn) * (1 - bands * 0.9);
  const sea = water > 0 ? (water - 0.5) * 0.7 * relief : -1e9; // more water = higher sea level
  const bandFreq = 20 + rnd() * 14, phase = rnd() * 10;

  return function sample(px, py, pz, out) {
    const alat = Math.abs(py);
    const w = fbm(n, px * 1.3 + 3.1, py * 1.3 - 1.7, pz * 1.3 + 0.4, 3);
    const h = fbm(n, px * 1.5 + w * 0.8, py * 1.5 + w * 0.8, pz * 1.5 + w * 0.8, 6);
    const ridge = 1 - Math.abs(n2(px * 3 + w, py * 3 + w, pz * 3 + w));
    const elev = (h + (ridge - 0.7) * 0.3 * mtn) * relief;
    let r, g, b, rough = 0.9, height, er = 0, eg = 0, eb = 0, isWater = false, land = false;

    if (elev < sea) {
      const depth = clamp01(((sea - elev) / Math.max(relief, 0.05)) * 3);
      r = lerp(wr * 0.9 + 0.08, wr * 0.2, depth); g = lerp(wg * 0.9 + 0.12, wg * 0.2, depth); b = lerp(wb * 0.9 + 0.1, wb * 0.3, depth);
      rough = 0.28; height = 0.4; isWater = true;
    } else {
      const floor = water > 0 ? sea : -0.5 * relief;
      const e = clamp01((elev - floor) / Math.max(0.8 * relief, 0.05)); // 0 = lowland, 1 = peak
      const detail = 0.85 + 0.3 * fbm(n2, px * 12, py * 12, pz * 12, 2);
      r = lr; g = lg; b = lb;
      const green = plants * (1 - smooth(0.25, 0.6, e)) * 0.7;
      r = lerp(r, 0.16, green); g = lerp(g, 0.34, green); b = lerp(b, 0.1, green);
      if (dunes > 0) {
        const k = 1 + (Math.sin(px * 26 + pz * 17 + w * 8) * 0.5) * 0.35 * dunes;
        r *= k; g *= k; b *= k;
      }
      const rock = smooth(0.45, 0.8, e) * mtn;
      r = lerp(r, 0.38, rock); g = lerp(g, 0.35, rock); b = lerp(b, 0.32, rock);
      const snow = smooth(0.82, 0.95, e) * mtn;
      r = lerp(r, 0.93, snow); g = lerp(g, 0.95, snow); b = lerp(b, 0.97, snow);
      const k = (0.65 + 0.5 * e) * detail;
      r *= k; g *= k; b *= k;
      height = 0.45 + e * 0.55;
      land = plants > 0.3 && e < 0.7;
      if (lava > 0) {
        const cr = 1 - Math.abs(n2(px * 3 + w * 2, py * 3 + w * 2, pz * 3 + w * 2));
        let glow = smooth(0.95 - 0.08 * lava, 0.995, cr) * lava;
        if (water <= 0) glow = Math.max(glow, smooth(0.22 * lava, 0, e) * lava);
        er = vr * glow; eg = vg * glow; eb = vb * glow;
        r = lerp(r, vr * 0.6, glow); g = lerp(g, vg * 0.6, glow); b = lerp(b, vb * 0.6, glow);
        height *= 1 - glow * 0.5;
      }
    }
    if (bands > 0) {
      const turb = fbm(n, px * 2, py * 7, pz * 2, 4);
      const b1 = 0.5 + 0.5 * Math.sin((py + turb * 0.035) * bandFreq + phase);
      r = lerp(r, lerp(lr * 0.45, lr, b1), bands);
      g = lerp(g, lerp(lg * 0.45, lg, b1), bands);
      b = lerp(b, lerp(lb * 0.45, lb, b1), bands);
    }
    let frozen = 0;
    if (ice > 0) {
      const edge = 1 - ice * 0.9;
      frozen = ice >= 0.99 ? 1 : smooth(edge, edge + 0.06, alat + fbm(n2, px * 4, py * 4, pz * 4, 3) * 0.08);
      const crack = smooth(0.94, 0.99, 1 - Math.abs(fbm(n2, px * 4 + w, py * 4 + w, pz * 4 + w, 2))) * frozen;
      r = lerp(r, 0.9 - crack * 0.35, frozen); g = lerp(g, 0.94 - crack * 0.3, frozen); b = lerp(b, 0.98 - crack * 0.2, frozen);
      rough = lerp(rough, 0.4, frozen);
      er *= 1 - frozen; eg *= 1 - frozen; eb *= 1 - frozen;
      if (frozen > 0.5) { isWater = false; land = false; }
    }
    let cloud = 0;
    if (clouds > 0) {
      const c = fbm(n2, px * 2.2 + w * 1.5 + 30, py * 3.6 + w, pz * 2.2 + w * 1.5, 5);
      const t = 0.5 - clouds * 0.6;
      cloud = smooth(t, t + 0.3, c) * 0.9;
    }
    out.r = clamp01(r); out.g = clamp01(g); out.b = clamp01(b);
    out.height = height; out.rough = rough; out.cloud = cloud;
    out.er = er; out.eg = eg; out.eb = eb;
    // Height compared with sea level (frozen seas are solid ice you can walk on).
    out.elev = water > 0 ? (elev - sea) / Math.max(relief, 0.05) * 0.6 : elev / Math.max(relief, 0.05) * 0.6 * (1 - bands * 0.9);
    if (frozen > 0.5 && out.elev < 0.01) out.elev = 0.01;
    out.land = land; out.water = isWater;
    return out;
  };
}

// Rings: a strip of dusty bands with gaps, wrapped around the planet.
export function generateRingTexture(hex, seed) {
  const W = 512, H = 4;
  const n = createNoise3D(seed + 55);
  const rnd = mulberry32(seed + 3);
  const [br, bg, bb] = hexToRgb01(hex);
  const gaps = [0.3 + rnd() * 0.5, rnd(), rnd()];
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    let a = 0.55 + 0.6 * fbm(n, t * 10, 0.5, 0.5, 4);
    a *= 0.65 + 0.35 * Math.sin(t * 140 + n(t * 6, 2, 2) * 5);
    if (Math.abs(t - gaps[0]) < 0.022) a *= 0.06;
    if (Math.abs(t - gaps[1]) < 0.008) a *= 0.3;
    if (Math.abs(t - gaps[2]) < 0.005) a *= 0.4;
    a *= smooth(0, 0.08, t) * smooth(1, 0.88, t);
    const shade = 0.75 + 0.35 * n(t * 25, 7, 7);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      img.data[i] = clamp01(br * shade) * 255;
      img.data[i + 1] = clamp01(bg * shade) * 255;
      img.data[i + 2] = clamp01(bb * shade) * 255;
      img.data[i + 3] = clamp01(a * 0.9) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft round glow used for the sun's halo and for stars.
export function glowTexture(size = 256, falloff = [[0, 1], [0.12, 0.75], [0.3, 0.22], [0.6, 0.05], [1, 0]]) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [stop, alpha] of falloff) grd.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
