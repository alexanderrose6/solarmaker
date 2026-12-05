// The panels: the list of your star and planets on the left, and the editor on the right.
import { PLANET_TYPES, STAR_PRESETS, kelvinHex, randomName, randomSeed, starKind, typeInfo } from './state.js';

const $ = (sel) => document.querySelector(sel);

function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const c of [].concat(children)) if (c != null) e.append(c);
  return e;
}

function field(label, control, { output, hint } = {}) {
  const lbl = el('div', { className: 'lbl' }, [el('span', { textContent: label }), output ?? null]);
  return el('div', { className: 'field' }, [lbl, control, hint ? el('div', { className: 'hint', textContent: hint }) : null]);
}

// A slider plus a number box. The slider covers the usual range; the box takes ANY number
// (no upper limit), so you can type 500 moons or a planet 100 times bigger.
function slider({ min, max, step, value, onInput, toSlider = (v) => v, fromSlider = (v) => v, whole = false }) {
  const clean = (v) => (whole ? Math.round(v) : Math.round(v * 100) / 100);
  const box = el('input', { type: 'number', className: 'num', min, step: whole ? 1 : 'any', value: clean(value) });
  const input = el('input', { type: 'range', min: toSlider(min), max: toSlider(max), step, value: toSlider(value) });
  input.addEventListener('input', () => {
    const v = clean(fromSlider(parseFloat(input.value)));
    box.value = v;
    onInput(v);
  });
  box.addEventListener('input', () => {
    const v = parseFloat(box.value);
    if (!Number.isFinite(v)) return;
    const safe = clean(Math.max(min, v)); // only a bottom limit (no negative sizes)
    input.value = toSlider(Math.min(max, safe));
    onInput(safe);
  });
  return { input, out: box };
}

function nameRow(value, onChange) {
  const input = el('input', { type: 'text', value, maxLength: 30, spellcheck: false });
  input.addEventListener('input', () => onChange(input.value.trim() || 'Nameless'));
  const dice = el('button', { textContent: 'Random', title: 'Pick a random name' });
  dice.addEventListener('click', () => { input.value = randomName(); onChange(input.value); });
  return el('div', { className: 'name-row' }, [input, dice]);
}

