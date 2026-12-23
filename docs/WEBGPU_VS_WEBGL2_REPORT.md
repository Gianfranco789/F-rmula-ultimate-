# FORMULA ULTIMATE — Isolated WebGPU vs WebGL 2 Evaluation (Three.js r170)

> Section D deliverable. Executed via `node scripts/benchmark-webgpu-webgl2.mjs` in headless Chromium (Playwright) against Three.js `0.170.0` (`three.module.js` vs `three.webgpu.js`) without modifying the game's production renderer.

## 1. Test Methodology & Environment
- **Three.js version**: `0.170.0` (frozen project baseline).
- **Test scene**: Identical motorsport workload across all 3 backends:
  - `960×540` canvas, `ACESFilmicToneMapping`, directional light with `1024×1024` shadow map, hemisphere light.
  - `MeshPhysicalMaterial` (clearcoat `0.9`) vehicle proxy + `MeshStandardMaterial` tarmac + `2,000` instanced trackside meshes (`InstancedMesh`).
  - Compatibility probe for raw GLSL `THREE.ShaderMaterial` (used in `game/js/fx.js`, `game/js/env.js`, `game/js/showroom.js`, `Particles`, and `SkidMarks`).
- **Environment**: Linux DevBox Chromium + ANGLE Vulkan SwiftShader (`1.3.0`) with `--enable-unsafe-webgpu` and `--enable-unsafe-swiftshader`.
- **Caveat**: Software-rendered frame times measure **CPU driver/command submission overhead and compatibility** — they do not represent hardware GPU FPS on Apple A18 (iPhone 16) or dedicated desktop GPUs.

## 2. Measured Comparison Table

| Metric | `WebGLRenderer` (WebGL 2 — Current) | `WebGPURenderer` (WebGPU Backend) | `WebGPURenderer` (`forceWebGL: true` Fallback) |
|---|---|---|---|
| **Minified Bundle Size** | `691.6 KB` (`three.module.min.js`) | `822.1 KB` (`three.webgpu.min.js`, +18.9%) | `822.1 KB` |
| **Init Time** | `38.7 ms` | `20.8 ms` | `40.7 ms` |
| **First-Frame Compile** | `288.3 ms` | `421.0 ms` (+46% slower) | `435.5 ms` (+51% slower) |
| **CPU Submit Avg (40 frames)** | `0.88 ms` | `0.40 ms` | `2.52 ms` (**2.9× slower**) |
| **CPU Submit Median** | `0.60 ms` | `0.00 ms` (async queue) | `1.30 ms` |
| **CPU Submit P95** | `4.20 ms` | `4.30 ms` | `8.90 ms` (**2.1× slower**) |
| **Wall-Clock P95** | `29.8 ms` | `21.5 ms` | `860.2 ms` (**28.9× spike**) |
| **Raw GLSL `ShaderMaterial`** | **Full support (0 errors)** | **INCOMPATIBLE** (`NodeMaterial: Material "ShaderMaterial" is not compatible.`) | **INCOMPATIBLE** (`NodeMaterial: Material "ShaderMaterial" is not compatible.`) |
| **Console Errors / Warnings** | **0 errors, 0 warnings** | **2 errors + 4 warnings** (incl. `WebGPU Device Lost` on dispose) | **1 error** (`ShaderMaterial` incompatible) |

## 3. Compatibility Impact on Formula Ultimate
Migrating to `WebGPURenderer` on Three.js r170 would currently break **five core visual subsystems** unless fully rewritten in Three.js Shading Language (TSL / NodeMaterial):
1. `game/js/fx.js` — Custom HDR bloom (`BrightShader`, `BlurShader`), final ACES + radial motion-blur pass (`FinalShader`), `Particles`, and `SkidMarks` (all raw GLSL `ShaderMaterial`).
2. `game/js/env.js` — Procedural sky & baked cubemap (`SKY_FS`, `CUBE_FS` `ShaderMaterial`).
3. `game/js/showroom.js` — Sunset main menu sky dome (`ShaderMaterial`).
4. Mobile Safari / Android WebGL 2 fallback devices suffer **2.9× higher CPU render overhead** and severe frame-time spikes under r170's `WebGPURenderer` WebGL 2 fallback backend.

## 4. Adaptable Quality Profiles (`alta` / `media` / `baja`) Preserved on WebGL 2
Rather than an unjustified engine migration, Formula Ultimate keeps the verified **WebGL 2 (`WebGLRenderer`)** backend with three cleanly differentiated profiles:
- **Alta (`alta`)**: 4× MSAA HDR post-processing + bloom, `2048×2048` shadow map, full PBR car (clearcoat + 2×2 carbon normal/roughness + sculpted rims + brake disc glow), full PBR track (asphalt normal/roughness/rubber sheen + 3D kerb normal relief), 6,000 trees + 6,000 grass tufts.
- **Media (`media`)**: HDR post-processing + bloom (no MSAA), `1024×1024` shadow map, full PBR car + PBR track asphalt & kerbs (balanced normal intensity), 3,000 trees + 2,500 grass tufts.
- **Baja (`baja`)**: Direct-to-screen render (no offscreen post-processing targets), shadows disabled, lightweight single-map track asphalt & Lambert kerbs, 1,000 trees, 0 grass tufts — preserving smooth playability on low-end/mobile GPUs.

## 5. Verdict
**DO NOT migrate to `WebGPURenderer` on Three.js r170.** Re-evaluate WebGPU only in a future major upgrade (Three.js r171+ with mature Safari iOS WebGPU support) once custom GLSL shaders (`fx.js`, `env.js`, `showroom.js`) are budgeted for a TSL/NodeMaterial port.
