# Decisions and plan

Decisions here are binding for future work unless Alex or Theo say otherwise. Mark replaced ones `(superseded YYYY-MM-DD)`.

## The plan (built in playable steps)

1. **Sun and planets orbiting.** Design and name your own star and planets, watch them orbit. **Done 2026-12-05.**
2. **Visit a planet.** Click a planet, fly down to it, walk around on the round planet in 3D. **Done 2026-12-05** (Explore planet button).
3. **Creature designer.** Build creatures (body, legs, eyes, colors, wings or tail, name) that wander the planet.
4. **Save and share.** Keep systems safe and send them to friends.

The game's name is **SolarMaker** (Theo picked it on 2026-12-05). Travel is decided: Theo chose an **Explore planet** button (no spaceship for now).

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
- ~~**Autosave in the browser (localStorage)** from Step 1, so Theo never loses work on refresh. Real save/share (files or links) is still Step 4. "Start over" resets to the starter system.~~ (superseded 2026-12-05 by the saving rules below)
- **Autosave in the browser (localStorage)** so Theo never loses work on refresh.
- ~~**Limits:** up to 16 planets, up to 6 moons each.~~ (superseded 2026-12-05)
- **No upper limits** (Theo's request): any number of planets and moons, any size, distance, tilt and star size/temperature. Each slider covers the usual range and has a number box where you can type any number; only a bottom limit stays (no negative sizes). The camera and depth buffer (`logarithmicDepthBuffer`) handle huge ranges; custom shaders must include the `logdepthbuf` chunks. Very large numbers (hundreds of planets or moons) can make the game slow: that's the trade-off.
- **No loading screen.** The game appears immediately and planets get their detailed surfaces a moment later. A full black "Building your universe…" cover was removed because it looked broken.
- **Flying to a planet frames the planet and its rings**, not all its moons (with many moons the planet became a dot).

#### Step 2: exploring a planet

- **How you visit:** the planet's settings panel has an **Explore planet** button (Theo's design). It puts you on the ground in first person. **Back to space** returns to the solar system, where time was paused while you were away.
- **The ground uses the same math as the planet seen from space** (`makeSurfaceSampler` in `js/textures.js`), so continents, colors and mountains match. Any change to how planets look should go in the sampler so both views stay in sync.
- **The planet is really round:** a "cube-sphere" ball you can walk all the way around. Its walking size is 110–450 units across, set from the planet's size (real scale would take hours to cross). Hills, rocks and trees are sized for a person 1.7 units tall.
- **Controls:** click and move the mouse to look (Esc frees the mouse; dragging also works), W A S D or the arrow keys to walk, Shift to run, Space to jump. Touch can look around but can't walk yet.
- ~~**The sky follows real physics, made readable:** Earth-like and ocean worlds have a blue sky with clouds, deserts are butterscotch, lava worlds have red smoke, gas giants are hazy in their own color, and rocky and ice worlds have no air, so their sky is black with stars.~~ (superseded 2026-12-05 by the air settings below)
- **The sky follows real physics, made readable:** The star sits where it is from your spot, so walking far brings sunset and night. Night always keeps soft sky light, so the ground never goes fully black. A planet's moons and rings appear in its sky.
- **Gas giants have no ground** (true in real life): you float on the cloud tops with low gravity. Water worlds let you swim at the surface.
- **Landing:** fade in the planet's own color with "Landing on …" (never a black screen). You land on dry land when there is some, with a small clearing around you.
- **One-of-a-kind fun facts** for each planet type show at the top while exploring, so it teaches something true.

#### Air (atmosphere) settings and glitch fixes

