# Inventario de archivos — APEX GP

Generado a partir de los archivos reales de la carpeta. Excluye `node_modules/`, que crea `npm install`. Las huellas SHA-256 de cada archivo están en `SHA256SUMS.txt`.

## 1. Juego (`game/`) — idéntico al artifact publicado (31 archivos)

| Archivo | Bytes | Líneas | Descripción |
|---|---|---|---|
| `game/index.html` | 16174 | 236 | Página única: importmap (three → vendor), DOM de las 9 pantallas, HUD, controles táctiles, aviso de girar el teléfono, meta claude:search |
| `game/css/style.css` | 45031 | 483 | Estilo de toda la interfaz (paleta F1 broadcast, Titillium Web, apaisado, táctil) |
| `game/js/ai.js` | 20298 | 360 | Pilotos IA (AIDriver): trazada, ritmo por pericia, adelantamientos, defensa, errores, modo adelantamiento |
| `game/js/audio.js` | 18410 | 301 | Sonido sintetizado (motor, neumáticos, golpes, interfaz) con WebAudio |
| `game/js/car.js` | 56551 | 1101 | Monoplaza procedural con libreas por equipo y 3 LOD; animación de ruedas y dirección |
| `game/js/env.js` | 12063 | 208 | Cielo (shader), sol, luces, niebla, IBL por hora del día |
| `game/js/fx.js` | 14146 | 255 | Posprocesado propio (HDR, bloom, pasada final con LOOKS), partículas, marcas de frenada; shaders GLSL en línea |
| `game/js/main.js` | 76297 | 1344 | Núcleo: arranque, ajustes/calidad, resolución dinámica, menús, garaje 3D, entrada (teclado/mando/táctil/doble toque), carrera, cámaras, HUD, penalizaciones, resultados, window.__game |
| `game/js/physics.js` | 32163 | 624 | Física del coche (PHYS, CarPhysics), límites de pista y penalización, modo adelantamiento, vueltas, colisiones |
| `game/js/textures.js` | 87116 | 1598 | Todas las texturas procedurales en canvas |
| `game/js/trackBuilder.js` | 71917 | 1317 | Construcción del circuito y escenario (asfalto, pianos, escapatorias, muros, vallas, gradas, boxes, edificios, árboles, agua, focos), trazada y perfil de velocidad |
| `game/js/tracks.js` | 35070 | 140 | DATOS: 12 circuitos (trazado, cotas, ancho, vueltas, hora, tema, agua) y 10 equipos (colores, piloto, número, estadísticas) |
| `game/vendor/three.module.js` | 691648 | 6 | three.js r170 (== three@0.170.0/build/three.module.min.js) |
| `game/vendor/addons/environments/RoomEnvironment.js` | 3606 | 144 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/geometries/RoundedBoxGeometry.js` | 4625 | 155 | three.js r170 addon (copia exacta). **Importado por el juego** |
| `game/vendor/addons/objects/Lensflare.js` | 8810 | 397 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/objects/Reflector.js` | 7043 | 264 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/objects/Sky.js` | 6819 | 219 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/EffectComposer.js` | 4651 | 231 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/MaskPass.js` | 2231 | 104 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/OutputPass.js` | 2524 | 97 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/Pass.js` | 1706 | 95 | three.js r170 addon (copia exacta). **Importado por el juego** |
| `game/vendor/addons/postprocessing/RenderPass.js` | 1941 | 99 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/SMAAPass.js` | 49467 | 199 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/ShaderPass.js` | 1576 | 77 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/postprocessing/UnrealBloomPass.js` | 12410 | 415 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/shaders/CopyShader.js` | 571 | 45 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/shaders/LuminosityHighPassShader.js` | 1147 | 64 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/shaders/OutputShader.js` | 1490 | 85 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/shaders/SMAAShader.js` | 14628 | 466 | three.js r170 addon (copia exacta). Incluido, no importado |
| `game/vendor/addons/utils/BufferGeometryUtils.js` | 31768 | 1373 | three.js r170 addon (copia exacta). **Importado por el juego** |

