// Life: turn a flat drawing into a puffy 3D creature.
// How the "make it better" magic works:
//   1. Anything you drew a line around gets filled in (so an outline becomes a solid body).
//   2. The edges are smoothed.
//   3. The body is "inflated" like a balloon: thick in the middle, thin at the edges.
//   4. It gets a soft skin texture, your lines painted on top, and (if you want) googly eyes.
import * as THREE from 'three';

export const DRAW_SIZE = 256; // drawings are stored in a 256 x 256 space
const G = 97; // grid used to build the 3D shape
const MARGIN = 3;
const SCALE = (G - MARGIN * 2) / DRAW_SIZE;

export const MOVES = [
  { id: 'walk', label: 'Walks' },
  { id: 'hop', label: 'Hops' },
  { id: 'fly', label: 'Flies' },
  { id: 'swim', label: 'Swims' },
  { id: 'still', label: 'Stays still', hint: 'Good for plants and trees' },
];

const newId = () => 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export function newLife() {
  return { id: newId(), name: 'Blob', drawing: { strokes: [], body: null }, eyes: 'auto', eyeSpots: [], move: 'walk', size: 1.2, count: 5 };
}

// Eyes: 'auto' (the game picks the spot), 'place' (you tap where each eye goes), or 'none'.
// Older creatures saved eyes as true/false.
export const eyeMode = (life) => (life.eyes === false || life.eyes === 'none' ? 'none' : life.eyes === 'place' ? 'place' : 'auto');
export const EYE_SIZES = [{ label: 'Small', r: 7 }, { label: 'Medium', r: 11 }, { label: 'Big', r: 17 }, { label: 'Huge', r: 26 }];

// Placed eyes on the flat drawing, so you can see where they'll go. spots = [[x, y, radius], ...]
export function drawEyes(ctx, spots, scale) {
  for (const [x, y, r] of spots) {
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1d1d1f';
    ctx.lineWidth = Math.max(1, r * scale * 0.14);
    ctx.beginPath(); ctx.arc(x * scale, y * scale, r * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0a0a0a';
    ctx.beginPath(); ctx.arc(x * scale, (y + r * 0.12) * scale, r * scale * 0.5, 0, Math.PI * 2); ctx.fill();
  }
}

// Draw the strokes (smooth curves) onto a 2D canvas. map turns drawing space into canvas pixels.
export function drawStrokes(ctx, strokes, scale, offset = 0) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    const p = s.p;
    ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
    ctx.strokeStyle = s.e ? '#000' : s.c;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = s.w * scale;
    const X = (i) => offset + p[i] * scale, Y = (i) => offset + p[i + 1] * scale;
    if (p.length <= 2) {
      ctx.beginPath(); ctx.arc(X(0), Y(0), (s.w * scale) / 2, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    // Curves through the midpoints between points: smooths out shaky hands.
    for (let i = 2; i < p.length - 2; i += 2) {
      ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2);
    }
    ctx.lineTo(X(p.length - 2), Y(p.length - 2));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

// The body color: your choice, or the color you drew the most with (skipping black and white outlines).
export function bodyColor(drawing) {
  if (drawing.body) return drawing.body;
  const used = {};
  for (const s of drawing.strokes) {
    if (s.e) continue;
    const l = lum(s.c);
    if (l < 0.18 || l > 0.93) continue;
    let len = 0;
    for (let i = 2; i < s.p.length; i += 2) len += Math.hypot(s.p[i] - s.p[i - 2], s.p[i + 1] - s.p[i - 1]);
    used[s.c] = (used[s.c] ?? 0) + len * s.w + 1;
  }
  const best = Object.entries(used).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : '#7fbf6a';
}

export const hasInk = (drawing) => drawing.strokes.some((s) => !s.e);

// A small picture of the drawing, for lists.
export function thumbnail(drawing, px = 48) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  drawStrokes(c.getContext('2d'), drawing.strokes, px / DRAW_SIZE);
  return c;
}

// ----- Step 1-2: which grid points are inside the creature -----
function insideMask(drawing) {
  const c = document.createElement('canvas');
  c.width = c.height = G;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  drawStrokes(ctx, drawing.strokes, SCALE, MARGIN);
  const px = ctx.getImageData(0, 0, G, G).data;
  const ink = new Uint8Array(G * G);
  for (let i = 0; i < G * G; i++) ink[i] = px[i * 4 + 3] > 90 ? 1 : 0;

  // Flood the outside from the border; everything the flood can't reach is inside.
  const outside = new Uint8Array(G * G);
  const stack = [0];
  outside[0] = 1;
  while (stack.length) {
    const k = stack.pop();
    const x = k % G, y = (k / G) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
      const n = ny * G + nx;
      if (!outside[n] && !ink[n]) { outside[n] = 1; stack.push(n); }
    }
  }
  // Smooth the edge: blur, then keep what's more than half inside.
  let m = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) m[i] = outside[i] ? 0 : 1;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(G * G);
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += m[(y + dy) * G + x + dx];
      out[y * G + x] = s / 9;
    }
    m = out;
  }
  const inside = new Uint8Array(G * G);
  for (let i = 0; i < G * G; i++) inside[i] = m[i] > 0.5 ? 1 : 0;
  return { inside, soft: m };
}

