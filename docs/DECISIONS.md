# Decisions and plan

Decisions here are binding for future work unless Alex or Theo say otherwise. Mark replaced ones `(superseded YYYY-MM-DD)`.

## The plan (built in playable steps)

1. **Sun and planets orbiting.** Design and name your own star and planets, watch them orbit. **Done 2026-12-05.**
2. **Visit a planet.** Click a planet, fly down to it, walk around on the round planet in 3D.
3. **Creature designer.** Build creatures (body, legs, eyes, colors, wings or tail, name) that wander the planet.
4. **Save and share.** Keep systems safe and send them to friends.

Still to ask Theo: the game's name (it's "Solar System Maker" for now), and how to travel between planets in Step 2 (click to zoom, or fly a spaceship).

## Decision log

### 2026-12-05

- **Web browser game, no install.** Chosen so changes show instantly, it runs on any computer, and it's easy to share.
- **Realistic look, not cartoony** (Theo's request). Lit spheres with bumpy surfaces, atmosphere glow, star bloom, real star colors from temperature. New art should match this.
- **Three.js 0.170.0, loaded from the jsDelivr CDN via an import map, pinned to that exact version.** No build step and no npm: the project is plain HTML/CSS/JS files. Upgrade by changing both URLs in `index.html` together. Needs internet on first load.
- **Run with `python3 -m http.server 8765`** (built into macOS). A server is needed because browsers block JS modules opened straight from a file. `.claude/launch.json` holds the same command for Claude's browser preview.
- **Separate project from Streetbook**: its own folder (`~/Documents/Projects/solar-system-game`) and its own git repo.
- **Planet surfaces are painted procedurally** (noise math on a canvas, `js/textures.js`), from each planet's `seed`. No image files to download; every planet is unique; "New surface" just changes the seed. One planet is painted per frame so the game never freezes.
- **Planet types:** Rocky, Desert, Earth-like, Ocean, Ice, Lava, Gas giant. Picking a type also resets the color to that type's default; the color picker then tints it (its meaning depends on type: land, water, lava glow, cloud color…).
- **Star = name + temperature + size.** Color comes from temperature (red dwarf → blue giant), made a bit more vivid than real life so "yellow star" looks yellow. Five quick-pick presets.
- **Game scale isn't real scale.** Real distances would make planets invisible dots. Orbit speed still follows the real rule (closer = faster, Kepler's law), so it teaches something true. Planets are kept from orbiting inside the star.
- **Camera:** clicking a planet flies to it and rides along with it, arriving on the sunny side (so it's never a black silhouette), a bit higher for ringed planets. The view centers on the open space between the side panels.
- **Rings glow faintly on their shady side** so they don't vanish when seen from below (real rings let light through too).
- **Autosave in the browser (localStorage)** from Step 1, so Theo never loses work on refresh. Real save/share (files or links) is still Step 4. "Start over" resets to the starter system.
- ~~**Limits:** up to 16 planets, up to 6 moons each.~~ (superseded 2026-12-05)
- **No upper limits** (Theo's request): any number of planets and moons, any size, distance, tilt and star size/temperature. Each slider covers the usual range and has a number box where you can type any number; only a bottom limit stays (no negative sizes). The camera and depth buffer (`logarithmicDepthBuffer`) handle huge ranges; custom shaders must include the `logdepthbuf` chunks. Very large numbers (hundreds of planets or moons) can make the game slow: that's the trade-off.
- **No loading screen.** The game appears immediately and planets get their detailed surfaces a moment later. A full black "Building your universe…" cover was removed because it looked broken.
- **Flying to a planet frames the planet and its rings**, not all its moons (with many moons the planet became a dot).
