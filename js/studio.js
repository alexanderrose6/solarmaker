// The drawing studio: draw a living thing, and watch it turn into a 3D creature as you draw.
import * as THREE from 'three';
import { ask } from './ui.js';
import { DRAW_SIZE, EYE_SIZES, MOVES, bodyColor, creatureModel, drawEyes, drawStrokes, eyeMode, hasInk, isSharedLifePart } from './life.js';

const PALETTE = ['#1d1d1f', '#ffffff', '#e8453c', '#ff8a2a', '#ffd23f', '#7bc950', '#2e9e5b', '#3fb6e8', '#3d5ce0', '#9b5de5', '#f278b6', '#8b5a2b'];
const SIZES = [{ label: 'Thin', w: 4 }, { label: 'Medium', w: 9 }, { label: 'Thick', w: 18 }, { label: 'Huge', w: 34 }];
const NAMES = ['Blob', 'Zib', 'Mook', 'Fizzle', 'Glorp', 'Snorkel', 'Wiggles', 'Pip', 'Nubbin', 'Squonk', 'Bloop', 'Tango', 'Zorp', 'Fluff'];

function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const c of [].concat(children)) if (c != null) e.append(c);
  return e;
}
const chip = (label, on, onClick) => {
  const b = el('button', { textContent: label, className: on ? 'on' : '' });
  b.addEventListener('click', onClick);
  return b;
};

