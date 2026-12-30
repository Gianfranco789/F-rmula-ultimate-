# Dependencias y versiones

## En tiempo de ejecución (lo que carga el juego)

| Dependencia | Versión | Cómo se incluye | Licencia | Comprobación |
|---|---|---|---|---|
| **three.js** (núcleo) | **0.188.0** (r188) | Copia local: `game/vendor/three.module.js` y `three.core.js`, idénticos a `three@0.188.0/build/` de npm | MIT | `npm run check:vendor` → 23/23 idénticos |
| three.js addons (21 archivos) | 0.188.0 | Copia local: `game/vendor/addons/**`, idénticos a `three@0.188.0/examples/jsm/**` | MIT | ídem |
| Titillium Web (fuente) | Google Fonts css2: pesos 400, 600, 700, 900 y 700 itálica | Enlace a `fonts.googleapis.com` / `fonts.gstatic.com` (requiere internet). Copia opcional en `optional/offline-fonts/` | SIL OFL 1.1 | `npm run verify` informa si se cargó |

Addons que el juego **importa**: `utils/BufferGeometryUtils.js`, `geometries/RoundedBoxGeometry.js`, `postprocessing/Pass.js`, `loaders/GLTFLoader.js`, `libs/meshopt_decoder.module.js`. `utils/SkeletonUtils.js` lo carga `GLTFLoader.js`.

Addons **incluidos pero no importados**, conservados del proyecto publicado:
- `environments/RoomEnvironment.js`
- `objects/Lensflare.js`, `objects/Reflector.js`, `objects/Sky.js`
- `postprocessing/EffectComposer.js`, `MaskPass.js`, `OutputPass.js`, `RenderPass.js`, `SMAAPass.js`, `ShaderPass.js`, `UnrealBloomPass.js`
- `shaders/CopyShader.js`, `LuminosityHighPassShader.js`, `OutputShader.js`, `SMAAShader.js`

APIs del navegador que usa el juego:
- WebGL 2
- `importmap` y módulos ES
- Canvas 2D (texturas)
- WebAudio
- Pointer Events
- Gamepad API
- Fullscreen API y Screen Orientation API, si están disponibles
- `localStorage`
- `matchMedia`
- `requestAnimationFrame`

## Datos de terceros

| Datos | Origen | Licencia |
|---|---|---|
| Líneas centrales de los 12 circuitos (remuestreadas, suavizadas y escaladas, integradas en `game/js/tracks.js`) | Conjunto abierto *f1-circuits*, T. Bacinger | MIT (atribución en la cabecera de `tracks.js`) |

## Desarrollo y verificación (no las necesita el juego)

| Herramienta | Versión fijada | Para qué |
|---|---|---|
| Node.js | ≥ 18 (probado 22.23.5) | `server.mjs`, scripts |
| npm | probado 10.9.9 | instalar |
| `three` (npm) | 0.188.0 exacta | Solo como referencia para `check:vendor` y para una futura migración a bundler |
| `playwright` (npm) | 1.63.0 exacta | `scripts/verify.mjs` y `tools/legacy/*` |
| Chromium de Playwright | el que instala `npx playwright install chromium` para la 1.63.0 (build 1243) | navegador sin interfaz para las pruebas |

`package-lock.json` fija el árbol exacto: `three`, `playwright` y `playwright-core`.

No hay más dependencias: el proyecto no usa bundler, framework, transpilador ni backend.
