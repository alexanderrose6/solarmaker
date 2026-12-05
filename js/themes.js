// Theme planets: food, game styles, fun looks, your own brand, or any word you type.
// Each theme paints the planet's color with math (so the ground you walk on matches),
// and some also paint words, logos or a face on top.
// Rule: no real companies' logos, characters or a specific game's look. Generic styles only,
// and any other word is simply written on the planet.
import { createNoise3D, fbm, hexToRgb01 } from './textures.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = (v) => v - Math.floor(v);

// traits: hills = how bumpy the ground is (share of planet radius), sea = has water you can swim in,
// props = what's scattered around when you explore, glow = parts that shine in the dark.
export const THEMES = {
  candy: { label: 'Candy', group: 'Food', words: ['candy', 'sweet', 'lollipop', 'gum', 'sugar', 'gummy', 'jelly'], hills: 0.03, props: 'gumballs' },
  pizza: { label: 'Pizza', group: 'Food', words: ['pizza', 'pepperoni'], hills: 0.02 },
  donut: { label: 'Donut', group: 'Food', words: ['donut', 'doughnut', 'sprinkle', 'frosting'], hills: 0.025, props: 'gumballs' },
  chocolate: { label: 'Chocolate', group: 'Food', words: ['chocolate', 'cocoa', 'brownie', 'fudge'], hills: 0.04 },
  icecream: { label: 'Ice cream', group: 'Food', words: ['ice cream', 'icecream', 'gelato', 'sundae', 'popsicle', 'frozen yogurt'], hills: 0.04 },
  cheese: { label: 'Cheese', group: 'Food', words: ['cheese', 'cheddar', 'mozzarella', 'swiss'], hills: 0.035 },
  cookie: { label: 'Cookie', group: 'Food', words: ['cookie', 'biscuit', 'cracker'], hills: 0.025 },
  watermelon: { label: 'Watermelon', group: 'Food', words: ['watermelon', 'melon', 'fruit'], hills: 0.015 },
  blocky: { label: 'Blocky world', group: 'Games', words: ['block', 'craft', 'cube', 'voxel', 'brick', 'mine'], hills: 0.07, sea: true, terrace: true, props: 'blocks' },
  retro: { label: 'Retro pixels', group: 'Games', words: ['pixel', 'retro', '8-bit', '8bit', 'video game', 'videogame', 'game'], hills: 0.04, sea: true, terrace: true },
  checker: { label: 'Board game', group: 'Games', words: ['chess', 'checker', 'board game', 'boardgame'], hills: 0.004 },
  neon: { label: 'Neon arcade', group: 'Games', words: ['neon', 'arcade', 'cyber', 'laser', 'synth', 'glow'], hills: 0.02, glow: true },
  rainbow: { label: 'Rainbow', group: 'Fun', words: ['rainbow', 'unicorn', 'colorful', 'colourful'], hills: 0.03 },
  disco: { label: 'Disco', group: 'Fun', words: ['disco', 'party', 'dance', 'mirror'], hills: 0.004 },
  smiley: { label: 'Smiley', group: 'Fun', words: ['smile', 'smiley', 'emoji', 'happy', 'meme', 'lol', 'funny'], hills: 0.02 },
  galaxy: { label: 'Galaxy', group: 'Fun', words: ['galaxy', 'cosmic', 'nebula', 'stars', 'universe'], hills: 0.02, glow: true },
  poop: { label: 'Poop', group: 'Gross', words: ['poop', 'poo', 'dung', 'manure', 'turd', 'dookie', 'doo doo', 'toilet'], hills: 0.05,
    air: { amount: 1.2, color: '#8a7a3a' }, fact: 'Squish! Fun fact: real poop is about three-quarters water.' },
  farts: { label: 'Farts', group: 'Gross', words: ['fart', 'toot', 'stink', 'smell', 'gassy', 'burp'], hills: 0.006, gas: true,
    air: { amount: 2, color: '#9bb83a' }, fact: "A gas giant made of farts! You're floating on stinky clouds. Real farts smell because of a tiny bit of sulfur gas." },
};
const BRAND = { label: 'My brand', hills: 0.015 };
const WORD = { label: 'Word planet', hills: 0.015 };

