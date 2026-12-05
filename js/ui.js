// The panels: the list of your star and planets on the left, and the editor on the right.
import { MOVES, newLife, thumbnail } from './life.js';
import { openStudio } from './studio.js';
import { TREASURES } from './treasures.js';
import { LOGOS, defaultTheme, resolveTheme, themeGroups, themeLabel, themeTraits, wordColors } from './themes.js';
import { INGREDIENTS, PLANET_TYPES, STAR_PRESETS, isValidSystem, kelvinHex, randomName, randomSeed, recipeFrom, starKind, typeInfo } from './state.js';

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

// The game's own question box (some browser windows silently block pop-up questions).
export function ask(title, text, buttons) {
  return new Promise((resolve) => {
    const box = $('#dialog');
    $('#dialogTitle').textContent = title;
    $('#dialogText').textContent = text;
    const row = $('#dialogButtons');
    row.replaceChildren(...buttons.map((b) => {
      const btn = el('button', { textContent: b.label, className: b.className ?? '' });
      btn.addEventListener('click', () => { box.hidden = true; resolve(b.value); });
      return btn;
    }));
    box.hidden = false;
    row.firstChild?.focus();
  });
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
  $('#resetSystem').addEventListener('click', async () => {
    const kind = await ask(
      'Start over?',
      'Your star and all your planets will be replaced. (Want to keep them? Press Cancel, then "Save to file" first.)',
      [
        { label: 'Just a star', value: 'empty', className: 'primary' },
        { label: 'Example planets', value: 'example' },
        { label: 'Cancel', value: null },
      ],
    );
    if (kind) api.reset(kind);
  });

  // Save to a file / open a file, so a solar system can be kept forever or moved to another computer.
  $('#saveFile').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(system, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: (system.name || 'solar-system').replace(/[^\w '-]+/g, '') + '.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const fileInput = $('#openFileInput');
  $('#openFile').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!isValidSystem(data)) throw new Error('not a solar system');
      const ok = await ask('Open this solar system?', `"${data.name}" will replace the one on screen.`, [
        { label: 'Open it', value: true, className: 'primary' }, { label: 'Cancel', value: false },
      ]);
      if (ok) api.load(data);
    } catch {
      ask("That file didn't work", 'Pick a file that was made with "Save to file".', [{ label: 'OK', value: null, className: 'primary' }]);
    }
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
        el('span', { className: 'dot', style: api.planetThumb?.(p.id) ? `background: center / cover url(${api.planetThumb(p.id)})` : `background:${p.color}` }),
        el('span', {}, [el('div', { className: 'name', textContent: p.name }), el('div', { className: 'kind', textContent: (p.type === 'theme' ? themeLabel(p.theme) : typeInfo(p.type).label) + (p.rings ? ' · rings' : '') + (p.moons ? ` · ${p.moons} moon${p.moons > 1 ? 's' : ''}` : '') })]),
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
        if (t.id === 'custom') {
          // Start the recipe from whatever the planet is now, so you can add or remove things from it.
          const { color, custom } = recipeFrom(p);
          p.type = 'custom'; p.color = color; p.custom = custom;
        } else if (t.id === 'theme') {
          p.type = 'theme'; p.color = t.color; p.theme ??= defaultTheme('Pizza');
        } else {
          p.type = t.id; p.color = t.color; p.atmosphere = t.atmosphere; p.atmoColor = t.atmoColor;
        }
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
    del.addEventListener('click', async () => {
      const yes = await ask(`Delete ${p.name}?`, "This can't be undone.", [
        { label: 'Delete', value: true, className: 'danger' }, { label: 'Cancel', value: false, className: 'primary' },
      ]);
      if (yes) api.deletePlanet(p.id);
    });

    // "Mix your own": a dial for every ingredient, plus colors for water and lava.
    let recipe = null;
    if (p.type === 'custom') {
      p.custom ??= recipeFrom({ ...p, type: 'rocky' }).custom;
      const c = p.custom;
      const waterColor = el('input', { type: 'color', value: c.waterColor });
      const lavaColor = el('input', { type: 'color', value: c.lavaColor });
      const waterField = field('Water color', waterColor);
      const lavaField = field('Lava color', lavaColor);
      const refresh = () => { waterField.hidden = !(c.water > 0); lavaField.hidden = !(c.lava > 0); };
      waterColor.addEventListener('input', () => { c.waterColor = waterColor.value; changed(); });
      lavaColor.addEventListener('input', () => { c.lavaColor = lavaColor.value; changed(); });
      const dials = INGREDIENTS.map((ing) => {
        const s = slider({
          min: 0, max: 100, step: 1, whole: true, value: Math.round((c[ing.id] ?? 0) * 100),
          onInput: (v) => { c[ing.id] = Math.min(v, 100) / 100; refresh(); changed(); },
        });
        return field(ing.label, s.input, { output: el('span', {}, [s.out, '%']), hint: ing.hint });
      });
      refresh();
      recipe = el('div', { className: 'recipe' }, [
        el('div', { className: 'recipe-title', textContent: 'Your recipe' }),
        ...dials, waterField, lavaField,
      ]);
    }

    // "Food, games & more": type anything, or tap a quick pick.
    let themeBox = null;
    if (p.type === 'theme') {
      p.theme ??= defaultTheme('Pizza');
      const t = p.theme;
      const result = el('span', { className: 'theme-result' });
      const text = el('input', { type: 'text', value: t.mode === 'brand' ? '' : t.text, maxLength: 40, spellcheck: false, placeholder: 'Type anything…' });

      const c1 = el('input', { type: 'color', value: t.c1 });
      const c2 = el('input', { type: 'color', value: t.c2 });
      const brandName = el('input', { type: 'text', value: t.name, maxLength: 24, spellcheck: false });
      const logos = el('div', { className: 'chips' });
      const brandFields = el('div', {}, [
        field('Name on the planet', brandName),
        field('Color 1', c1),
        field('Color 2', c2),
        field('Logo', logos),
      ]);
      const quick = el('div', {});
      const refresh = () => {
        const id = resolveTheme(t);
        result.textContent = '→ ' + themeLabel(t);
        brandFields.hidden = !(id === 'brand' || id === 'word');
        brandName.closest('.field').hidden = id === 'word'; // word planets write the word itself
        if (id === 'word' && !t.colorsSet) [c1.value, c2.value] = wordColors(t.text);
        logos.replaceChildren(...LOGOS.map((l) => {
          const b = el('button', { className: l === t.logo ? 'on' : '', textContent: l[0].toUpperCase() + l.slice(1) });
          b.addEventListener('click', () => { t.logo = l; changed(); refresh(); });
          return b;
        }));
        for (const b of quick.querySelectorAll('button[data-text]')) {
          b.classList.toggle('on', t.mode !== 'brand' && t.text === b.dataset.text);
        }
        quick.querySelector('button[data-brand]')?.classList.toggle('on', t.mode === 'brand');
      };
      // Some themes come with their own air (farts are stinky green!). Use it when you switch to them.
      const themeAir = (before) => {
        const air = themeTraits(t).air;
        if (!air || resolveTheme(t) === before) return false;
        p.atmosphere = air.amount; p.atmoColor = air.color;
        return true;
      };
      text.addEventListener('input', () => { const was = resolveTheme(t); t.text = text.value; t.mode = 'auto'; themeAir(was); changed(); refresh(); });
      brandName.addEventListener('input', () => { t.name = brandName.value.trim() || 'My Brand'; changed(); refresh(); });
      c1.addEventListener('input', () => { t.c1 = c1.value; t.colorsSet = true; changed(); });
      c2.addEventListener('input', () => { t.c2 = c2.value; t.colorsSet = true; changed(); });

      for (const [group, items] of Object.entries(themeGroups())) {
        const row = el('div', { className: 'chips' }, items.map((it) => {
          const b = el('button', { textContent: it.label });
          b.dataset.text = it.text;
          b.addEventListener('click', () => {
            const was = resolveTheme(t);
            t.text = it.text; t.mode = 'auto'; text.value = it.text;
            const newAir = themeAir(was);
            changed();
            if (newAir) showEditor(selected); else refresh(); // redraw so the air sliders show the new air
          });
          return b;
        }));
        quick.append(field(group, row));
      }
      const brandBtn = el('button', { textContent: 'My own brand' });
      brandBtn.dataset.brand = '1';
      brandBtn.addEventListener('click', () => { t.mode = 'brand'; text.value = ''; changed(); refresh(); });
      quick.append(field('Brand', el('div', { className: 'chips' }, [brandBtn])));
      refresh();

      themeBox = el('div', { className: 'recipe' }, [
        el('div', { className: 'recipe-title', textContent: 'What is your planet made of?' }),
        field('Type anything', text, { output: result, hint: 'Try pizza, candy, blocks, neon, rainbow, galaxy, emoji… Any other word gets written all over your planet!' }),
        quick,
        brandFields,
      ]);
    }
    // ----- Life: things you draw that live on the planet -----
    p.life ??= [];
    const lifeList = el('div', { className: 'life-list' });
    const renderLife = () => lifeList.replaceChildren(...p.life.map((life, i) => {
      const moveWord = MOVES.find((m) => m.id === life.move)?.label.toLowerCase() ?? '';
      const open = el('button', { className: 'life-item', title: 'Change it' }, [
        thumbnail(life.drawing, 72),
        el('span', {}, [el('div', { className: 'name', textContent: life.name }), el('div', { className: 'kind', textContent: `${life.count} · ${moveWord} · ${life.size} m tall` })]),
      ]);
      open.addEventListener('click', async () => {
        const changedLife = await openStudio(life);
        if (changedLife) { p.life[i] = changedLife; changed(); renderLife(); }
      });
      const remove = el('button', { className: 'danger', textContent: '✕', title: `Remove ${life.name}` });
      remove.addEventListener('click', async () => {
        const yes = await ask(`Remove ${life.name}?`, 'Your drawing will be gone.', [
          { label: 'Remove', value: true, className: 'danger' }, { label: 'Keep it', value: false, className: 'primary' },
        ]);
        if (yes) { p.life.splice(p.life.indexOf(life), 1); changed(); renderLife(); }
      });
      return el('div', { className: 'name-row' }, [open, remove]);
    }));
    renderLife();
    const draw = el('button', { className: 'primary', textContent: '+ Draw a living thing' });
    draw.addEventListener('click', async () => {
      const life = await openStudio(newLife());
      if (life) { p.life.push(life); changed(); renderLife(); }
    });
    const lifeBox = el('div', { className: 'recipe' }, [
      el('div', { className: 'recipe-title', textContent: 'Life' }),
      lifeList,
      el('div', { className: 'field' }, [draw, el('div', { className: 'hint', textContent: 'Draw animals, aliens or plants. They turn 3D and live here when you explore.' })]),
    ]);

    // ----- Treasures: precious metals and gems to find -----
    p.treasures ??= {};
    const treasureRows = el('div', {});
    const treasureChips = el('div', { className: 'chips' });
    const renderTreasures = () => {
      treasureChips.replaceChildren(...TREASURES.map((t) => {
        const b = el('button', { className: p.treasures[t.id] > 0 ? 'on' : '', title: t.fact }, [el('span', { className: 'sw', style: `background:${t.color}` }), t.label]);
        b.addEventListener('click', () => {
          if (p.treasures[t.id] > 0) delete p.treasures[t.id]; else p.treasures[t.id] = 20;
          changed(); renderTreasures();
        });
        return b;
      }));
      treasureRows.replaceChildren(...TREASURES.filter((t) => p.treasures[t.id] > 0).map((t) => {
        const s = slider({ min: 1, max: 100, step: 1, whole: true, value: p.treasures[t.id], onInput: (v) => { p.treasures[t.id] = v; changed(); } });
        return field(`How much ${t.label.toLowerCase()}`, s.input, { output: s.out });
      }));
    };
    renderTreasures();
    const treasureBox = el('div', { className: 'recipe' }, [
      el('div', { className: 'recipe-title', textContent: 'Treasures' }),
      field('What grows here', treasureChips, { hint: 'Explore the planet and walk into them to collect them!' }),
      treasureRows,
    ]);

    const colorField = field(info.colorLabel, color);
    colorField.hidden = p.type === 'theme';

    const explore = el('button', { className: 'primary explore', textContent: 'Explore planet' });
    explore.addEventListener('click', () => api.explore(p.id));

    return [
      el('h3', { textContent: p.name }),
      el('p', { className: 'lead', textContent: info.hint }),
      explore,
      field('Name', nameRow(p.name, (v) => { p.name = v; changed(); editorTitle().textContent = v; })),
      field('Surface', types),
      recipe,
      themeBox,
      colorField,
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
      lifeBox,
      treasureBox,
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