export function setupUI(system, api) {
  let selected = null;

  const sysName = $('#systemName');
  sysName.value = system.name;
  sysName.addEventListener('input', () => { system.name = sysName.value; api.changed(); });
  sysName.addEventListener('keydown', (e) => { if (e.key === 'Enter') sysName.blur(); });

  $('#starItem').addEventListener('click', () => api.select({ kind: 'sun' }));
  $('#addPlanet').addEventListener('click', () => api.addPlanet(false));
  $('#surprisePlanet').addEventListener('click', () => api.addPlanet(true));
  $('#resetSystem').addEventListener('click', () => {
    if (confirm('Start over with a brand-new solar system? Your star and planets will be replaced.')) api.reset();
  });
  $('#editorClose').addEventListener('click', () => api.deselect());

  // Time controls
  const pauseBtn = $('#pauseBtn');
  pauseBtn.addEventListener('click', () => { pauseBtn.textContent = api.togglePause() ? 'Play' : 'Pause'; });
  const speed = $('#speed'), speedOut = $('#speedOut');
  speed.addEventListener('input', () => {
    const s = 0.1 * Math.pow(100, speed.value / 100); // 0.1× … 10×
    speedOut.textContent = (s < 1 ? s.toFixed(2) : s.toFixed(1)) + '×';
    api.setSpeed(s);
  });
  $('#wholeBtn').addEventListener('click', () => api.viewWhole());
  const namesBtn = $('#namesBtn');
  namesBtn.addEventListener('click', () => {
    const hidden = document.body.classList.toggle('hide-names');
    namesBtn.textContent = hidden ? 'Show names' : 'Hide names';
  });

  function renderList() {
    const star = $('#starItem');
    const hex = kelvinHex(system.sun.temp);
    star.replaceChildren(
      el('span', { className: 'dot star-dot', style: `background:${hex};color:${hex}` }),
      el('span', {}, [el('div', { className: 'name', textContent: system.sun.name }), el('div', { className: 'kind', textContent: starKind(system.sun.temp) })]),
    );
    star.classList.toggle('selected', selected?.kind === 'sun');

    $('#planetCount').textContent = system.planets.length || '';
    const list = $('#planetList');
    list.replaceChildren(...system.planets.map((p) => {
      const b = el('button', { className: 'item' }, [
        el('span', { className: 'dot', style: `background:${p.color}` }),
        el('span', {}, [el('div', { className: 'name', textContent: p.name }), el('div', { className: 'kind', textContent: typeInfo(p.type).label + (p.rings ? ' · rings' : '') + (p.moons ? ` · ${p.moons} moon${p.moons > 1 ? 's' : ''}` : '') })]),
      ]);
      b.classList.toggle('selected', selected?.kind === 'planet' && selected.id === p.id);
      b.addEventListener('click', () => api.select({ kind: 'planet', id: p.id }));
      return el('li', {}, b);
    }));
    if (!system.planets.length) list.append(el('li', { className: 'hint', textContent: 'No planets yet. Add one!' }));
  }

  function sunEditor() {
    const sun = system.sun;
    const changed = () => { api.sunChanged(); renderList(); };
    const kindOut = el('output', { textContent: starKind(sun.temp) });

    const presets = el('div', { className: 'chips' }, STAR_PRESETS.map((p) => {
      const b = el('button', {}, [el('span', { className: 'sw', style: `background:${kelvinHex(p.temp)}` }), p.label]);
      b.addEventListener('click', () => { sun.temp = p.temp; sun.size = p.size; changed(); showEditor(selected); });
      return b;
    }));

    // Temperature slider is "logarithmic" so red, yellow and blue all get a fair share of the bar.
    const toT = (v) => Math.round(2400 * Math.pow(30000 / 2400, v / 1000) / 100) * 100;
    const fromT = (t) => (1000 * Math.log(Math.max(t, 2400) / 2400)) / Math.log(30000 / 2400);
    const temp = slider({
      min: 1000, max: 30000, step: 1, value: sun.temp, whole: true,
      toSlider: fromT, fromSlider: toT,
      onInput: (v) => { sun.temp = v; kindOut.textContent = starKind(sun.temp); changed(); },
    });
    temp.input.min = 0; temp.input.max = 1000;
    temp.input.value = fromT(sun.temp);
    const size = slider({ min: 0.5, max: 30, step: 0.1, value: sun.size, onInput: (v) => { sun.size = v; changed(); } });

    return [
      el('h3', { textContent: 'Your star' }),
      el('p', { className: 'lead', textContent: 'Every solar system starts with a star. Planets get their light and warmth from it.' }),
      field('Name', nameRow(sun.name, (v) => { sun.name = v; changed(); })),
      field('Quick pick', presets),
      field('Temperature', el('div', {}, [el('div', { className: 'temp-bar' }), temp.input]), {
        output: el('span', {}, [kindOut, ' ', temp.out, '°']),
        hint: 'Cooler stars glow red. Hotter stars glow white and blue.',
      }),
      field('Size', size.input, { output: size.out, hint: 'Our Sun is a medium-sized star.' }),
    ];
  }

  function planetEditor(p) {
    const changed = () => { api.planetChanged(p); renderList(); };
    const info = typeInfo(p.type);

    const types = el('div', { className: 'chips' }, PLANET_TYPES.map((t) => {
      const b = el('button', { className: t.id === p.type ? 'on' : '', title: t.hint }, [el('span', { className: 'sw', style: `background:${t.color}` }), t.label]);
      b.addEventListener('click', () => {
        p.type = t.id; p.color = t.color; p.atmosphere = t.atmosphere; p.atmoColor = t.atmoColor;
        changed(); showEditor(selected);
      });
      return b;
    }));

    const color = el('input', { type: 'color', value: p.color });
    color.addEventListener('input', () => { p.color = color.value; changed(); });

    const size = slider({ min: 0.05, max: 12, step: 0.05, value: p.size, onInput: (v) => { p.size = v; changed(); } });
    const dist = slider({ min: 1, max: 400, step: 1, value: p.distance, onInput: (v) => { p.distance = v; changed(); } });
    const tilt = slider({ min: 0, max: 180, step: 1, value: p.tilt, whole: true, onInput: (v) => { p.tilt = v; changed(); } });
    const moons = slider({ min: 0, max: 30, step: 1, value: p.moons, whole: true, onInput: (v) => { p.moons = v; changed(); } });

    const ringBox = el('input', { type: 'checkbox', checked: p.rings });
    const ringColor = el('input', { type: 'color', value: p.ringColor });
    const airWord = (a) => (a <= 0 ? 'No air' : a < 0.35 ? 'Very thin' : a < 0.8 ? 'Thin' : a < 1.3 ? 'Like Earth' : a < 2.5 ? 'Thick' : 'Super thick');
    const airWordEl = el('span', { textContent: airWord(p.atmosphere) });
    const airColor = el('input', { type: 'color', value: p.atmoColor });
    const airColorField = field('Air color', airColor, { hint: 'The color of the sky when you explore, and the glow around the planet from space.' });
    airColorField.hidden = p.atmosphere <= 0;
    const air = slider({
      min: 0, max: 4, step: 0.05, value: p.atmosphere,
      onInput: (v) => { p.atmosphere = v; airWordEl.textContent = airWord(v); airColorField.hidden = v <= 0; changed(); },
    });
    airColor.addEventListener('input', () => { p.atmoColor = airColor.value; changed(); });
    const ringColorField = field('Ring color', ringColor);
    ringColorField.hidden = !p.rings;
    ringBox.addEventListener('change', () => { p.rings = ringBox.checked; ringColorField.hidden = !p.rings; changed(); });
    ringColor.addEventListener('input', () => { p.ringColor = ringColor.value; changed(); });

    const reshuffle = el('button', { textContent: 'New surface', title: 'Same kind of planet, different land shapes' });
    reshuffle.addEventListener('click', () => { p.seed = randomSeed(); changed(); });
    const fly = el('button', { textContent: 'Fly to it' });
    fly.addEventListener('click', () => api.focus({ kind: 'planet', id: p.id }));
    const del = el('button', { className: 'danger', textContent: 'Delete' });
    del.addEventListener('click', () => { if (confirm(`Delete ${p.name}? This can't be undone.`)) api.deletePlanet(p.id); });

    const explore = el('button', { className: 'primary explore', textContent: 'Explore planet' });
    explore.addEventListener('click', () => api.explore(p.id));

    return [
      el('h3', { textContent: p.name }),
      el('p', { className: 'lead', textContent: info.hint }),
      explore,
      field('Name', nameRow(p.name, (v) => { p.name = v; changed(); editorTitle().textContent = v; })),
      field('Surface', types),
      field(info.colorLabel, color),
      field('Size', size.input, { output: size.out }),
      field('Distance from star', dist.input, { output: dist.out, hint: 'Closer planets zoom around faster, just like in our real solar system.' }),
      field('Tilt', tilt.input, { output: tilt.out, hint: 'Earth leans over about 23°. That is why we have seasons!' }),
      field('Moons', moons.input, { output: moons.out }),
      field('Atmosphere (air)', air.input, {
        output: el('span', {}, [airWordEl, ' ', air.out]),
        hint: 'No air means a black sky, like on our Moon. Thick air makes a bright, hazy sky.',
      }),
      airColorField,
      el('div', { className: 'field' }, el('label', { className: 'toggle' }, [ringBox, 'Rings'])),
      ringColorField,
      el('div', { className: 'actions' }, [reshuffle, fly, del]),
    ];
  }

  const editorTitle = () => $('#editorBody h3');

  function showEditor(sel) {
    selected = sel;
    const body = $('#editorBody');
    if (!sel) { $('#editor').hidden = true; renderList(); return; }
    const p = sel.kind === 'planet' ? system.planets.find((x) => x.id === sel.id) : null;
    body.replaceChildren(...(sel.kind === 'sun' ? sunEditor() : planetEditor(p)));
    $('#editor').hidden = false;
    renderList();
  }

  function reload() {
    sysName.value = system.name;
    showEditor(null);
  }

  renderList();
  return { renderList, showEditor, reload };
}