// Opens the studio. Resolves with the finished creature, or null if you cancel.
export function openStudio(start) {
  const life = structuredClone(start);
  const d = life.drawing;
  let color = d.strokes.findLast?.((s) => !s.e)?.c ?? '#7bc950';
  let width = 9;
  let erasing = false;
  let placing = false; // tapping puts eyes instead of drawing
  let eyeR = 11;
  life.eyes = eyeMode(life);
  life.eyeSpots ??= [];

  return new Promise((resolve) => {
    // ----- Drawing canvas -----
    const PX = 768; // sharp on retina
    const canvas = el('canvas', { width: PX, height: PX, className: 'studio-canvas' });
    const ctx = canvas.getContext('2d');
    const redraw = () => {
      ctx.clearRect(0, 0, PX, PX);
      drawStrokes(ctx, d.strokes, PX / DRAW_SIZE);
      if (life.eyes === 'place') drawEyes(ctx, life.eyeSpots, PX / DRAW_SIZE);
      empty.hidden = hasInk(d);
      canvas.classList.toggle('placing', placing);
    };
    const empty = el('div', { className: 'studio-empty', textContent: 'Draw here! Draw around a shape and it fills in.' });

    const placeHint = el('div', { className: 'studio-place-hint', textContent: 'Tap the drawing to put an eye there. Tap an eye to take it away. Pick a color to go back to drawing.', hidden: true });
    let current = null;
    const toDraw = (e) => {
      const r = canvas.getBoundingClientRect();
      return [Math.round(((e.clientX - r.left) / r.width) * DRAW_SIZE), Math.round(((e.clientY - r.top) / r.height) * DRAW_SIZE)];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (placing) {
        // Tap an eye to take it away, or tap anywhere else to add one.
        const [x, y] = toDraw(e);
        const hit = life.eyeSpots.findIndex(([ex, ey, er]) => Math.hypot(x - ex, y - ey) <= er + 3);
        if (hit >= 0) life.eyeSpots.splice(hit, 1); else life.eyeSpots.push([x, y, eyeR]);
        redraw(); rebuild();
        return;
      }
      canvas.setPointerCapture?.(e.pointerId);
      current = { c: color, w: width, p: toDraw(e) };
      if (erasing) current.e = 1;
      d.strokes.push(current);
      redraw();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!current) return;
      const [x, y] = toDraw(e);
      const p = current.p;
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 2) return; // skip tiny wiggles
      p.push(x, y);
      redraw();
    });
    const finish = () => { if (current) { current = null; rebuild(); } };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
    canvas.addEventListener('lostpointercapture', finish);

    // ----- Tools -----
    const swatches = el('div', { className: 'studio-swatches' });
    const custom = el('input', { type: 'color', value: color, title: 'Any color' });
    // Built once: rebuilding this row while the color picker is open would close the picker.
    const swatchButtons = PALETTE.map((c) => {
      const b = el('button', { className: 'swatch', title: c, style: `background:${c}` });
      b.addEventListener('click', () => { color = c; custom.value = c; erasing = false; placing = false; renderTools(); });
      return b;
    });
    swatches.append(...swatchButtons, custom);
    const renderSwatches = () => swatchButtons.forEach((b, i) => b.classList.toggle('on', !erasing && !placing && PALETTE[i] === color));
    custom.addEventListener('input', () => { color = custom.value; erasing = false; placing = false; renderTools(); });
    const sizes = el('div', { className: 'chips' });
    const tools = el('div', { className: 'chips' });
    const renderTools = () => {
      renderSwatches();
      sizes.replaceChildren(...(placing
        ? EYE_SIZES.map((s) => chip(`${s.label} eye`, s.r === eyeR, () => { eyeR = s.r; renderTools(); }))
        : SIZES.map((s) => chip(s.label, s.w === width, () => { width = s.w; renderTools(); }))));
      tools.replaceChildren(
        chip('Eyes', placing, () => { placing = !placing; erasing = false; if (placing) setEyes('place'); renderTools(); redraw(); }),
        chip('Eraser', erasing, () => { erasing = !erasing; placing = false; renderTools(); redraw(); }),
        chip('Undo', false, () => { if (placing) life.eyeSpots.pop(); else d.strokes.pop(); redraw(); rebuild(); }),
        chip('Clear', false, () => { d.strokes.length = 0; life.eyeSpots.length = 0; redraw(); rebuild(); }),
      );
      placeHint.hidden = !placing;
      renderEyeChoice();
    };

    // ----- 3D preview (the "made better" version) -----
    const view = el('canvas', { className: 'studio-preview' });
    const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x3a2f25, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(2, 3, 4);
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
    cam.position.set(0, 0.75, 3.1);
    cam.lookAt(0, 0.48, 0);
    let model = null;
    const turntable = new THREE.Group();
    scene.add(turntable);
    const disposeModel = () => {
      if (!model) return;
      turntable.remove(model);
      model.traverse((o) => {
        if (o.geometry && !isSharedLifePart(o.geometry)) o.geometry.dispose();
        if (o.material && !isSharedLifePart(o.material)) { o.material.map?.dispose(); o.material.dispose(); }
      });
      model = null;
    };
    let rebuildTimer;
    const rebuild = () => {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        disposeModel();
        model = creatureModel(life);
        if (model) turntable.add(model);
        if (!d.body) bodyPick.value = bodyColor(d); // only when on Auto, so it never fights the open picker
      }, 60);
    };
    let raf, t0 = performance.now();
    const spin = () => {
      raf = requestAnimationFrame(spin);
      const w = view.clientWidth, h = view.clientHeight;
      if (w && (view.width !== Math.round(w * renderer.getPixelRatio()) || view.height !== Math.round(h * renderer.getPixelRatio()))) {
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      }
      const t = (performance.now() - t0) / 1000;
      turntable.rotation.y = Math.sin(t * 0.7) * 0.9; // swing side to side so you see it's 3D
      if (model) {
        const bounce = life.move === 'still' ? 0 : Math.abs(Math.sin(t * 3)) * 0.04;
        model.position.y = life.move === 'fly' ? 0.12 + Math.sin(t * 2) * 0.05 : bounce;
      }
      renderer.render(scene, cam);
    };

    // ----- Settings -----
    const name = el('input', { type: 'text', value: life.name, maxLength: 24, spellcheck: false });
    name.addEventListener('input', () => { life.name = name.value.trim() || 'Nameless'; });
    const dice = el('button', { textContent: 'Random' });
    dice.addEventListener('click', () => { name.value = life.name = NAMES[Math.floor(Math.random() * NAMES.length)]; });

    const bodyPick = el('input', { type: 'color', value: bodyColor(d) });
    const autoBody = el('button', { textContent: 'Auto', title: 'Use the color you drew with the most' });
    bodyPick.addEventListener('input', () => { d.body = bodyPick.value; rebuild(); });
    autoBody.addEventListener('click', () => { d.body = null; rebuild(); });
    bodyPick.addEventListener('click', () => { if (!d.body) d.body = bodyPick.value; });

    const eyeChoice = el('div', { className: 'chips' });
    function setEyes(mode) { life.eyes = mode; if (mode !== 'place') placing = false; rebuild(); }
    function renderEyeChoice() {
      eyeChoice.replaceChildren(
        chip('Automatic', life.eyes === 'auto', () => { setEyes('auto'); renderTools(); redraw(); }),
        chip('I put them', life.eyes === 'place', () => { setEyes('place'); placing = true; renderTools(); redraw(); }),
        chip('No eyes', life.eyes === 'none', () => { setEyes('none'); renderTools(); redraw(); }),
      );
    }

    const moves = el('div', { className: 'chips' });
    const renderMoves = () => moves.replaceChildren(...MOVES.map((m) => {
      const b = chip(m.label, life.move === m.id, () => { life.move = m.id; renderMoves(); });
      if (m.hint) b.title = m.hint;
      return b;
    }));
    renderMoves();

    const num = (value, min, onChange, whole) => {
      const box = el('input', { type: 'number', className: 'num', min, step: whole ? 1 : 'any', value });
      box.addEventListener('input', () => {
        const v = parseFloat(box.value);
        if (Number.isFinite(v)) onChange(Math.max(min, whole ? Math.round(v) : v));
      });
      return box;
    };
    const sizeBox = num(life.size, 0.05, (v) => { life.size = v; }, false);
    const countBox = num(life.count, 1, (v) => { life.count = v; }, true);

    // ----- Put it together -----
    const cancel = el('button', { textContent: 'Cancel' });
    const save = el('button', { className: 'primary', textContent: 'Put it on the planet' });
    const warn = el('span', { className: 'studio-warn' });
    const close = (result) => {
      cancelAnimationFrame(raf);
      clearTimeout(rebuildTimer);
      disposeModel();
      renderer.dispose();
      renderer.forceContextLoss();
      overlay.remove();
      removeEventListener('keydown', onKey, true);
      resolve(result);
    };
    const before = JSON.stringify(life); // after old saves were tidied up above
    cancel.addEventListener('click', async () => {
      if (JSON.stringify(life) !== before) {
        const yes = await ask('Throw away your changes?', 'Your drawing will not be saved.', [
          { label: 'Keep drawing', value: false, className: 'primary' }, { label: 'Throw away', value: true, className: 'danger' },
        ]);
        if (!yes) return;
      }
      close(null);
    });
    save.addEventListener('click', () => {
      if (!hasInk(d)) { warn.textContent = 'Draw something first!'; return; }
      close(life);
    });
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); d.strokes.pop(); redraw(); rebuild(); }
      if (!document.getElementById('dialog')?.hidden) return; // let the question box work
      e.stopPropagation(); // don't pause time or move anything while drawing
    };
    addEventListener('keydown', onKey, true);

    const lbl = (text, control) => el('div', { className: 'field' }, [el('div', { className: 'lbl' }, el('span', { textContent: text })), control]);
    const overlay = el('div', { id: 'studio' }, el('div', { className: 'panel studio-box' }, [
      el('div', { className: 'studio-head' }, [
        el('h3', { textContent: 'Draw a living thing' }),
        el('p', { textContent: 'Animals, monsters, plants, aliens… anything! Draw a line all the way around a shape and it fills in. On the right you can see it turn into 3D.' }),
      ]),
      el('div', { className: 'studio-main' }, [
        el('div', { className: 'studio-left' }, [
          el('div', { className: 'studio-paper' }, [canvas, empty]),
          placeHint,
          swatches,
          el('div', { className: 'studio-tools' }, [sizes, tools]),
        ]),
        el('div', { className: 'studio-right' }, [
          el('div', { className: 'studio-stage' }, [view, el('div', { className: 'studio-stage-label', textContent: 'In 3D' })]),
          lbl('Name', el('div', { className: 'name-row' }, [name, dice])),
          lbl('Body color', el('div', { className: 'name-row' }, [bodyPick, autoBody])),
          lbl('Googly eyes', eyeChoice),
          lbl('How it moves', moves),
          el('div', { className: 'studio-nums' }, [
            lbl('Height (meters)', sizeBox),
            lbl('How many', countBox),
          ]),
          el('div', { className: 'hint', textContent: 'You are 1.7 meters tall. Try 0.3 for a bug or 20 for a giant!' }),
        ]),
      ]),
      el('div', { className: 'actions studio-actions' }, [warn, cancel, save]),
    ]));
    document.body.append(overlay);
    redraw();
    renderTools();
    rebuild();
    spin();
  });
}
