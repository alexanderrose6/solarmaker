// Treasures: valuable natural things (precious metals and gems) that grow on a planet.
// You choose which ones a planet has; when you explore, walk into them to collect them.
import * as THREE from 'three';
import { glowTexture, mulberry32 } from './textures.js';

// value = coins each one is worth (rarer = more valuable, roughly like in real life).
export const TREASURES = [
  { id: 'gold', label: 'Gold', color: '#ffc93c', shape: 'nugget', value: 10, fact: 'Gold never rusts, so gold coins thousands of years old still shine.' },
  { id: 'silver', label: 'Silver', color: '#d7dde6', shape: 'nugget', value: 4, fact: 'Silver carries electricity better than any other metal.' },
  { id: 'copper', label: 'Copper', color: '#d9784a', shape: 'nugget', value: 2, fact: 'Copper turns green in the rain. That is why the Statue of Liberty is green!' },
  { id: 'diamond', label: 'Diamonds', one: 'Diamond', color: '#eaf7ff', shape: 'gem', value: 25, fact: 'Diamonds are carbon squeezed super hard deep underground. Nothing natural is harder.' },
  { id: 'emerald', label: 'Emeralds', one: 'Emerald', color: '#22d07a', shape: 'gem', value: 15, fact: 'Emeralds get their green from tiny bits of a metal called chromium.' },
  { id: 'ruby', label: 'Rubies', one: 'Ruby', color: '#e3164f', shape: 'gem', value: 15, fact: 'Rubies and sapphires are the same stone (corundum) in different colors!' },
  { id: 'sapphire', label: 'Sapphires', one: 'Sapphire', color: '#2f5bff', shape: 'gem', value: 15, fact: 'Sapphires come in almost every color, not just blue.' },
  { id: 'amethyst', label: 'Amethyst', color: '#9d5cff', shape: 'gem', value: 6, fact: 'Amethyst is quartz that turned purple from a little iron and natural radiation.' },
  { id: 'glow', label: 'Glow crystals', one: 'Glow crystal', color: '#5ff7ff', shape: 'gem', value: 8, glow: true, fact: 'Some real rocks glow under ultraviolet light. These ones glow all the time!' },
];
export const treasureInfo = (id) => TREASURES.find((t) => t.id === id);

// How much the things in a bag are worth.
export const bagValue = (bag = {}) => Object.entries(bag).reduce((sum, [id, n]) => sum + (treasureInfo(id)?.value ?? 0) * n, 0);

let sparkleTex = null;
const sparkle = () => (sparkleTex ??= glowTexture(64, [[0, 1], [0.15, 0.7], [0.4, 0.12], [1, 0]]));

// One treasure model: a lumpy metal nugget or a cluster of crystals, plus a twinkle so you can spot it.
export function treasureModel(t, seed) {
  const rnd = mulberry32(seed);
  const color = new THREE.Color(t.color);
  const group = new THREE.Group();
  if (t.shape === 'nugget') {
    const geo = new THREE.IcosahedronGeometry(0.32, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = 0.75 + rnd() * 0.45;
      pos.setXYZ(i, pos.getX(i) * k * 1.25, pos.getY(i) * k * 0.8, pos.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.28, emissive: color, emissiveIntensity: 0.18, flatShading: true });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.12;
    group.add(m);
  } else {
    const mat = new THREE.MeshStandardMaterial({
      color, metalness: 0.1, roughness: 0.08, flatShading: true, transparent: true, opacity: 0.92,
      emissive: color, emissiveIntensity: t.glow ? 1.6 : 0.35,
    });
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const h = 0.45 + rnd() * 0.6;
      const geo = new THREE.CylinderGeometry(0, 0.11 + rnd() * 0.06, h, 6);
      geo.translate(0, h / 2, 0);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.set((rnd() - 0.5) * 1.1, rnd() * 6.28, (rnd() - 0.5) * 1.1);
      m.position.set((rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
      group.add(m);
    }
  }
  const tw = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sparkle(), color: color.clone().lerp(new THREE.Color(1, 1, 1), 0.5),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  tw.position.y = 0.55;
  group.add(tw);
  group.userData.twinkle = tw;
  return group;
}
export const isSharedTreasurePart = (thing) => thing === sparkleTex;
