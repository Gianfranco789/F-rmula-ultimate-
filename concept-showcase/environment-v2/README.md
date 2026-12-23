# FORMULA ULTIMATE: Visual Environment Showcase V2

This is an interactive, standalone visual prototype. It is not integrated into the game.

It uses:
- Three.js r170, from the `concept-showcase/vendor` copy;
- the CC0 PBR textures and HDRs in `concept-showcase/assets`;
- the Wave 1 car model;
- read-only imports of `game/js/textures.js`, `game/js/envArt.js` and the game's `Reflector`.

It modifies none of these.

## Launch

From the repository root (`apex-gp/`):

```bash
node concept-showcase/environment-v2/serve.mjs          # port 8790 by default
# or: node concept-showcase/environment-v2/serve.mjs 9000
```

Open <http://127.0.0.1:8790/concept-showcase/environment-v2/>. The server root `/` also redirects there.

You need Node 18 or later. No `npm install` is required, because the server has no dependencies. The server only exposes `concept-showcase/` and the three game files listed above.

## Sections

| # | Section | Circuits | What it shows |
|---|---|---|---|
| 1 | Night | Sakhir, Marina Bay | Lattice towers / 22 m street-light poles, pools of light with dark gaps, lit buildings and stands, controlled reflections, haze, light cones |
| 2 | 3D vegetation | Monza, Spa, Albert Park | Procedural trees (11 species) with trunk, branches and foliage volume; LOD0 → LOD1 → impostor with dither crossfade |
| 3 | Landmarks | Monza, Spa, Suzuka | Historic banking with supports and parkland; Eau Rouge/Raidillon with ~45 m of elevation change; Suzuka grandstand, pits, tower and figure-eight bridge |
| 4 | Architecture and stands | Silverstone, Monza, Interlagos | Pit buildings with garages and curtain wall, stands with trusses and corrugated roofing, 3D seats with a restrained palette |
| 5 | Water and gravel | Albert Park (lake), Imola (Santerno river) | Gravel trap with real volume (lip, berm, raking, ruts, 3D stones), surface transitions, water with depth, shoreline, foam and reflection |

## Controls

- **Camera**:
  - drag to orbit, mouse wheel to zoom, right button to pan;
  - Close / Medium / Wide presets;
  - LOD sweep (dolly) in Vegetation.
- **Comparison**: Before / Split / After. Split has a draggable handle. Both halves share the same camera and the same framing.
  - "Before" reproduces the current game's treatment: its procedural textures, Lambert ground, flat-coloured box stands, the façade atlas, crossed-card trees, and flat water.
- **Quality**: High / Ultra. This changes:
  - tree counts and distances;
  - terrain resolution;
  - shadow maps;
  - floodlights;
  - instances.
- **Features**: per-section toggles. Each has a cost tag (low / medium / high) and a note on what it costs.
- **Statistics**:
  - draw calls and triangles for the scene alone (including shadow and reflection passes) and for the whole frame;
  - geometries and textures; GPU programs;
  - build time; CPU time per frame;
  - FPS on this device;
  - LOD counts.
- **URL hash**: the state is shareable. Example: `#s=water&c=imola&cam=close&mode=split&q=ultra`.

## Reference captures

```bash
node concept-showcase/environment-v2/tools/capture.mjs <outDir> night:sakhir:medium:after:high water:albertpark:close:split:ultra ...
```

- Uses Playwright with Chromium in software rendering (SwiftShader).
- Writes PNGs plus `log.json` (stats and console errors).

## Performance notes

- The measurements in the report come from **SwiftShader** (software rendering, no GPU). The FPS and ms figures there **do not represent** any real device. Only draw calls, triangles and build time are comparable.
- No real hardware has been tested.
- Features tagged "high" cost:
  - real SpotLights with shadows;
  - planar reflection (a second render of the scene);
  - dynamic shadows.