// ----- Step 3: inflate -----
function heights(inside) {
  // Distance from the edge for every inside point.
  const d = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) d[i] = inside[i] ? 1e9 : 0;
  const pass = (y0, y1, ys, x0, x1, xs, nb) => {
    for (let y = y0; y !== y1; y += ys) for (let x = x0; x !== x1; x += xs) {
      const k = y * G + x;
      if (!inside[k]) continue;
      for (const [dx, dy, w] of nb) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
        d[k] = Math.min(d[k], d[ny * G + nx] + w);
      }
    }
  };
  pass(0, G, 1, 0, G, 1, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]);
  pass(G - 1, -1, -1, G - 1, -1, -1, [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);

  let dmax = 1;
  for (let i = 0; i < G * G; i++) if (inside[i]) dmax = Math.max(dmax, d[i]);
  // Round like a balloon in the middle, but thin parts (legs, tails) stay thin.
  let h = new Float32Array(G * G);
  const edge = new Uint8Array(G * G);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const k = y * G + x;
    if (!inside[k]) continue;
    if (!inside[k - 1] || !inside[k + 1] || !inside[k - G] || !inside[k + G]) { edge[k] = 1; continue; }
    const dd = d[k] - 0.5;
    h[k] = Math.min(Math.sqrt(Math.max(0, 2 * dmax * dd - dd * dd)), dd * 1.5) * 0.8;
  }
  for (let p = 0; p < 3; p++) {
    const out = new Float32Array(h);
    for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
      const k = y * G + x;
      if (!inside[k] || edge[k]) continue;
      out[k] = (h[k] * 4 + h[k - 1] + h[k + 1] + h[k - G] + h[k + G]) / 8;
    }
    h = out;
  }
  return { h, edge };
}

