// The game's data: one solar system, saved in the browser so it's still there next time.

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
];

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