export const LOGOS = ['star', 'heart', 'bolt', 'circle', 'diamond'];

export function defaultTheme(text = 'Pizza') {
  return { text, mode: 'auto', name: 'My Brand', c1: '#ff3b30', c2: '#ffd60a', logo: 'star', colorsSet: false };
}

// Which theme does this text mean? Anything we don't know becomes a "word planet".
export function resolveTheme(t) {
  if (!t) return 'word';
  if (t.mode === 'brand') return 'brand';
  const s = (t.text || '').toLowerCase().trim();
  // An exact theme name wins (so "Board game" isn't mistaken for a video game).
  for (const [id, th] of Object.entries(THEMES)) if (s === th.label.toLowerCase()) return id;
  for (const [id, th] of Object.entries(THEMES)) if (th.words.some((w) => s.includes(w))) return id;
  return 'word';
}

export function themeTraits(t) {
  const id = resolveTheme(t);
  return THEMES[id] ?? (id === 'brand' ? BRAND : WORD);
}

export function themeLabel(t) {
  const id = resolveTheme(t);
  if (id === 'brand') return `Brand: ${t.name || 'My Brand'}`;
  if (id === 'word') return `"${(t.text || '').trim() || '?'}"`;
  return THEMES[id].label;
}

// Colors picked from a word, so the same word always gets the same colors.
export function wordColors(text) {
  let h = 0;
  for (const ch of (text || '').toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const hsl = (hh, s, l) => {
    const k = (n) => (n + hh / 30) % 12;
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n) => Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  return [hsl(hue, 70, 45), hsl((hue + 50) % 360, 85, 65)];
}

function brandColors(t) {
  if (resolveTheme(t) === 'word' && !t.colorsSet) return wordColors(t.text).map(hexToRgb01);
  return [hexToRgb01(t.c1 || '#ff3b30'), hexToRgb01(t.c2 || '#ffd60a')];
}

const SPRINKLES = [[1, 0.3, 0.45], [0.3, 0.7, 1], [1, 0.88, 0.25], [0.45, 0.95, 0.45], [1, 1, 1], [0.7, 0.4, 1]];

function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
}

