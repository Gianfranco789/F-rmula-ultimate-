# FORMULA ULTIMATE — Real-World Visual References & Licensed Asset Catalog

> Milestone 1 deliverable (Section A). Prepared prior to physics, haptics, and visual implementation on branch `feat/driving-feel-physics-visuals`.

## 1. Real-World Visual & Technical Reference Analysis

Target commercial benchmarks analyzed for driving presentation, lighting, material response, and road feel (conceptual & technical reference only; zero copyrighted assets, logos, or UI copied):

### 1.1 GRID Autosport (Codemasters — EGO Engine)
- **Visual signature**: Grounded motorsport broadcast realism; strong directional sun with crisp specular roll-off across dark, coarse asphalt; subtle warm/cool shadow separation; realistic tire sidewall lettering and matte-satin rubber contrast against gloss/metallic clearcoat bodywork.
- **Handling & camera cues**: Heavy chassis weight transfer visible on pitch/roll under braking and curb attack; dynamic head-surge and speed-sensitive camera lag that conveys chassis inertia without excessive jitter; glowing brake discs visible through front/rear rims during heavy braking zones.
- **Concrete takeaways for Formula Ultimate**:
  1. Add a real **normal + roughness map** to track asphalt so low-angle sun produces realistic aggregate micro-specular highlights instead of flat Lambert/uniform-roughness plastic.
  2. Add **rubbered racing-line sheen variation** (slightly darker, slightly glossier compacted rubber on the racing line vs. matte dusty marbles off-line).
  3. Add **thermal brake disc glow** inside wheel assemblies driven by actual braking power & cooling physics.

### 1.2 Real Racing 3 (Firemonkeys — Mint3D Engine)
- **Visual signature**: Clean mobile-first PBR readability at 60 FPS; crisp multi-layer automotive clearcoat reflecting sky horizon bands cleanly along sidepods and engine cover; high-contrast red/white/accent curbs with weathered rubber scuffs; strong contact shadow grounding every car firmly onto tarmac.
- **Handling & camera cues**: Progressive, forgiving-yet-connected steering curve where speed progressively narrows steering authority; strong visual feedback of tire slip via controlled smoke + dark dual skidmarks + chassis yaw angle; clear surface transition (asphalt → painted curb rumble → gravel/grass drag).
- **Concrete takeaways for Formula Ultimate**:
  1. Calibrate **clearcoat & carbon-fiber normal/roughness maps** so the car reads crisply on both desktop and mobile screens without over-bright plastic sheen.
  2. Ground the car visually with **4-wheel articulated vertical suspension travel** (individual hub compression/rebound on curbs, heave under aero downforce, pitch under braking, roll in corners).

### 1.3 F1 Mobile Racing (Eden Games / Codemasters)
- **Visual signature**: Modern ground-effect open-wheel silhouette clarity; stark contrast between **2×2 twill woven carbon fiber** (floor, wishbones, diffuser, bargeboards, rear wing pylons) and painted bodywork; crisp metallic wheel nuts, brake ducts, and aero wheel covers; clean trackside depth cues (kerb rumble profiles, painted runoff aprons, brake marker boards).
- **Handling & camera cues**: Crisp high-speed aero stability (planted straight-line tracking at 300+ km/h with progressive aero downforce), sharp turn-in into chicanes with tactile curb vibration, clear Overtake feedback (Overtake is the only boost system: no DRS or ERS).
- **Concrete takeaways for Formula Ultimate**:
  1. Upgrade car carbon fiber from diffuse-only canvas to **2×2 twill albedo + normal + roughness maps** (shared cached textures, Phase 1 `userData.shared = true`).
  2. Upgrade tire & wheel material with **sidewall/tread roughness + normal relief** (matte tread rubber vs. satin-sheen sidewall + metallic wheel hub/caliper detail).

### 1.4 Need for Speed (Criterion / Ghost — Frostbite)
- **Visual signature**: Intense sense of speed and sensory cohesion; physical camera FOV surge under acceleration/boost and compression under heavy braking; vivid spark cascades from titanium skid blocks at high speed and wall/curb impacts; punchy directional impact audio (sub-bass thud + mid-chassis crunch + carbon/metal scrape rather than thin static bursts).
- **Handling & camera cues**: Clear sensory translation of grip limit — approaching peak lateral slip communicates through subtle steering weight lightening, progressive tire scrub audio, and micro-vibration before transitioning smoothly into controllable drift/oversteer recovery.
- **Concrete takeaways for Formula Ultimate**:
  1. Build a **centralized Haptics & Driving Sensation Engine** translating real physics channels (RPM/load, gearshift, per-wheel curb impacts, surface bumps, tire grip saturation, drift angle, heavy braking, directional collisions) into Gamepad dual-rumble + damped camera physics + upgraded WebAudio + synchronized visual FX.

---

## 2. Verified Licensed External Asset Catalog (CC0 / CC-BY)

Every asset listed below was checked for source, author, and license before cataloging. **No unverified or non-commercial/ND/ripped assets are included.**

### 2.1 PBR Asphalt, Concrete, Carbon & Rubber Textures (All CC0 1.0 Public Domain)

