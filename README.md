# Solar System Maker

A 3D game in the web browser where you build your own solar system. Made by Theo and his dad Alex.

**Play it here: https://alexanderrose6.github.io/solar-system-game/** (any computer or tablet with a modern browser).

**Step 1 (done):** make your own star and planets and watch them orbit.
**Step 2 (done):** press **Explore planet** to stand on a planet and walk around it.
**Step 3 (done):** draw creatures that turn 3D and live on your planets, and collect treasures.
**Step 4 (partly done):** save your solar system to a file and open it anywhere. Sharing a link to your own system is still to come.
See [docs/DECISIONS.md](docs/DECISIONS.md) for the full plan.

## How to play

1. Open the **Terminal** app on the Mac.
2. Paste this line and press Return (it starts a tiny web server for the game):

   ```bash
   cd ~/Documents/Projects/solar-system-game && python3 -m http.server 8765
   ```

3. Open this address in Safari or Chrome: <http://localhost:8765>
4. When you're done, go back to Terminal and press **Control + C** to stop the server.

You need internet the first time, because the 3D engine (Three.js) loads from the web.

## Controls

- **Drag** to spin the view. **Scroll** (or pinch) to zoom. **Right-drag** to slide sideways.
- **Click a planet** (or its name) to fly to it and change it. Click **Your star** to change the star.
- **+ Add a planet** makes a new one. **Surprise me** makes a random one.
- **Space bar** pauses time. The **Time speed** slider speeds orbits up or slows them down.
- Every slider has a number box: type any number you like (there are no limits, but giant numbers can make the game slow).
- **Atmosphere (air)** in a planet's settings: 0 means no air (black sky), bigger means thicker and hazier. **Air color** paints the sky.
- **Explore planet** (in a planet's settings) lands you on it. Click and move the mouse to look around, W A S D or arrow keys to walk, Shift to run, Space to jump. **Back to space** takes you home.
- **Food, games & more** (in the Surface choices) makes a planet out of pizza, candy, blocks, neon, rainbows and more. Type any word to write it on your planet, or make your own brand with your colors and a logo.
- **Life**: in a planet's settings, press **+ Draw a living thing**. Draw anything; it turns into a puffy 3D creature. Choose how it moves, how tall it is and how many live there, then explore the planet to meet them.
- **Treasures**: pick gold, diamonds, gems and more for a planet, then explore it and walk into the sparkles to collect them.
- **Mix your own** (in the Surface choices) lets you build a planet from a recipe: add or remove water, mountains, plants, dunes, ice, lava, gas stripes and clouds.
- Your solar system saves itself in this browser automatically. Each browser keeps its own copy, so use **Save to file** to keep it forever or move it to another computer, and **Open file** to load it back.
- **Start over** gives you a fresh system: just a star, or the example planets.
- Theo's solar system is saved in `saves/theos-solar-system.json`. Open it with **Open file**.

## What's in the folder

- `index.html`, `style.css`: the page and how it looks.
- `js/main.js`: the 3D world, the camera and the game loop.
- `js/state.js`: the solar system data, random names, star colors, saving.
- `js/sun.js`, `js/planet.js`: how the star and planets are drawn.
- `js/textures.js`: paints every planet surface with math, so each one is unique.
- `js/starfield.js`: the stars and the Milky Way in the background.
- `js/ui.js`: the side panels.
- `js/explore.js`: walking around on a planet (ground, sky, trees, rocks, moving).