export function makeThemeSampler(hex, seed, theme) {
  const id = resolveTheme(theme);
  const n = createNoise3D(seed);
  const n2 = createNoise3D(seed + 1013);
  const [c1, c2] = brandColors(theme ?? {});

  return function sample(px, py, pz, out) {
    const lon = Math.atan2(pz, px);
    const lat = Math.asin(Math.max(-1, Math.min(1, py)));
    const w = fbm(n, px * 1.3 + 3.1, py * 1.3 - 1.7, pz * 1.3 + 0.4, 3);
    const h = fbm(n, px * 1.6 + w * 0.8, py * 1.6 + w * 0.8, pz * 1.6 + w * 0.8, 5);
    let r = 0.5, g = 0.5, b = 0.5, rough = 0.6, elev = h * 0.5, er = 0, eg = 0, eb = 0, water = false;
    const mix = (col, t) => { r = lerp(r, col[0], t); g = lerp(g, col[1], t); b = lerp(b, col[2], t); };
    const set = (col, k = 1) => { r = col[0] * k; g = col[1] * k; b = col[2] * k; };
    const sprinkle = (freq, thr) => {
      const v = n2(px * freq, py * freq, pz * freq);
      if (v < thr) return false;
      set(SPRINKLES[Math.floor(frac((n(px * freq * 0.5 + 50, py * freq * 0.5, pz * freq * 0.5) + 1) * 3.7) * SPRINKLES.length)]);
      elev += 0.03;
      return true;
    };

    switch (id) {
      case 'candy': {
        const t = Math.sin(lon * 6 + py * 8 + w * 3) * 0.5 + 0.5;
        set(t < 0.5 ? [1, 0.55, 0.75] : [0.55, 0.95, 0.8]);
        mix([1, 0.97, 0.97], smooth(0.38, 0.45, t) * smooth(0.62, 0.55, t));
        sprinkle(60, 0.72);
        rough = 0.3;
        break;
      }
      case 'pizza': {
        set([0.99, 0.8, 0.32], 0.85 + 0.25 * fbm(n2, px * 8, py * 8, pz * 8, 3));
        mix([0.78, 0.48, 0.15], smooth(0.45, 0.65, n(px * 6 + 10, py * 6, pz * 6)) * 0.6);
        if (h < -0.18) set([0.78, 0.16, 0.08], 0.9 + 0.2 * fbm(n2, px * 10, py * 10, pz * 10, 2));
        const pep = n2(px * 5 + 30, py * 5, pz * 5);
        if (pep > 0.42) { set([0.62, 0.11, 0.07], 1 - smooth(0.42, 0.47, pep) * 0.2 + 0.1 * n(px * 30, py * 30, pz * 30)); elev += 0.05; }
        rough = 0.5;
        break;
      }
      case 'donut': {
        set([1, 0.6, 0.76], 0.95 + 0.08 * fbm(n2, px * 6, py * 6, pz * 6, 2));
        if (h < -0.2) { set([0.86, 0.6, 0.32], 0.85 + 0.2 * fbm(n2, px * 10, py * 10, pz * 10, 2)); elev -= 0.05; }
        else sprinkle(50, 0.68);
        rough = 0.35;
        break;
      }
      case 'chocolate': {
        set([0.36, 0.2, 0.1], 0.8 + 0.3 * fbm(n2, px * 5, py * 5, pz * 5, 3));
        const river = smooth(0.9, 0.98, 1 - Math.abs(n2(px * 3 + w * 2, py * 3 + w * 2, pz * 3 + w * 2)));
        mix([0.18, 0.09, 0.04], river);
        mix([0.95, 0.9, 0.8], smooth(0.62, 0.72, n(px * 4 + w * 3, py * 4 + w * 3, pz * 4 + w * 3)) * 0.85);
        rough = 0.32 - river * 0.15;
        elev = h * 0.8 - river * 0.1;
        break;
      }
      case 'icecream': {
        const t = py * 2.5 + w * 0.8 + fbm(n2, px * 3, py * 3, pz * 3, 3) * 0.3;
        const flavors = [[1, 0.62, 0.7], [1, 0.95, 0.82], [0.6, 0.95, 0.78], [0.45, 0.27, 0.16]];
        set(flavors[((Math.floor(t) % 4) + 4) % 4], 0.92 + 0.08 * n2(px * 12, py * 12, pz * 12));
        if (n2(px * 40, py * 40, pz * 40) > 0.8) set([0.2, 0.1, 0.05]);
        elev = h * 0.4 + 0.15 * Math.sin(frac(t) * Math.PI);
        rough = 0.6;
        break;
      }
      case 'cheese': {
        set([1, 0.82, 0.3], 0.9 + 0.15 * fbm(n2, px * 6, py * 6, pz * 6, 2));
        const hole = smooth(0.48, 0.56, n2(px * 4 + 5, py * 4, pz * 4)) + smooth(0.6, 0.66, n(px * 10, py * 10, pz * 10));
        mix([0.82, 0.58, 0.14], clamp01(hole));
        elev -= clamp01(hole) * 0.3;
        rough = 0.6;
        break;
      }
      case 'cookie': {
        set([0.82, 0.6, 0.35], 0.85 + 0.3 * fbm(n2, px * 10, py * 10, pz * 10, 2));
        const crack = smooth(0.94, 0.99, 1 - Math.abs(n(px * 4 + w, py * 4 + w, pz * 4 + w)));
        mix([0.5, 0.33, 0.18], crack);
        if (n2(px * 7 + 3, py * 7, pz * 7) > 0.6) { set([0.25, 0.13, 0.07]); elev += 0.06; }
        rough = 0.85;
        break;
      }
      case 'watermelon': {
        const s = Math.sin(lon * 10 + fbm(n, px * 2, py * 2, pz * 2, 3) * 4 + py * 2) * 0.5 + 0.5;
        set(s > 0.5 ? [0.1, 0.35, 0.12] : [0.45, 0.75, 0.35], 0.9 + 0.15 * n2(px * 15, py * 15, pz * 15));
        rough = 0.4;
        break;
      }
      case 'blocky': {
        const B = 28;
        const bx = Math.floor(px * B), by = Math.floor(py * B), bz = Math.floor(pz * B);
        let cx = bx + 0.5, cy = by + 0.5, cz = bz + 0.5;
        const l = Math.hypot(cx, cy, cz); cx /= l; cy /= l; cz /= l;
        const e = Math.round(fbm(n, cx * 1.3, cy * 1.3, cz * 1.3, 5) * 10) / 10;
        if (e < 0) { set([0.18, 0.38, 0.85]); water = true; }
        else if (e < 0.1) set([0.86, 0.8, 0.55]);
        else if (e < 0.3) set([0.33, 0.65, 0.2]);
        else if (e < 0.45) set([0.52, 0.5, 0.48]);
        else set([0.95, 0.97, 1]);
        const shade = 0.9 + 0.1 * n2(bx * 7.3, by * 7.3, bz * 7.3);
        r *= shade; g *= shade; b *= shade;
        // dark lines between blocks
        const ax = Math.abs(px), ay = Math.abs(py), az = Math.abs(pz);
        const fr = [frac(px * B), frac(py * B), frac(pz * B)];
        const skip = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
        let edge = 1;
        for (let i = 0; i < 3; i++) if (i !== skip) edge = Math.min(edge, fr[i], 1 - fr[i]);
        if (edge < 0.06) { r *= 0.72; g *= 0.72; b *= 0.72; }
        elev = e * 0.9;
        rough = water ? 0.3 : 0.9;
        break;
      }
      case 'retro': {
        const lq = (Math.floor(((lon + Math.PI) / (2 * Math.PI)) * 96) + 0.5) / 96 * 2 * Math.PI - Math.PI;
        const aq = (Math.floor(((lat + Math.PI / 2) / Math.PI) * 48) + 0.5) / 48 * Math.PI - Math.PI / 2;
        const qx = Math.cos(aq) * Math.cos(lq), qy = Math.sin(aq), qz = Math.cos(aq) * Math.sin(lq);
        const e = fbm(n, qx * 1.5, qy * 1.5, qz * 1.5, 4);
        if (e < 0) { set(e < -0.15 ? [0.1, 0.15, 0.7] : [0.15, 0.35, 0.95]); water = true; }
        else if (e < 0.08) set([0.95, 0.85, 0.4]);
        else if (e < 0.25) set([0.2, 0.8, 0.2]);
        else if (e < 0.38) set([0.6, 0.38, 0.18]);
        else set([1, 1, 1]);
        elev = Math.round(e * 6) / 6 * 0.6;
        rough = 0.8;
        break;
      }
      case 'checker': {
        const cell = (Math.floor(((lon + Math.PI) / (2 * Math.PI)) * 16) + Math.floor(((lat + Math.PI / 2) / Math.PI) * 8)) & 1;
        set(cell ? [0.92, 0.9, 0.85] : [0.12, 0.12, 0.14]);
        elev = h * 0.15;
        rough = 0.25;
        break;
      }
      case 'neon': {
        set([0.03, 0.02, 0.08]);
        const gx = frac(((lon + Math.PI) / (2 * Math.PI)) * 36), gy = frac(((lat + Math.PI / 2) / Math.PI) * 18);
        const line = Math.max(smooth(0.07, 0, Math.min(gx, 1 - gx)), smooth(0.07, 0, Math.min(gy, 1 - gy)));
        const t = py * 0.5 + 0.5;
        const col = [lerp(0, 1, t), lerp(1, 0.15, t), lerp(1, 0.9, t)];
        er = col[0] * line; eg = col[1] * line; eb = col[2] * line;
        mix(col, line * 0.6);
        rough = 0.3;
        break;
      }
      case 'rainbow': {
        set(hsvToRgb(frac(py * 0.5 + 0.5 + w * 0.15 + fbm(n2, px * 2, py * 2, pz * 2, 2) * 0.1), 0.75, 0.95));
        rough = 0.5;
        break;
      }
      case 'disco': {
        const tx = Math.floor(((lon + Math.PI) / (2 * Math.PI)) * 64), ty = Math.floor(((lat + Math.PI / 2) / Math.PI) * 32);
        const v = n2(tx * 1.7, ty * 1.7, 3.3);
        set(hsvToRgb(frac(v * 3), 0.6, 0.75 + 0.25 * frac(v * 7)));
        const gx = frac(((lon + Math.PI) / (2 * Math.PI)) * 64), gy = frac(((lat + Math.PI / 2) / Math.PI) * 32);
        if (Math.min(gx, 1 - gx, gy, 1 - gy) < 0.08) set([0.15, 0.15, 0.18]);
        elev = 0;
        rough = 0.08;
        break;
      }
      case 'smiley': {
        set([1, 0.85, 0.15], 0.92 + 0.1 * fbm(n2, px * 4, py * 4, pz * 4, 2));
        rough = 0.5;
        elev = h * 0.3;
        break;
      }
      case 'poop': {
        // Lumpy brown swirls, with darker cracks, shiny wet bits... and the odd bit of corn.
        const coil = Math.sin(lat * 22 + w * 5 + px * 0.8) * 0.5 + 0.5; // no longitude here: it would leave a seam
        set([0.4, 0.24, 0.1], 0.75 + 0.35 * fbm(n2, px * 6, py * 6, pz * 6, 3));
        mix([0.26, 0.14, 0.05], smooth(0.35, 0.05, coil) * 0.8);
        mix([0.55, 0.36, 0.17], smooth(0.75, 0.95, coil) * 0.5);
        const crack = smooth(0.93, 0.99, 1 - Math.abs(n(px * 5 + w, py * 5 + w, pz * 5 + w)));
        mix([0.16, 0.08, 0.03], crack);
        const wet = smooth(0.5, 0.7, n2(px * 3 + 7, py * 3, pz * 3));
        if (n2(px * 70 + 11, py * 70, pz * 70) > 0.9) { set([0.95, 0.8, 0.3]); elev += 0.02; }
        elev = h * 0.5 + coil * 0.12 - crack * 0.05;
        rough = 0.75 - wet * 0.55;
        break;
      }
      case 'farts': {
        // Stinky stripes and swirling storms, like Jupiter but green.
        const t = py * 7 + fbm(n, px * 2 + w, py * 1.2, pz * 2 + w, 4) * 1.6;
        const bands = [[0.6, 0.68, 0.22], [0.76, 0.7, 0.32], [0.44, 0.5, 0.2], [0.56, 0.44, 0.22], [0.7, 0.78, 0.35]];
        const i = ((Math.floor(t) % 5) + 5) % 5;
        set(bands[i]);
        mix(bands[(i + 1) % 5], smooth(0.6, 1, frac(t)) * 0.6);
        const storm = smooth(0.5, 0.75, n2(px * 2.5 + 3, py * 2.5, pz * 2.5));
        const swirl = Math.sin(storm * 14 + w * 6) * 0.5 + 0.5;
        mix(swirl > 0.5 ? [0.86, 0.9, 0.45] : [0.4, 0.45, 0.15], storm * 0.7);
        elev = 0;
        rough = 0.95;
        break;
      }
      case 'galaxy': {
        set([0.04, 0.02, 0.1]);
        const neb = clamp01(fbm(n2, px * 2 + w, py * 2 + w, pz * 2 + w, 5) + 0.15);
        mix([0.5, 0.2, 0.8], neb * 0.7);
        mix([0.2, 0.5, 1], clamp01(fbm(n, px * 3 + 9, py * 3, pz * 3, 4)) * 0.6);
        const star = smooth(0.78, 0.86, n2(px * 80, py * 80, pz * 80));
        er = eg = eb = star;
        mix([1, 1, 1], star);
        rough = 0.6;
        break;
      }
      default: {
        // brand or word: stripes in the two colors
        const s = Math.sin(py * 12 + w * 2) * 0.5 + 0.5;
        set(s > 0.5 ? c1 : c2, 0.9 + 0.1 * fbm(n2, px * 8, py * 8, pz * 8, 2));
        elev = h * 0.3;
        rough = 0.4;
      }
    }

    out.r = clamp01(r); out.g = clamp01(g); out.b = clamp01(b);
    out.height = clamp01(0.5 + elev); out.rough = rough; out.cloud = 0;
    out.er = er; out.eg = eg; out.eb = eb;
    out.elev = elev;
    out.land = false; out.water = water;
    return out;
  };
}

