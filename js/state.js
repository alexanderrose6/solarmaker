// The game's data: one solar system, saved in the browser so it's still there next time.
import { THEMES, defaultTheme, themeTraits } from './themes.js';

const STORAGE_KEY = 'solarSystemMaker.v1';

export const PLANET_TYPES = [
  // atmosphere: 0 = no air (black sky), 1 = like Earth, bigger = thicker and hazier. atmoColor = color of the air.
  { id: 'rocky', label: 'Rocky', color: '#8f8175', colorLabel: 'Rock color', hint: 'Craggy rock, like Mercury or Mars', atmosphere: 0, atmoColor: '#8fb4e8' },
  { id: 'desert', label: 'Desert', color: '#c98d52', colorLabel: 'Sand color', hint: 'Dusty dunes and deep canyons', atmosphere: 0.6, atmoColor: '#e3a46c' },
  { id: 'earth', label: 'Earth-like', color: '#4d7a36', colorLabel: 'Land color', hint: 'Oceans, continents, clouds and ice caps', atmosphere: 1, atmoColor: '#5c9cf5' },
  { id: 'ocean', label: 'Ocean', color: '#1b6aa5', colorLabel: 'Water color', hint: 'Almost all water, with a few islands', atmosphere: 1, atmoColor: '#66a8f7' },
  { id: 'ice', label: 'Ice', color: '#a9c7dc', colorLabel: 'Ice color', hint: 'Frozen solid and full of cracks', atmosphere: 0, atmoColor: '#a8c8f0' },
  { id: 'lava', label: 'Lava', color: '#ff6a1a', colorLabel: 'Lava glow', hint: 'Glowing rivers of melted rock', atmosphere: 0.7, atmoColor: '#b04a26' },
  { id: 'gas', label: 'Gas giant', color: '#c9a57a', colorLabel: 'Cloud color', hint: 'Huge, stormy and striped, like Jupiter', atmosphere: 1, atmoColor: '#d8c09a' },
  { id: 'theme', label: 'Food, games & more', color: '#ff9f43', colorLabel: '', hint: 'Food, game styles, fun looks, your own brand, or type any word', atmosphere: 1, atmoColor: '#5c9cf5' },
  { id: 'custom', label: 'Mix your own', color: '#7d7f5a', colorLabel: 'Land color', hint: 'Your own recipe: add or remove water, mountains, ice, lava and more', atmosphere: 1, atmoColor: '#5c9cf5' },
];

// "Mix your own" ingredients, 0 to 1 each. Each normal type is also a recipe, so you can start from one
// and add or remove things.
export const INGREDIENTS = [
  { id: 'water', label: 'Water', hint: 'Oceans and lakes' },
  { id: 'mountains', label: 'Mountains', hint: 'Taller, rockier land with snowy peaks' },
  { id: 'plants', label: 'Plants', hint: 'Green lowlands, and trees when you explore' },
  { id: 'dunes', label: 'Sand dunes', hint: 'Wavy desert ripples' },
  { id: 'ice', label: 'Ice', hint: 'A little = ice caps at the poles. All the way = frozen planet' },
  { id: 'lava', label: 'Lava', hint: 'Glowing cracks and pools of melted rock' },
  { id: 'bands', label: 'Gas stripes', hint: 'Stripes and storms like a gas giant' },
  { id: 'clouds', label: 'Clouds', hint: 'White clouds drifting around it' },
];
const RECIPES = {
  rocky: { mountains: 0.6 },
  desert: { mountains: 0.3, dunes: 0.8 },
  earth: { water: 0.55, mountains: 0.5, plants: 1, ice: 0.25, clouds: 0.6 },
  ocean: { water: 0.9, mountains: 0.2, plants: 1, ice: 0.15, clouds: 0.6 },
  ice: { mountains: 0.3, ice: 1 },
  lava: { mountains: 0.5, lava: 0.7 },
  gas: { bands: 1, clouds: 0 },
};

// Turn a planet's current type into a "Mix your own" recipe (keeping its colors where they fit).
export function recipeFrom(p) {
  if (p.type === 'custom' && p.custom) return { color: p.color, custom: { ...p.custom } };
  const r = RECIPES[p.type] ?? {};
  const custom = { water: 0, mountains: 0, plants: 0, dunes: 0, ice: 0, lava: 0, bands: 0, clouds: 0, ...r, waterColor: '#1b5f8f', lavaColor: '#ff6a1a' };
  let color = p.color;
  if (p.type === 'ocean') { custom.waterColor = p.color; color = '#7a8a55'; }
  if (p.type === 'lava') { custom.lavaColor = p.color; color = '#3b3431'; }
  return { color, custom };
}

export const hasClouds = (p) => p.type === 'earth' || p.type === 'ocean' || (p.type === 'custom' && (p.custom?.clouds ?? 0) > 0);
export const hasSea = (p) => p.type === 'earth' || p.type === 'ocean' || (p.type === 'custom' && (p.custom?.water ?? 0) > 0) || (p.type === 'theme' && !!themeTraits(p.theme).sea);

// Extra settings the surface painter needs: the recipe or the theme.
export const surfaceExtra = (p) => (p.type === 'custom' ? p.custom : p.type === 'theme' ? p.theme : null);
export const isGassy = (p) => p.type === 'gas' || (p.type === 'custom' && (p.custom?.bands ?? 0) > 0.8) || (p.type === 'theme' && !!themeTraits(p.theme).gas);

export const typeInfo = (id) => PLANET_TYPES.find((t) => t.id === id) ?? PLANET_TYPES[0];