| Category | Asset Name | Author / Source | License | URL | Intended Use / Notes |
|---|---|---|---|---|---|
| Track Asphalt | **Asphalt Track** | Dimitrios Savva / Poly Haven | **CC0 1.0** | https://polyhaven.com/a/asphalt_track | Race tarmac reference (albedo, normal, roughness/ARM). |
| Track Asphalt | **Clean Asphalt** | Dimitrios Savva / Poly Haven | **CC0 1.0** | https://polyhaven.com/a/clean_asphalt | Pit lane / clean tarmac PBR set. |
| Track Asphalt | **Asphalt 02** | Rob Tuytel / Poly Haven | **CC0 1.0** | https://polyhaven.com/a/asphalt_02 | Weathered asphalt aggregate normal/roughness reference. |
| Track Asphalt | **Asphalt 033** | Lennart Demes / ambientCG | **CC0 1.0** | https://ambientcg.com/a/Asphalt033 | Photogrammetry dark charcoal granular tarmac (2.5m × 2.5m). |
| Track Asphalt | **Asphalt 022** | Lennart Demes / ambientCG | **CC0 1.0** | https://ambientcg.com/a/Asphalt022 | Granular racing-grade asphalt PBR maps. |
| Tire / Rubber | **Rubber 004** | Lennart Demes / ambientCG | **CC0 1.0** | https://ambientcg.com/a/Rubber004 | Matte black micro-grain rubber surface reference. |
| Carbon / Weave | **Fabric 028 / Fabric 085** | Lennart Demes / ambientCG | **CC0 1.0** | https://ambientcg.com/a/Fabric028 | Woven twill normal/roughness structure reference for 2×2 carbon fiber. |
| Paddock / Barriers | **Concrete Slab Wall** | Poly Haven | **CC0 1.0** | https://polyhaven.com/a/concrete_slab_wall | Trackside concrete barriers and paddock walls. |
| Paddock Floor | **Concrete Pavement 02** | Poly Haven | **CC0 1.0** | https://polyhaven.com/a/concrete_pavement_02 | Pit lane / paddock concrete surface reference. |

### 2.2 3D Open-Wheel Cars, Wheels & Track Props (CC0 / CC-BY 4.0)

| Category | Asset Name | Author / Source | License | URL | Intended Use / Notes |
|---|---|---|---|---|---|
| Open-Wheel 3D Model | **F1 2026 Concept (Polygon Model)** | Qvist Designs (via Sketchfab / documented in LibreCorsa & Interactive-F1) | **CC BY 4.0** | https://github.com/librecorsa/librecorsa/blob/main/CREDITS.md | High-poly (1.16M raw, decimated ~165k tris) modern F1 concept; requires attribution & Blender splitting/decimation for mobile budgets. |
| Modular Vehicles / Wheels / Props | **Kenney Car Kit (50 3D Models)** | Kenney (kenney.nl) | **CC0 1.0** | https://kenney-assets.itch.io/car-kit | Low-poly CC0 wheels, debris, cones, barriers, modular props (reference/fallback only; too stylized for hero F1 chassis). |
| Track Props | **Vintage_Racing_Stuff_1.0** | Sketchfab community (ustoopia collection) | **CC0 1.0** | https://sketchfab.com/ustoopia/collections/f1-a7bf7e5c3af5444fa65a347593790585 | Checkered flags, barriers, vintage track props. |

### 2.3 Racing Audio References (CC0 — Per-File Verification Required)

| Category | Asset Name / Pack | Author / Source | License | URL | Intended Use / Notes |
|---|---|---|---|---|---|
| Engine Loops | **Racing Car Engine Sound Loops (`loop_0..5`)** | OpenGameArt contributors (referenced in `yashimosh/border-run`) | **CC0 1.0** | https://github.com/yashimosh/border-run/blob/main/CREDITS.md | Multi-RPM seamless WAV engine loops; verify per-file license on OpenGameArt before bundling. |
| Sound FX (Tires / Impacts / Wind) | **Freesound CC0 Filtered Search** | Various authors (Freesound.org, filter `license:"Creative Commons 0"`) | **CC0 1.0** (per file) | https://freesound.org/ | Requires per-file verification & offline bundling; never load via runtime CDN. |

### 2.4 Integration Strategy for This Prototype Milestone
- Because the standalone prototype must remain **zero-dependency, offline-ready, lightweight (~3.6 MB ZIP), and 100% compatible with our Phase 1 GPU lifecycle and custom Livery/Upgrade system**, we retain our procedural ground-effect open-wheel chassis (which already has 3-level LODs, custom UV livery projection, and live visual upgrades) and **directly upgrade its PBR material pipeline and track PBR pipeline** using mathematically generated PBR maps calibrated to the CC0 Poly Haven / ambientCG references above:
  - **Car**: 2×2 twill carbon fiber **normal + roughness maps**, multi-layer automotive clearcoat calibration, rubber tire **tread/sidewall normal + roughness maps**, metallic wheel hub/caliper contrast, and **physically heated glowing brake discs**.
  - **Track**: Upgraded PBR asphalt (`normalMap` + `roughnessMap` + rubbered racing-line contrast + crisp aggregate micro-relief) and upgraded **PBR curbs** (3D rumble relief normal map + roughness contrast), scaled cleanly across `alta` / `media` / `baja` profiles.
  - **Audio**: Upgraded procedural WebAudio collision engine (sub-bass chassis thud + carbon composite crunch + directional scrape + tire scrub/curb percussion) eliminating thin harsh static bursts without bloating the offline bundle.
- External CC0 PBR sets from Poly Haven (`asphalt_track`, `concrete_slab_wall`) and ambientCG (`Asphalt033`, `Rubber004`) are cataloged and ready for optional high-res asset pack drops in a subsequent phase.