function drawLogo(ctx, shape, x, y, s, sx) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, 1); // stretch sideways to cancel the map's squish away from the equator
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(0, 0, s, 0, Math.PI * 2);
  else if (shape === 'diamond') { ctx.moveTo(0, -s); ctx.lineTo(s * 0.75, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.75, 0); }
  else if (shape === 'heart') {
    ctx.moveTo(0, s * 0.9);
    ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.6, -s * 1.1, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
  } else if (shape === 'bolt') {
    const p = [[0.2, -1], [-0.55, 0.15], [-0.05, 0.15], [-0.25, 1], [0.55, -0.2], [0.05, -0.2]];
    p.forEach(([a, b], i) => (i ? ctx.lineTo(a * s, b * s) : ctx.moveTo(a * s, b * s)));
  } else {
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? s * 0.45 : s;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// Paint words, logos or a face on top of the planet's color map.
export function decorateTheme(ctx, W, H, theme) {
  const id = resolveTheme(theme);
  if (id === 'smiley') {
    ctx.fillStyle = '#3b2306';
    for (const x of [0.44, 0.56]) { ctx.beginPath(); ctx.ellipse(W * x, H * 0.4, W * 0.018, H * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = H * 0.03;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3b2306';
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.47, W * 0.07, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    return;
  }
  if (id !== 'brand' && id !== 'word') return;
  const c2 = `rgb(${brandColors(theme)[1].map((v) => Math.round(v * 255)).join(',')})`;
  const text = ((id === 'brand' ? theme.name : theme.text) || '').trim().toUpperCase().slice(0, 24);
  // Logos in two rows (north and south).
  ctx.fillStyle = c2;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  const logo = LOGOS.includes(theme.logo) ? theme.logo : 'star';
  for (const row of [0.25, 0.75]) {
    const stretch = 1 / Math.cos(Math.abs(0.5 - row) * Math.PI);
    for (let i = 0; i < 8; i++) drawLogo(ctx, logo, ((i + 0.5) / 8) * W, row * H, H * 0.05, stretch);
  }
  if (!text) return;
  // The name, twice around the middle so you can read it from either side.
  let size = H * 0.13;
  ctx.font = `900 ${size}px system-ui, -apple-system, sans-serif`;
  const maxW = W * 0.42;
  const tw = ctx.measureText(text).width;
  if (tw > maxW) { size *= maxW / tw; ctx.font = `900 ${size}px system-ui, -apple-system, sans-serif`; }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.12;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.fillStyle = '#ffffff';
  for (const x of [0.25, 0.75]) {
    ctx.strokeText(text, W * x, H * 0.5);
    ctx.fillText(text, W * x, H * 0.5);
  }
}

export const themeGroups = () => {
  const groups = {};
  for (const [id, th] of Object.entries(THEMES)) (groups[th.group] ??= []).push({ id, label: th.label, text: th.label });
  return groups;
};