export const STAR_PRESETS = [
  { label: 'Red dwarf', temp: 3000, size: 3.5 },
  { label: 'Orange star', temp: 4400, size: 5 },
  { label: 'Yellow star', temp: 5800, size: 6 },
  { label: 'White star', temp: 8500, size: 7.5 },
  { label: 'Blue giant', temp: 22000, size: 12 },
];

export function starKind(temp) {
  if (temp < 3700) return 'Red dwarf';
  if (temp < 5200) return 'Orange star';
  if (temp < 6600) return 'Yellow star';
  if (temp < 10000) return 'White star';
  return 'Blue giant';
}

// Star color from its temperature (Kelvin). Returns sRGB 0..255.
export function kelvinToRgb(kelvin) {
  const t = kelvin / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return [c(r), c(g), c(b)];
}

export function kelvinHex(kelvin) {
  return '#' + kelvinToRgb(kelvin).map((v) => v.toString(16).padStart(2, '0')).join('');
}

const START = ['Zor', 'Ka', 'Vel', 'Tri', 'Ae', 'Lun', 'Xy', 'Or', 'Bri', 'Nep', 'Tal', 'Ix', 'Qua', 'Ma', 'Ro', 'Sel', 'Dra', 'Vo', 'Ky', 'Gal', 'Thal', 'Ul', 'Pyr', 'Cor'];
const END = ['ra', 'nis', 'ton', 'lia', 'phus', 'dor', 'xa', 'mir', 'tune', 'rion', 'os', 'ia', 'eth', 'gar', 'lon', 'vex', 'ris', 'zon'];
const EXTRA = ['', '', '', '', ' Prime', ' II', ' IV', ' Major', ' Minor', ' b'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function randomName() {
  return pick(START) + pick(END) + pick(EXTRA);
}

export const randomSeed = () => Math.floor(Math.random() * 1e9);
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Fill in settings that older saved planets don't have yet.
export function withDefaults(p) {
  const t = typeInfo(p.type);
  if (typeof p.atmosphere !== 'number') p.atmosphere = t.atmosphere;
  if (typeof p.atmoColor !== 'string') p.atmoColor = t.atmoColor;
  if (p.type === 'theme' && !p.theme) {
    const labels = Object.values(THEMES).map((t) => t.label);
    p.theme = defaultTheme(labels[Math.floor(Math.random() * labels.length)]);
  }
  if (p.type === 'custom' && !p.custom) {
    // A surprise recipe: a random pinch of everything.
    const c = recipeFrom({ ...p, type: 'rocky' }).custom;
    for (const ing of INGREDIENTS) c[ing.id] = Math.random() < 0.5 ? Math.round(Math.random() * 100) / 100 : 0;
    c.bands = Math.random() < 0.2 ? c.bands : 0;
    c.ice = Math.min(c.ice, 0.6);
    p.custom = c;
  }
  return p;
}

export function newPlanet(system, surprise = false) {
  const furthest = system.planets.reduce((m, p) => Math.max(m, p.distance), 10);
  const type = surprise ? pick(PLANET_TYPES) : PLANET_TYPES[0];
  const isGas = type.id === 'gas';
  return withDefaults({
    id: newId(),
    name: randomName(),
    type: type.id,
    color: type.color,
    size: isGas ? 2.4 + Math.random() * 1.4 : 0.7 + Math.random() * 0.9,
    distance: Math.min(180, furthest + 14),
    tilt: surprise ? Math.round(Math.random() * 30) : 10,
    rings: surprise ? Math.random() < (isGas ? 0.6 : 0.15) : false,
    ringColor: '#cdb79a',
    moons: surprise ? Math.floor(Math.random() * (isGas ? 5 : 3)) : 0,
    seed: randomSeed(),
    angle: Math.random() * Math.PI * 2,
  });
}

export function starterSystem() {
  const p = (name, type, size, distance, extra = {}) => withDefaults({
    id: newId(), name, type, color: typeInfo(type).color, size, distance,
    tilt: 12, rings: false, ringColor: '#cdb79a', moons: 0,
    seed: randomSeed(), angle: Math.random() * Math.PI * 2, ...extra,
  });
  return {
    name: "Theo's Solar System",
    sun: { name: "Theo's Star", temp: 5800, size: 6 },
    planets: [
      p('Ember', 'lava', 0.8, 16),
      p('Aqua', 'earth', 1.3, 28, { moons: 1, tilt: 23 }),
      p('Rusta', 'desert', 1.0, 40, { moons: 2 }),
      p('Big Zed', 'gas', 3.4, 62, { rings: true, moons: 3, tilt: 18 }),
      p('Frost', 'ice', 1.1, 86, { moons: 1, tilt: 30 }),
    ],
  };
}

// A brand-new system with just a star.
export function emptySystem() {
  return { name: 'My New Solar System', sun: { name: 'My Star', temp: 5800, size: 6 }, planets: [] };
}

// Check a system read from a file before using it.
export function isValidSystem(s) {
  return !!(s && typeof s === 'object' && s.sun && typeof s.sun.temp === 'number' && Array.isArray(s.planets));
}

export function loadSystem() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.sun && Array.isArray(saved.planets)) {
      saved.planets.forEach(withDefaults);
      return saved;
    }
  } catch {
    // Broken or missing save: start fresh.
  }
  return starterSystem();
}

let saveTimer;
export function saveSoon(system) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(system));
    } catch {
      // Storage full or blocked (private mode): the game still works, it just won't remember.
    }
  }, 400);
}