## 2. Proyecto, scripts y documentación

| Archivo | Bytes | Líneas | Descripción |
|---|---|---|---|
| `ARCHITECTURE.md` | 10922 | 156 | Arquitectura técnica |
| `DEPENDENCIES.md` | 2616 | 49 | Dependencias y versiones |
| `.gitignore` | 28 | 2 | Ignora node_modules |
| `MIGRATION.md` | 8103 | 78 | Dependencias de Claude Artifacts, sustituciones e incompatibilidades |
| `README.md` | 7475 | 147 | Instalación, ejecución, controles, parámetros |
| `package-lock.json` | 1599 | 57 | Árbol de dependencias fijado |
| `package.json` | 854 | 27 | Scripts npm y dependencias con versión exacta |
| `server.mjs` | 2690 | 62 | Servidor estático local sin dependencias (puerto 8765) |
| `LICENSES/three.js-MIT.txt` | 1081 | 21 | Licencia de three.js |
| `docs/historial/AGENTS-original.md` | 3787 | 33 | Guía de arquitectura y reglas para los subagentes (rutas del contenedor original) |
| `docs/historial/RESUMEN-APEX-GP.txt` | 6935 | 155 | Resumen de todo lo hecho (rondas 1, 2 y pulido) |
| `docs/historial/apex-gp-historial-git.bundle` | 563376 | — | Historial git completo (9 commits): git clone <bundle> <carpeta> |
| `docs/historial/notas/peticiones-coche.md` | 1414 | 23 | Peticiones del subagente del coche a otros módulos |
| `docs/historial/notas/peticiones-fisica.md` | 1980 | 32 | Peticiones del subagente de física (ronda 1) |
| `docs/historial/notas/peticiones-r2-circuitos.md` | 1820 | 26 | Peticiones del subagente de circuitos (ronda 2) |
| `docs/historial/notas/peticiones-r2-fisica.md` | 3183 | 46 | Peticiones del subagente de física/IA (ronda 2) |
| `docs/historial/notas/peticiones-rev-entorno.md` | 951 | 9 | Peticiones del revisor de entorno |
| `docs/verificacion/local-menu.png` | 336809 | — | Captura del menú ejecutándose en local |
| `docs/verificacion/local-garaje.png` | 357932 | — | Captura del garaje en local |
| `docs/verificacion/local-carrera-montecarlo.png` | 853736 | — | Captura de carrera en local (Montecarlo, día) |
| `docs/verificacion/local-carrera-marinabay.png` | 957136 | — | Captura de carrera en local (Marina Bay, noche) |
| `docs/verificacion/verify-completo-12-circuitos.log` | 3349 | 38 | Registro de la verificación completa (35/35) |
| `docs/verificacion/verify-rapido.log` | 2214 | 29 | Registro de la verificación rápida (26/26) |
| `docs/verificacion/verify-offline.log` | 2276 | 29 | Registro de la verificación sin internet (26/26) |
| `docs/historial/notas/ronda2.md` | 4265 | 30 | Especificación de la ronda 2 y contratos entre módulos |
| `optional/offline-fonts/README.md` | 996 | 18 | Cómo usar la fuente sin internet |
| `optional/offline-fonts/titillium-00.woff2` | 6776 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-01.woff2` | 12116 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-02.woff2` | 5524 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-03.woff2` | 10456 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-04.woff2` | 6676 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-05.woff2` | 11732 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-06.woff2` | 13436 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-07.woff2` | 7340 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-08.woff2` | 6820 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-09.woff2` | 12344 | — | Fuente Titillium Web woff2 (OFL) |
| `optional/offline-fonts/titillium-web.css` | 3936 | 92 | @font-face locales de Titillium Web (no enlazado por defecto) |
| `scripts/check-integrity.mjs` | 863 | 16 | Comprueba SHA256SUMS.txt |
| `scripts/check-vendor.mjs` | 1335 | 20 | Compara game/vendor con three@0.170.0 de npm |
| `scripts/verify.mjs` | 11840 | 180 | Verificación automática fuera de Claude Artifacts (Playwright) |
| `tools/legacy/dbg.js` | 611 | 12 | Original: evalúa una expresión JS en el juego y la imprime |
| `tools/legacy/dbg2.js` | 590 | 13 | Original: evalúa una expresión y hace captura |
| `tools/legacy/dbg3.js` | 665 | 13 | Original: evalúa una expresión; si devuelve data:image la guarda como archivo |
| `tools/legacy/diag-fisica.js` | 2839 | 43 | Original: diagnóstico de física con un coche IA solo en pista |
| `tools/legacy/flow.js` | 1958 | 28 | Original: recorre el flujo de menús (garaje, circuitos, carrera) haciendo capturas |
| `tools/legacy/package.json` | 154 | 4 | Marca las herramientas originales como CommonJS |
| `tools/legacy/r2m.js` | 1400 | 15 | Original: mide draw calls/triángulos por pasada en carrera |
| `tools/legacy/r2p.js` | 2045 | 22 | Original: captura de carrera tras simular N segundos |
| `tools/legacy/shot.js` | 1246 | 17 | Original: captura de pantalla con espera |
| `tools/legacy/shoti.js` | 1150 | 16 | Original: captura tras ejecutar una expresión |
| `tools/legacy/test-fisica.js` | 9385 | 128 | Original: banco de pruebas de física/IA en todos los circuitos |
| `INVENTORY.md` | — | — | Este archivo |
| `VERIFICATION.md` | — | — | Resultado de la verificación |
| `SHA256SUMS.txt` | — | — | Huellas SHA-256 de todos los archivos |

## 3. Contenido funcional y dónde está

| Elemento | Archivo(s) |
|---|---|
| 12 circuitos: Monza, Montecarlo, Silverstone, Spa-Francorchamps, Suzuka, Interlagos, Marina Bay, Sakhir, Albert Park, Montreal, Zandvoort, Yas Marina | Datos en `tracks.js` (`TRACKS`); construcción en `trackBuilder.js`; iluminación en `env.js`; colores en `fx.js` (`LOOKS`) |
| 10 equipos: Aurora GP, Vortex Racing, Halcón Motorsport, Nébula Team, Titán Energía, Solaris F1, Kronos Corse, Zenit Racing, Céfiro Grand Prix, Meridiano | Datos en `tracks.js` (`TEAMS`); librea y modelo en `car.js` |
| Vehículos (modelo, LOD, compuestos de neumático) | `car.js` |
| Física (neumáticos, aero, motor, frenos, TC, ABS, colisiones) | `physics.js` (`PHYS`, `CarPhysics`, `resolveCarCollisions`) |
| Modo adelantamiento (doble toque) | `main.js` (`detectOvertake`, HUD `#otBox`); `physics.js` (activación); `ai.js` (uso por la IA) |
| Penalizaciones por límites de pista (+1 s, aviso arriba al centro) | `physics.js`; `main.js` (`showPenBanner`, `#penBanner`, resultados) |
| IA (3 dificultades) | `ai.js`; pericia en `main.js` (`startRace`) |
| Cámaras (Persecución, Persecución lejana, T-cam, Cabina; intro; TV) | `main.js` (`updateCamera`, `introCamera`, `tvCamera`) |
| Controles (teclado, mando, táctil) | `main.js` (`readInput`, `menuKey`, `pollMenuPad`, zona táctil); `index.html` (`#touch`) |
| HUD (torre, tiempos, delta, minimapa, marcha, velocidad, LEDs, ayudas, semáforo) | `index.html` (`#hud`); `main.js` (`updateHUD`, `drawMinimap`, `updateTags`) |
| Menús (inicio, garaje, circuitos, ajustes, controles, pausa, resultados, carga) | `index.html`; `main.js`; `css/style.css` |
| Calidad Baja/Media/Alta + resolución dinámica | `main.js` (`QUALITY`, `updateDynRes`); `trackBuilder.js` (`QUALITY`); `fx.js` |
| Shaders GLSL | `env.js`, `fx.js`, `trackBuilder.js` (ver ARCHITECTURE.md) |
| Audio | `audio.js` |