- **Every planet has its own air: thickness (`atmosphere`) and color (`atmoColor`).** Theo designs both. 0 = no air (black sky with stars, no glow from space); 1 = like Earth; higher = thicker, brighter, hazier. No upper limit (number box), but haze is capped at 8 so you can always see a few steps ahead. Choosing a surface type resets the air to that type's default (rocky and ice: none; desert thin and tan; Earth-like and ocean blue; lava smoky red; gas giant tan). Older saved planets get their type's default automatically.
- **The air shows in both places:** from space as the glowing halo (wider and brighter when thicker), and on the ground as the sky color, brightness, haze, and how many stars show by day. Clouds only appear on water worlds that have air.
- **No surprise trips:** while exploring, clicks and drags only look around. They never select a planet or move the space camera (it's switched off). A near-miss click in space only picks a planet within 12 pixels, and clicks are ignored while the camera is gliding.

#### Mix your own planets, Start over, saving

- **"Mix your own" surface type** (Theo's idea): a recipe of 8 ingredient dials, 0–100% each: water, mountains, plants, sand dunes, ice (a little = polar caps, all = frozen planet), lava, gas stripes, clouds. There are also colors for land, water and lava. Choosing it starts from the planet's current type's recipe, so you can add or remove things from a normal type. The same recipe drives the planet seen from space and the ground when exploring (trees only appear when plants are above 30%; gas stripes above 80% make you float). Built-in types keep their own hand-tuned look; only "Mix your own" uses the recipe painter.
- **Never use `confirm()`/`alert()`/`prompt()`:** the browser pane silently answers Cancel, which is why Start over and Delete never worked. Use the game's own `ask()` question box (`js/ui.js`).
- **Start over** asks: "Just a star" (empty system) or "Example planets" (the starter system). It suggests saving to a file first.
- **Save to file / Open file** (bottom of the left panel, always visible): the whole solar system as a `.json` file. This is how to keep a system forever or move it to another browser or computer. Each browser (and each web address, like `127.0.0.1` vs `localhost`) keeps its own separate autosave.
- **Theo's system as of 2026-12-05 is kept in the repo** at `saves/theos-solar-system.json` (13 planets). Load it with "Open file".

#### Food, games & more (theme planets)

- **"Food, games & more" surface type** (Theo's idea): a planet made of a *thing* instead of rock. Its settings live in `p.theme` (`text`, `mode`, brand `name`, `c1`/`c2`, `logo`). All theme logic is in `js/themes.js`; add new themes to `THEMES` there (label, group, match words, and walking traits: hills, sea, terraces, props, glow).
- **Type anything:** the typed text is matched to a theme (an exact name first, then any of its words, e.g. "minecraft" → Blocky world). Anything unknown becomes a **word planet**: the word is written around the equator in two colors picked from the word itself (the same word always gets the same colors), with a logo pattern. Quick-pick buttons cover Food (8), Games (4) and Fun (4).
- **My own brand:** your own name, two colors and a simple logo (star, heart, bolt, circle, diamond) painted on the planet.
- **No real logos, characters or copies of a specific game's look.** Typing a movie or game name makes a word planet or a generic style (blocks, pixels, neon); the game never draws someone else's artwork. This keeps it safe to share.
- **Theme planets are still real planets:** air, rings, moons and size work the same, and you can explore them (candy and other foods are smooth hills, Blocky/Retro have stepped terraces and blocks, Neon and Galaxy glow in the dark).

#### Step 3: Life (draw your own creatures) and treasures

- **Life is drawn, not picked from a list** (Theo's idea): each planet has `p.life`, a list of `{ name, drawing, eyes, move, size, count }`. The drawing is saved as strokes (color, width, points in a 256 × 256 space), not a picture, so it stays small and can be edited again.
- **"Make it better" is automatic, with no AI service:** anything drawn around gets filled in, the edges are smoothed, and the shape is inflated into a puffy 3D body (thick in the middle, thin at the edges; thin lines become legs and tails). It gets a speckled skin in the body color (Auto = the color you drew with most, skipping black/white outlines), your lines painted on top, and optional googly eyes on the upper part. Code: `js/life.js`; the studio with its live 3D preview: `js/studio.js`. This works offline, costs nothing, and needs no account.
- **How it moves:** walks (waddles), hops, flies, swims (in water only; on dry planets swimmers walk), or stays still (plants). Creatures wander near where you land, never walk into the sea, turn to look at you when you're close, and live on gas giants by hopping or flying. Height in meters (you are 1.7); how many has no limit, but at most 150 of each kind are shown.
- **Never rebuild a color picker's row while it's open:** re-adding or re-setting an `<input type=color>` closes the browser's picker (this was the "color goes away" bug). The studio has no Escape-to-close, and Cancel asks before throwing a drawing away.
- **Treasures (natural valuable things):** gold, silver, copper, diamonds, emeralds, rubies, sapphires, amethyst, and glow crystals (the one made-up kind). Each has a real fact and a coin value roughly matching real rarity. A planet's `p.treasures` maps kind → how many (no limit; at most 300 of each shown). They sparkle so you can spot them, sit near where you land, and you collect one by walking into it. Gas giants have none (nothing to stand on).
- **Collected treasure is kept with the solar system** (`system.bag`), shown while exploring with its total coin value. Treasures grow back each time you land, so there's always more to find.
- **Eyes have three choices** (Theo's request): **Automatic** (the game picks the spot), **I put them** (tap the drawing to add an eye, tap an eye to remove it; four sizes; any number of eyes), or **No eyes**. Saved as `life.eyes` = `'auto' | 'place' | 'none'`, with placed eyes in `life.eyeSpots` as `[x, y, radius]` in drawing space. Older saves with `eyes: true/false` count as Automatic/No eyes.

#### Planet list pictures

- **Each planet in the left list shows a tiny picture of the planet itself** (Theo's request), cut from its painted surface, not a single stored color. A planet's `color` setting often doesn't match how it looks (pizza, mixed or theme planets), so the list always uses the real paint. The picture updates whenever the planet is repainted. Code: `planetThumb` in `js/planet.js`.

#### Gross planets

- **A "Gross" group of theme planets** (Theo's request): **Poop** (lumpy brown swirls, cracks, wet shiny bits, the odd corn kernel) and **Farts** (a green gas giant with stinky storms). Typing words like "poo", "toot" or "stink" finds them too.
- **Themes can now act like a gas giant** (`gas: true`): you float on the clouds, and there are no treasures to stand on. They can also bring **their own air** (`air`, applied when you switch to that theme; you can still change it afterwards) and **their own explore fact** (`fact`). Keep facts true (poop is about 75% water; fart smell comes from a little sulfur gas).
- **Theme painters must not use longitude directly** in a pattern unless it repeats evenly around the planet, or a seam line appears where the map wraps around.

#### Released on the web (2026-12-05)

- **The game is public at https://alexanderrose6.github.io/solarmaker/**, served by GitHub Pages from the `main` branch of the public repository `alexanderrose6/solarmaker` (renamed from `solar-system-game` the same day; the local folder keeps its old name) (Alex chose public, including Theo's save file). Every push to `main` updates the website within a minute or two, so only push working versions.
- **Each web address keeps its own autosave.** Planets made at `127.0.0.1:8765` don't appear on the website automatically; move them with Save to file / Open file.