// ----- Step 4: skin -----
function skinTexture(drawing) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const body = new THREE.Color(bodyColor(drawing));
  ctx.fillStyle = '#' + body.getHexString();
  ctx.fillRect(0, 0, S, S);
  // Soft speckles, so it looks like skin instead of plastic.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1600; i++) {
    const t = rnd();
    ctx.fillStyle = t < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.arc(rnd() * S, rnd() * S, 1 + rnd() * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lighter on top, a bit darker underneath.
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, 'rgba(255,255,255,0.14)');
  g.addColorStop(0.6, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  // Your lines on top (on their own layer so the eraser only erases lines).
  const layer = document.createElement('canvas');
  layer.width = layer.height = S;
  drawStrokes(layer.getContext('2d'), drawing.strokes, (SCALE * S) / G, (MARGIN * S) / G);
  ctx.drawImage(layer, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Build the 3D body. Returns null for an empty drawing.
// The creature stands on y = 0, is 1 unit tall, and faces +z.
export function buildCreature(drawing, spots = null) {
  if (!hasInk(drawing)) return null;
  const { inside, soft } = insideMask(drawing);
  const { h, edge } = heights(inside);

  const pos = [], uv = [], index = [];
  const front = new Int32Array(G * G).fill(-1), back = new Int32Array(G * G).fill(-1);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const k = y * G + x;
    if (!inside[k]) continue;
    let gx = x, gy = y;
    if (edge[k]) {
      // Slide edge points out to where the smooth outline really is (no jagged stair-steps).
      const dx = (soft[k + 1] - soft[k - 1]) / 2, dy = (soft[k + G] - soft[k - G]) / 2;
      const g2 = dx * dx + dy * dy;
      if (g2 > 1e-4) {
        const t = Math.max(-1, Math.min(1, (soft[k] - 0.5) / g2));
        gx -= dx * t; gy -= dy * t;
      }
    }
    const px = (gx + 0.5) / G, py = 1 - (gy + 0.5) / G;
    front[k] = pos.length / 3;
    pos.push(px, py, h[k] / G);
    uv.push(px, py);
    if (edge[k]) back[k] = front[k];
    else { back[k] = pos.length / 3; pos.push(px, py, -h[k] / G); uv.push(px, py); }
  }
  for (let y = 0; y < G - 1; y++) for (let x = 0; x < G - 1; x++) {
    const a = y * G + x, b = a + 1, c = a + G, d = c + 1;
    const tri = (p, q, r) => { index.push(front[p], front[q], front[r]); index.push(back[p], back[r], back[q]); };
    const n = (front[a] >= 0) + (front[b] >= 0) + (front[c] >= 0) + (front[d] >= 0);
    if (n === 4) { tri(a, c, b); tri(b, c, d); continue; } // front faces +z, back faces -z
    if (n !== 3) continue;
    // Corners of the outline: one triangle, so the edge has no notches.
    if (front[a] < 0) tri(b, c, d);
    else if (front[b] < 0) tri(a, c, d);
    else if (front[c] < 0) tri(a, d, b);
    else tri(a, c, b);
  }
  if (!index.length) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const height = Math.max(1e-3, bb.max.y - bb.min.y);
  const cx = (bb.min.x + bb.max.x) / 2;
  geo.translate(-cx, -bb.min.y, 0);
  geo.scale(1 / height, 1 / height, 1 / height);
  geo.computeVertexNormals();
  geo.computeBoundingBox();

  // ----- Googly eyes: on the upper part, centered on the widest bit up there -----
  let top = G, bottom = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) if (inside[y * G + x]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const span = bottom - top + 1;
  let best = null;
  for (let y = top; y <= top + span * 0.45; y++) {
    let run = 0, start = 0;
    for (let x = 0; x <= G; x++) {
      if (x < G && inside[y * G + x]) { if (!run) start = x; run++; continue; }
      if (run) {
        const score = run * (1 - 0.6 * ((y - top) / (span * 0.45)));
        if (!best || score > best.score) best = { score, y, run, mid: start + (run - 1) / 2 };
        run = 0;
      }
    }
  }
  const eyes = [];
  if (spots) {
    // Eyes exactly where you put them.
    for (const [x, y, r] of spots) {
      const gx = MARGIN + x * SCALE - 0.5, gy = MARGIN + y * SCALE - 0.5; // grid position of that spot
      const k = Math.round(gy) * G + Math.round(gx);
      const rr = (r * SCALE) / G / height;
      const z = (inside[k] ? h[k] : 0) / G / height;
      eyes.push({ x: ((gx + 0.5) / G - cx) / height, y: (1 - (gy + 0.5) / G - bb.min.y) / height, z: z + rr * 0.15, r: rr });
    }
  } else if (best) {
    const toLocal = (gx, gy) => [((gx + 0.5) / G - cx) / height, (1 - (gy + 0.5) / G - bb.min.y) / height];
    const r = Math.max(1.6, Math.min(best.run * 0.13, span * 0.12)) / G / height;
    const zAt = (gx) => h[best.y * G + Math.round(gx)] / G / height;
    const spots = best.run < 7 ? [best.mid] : [best.mid - best.run * 0.19, best.mid + best.run * 0.19];
    for (const gx of spots) {
      const [ex, ey] = toLocal(gx, best.y + 1);
      eyes.push({ x: ex, y: ey, z: zAt(gx) + r * 0.15, r: spots.length === 1 ? r * 1.3 : r });
    }
  }
  return { geometry: geo, texture: skinTexture(drawing), eyes, width: (bb.max.x - bb.min.x) / height };
}

const eyeGeo = new THREE.SphereGeometry(1, 20, 14);
const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
const black = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.15 });

// A ready-to-place creature model (1 unit tall). Build once per kind, then clone.
export function creatureModel(life) {
  const mode = eyeMode(life);
  const parts = buildCreature(life.drawing, mode === 'place' ? life.eyeSpots ?? [] : null);
  if (!parts) return null;
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: parts.texture, roughness: 0.62, metalness: 0 });
  group.add(new THREE.Mesh(parts.geometry, mat));
  if (mode !== 'none') {
    for (const e of parts.eyes) {
      const eye = new THREE.Mesh(eyeGeo, white);
      eye.position.set(e.x, e.y, e.z);
      eye.scale.setScalar(e.r);
      const pupil = new THREE.Mesh(eyeGeo, black);
      pupil.position.set(0, -0.12, 0.62);
      pupil.scale.setScalar(0.5);
      eye.add(pupil);
      group.add(eye);
    }
  }
  group.userData.width = parts.width;
  return group;
}

// Shared eye pieces are reused by every creature; don't let cleanup code throw them away.
export const isSharedLifePart = (thing) => thing === eyeGeo || thing === white || thing === black;
