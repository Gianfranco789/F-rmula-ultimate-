# FÓRMULA ULTIMATE — Plan Técnico de Integración Post-Auditoría

**Documento:** `docs/INTEGRATION_ROADMAP_FORMULA_ULTIMATE.md`  
**Fecha:** 17 de diciembre de 2026  
**Línea base inmutable:** Checkpoint Git `v0.1.0-prototype` (commit `56b83c06dfdb0c93c85950a0cf3c971736e8b3ab`, rama `main`).  
**Documento de referencia arquitectónica:** `FORMULA_ULTIMATE_INTEGRATION_AUDIT.md`.

### Decisión Estratégica Congelada
- **Motor técnico:** APEX GP sobre Three.js r170 (ES modules nativos, sin bundler obligatorio, sin motor de física externo).
- **Aporte de Fórmula Ultimate (Godot 4.5.1 E10):** sistemas de juego, circuitos originales, recursos audiovisuales optimizados, controles mobile-first, progresión y experiencia de usuario.
- **Nombre comercial definitivo:** **FÓRMULA ULTIMATE** *(no se cambia todavía hasta la etapa designada en este roadmap)*.
- **Línea roja de preservación:** NO se reemplazará `game/js/physics.js` ni `game/js/ai.js` por `sim.gd`, ni se sustituirá `game/js/car.js` (7 draw calls / 3 LODs) por el `.glb` de 29.830 triángulos. Se preservan intactos **Phase 1**, **OPT-01A (`alphaTex()`)**, **OPT-01B (`simTreeAtlas()`)**, **OPT-05A (`grassTuftTexture()`)**, el contrato `userData.shared = true` y el ciclo de vida GPU.

---

## 1. Investigación Técnica Previa (Evidencia en Código y Plataforma)

Antes de definir las etapas, se investigaron las causas raíz exactas en el código actual de `/home/antigravity/apex-gp/` y las restricciones reales de Safari iOS / Chrome Android / Three.js r170.

### 1.1 Estabilidad visual del auto y eliminación del movimiento entrecortado y tambaleo (sin alterar la física)

La inspección directa de `game/js/main.js`, `game/js/physics.js` y `game/js/car.js` identificó **cuatro causas puramente visuales** del movimiento entrecortado (judder) y tambaleo a alta velocidad:

1. **Ausencia de interpolación de sub-paso (`main.js:1164-1188`):**
   - La física corre a paso fijo `FIXED = 1 / 120` s (`8,33 ms`) dentro de `while (acc >= FIXED)`.
   - Al terminar el bucle queda un remanente `acc ∈ [0, FIXED)`, pero `animateCar()` (`main.js:1241`) y `updateCamera()` (`main.js:966`) leen directamente `phys.pos` y `phys.heading` sin interpolar.
   - En pantallas de 60 Hz, 90 Hz, 120 Hz ProMotion o cuando `dt` oscila ligeramente, unos cuadros avanzan 1 paso y otros 2 (o 2 y 3), produciendo saltos discretos de **0,6–0,75 m a 300 km/h** percibidos como movimiento entrecortado.
   - **Solución sin tocar la física:** guardar `prevPos` y `prevHeading` en el último sub-paso de cada frame, calcular `alpha = acc / FIXED` y renderizar `renderPos = lerp(prevPos, pos, alpha)` y `renderHeading = lerpAngle(prevHeading, heading, alpha)` en `animateCar()` y `updateCamera()`.

2. **Saltos discretos de cabeceo por pendiente (`car.js:1095-1096`):**
   - `const slope = phys.track.slope[phys.index] || 0;` y `model.body.rotation.set((phys.pitch || 0) - Math.atan(slope), 0, -(phys.roll || 0))`.
   - `slope` se indexa de forma **discreta cada `ds ≈ 2 m`** sin interpolar por `phys.frac` ni filtrar en el tiempo. A 300 km/h (`83 m/s`) esto genera ~41 escalones de cabeceo por segundo en pistas con desnivel (Spa, Montecarlo, Interlagos, Suzuka, Zandvoort).
   - **Solución visual:** interpolar linealmente `slope` entre `index` e `(index + 1) % N` usando `phys.frac`, y aplicar suavizado exponencial en el estado visual del modelo (`model._visSlope += (targetSlope - model._visSlope) * (1 - Math.exp(-dt * 12))`).

3. **Doble desplazamiento vertical en pianos y despegue de ruedas (`physics.js:420-421` + `car.js:1098-1099`):**
   - `physics.js:421` escribe `this.pos.y = this.y + bump`, levantando todo `model.root` (incluidas ruedas y sombra de contacto, que se despegan visualmente del asfalto).
   - Al mismo tiempo, `car.js:1098` añade un segundo oscilador `kerbShake = Math.sin(time * 90) * 0.006` sobre `model.body.position.y`.
   - **Solución visual:** mantener `model.root.position.y` sobre la superficie interpolada (`phys.y`, sin `bump` de alta frecuencia) para que las 4 ruedas y la sombra de contacto permanezcan ancladas al suelo, y trasladar una vibración amortiguada exclusivamente a `model.body.position.y`.

4. **Amplificación del tambaleo por la cámara (`main.js:986-1016`):**
   - `camera.rotateZ(-p.roll * (mode <= 1 ? 1.5 : 3) - p.steerInput * .014 * ...)` multiplica `roll` hasta ×3 en T-cam/cabina y lo combina con ruido sinusoidal `noise(tt * 2, ...)` y persecución de una `p.pos` no interpolada.
   - **Solución visual:** leer `renderPos`/`renderHeading` interpolados en `updateCamera()`, aplicar resorte críticamente amortiguado (como `game._camera` en Fórmula Ultimate, $\omega \approx 9$), filtrar `visRoll` y reducir el factor de balanceo Z de cámara y la amplitud del ruido sobre asfalto liso.

---

### 1.2 Diagnóstico del audio de impactos/colisiones y arquitectura sonora

La inspección de `game/js/audio.js:222-245` y `game/js/main.js:1202-1209` explica por qué los impactos y colisiones suenan ásperos o artificiales:

1. **Síntesis estridente en `impact(s)` (`audio.js:234-245`):** dispara hasta 8 voces simultáneas, incluyendo ruido blanco filtrado con `bandpass Q=8` a 2.400–3.200 Hz, `highpass` a 5.200 Hz y 4 ráfagas `Q=6` a 3.000–6.000 Hz, que generan un siseo/chasquido metálico artificial sin cuerpo subgrave limpio.
2. **Sin cooldown anti-ametralladora en colisiones:** `resolveCarCollisions()` (`physics.js:619-622`) corre a 120 Hz y puede emitir múltiples eventos `'contacto'` seguidos durante un solo roce, disparando `audio.impact()` repetidamente en milisegundos. Esto satura el `DynamicsCompressor` maestro (`threshold: -12, ratio: 10`), generando *pumping* que ahoga el motor.
3. **Carencia de canales clave:** no existe bucle de roce continuo con muro (`scrape`), música de menú (`menu_theme`), ambiente de público (`crowd`), fanfarria de victoria (`win`), mezcla diferenciada por cámara (`MIXES`), ni 4 controles independientes de volumen (`master`, `music`, `engine`, `fx`). Además `tone()` (`audio.js:222`) omite el guardia `if (!this.ctx) return;`.
4. **Desbloqueo en Safari iOS (verificado):** por defecto Safari iOS trata Web Audio como categoría *ambient* y lo silencia si el interruptor físico de silencio del iPhone está activado. Desde Safari 16.4 / iOS 17+ existe `navigator.audioSession.type = 'playback'` (debe asignarse con feature-detection antes de `ctx.resume()` en gestos `pointerdown`/`touchstart`).

---

### 1.3 Pipeline PBR y calibración de color en Three.js r170

Verificado contra la especificación oficial de Three.js r170 (`THREE.ColorManagement.enabled = true`, `workingColorSpace = 'srgb-linear'`, `renderer.outputColorSpace = THREE.SRGBColorSpace`, `renderer.toneMapping = THREE.ACESFilmicToneMapping`):

- **Estado actual de `trackBuilder.js:257-269`:** solo `road` y `agua` usan `MeshStandardMaterial`; `ground`, `gravel`, `grass` y `atlas` usan `MeshLambertMaterial` (sin respuesta especular PBR ni `normalMap`/`roughnessMap`).
- **Regla estricta de espacios de color en r170:**
  - Mapas de color (`map`, `emissiveMap`): **siempre** `tex.colorSpace = THREE.SRGBColorSpace`.
  - Mapas de datos (`normalMap`, `roughnessMap`, `aoMap`, `alphaMap`): **siempre** `tex.colorSpace = THREE.NoColorSpace` (valor por defecto de `THREE.Texture`).
- **Incompatibilidad de canal con los PNG CC0 de Fórmula Ultimate:**
  - `asphalt_albedo_rough.png`, `grass_albedo.png` y `gravel_albedo.png` guardan la rugosidad en el canal **Alfa (`A`)**.
  - En Three.js r170, `MeshStandardMaterial.roughnessMap` lee exclusivamente el canal **Verde (`G`)**.
  - Además, Godot GL Compatibility no linealizaba `source_color`, por lo que `world_asphalt.gdshader` usaba `gain = 0.62`. Al pasar a flujo lineal sRGB + ACES en Three.js, esos albedos deben recalibrarse (o separar RGB + mapa de rugosidad en conversión offline a WebP) y testearse en los 4 horarios (`dia`, `atardecer`, `crepusculo`, `noche`).
- **Anti-tiling sin aumentar draw calls:** replicar la mezcla a 2 escalas rotadas de `world_asphalt.gdshader` mediante `onBeforeCompile` en el único `MeshStandardMaterial` de la pista, manteniendo ~20 draw calls estáticos y marcando toda textura externa `userData.shared = true` (contrato Phase 1).

---

### 1.4 Técnicas eficientes de iluminación nocturna (móvil)

- **Base ya existente en APEX GP (`trackBuilder.js:1040-1091`):** el juego ya construye torres/farolas con paneles emisivos (`G.lamp`) y **una sola malla combinada `pista_charcos`** con `T.simLightPool()` en `AdditiveBlending` (`depthWrite: false`, `polygonOffset`), con **1 solo draw call** y **0 `PointLight` dinámicas**.
- **Mejoras de alto impacto y coste < 0,3 ms GPU:**
  1. Elevar contraste/rango de `pista_charcos` en `noche` (actualmente `multiplyScalar(0.24)` resulta tenue) y modular el especular/roughness del asfalto en las zonas iluminadas.
  2. Reforzar los paneles de focos en el entorno PMREM nocturno (`env.js:150-156`) para que la pintura lacada de los autos refleje el paso bajo las torres de luz.
  3. Opcional en `media`/`alta`: un único `InstancedMesh` aditivo de halos/haces sutiles de farola (`depthWrite: false`, frustum culled).
- **Descartado por coste móvil:** luces puntuales o focales dinámicas por torre (`PointLight`/`SpotLight` × 40 postes destruiría el fillrate/shader budget en móviles de gama media).

---

### 1.5 Controles táctiles analógicos y ergonomía mobile-first

- **Ventaja ya existente en `physics.js:205-214`:** `CarPhysics.step()` **ya distingue entrada digital vs. analógica** (`const digital = sIn === 0 || Math.abs(sIn) === 1; rate = digital ? ... : 14;`), por lo que alimentar un `steer ∈ [-1, 1]` continuo desde un riel táctil encaja de forma nativa sin reescribir la física.
- **Modelo ergonómico validado de Fórmula Ultimate (`ui_race.gd:12-197`):**
  - Riel táctil en el tercio inferior izquierdo con zona muerta `STEER_DZ = 0,06`, tope total al `62 %` del recorrido (`STEER_FULL = 0,62`), exponente suave `STEER_EXP = 1,1`, y volante F1 visual sincronizado con `phys.steerInput` (comunica visualmente el "peso" del volante a alta velocidad).
  - Columna táctil alta a la derecha que permite **deslizar el pulgar entre FRENO y ACELERAR sin levantarlo** (`pointermove` evaluando hit-rect de ambos pedales).
  - **Overtake por doble toque (< 0,35 s) O swipe-up (≥ 36 px)** sobre ACELERAR sin soltar el gas (elimina el fallo de ritmo de doble toque en pantallas táctiles).
  - Opción **"Acelerar solo"** (aceleración automática salvo al frenar) y opción de alternar entre **Riel analógico** (default móvil) y **Botones** clásicos.
  - Respeto estricto de `env(safe-area-inset-*)` (Dynamic Island / barra de inicio en iPhone 16) y áreas táctiles mínimas ≥ 44×44 CSS px.

---

### 1.6 Formatos de audio e imagen (Safari iOS y Chrome Android)

| Medio | Formato recomendado | Compatibilidad verificada | Por qué NO otros formatos |
|---|---|---|---|
| **Música y SFX** | **AAC-LC en `.m4a`** (`audio/mp4`): música 96–128 kbps mono/estéreo (~350 KB para 31 s), SFX 64–96 kbps (~100 KB totales) | Safari iOS 14–18+, Chrome Android, Edge, Firefox, macOS/Windows (`<audio>` y `decodeAudioData`) | **OGG (Opus/Vorbis)** solo entró en Safari iOS **18.4** (rompe iOS ≤ 18.3). **WAV** pesa 2,9 MB (6× más). **MP3** introduce *encoder padding* que genera cortes en loops continuos (`menu_theme`, `scrape`, `crowd`). |
| **Texturas PBR CC0 y UI** | **WebP** (lossy q=82–88 para albedo/normal, lossless o q=90 para mapas con alfa/máscaras) | Safari iOS 14+, macOS Safari 14+, Chrome Android 32+, Firefox 65+, Edge 18+ | Reduce 21,4 MB de PNG CC0 a **~2,2–3,2 MB** sin decoder WASM ni dependencias. **KTX2/Basis** añade `basis_transcoder.wasm` (~450 KB) + toolchain `toktx`, injustificado para < 10 texturas estáticas. |

---

### 1.7 Bibliotecas externas y recursos GitHub evaluados

Principio rector: **cero dependencias innecesarias** (mantener `game/` 100 % estático y ligero).

| Recurso / Biblioteca | Licencia | Compatibilidad r170 | Decisión | Justificación |
|---|---|---|---|---|
| `three@0.170.0` addons locales (`node_modules/three/examples/jsm/csm/CSM.js`, `GLTFLoader.js`) | MIT | Nativa (misma versión) | **Solo si se justifica** (hoy NO requerido) | Ya presentes en `node_modules`; evitar vendorear `GLTFLoader` (110 KB) si se mantiene `car.js`. `CSM` solo se evaluaría en Etapa 7 si 1 sombra móvil no bastara. |
| `peerjs@1.5.5` (`web_online/peerjs.min.js`, 87 KB) | MIT | Total (JS puro, WebRTC) | **Sí — únicamente en Etapa 8** | Ya incluido en el ZIP de FU y acoplado a `fu-net.js` (63 L). Cero impacto en Etapas 0–7. |
| `simplex-noise` (npm/GitHub, ~2 KB gzip ESM) | MIT | Total | **No necesaria** | `textures.js` / `trackBuilder.js` ya disponen de `valueNoise`/`fbm` determinista sin dependencias. |
| `howler.js`, `cannon-es`, `rapier`, `three-custom-shader-material` | MIT / Apache-2 | — | **Descartadas** | Redundantes frente a `GameAudio`, `physics.js` y `onBeforeCompile`; aumentan peso y rompen la arquitectura actual. |
| Poly Haven / ambientCG CC0 (ya en ZIP FU) | CC0 1.0 | Total tras conversión WebP | **Sí — Etapa 0 y Etapa 3** | Mejoran drásticamente asfalto, grava y césped sin costes legales ni de runtime. |

---

## 2. Revisión y Ajuste de Prioridades

Alineado con los 9 objetivos inmediatos definidos tras la auditoría, separando claramente **bloqueantes técnicos (P0)** de **mejoras prioritarias (P1/P2)** y **extensiones posteriores (P3)**:

| Nivel | Ítem | Relación con objetivos | Naturaleza |
|---|---|---|---|
| **P0** | **Etapa 0:** Preparación/compresión offline de assets (`.m4a` y `.webp` con rugosidad separada) y contrato de calibración/naming | Prerrequisito de Etapas 1, 3 y 5 | Bloqueante técnico (evita +24 MB crudos y errores de canal/espacio de color) |
| **P0** | **Etapa 1:** Corrección del audio de impactos/colisiones + cooldown anti-saturación + música de menú + 4 sliders + mezcla por cámara + desbloqueo Safari iOS | **Objetivos 1 y 2** | Prioridad inmediata #1 (defecto audible actual + bloqueo de audio en iPhone) |
| **P0** | **Etapa 2:** Corrección del movimiento entrecortado (interpolación sub-paso `alpha`) y tambaleo visual (interpolación `slope`, desacople `bump`/ruedas, cámara amortiguada) | **Objetivo 3** | Prioridad inmediata #2 (defecto visual perceptible en cualquier hardware) |
| **P1** | **Etapa 3:** Realismo de escenarios, texturas PBR CC0 calibradas a sRGB/ACES, selector libre de Hora del Día e iluminación nocturna mejorada | **Objetivo 4** | Mejora visual troncal de producto |
| **P1** | **Etapa 4:** Controles mobile-first (riel analógico + volante visual + pedales deslizables + swipe-up Overtake + "Acelerar solo"), reglas móviles (3 advertencias, Modo Fantasma), PWA y branding **FÓRMULA ULTIMATE** | **Objetivo 5** | Clave para jugabilidad real en iPhone/Android e identidad definitiva |
| **P1** | **Etapa 5:** Incorporación de los 6 circuitos originales de Fórmula Ultimate (`tracks.json` → metros) | **Objetivo 6** | Contenido original completo de circuitos |
| **P1** | **Etapa 6:** Campeonato (10 fechas), Clasificación (1 vuelta fantasma), progresión, 4 mejoras × 3 niveles, récords y pinturas de garaje | **Objetivo 7** | Retención y bucle completo de producto |
| **P2** | **Etapa 7:** Optimización de rendimiento para celulares gama media y PC (OPT-02 chunking/culling de árboles y matas + limpieza per-frame) | **Objetivo 8** | Escalabilidad sostenida a 60 fps en gama media |
| **P3** | **Etapa 8:** Multijugador (Salas Online P2P con `fu-net.js` + `peerjs.min.js`) | **Objetivo 9** | Característica deseable **solo** tras consolidar Etapas 1–7 |

---

## 3. Roadmap Técnico Detallado por Etapas

### Etapa 0 — Preparación de Assets y Contrato de Integración (Offline)
- **Objetivo:** Convertir los recursos reutilizables de Fórmula Ultimate a formatos óptimos para web móvil (`.m4a` AAC-LC para audio; `.webp` + mapas de rugosidad separados para texturas CC0), limpiar restos de texto viejo (`ÁPEX`) donde aplique (DRS ya eliminado del juego por decisión de diseño), y dejar cerrada la decisión de catálogo de circuitos (¿6 originales solos o 6 originales + 12 existentes?).
- **Archivos a modificar:** Ninguno en código del juego (`game/js/*` intacto).
- **Archivos nuevos:**
  - `game/assets/audio/menu_theme.m4a`
  - `game/assets/audio/impact0.m4a`, `impact1.m4a`, `impact2.m4a`, `scrape.m4a`, `crowd.m4a`, `win.m4a`
  - `game/assets/textures/asphalt_albedo.webp`, `asphalt_rough.webp`, `asphalt_normal.webp`, `asphalt_macro.webp`
  - `game/assets/textures/grass_albedo.webp`, `grass_rough.webp`, `grass_normal.webp`
  - `game/assets/textures/gravel_albedo.webp`, `gravel_rough.webp`, `gravel_normal.webp`
  - `game/assets/icon.png`, `game/assets/logo.png` *(listos para Etapa 4)*
  - `LICENSES/CC0-assets.md` *(copia limpia de `CREDITOS_RECURSOS.md`)*
- **Recursos de Fórmula Ultimate necesarios:** `audio/musica/menu_theme.wav`, `audio/efectos/{impact0..2,scrape,crowd,win}.wav`, `texturas/mundo/*.png`, `interfaz/{icon,logo}.png`, `CREDITOS_RECURSOS.md`.
- **Dependencias:** Ninguna (parte directamente de `v0.1.0-prototype`).
- **Riesgos técnicos:** Artefactos de compresión en `normalMap` (usar WebP lossless o q≥92 para normales); silencio de padding en loops (verificar continuidad sin clic de `menu_theme.m4a` y `scrape.m4a`).
- **Pruebas automatizadas:** Script de verificación de formatos, dimensiones, ausencia de errores de decodificación en Chromium (`AudioContext.decodeAudioData` + `Image.decode`) y presupuesto total < 5 MB.
- **Pruebas manuales (PC y celular):** Reproducción en loop de `menu_theme.m4a` y `impact0..2.m4a` en Chrome PC y Safari iOS.
- **Criterios objetivos de aceptación:** Peso total de `game/assets/` ≤ 4,5 MB; 100 % de los archivos decodifican en Chromium y Safari; `git diff v0.1.0-prototype -- game/js` vacío.
- **Checkpoints Git:** Entrada `v0.1.0-prototype` → Salida `v0.1.1-assets-prep`.

---

### Etapa 1 — Corrección del Audio de Impactos, Música de Menú y Sistema de Sonido
- **Objetivo:** Corregir la calidad de impactos y colisiones (eliminar ruido metálico estridente y ráfagas que saturan el compresor), agregar roce continuo con muro, música del menú con crossfade, ambiente de público y fanfarria de victoria, 4 sliders independientes de volumen, mezcla por cámara y desbloqueo de audio Safari iOS.
- **Archivos a modificar:**
  - `game/js/audio.js` (buses `master`/`musicBus`/`engineBus`/`fxBus`, cargador perezoso de buffers `.m4a` con fallback seguro a síntesis si falta un archivo, cooldown mínimo `>= 140 ms` en `impact()`, curva de impacto con muestras `impact0..2` + cuerpo grave controlado, bucle `scrape` por `wallContact`, `crowd` ambiental, fanfarria `win`, perfiles `MIXES` por cámara, `navigator.audioSession.type = 'playback'` en iOS, guard `if (!this.ctx) return` en `tone()`).
  - `game/js/main.js` (conectar `audio.setCameraMix(race.cam)`, música en menú/garaje/resultados y fade-out al entrar a carrera, `audio.win()` en P1, `audio.setVolumes(...)`, desbloqueo en `pointerdown`/`touchstart`, pasar `wallContact` a `audio.update`).
  - `game/index.html` y `game/css/style.css` (4 deslizadores en `#settings`: General, Música, Motor, Efectos).
- **Archivos nuevos:** Ninguno (consume los `.m4a` de Etapa 0).
- **Recursos de Fórmula Ultimate necesarios:** `.m4a` generados en Etapa 0 + referencia de curvas/mezclas de `referencia_godot/scripts/audio.gd` (`MIXES`).
- **Dependencias:** Etapa 0.
- **Riesgos técnicos:** En Safari iOS, decodificar todos los `.m4a` en paralelo al primer toque puede causar micro-stutter (mitigar decodificando `menu_theme` primero y SFX en secuencia ligera); si falla la red/carga, nunca bloquear `startRace()`.
- **Pruebas automatizadas:**
  - `node --check game/js/audio.js game/js/main.js`
  - Test de estrés de colisiones: 20 eventos `impact()` en 500 ms deben respetar cooldown sin saturación ni excepciones WebAudio.
  - Test de transición Menú (música ON) → Carrera (música fade-out a 0) → Pausa (silencio motor) → Resultados (música ON) → Menú.
  - Regresión `phase1_final_audit_test.mjs` (12/12) y `playable_assessment.mjs`.
- **Pruebas manuales (PC y celular):**
  - Chocar contra muro y contra rivales a baja/media/alta velocidad: impacto seco con cuerpo grave, sin chasquido chillón ni *pumping* del motor; roce prolongado suena continuo.
  - iPhone con interruptor de silencio activado (Safari iOS): música y motor suenan tras el primer toque.
  - Cambiar cámara (`C` o botón táctil): diferencia audible entre Cabina (más grave + MGU) y Persecución (más escape/petardeo).
- **Criterios objetivos de aceptación:** 0 errores WebAudio en consola; cooldown de impactos activo (`≥ 140 ms`); 4 sliders persistidos en `localStorage` y efectivos en tiempo real; música se detiene/atenúa a 0 al iniciar carrera y retoma en menús; Phase 1 12/12 verde.
- **Checkpoints Git:** Entrada `v0.1.1-assets-prep` → Salida `v0.2.0-audio`.

---

### Etapa 2 — Estabilidad Visual de Vehículos y Suavizado de Cámara (Sin Alterar Física)
- **Objetivo:** Eliminar el movimiento entrecortado (judder) y el tambaleo de los autos y la cámara a alta velocidad mediante interpolación puramente visual y desacople de vibraciones, preservando idénticas las ecuaciones de `physics.js` y `ai.js`. Aprovechar para añadir brillo térmico de discos de freno como feedback visual limpio (el flap móvil trasero `drsFlap` se eliminó junto con el DRS).
- **Archivos a modificar:**
  - `game/js/main.js` (guardar `prevPos`/`prevHeading` por auto antes del paso fijo `while (acc >= FIXED)`, pasar `alpha = acc / FIXED` a `animateCar()` y `updateCamera()`; amortiguar cámara de persecución con resorte crítico y reducir amplificación Z de `roll` y ruido sobre asfalto).
  - `game/js/car.js` (interpolar `slope` entre `index` e `index + 1` con `phys.frac` + filtro temporal `model._visSlope`; anclar `model.root.position.y` a la altura suave de pista para que ruedas y sombra no floten; limitar vibración de pianos a `model.body.position.y`; emisión de calor de frenos sin aumentar draw calls).
  - `game/js/physics.js` *(cambio mínimo no-físico si hiciera falta exponer `this.y` limpia junto a `this.pos.y` o mantener `pos.y = this.y` y pasar `this.suspension` solo a la capa visual; 0 cambios a fuerzas, velocidades, agarre, vueltas ni tiempos)*.
- **Archivos nuevos:** Ninguno.
- **Recursos de Fórmula Ultimate necesarios:** Fórmulas de cámara de `FORMULA_ULTIMATE_FISICAS_Y_SISTEMAS.md` (§7) y curva de calor de frenos de `referencia_godot/scripts/car_fx.gd`.
- **Dependencias:** Etapa 1 (independiente a nivel de código, pero ordenada después para mantener checkpoints lineales).
- **Riesgos técnicos:** Desfase visual en `respawn()` o reinicio si no se reinicia `prevPos = pos` y `prevHeading = heading` (mitigar reseteando `prev*` en `placeOnGrid()` y `respawn()`); cambio de `pos.y` no debe afectar `track.nearest()` en puentes de Suzuka (`physics.js:154` ya usa `this.y`, no `this.pos.y`).
- **Pruebas automatizadas:**
  - Test de determinismo físico: vuelta de IA en Monza y Spa antes vs. después de Etapa 2 → tiempo de vuelta y trayectoria idénticos (`Δ < 0,01 s`).
  - Test de continuidad visual: muestrear `model.root.position` y `model.body.rotation.x` a 60 Hz y 75 Hz variables verificando ausencia de escalones discretos de `slope` y `alpha ∈ [0, 1]`.
  - Regresión `phase1_final_audit_test.mjs` (12/12) + `playable_assessment.mjs` + `npm run verify:quick`.
- **Pruebas manuales (PC y celular):**
  - Conducir a > 300 km/h en recta de Monza, Eau Rouge (Spa) y túnel de Montecarlo en las 4 cámaras: movimiento fluido sin micro-saltos, ruedas firmes en el asfalto, cero tambaleo molesto en T-cam y cabina.
  - Subir a pianos a 200 km/h y presionar `R` (respawn): sin teletransporte interpolado extraño.
- **Criterios objetivos de aceptación:** Diferencia de tiempos físicos de IA ≤ 0,01 s vs. `v0.1.0-prototype`; 0 escalones discretos de cabeceo en rampas; draw calls de `car.js` ≤ 7 en LOD alto; 0 regresiones Phase 1.
- **Checkpoints Git:** Entrada `v0.2.0-audio` → Salida `v0.3.0-visual-stability`.

---

### Etapa 3 — Realismo de Escenarios, Materiales PBR CC0, Iluminación Nocturna y Hora del Día
- **Objetivo:** Elevar notablemente el realismo visual de asfalto, césped, grava e iluminación integrando las texturas PBR CC0 convertidas a WebP, calibradas al flujo lineal sRGB + ACES de Three.js r170, añadiendo selector libre de Hora del Día en cualquier circuito y reforzando la iluminación nocturna sin luces dinámicas.
- **Archivos a modificar:**
  - `game/js/textures.js` *(añadir loaders cacheados con `userData.shared = true` para WebP PBR con fallback procedural si falla carga; **NO modificar `alphaTex()`, `simTreeAtlas()` ni `grassTuftTexture()`**)*.
  - `game/js/trackBuilder.js` (aplicar PBR CC0 + mezcla doble escala anti-tiling vía `onBeforeCompile` en `road`, actualizar `ground`/`gravel`/`grass` en `media`/`alta` manteniendo `MeshLambertMaterial` ligero en `baja`; mejorar contraste/cobertura de `pista_charcos` y halos en `noche`).
  - `game/js/env.js` (calibrar exposición/ambiente y PMREM nocturno con bandas de focos para reflejos en carrocería; soportar override de `hora` elegido por el jugador en cualquier pista).
  - `game/js/main.js` y `game/index.html` (selector de Hora del Día `Auto / Día / Atardecer / Crepúsculo / Noche` en `#tracks`, persistido en `localStorage`).
- **Archivos nuevos:** Ninguno (usa los `.webp` de Etapa 0).
- **Recursos de Fórmula Ultimate necesarios:** Texturas PBR CC0 WebP de Etapa 0 + referencia matemática de `referencia_godot/shaders/world_asphalt.gdshader` y `world_ground.gdshader`.
- **Dependencias:** Etapa 0 y Etapa 2.
- **Riesgos técnicos:**
  - Violación de Phase 1 si alguna `TextureLoader` no marca `userData.shared = true` → fugas o texturas negras en la 2ª carrera.
  - Carga asíncrona de WebP vs. `buildTrack()` síncrono → precargar y resolver promesas durante `#loading` (`startRace()` ya es `async`!).
  - Sobrecarga de VRAM o shader compilation stutter en `baja` → activar PBR completo solo en `media`/`alta` y mantener `baja` ultraligero.
- **Pruebas automatizadas:**
  - `opt01a_alphatex_harness.mjs verify` (0 diffs), `opt01b_verify.mjs` (hash `184e869d6e7ecbbd`), `opt05a_verify.mjs verify` (0 diffs, 1 gen) — confirmar preservación exacta de optimizaciones congeladas.
  - `phase1_final_audit_test.mjs` (12/12, 6+ carreras consecutivas cambiando horarios, 0 fugas GPU, `glErr = 0`).
  - Smoke test de los 4 horarios (`dia`, `atardecer`, `crepusculo`, `noche`) × 3 calidades (`baja`, `media`, `alta`) sin errores de compilación GLSL.
- **Pruebas manuales (PC y celular):**
  - Inspección visual de Monza de día, Spa al atardecer y Marina Bay / Monza de noche: sin tiling repetitivo en asfalto, colores naturales sin zonas empastadas negras, pista claramente legible bajo los focos nocturnos.
- **Criterios objetivos de aceptación:** 0 errores WebGL/shader; 0 fugas GPU tras 6 carreras; todas las texturas externas cacheadas con `userData.shared === true`; optimizaciones OPT-01A/01B/05A 100 % intactas; selector de hora funcional en todos los circuitos.
- **Checkpoints Git:** Entrada `v0.3.0-visual-stability` → Salida `v0.4.0-visuals-lighting`.

---

### Etapa 4 — Controles Mobile-First, Ergonomía Táctil, Reglas Móvil, PWA y Branding
- **Objetivo:** Llevar la experiencia táctil al nivel mobile-first probado en Fórmula Ultimate (riel analógico continuo + volante F1 visual, cambio de pedal deslizando el pulgar, swipe-up para Overtake, "Acelerar solo", opción de HUD minimalista), implementar reglas más amigables en móvil (3 advertencias de límites de pista, empujón inicial en Overtake + aero activa, Modo Fantasma), habilitar PWA instalable y adoptar el nombre/logo definitivo **FÓRMULA ULTIMATE**.
- **Archivos a modificar:**
  - `game/js/main.js` (controlador táctil del riel analógico `STEER_DZ=0.06, FULL=0.62, EXP=1.1`, volante visual, deslizamiento entre pedales, swipe-up Overtake, `autoGas`, opción esquema táctil `riel`/`botones`, selector Modo `Real / Fantasma`, selector FOV `56/62/70`, toggle HUD compacto, vibración háptica segura `navigator.vibrate?.()`, branding FÓRMULA ULTIMATE).
  - `game/js/physics.js` y `game/js/ai.js` (modo `ghost`: omitir `resolveCarCollisions` y evasión lateral; 3 advertencias antes de penalidad proporcional; empujón inicial Overtake y bonus de aero activa en recta).
  - `game/index.html` y `game/css/style.css` (nuevo layout táctil mobile-first respetando safe-areas, enlace a `manifest.webmanifest`, `favicon.ico`, logo `FÓRMULA ULTIMATE`, nuevos toggles en `#settings`).
- **Archivos nuevos:** `game/manifest.webmanifest`, `game/favicon.ico` (más `game/assets/icon.png` y `logo.png` de Etapa 0).
- **Recursos de Fórmula Ultimate necesarios:** Referencia exacta de `referencia_godot/scripts/ui_race.gd` y `race.gd`, `interfaz/logo.png`, `interfaz/icon.png`.
- **Dependencias:** Etapas 0, 1 y 2 (puede convivir antes o después de Etapa 3; se ubica aquí para que los controles se prueben ya con estabilidad visual y audio corregidos).
- **Riesgos técnicos:** Regresión de teclado/mando en PC al añadir el riel táctil; conflicto de gestos del navegador móvil (pull-to-refresh, swipe-back de Safari iOS → mitigar con `touch-action: none` y márgenes de safe-area); no ocultar el minimapa si cabe en iPhone 16 horizontal (`852×393`).
- **Pruebas automatizadas:**
  - Test Playwright con viewport iPhone 16 (`390×844` vertical → `#rotate`; `844×390` horizontal → `PointerEvent` sobre riel analógico produciendo `steer ∈ (-1, 1)` continuo, drag de gas a freno sin `pointerup`, swipe-up activando Overtake).
  - Test de Modo Fantasma (2 autos superpuestos no generan impulso ni evento `'contacto'`) y test de 3 advertencias (advertencias 1–3 sin penalidad, 4ª suma penalidad).
  - Regresión de teclado (`W/A/S/D`, flechas, `C`, `R`, `Esc`), `phase1_final_audit_test.mjs` y `verify:quick`.
- **Pruebas manuales (PC y celular):**
  - Prueba obligatoria en **iPhone 16 Safari** (y Android si está disponible): girar suave en curvas largas con el riel, deslizar de acelerador a freno, activar Overtake con swipe-up y doble toque, instalar como acceso directo en pantalla de inicio (PWA), verificar ausencia de scroll/zoom accidental.
- **Criterios objetivos de aceptación:** 0 errores de consola (incluyendo fin del 404 de `/favicon.ico`); conducción analógica continua verificada en táctil; 0 regresiones en teclado/mando; PWA válida según manifest; Phase 1 12/12 verde.
- **Checkpoints Git:** Entrada `v0.4.0-visuals-lighting` → Salida `v0.5.0-mobile-first`.

---

### Etapa 5 — Incorporación de los 6 Circuitos Originales de Fórmula Ultimate
- **Objetivo:** Recuperar los 6 circuitos 100 % originales (`parque`, `puerto`, `sierra`, `ventoso`, `bosque`, `dunas`) desde `datos/tracks.json`, adaptándolos al sistema de coordenadas y escala en metros de APEX GP con generación completa de escenarios, temas, zonas de Overtake y validación de trazado para `physics.js` + `ai.js`.
- **Archivos a modificar:**
  - `game/js/tracks.js` (registrar los 6 circuitos originales — junto con los existentes o como calendario principal según decisión de Etapa 0 — con sus temas, anchos, paredes y zonas Overtake).
  - `game/js/trackBuilder.js` (soportar marcas/temas específicos de los 6 circuitos: lago del Parque, puerto/marina de Puerto Real, montañas de Sierra Verde, aeródromo de Llanura Ventosa, bosque denso de Bosque Alto, dunas/pueblo de Dunas Doradas, respetando el presupuesto de draw calls).
  - `game/js/main.js` (mostrar planos/récords por pista en `#tracks`).
- **Archivos nuevos:**
  - `game/data/fu_tracks.json` (copia exacta o versión escalada a metros de `datos/tracks.json` con metadatos limpios).
  - `game/js/fuTracks.js` (adaptador determinista `u → metros`, inversión/orientación de ejes al convenio `+Z`/`-X` de APEX GP, suavizado mínimo de radios ≥ 16 m para `physics.js` y mapeo de `th` → `tema`).
- **Recursos de Fórmula Ultimate necesarios:** `datos/tracks.json`, `datos/curvas_detectadas.json`, capturas `img/circuitos/*.jpg` y `planos_circuitos/*.png` como referencia visual.
- **Dependencias:** Etapas 2 y 3 (estabilidad visual + materiales PBR).
- **Riesgos técnicos:**
  - Plegado de muros interiores en curvas cerradas (`sierra`, `puerto`) o atascos de IA en la horquilla de 81° de Puerto Real y el rizo de 112° de Ventoso.
  - Diferencia de duración de vuelta si la escala `u → m` no se calibra (objetivo original: vueltas ágiles de 37–55 s para partidas cortas móviles).
- **Pruebas automatizadas:**
  - Script Node/Playwright `fu_tracks_sim_test.mjs` (análogo a `sim_test.gd`): los 10 coches de IA completan 3 vueltas en cada uno de los 6 circuitos sin atascos (`progress` creciente), sin NaN, sin paredes invisibles y con tiempos de vuelta dentro del rango esperado.
  - `phase1_final_audit_test.mjs` extendido con rotación por los circuitos de FU (0 fugas GPU).
- **Pruebas manuales (PC y celular):**
  - Correr 1–2 vueltas en cada uno de los 6 circuitos comprobando visibilidad de curvas, pianos, barreras, minimapa y ritmo de IA.
- **Criterios objetivos de aceptación:** 6/6 circuitos completan 3 vueltas limpias con IA en test automático; 0 errores de consola/WebGL; 0 paredes invisibles; 0 fugas GPU entre cambios de circuito.
- **Checkpoints Git:** Entrada `v0.5.0-mobile-first` → Salida `v0.6.0-fu-circuits`.

---

### Etapa 6 — Campeonato (10 Fechas), Clasificación, Progresión y Mejoras
- **Objetivo:** Portar el bucle completo de Campeonato de Fórmula Ultimate (`champ.gd`): 10 fechas con circuitos y horarios variados, Clasificación de 1 vuelta en Modo Fantasma para ordenar la grilla, Carrera de 3 vueltas con colisiones, sistema de puntos (25-18-15-12-10-8-6-4), 4 categorías de mejoras (Frenos, Neumáticos, Motor y combustible, Alerón — 3 niveles c/u), progresión de IA, persistencia en `localStorage`, nombre de piloto y 10 pinturas de garaje.
- **Archivos a modificar:**
  - `game/js/main.js` (flujo Home → `#champ` → Clasificación → Resultados Qualy → Carrera → Resultados + Puntos/Mejoras → Siguiente fecha; persistencia `apexgp.champ`; selector de pinturas en `#garage` y nombre de piloto).
  - `game/js/physics.js` (aceptar objeto opcional `upgrades = { brake, tyre, power, wing }` con multiplicadores pequeños y acotados +1–2 % por nivel sin desestabilizar la curva del neumático).
  - `game/js/ai.js` (aceptar `skillAdd` por fecha de campeonato y reflejar mejoras de la IA).
  - `game/index.html` y `game/css/style.css` (pantalla `#champ` con tabla de campeonato, calendario, panel de 4 mejoras y botón de sesión siguiente; acceso desde menú principal).
- **Archivos nuevos:** `game/js/champ.js`.
- **Recursos de Fórmula Ultimate necesarios:** Referencia exacta de `referencia_godot/scripts/champ.gd`, `ui_champ.gd` y capturas `img/interfaz/champ_mid.png`, `m_garage.png`.
- **Dependencias:** Etapa 4 (Modo Fantasma) y Etapa 5 (los 6 circuitos del calendario de 10 fechas).
- **Riesgos técnicos:** Corrupción de estado si el jugador cierra la pestaña entre Clasificación y Carrera (mitigar guardando estado atómico tras cada sesión y validando esquema al leer `localStorage`); desbalanceo si las mejoras se acumulan con stats muy dispares entre equipos (en Campeonato, igualar coche base o acotar stats para mantener carreras reñidas como en FU).
- **Pruebas automatizadas:**
  - Test unitario Node de `champ.js`: ciclo completo de 10 fechas (qualy → orden de grilla → carrera → reparto de puntos → compra de mejoras → límite nivel 3 → gasto de IA → serialización/recarga `localStorage` → finalización y reinicio).
  - Test E2E Playwright: completar Fecha 1 (Qualy 1 vta fantasma + Carrera 3 vtas), comprar 1 mejora, recargar página y verificar persistencia en Fecha 2.
- **Pruebas manuales (PC y celular):**
  - Jugar una fecha completa de Campeonato en móvil y escritorio: verificar claridad de la tabla, sensación de mejora al subir nivel, y que el botón de continuar retome exactamente donde quedó.
- **Criterios objetivos de aceptación:** 10/10 fechas simulables sin corrupción de estado; clasificación fija la grilla real de carrera; mejoras modifican parámetros de `CarPhysics` dentro de ±6 %; `phase1_final_audit_test.mjs` 12/12 verde.
- **Checkpoints Git:** Entrada `v0.6.0-fu-circuits` → Salida `v0.7.0-championship`.

---

### Etapa 7 — Optimización de Rendimiento para Celulares Gama Media y PC
- **Objetivo:** Garantizar fluidez estable (objetivo 60 fps en iPhone 16 y PC; 30–60 fps estables en Android gama media sin sobrecalentamiento ni picos de GC) mediante optimizaciones quirúrgicas del *Phase 2 Performance Audit* que preservan la calidad visual.
- **Archivos a modificar:**
  - `game/js/trackBuilder.js` (**OPT-02:** dividir los 6.000 árboles y 6.000 matas en chunks espaciales con `frustumCulled = true`, bounding spheres ajustados, distancia de corte de matas similar a los 320 u de FU y restricción de shadow-casting a árboles cercanos).
  - `game/js/fx.js` (omitir uploads de partículas cuando 0 partículas están vivas; acotar `setDrawRange` en `SkidMarks`).
  - `game/js/textures.js` *(**OPT-05B/C opcional** solo sobre `smokeParticle()`/`softParticle()`/`waterNormalTexture()` — **sin tocar `alphaTex()`, `simTreeAtlas()` ni `grassTuftTexture()`**)*.
  - `game/js/main.js` (evitar allocs/innerHTML redundantes en `updateHUD()` y afinar perfiles `baja`/`media`/`alta` + batería 30 fps opcional).
- **Archivos nuevos:** Ninguno.
- **Recursos de Fórmula Ultimate necesarios:** Referencia de rangos de culling/bloques de `FORMULA_ULTIMATE_INVENTARIO_COMPLETO.md` (§7).
- **Dependencias:** Etapas 3 y 5 (debe perfilarse sobre los escenarios PBR y circuitos finales, no antes).
- **Riesgos técnicos:** Pop-in visible si los radios de chunk/bounding sphere están mal calculados; regresiones de `disposeObject()` al cambiar `InstancedMesh` único por grupo de chunks (deben pasar Phase 1 12/12 sin fugas).
- **Pruebas automatizadas:**
  - Benchmark comparativo antes/después: draw calls, triángulos renderizados por frame, tiempo de construcción de pista, delta de heap JS y conteo de objetos WebGL vivos.
  - Regresión completa: `phase1_final_audit_test.mjs` (12/12), `opt01a_alphatex_harness.mjs`, `opt01b_verify.mjs`, `opt05a_verify.mjs`, `playable_assessment.mjs`, `npm run verify:quick`.
- **Pruebas manuales (PC y celular):**
  - Prueba real de temperatura y estabilidad de FPS durante 3 carreras seguidas en **iPhone 16**, **Android gama media** y **PC con GPU integrada** *(no usar SwiftShader para juzgar FPS reales)*.
- **Criterios objetivos de aceptación:** Reducción medible ≥ 40 % en instancias/triángulos sometidos a GPU por frame en cámara de persecución; 0 pop-in brusco; 0 fugas GPU; OPT-01A/01B/05A intactos.
- **Checkpoints Git:** Entrada `v0.7.0-championship` → Salida `v0.8.0-performance`.

---

### Etapa 8 — Multijugador: Salas Online P2P (Solo tras Consolidar Etapas 1–7)
- **Objetivo:** Incorporar el modo **03 Online: sala con amigos** (código de 5 letras, hasta 4 jugadores, modo fantasma, anfitrión elige pista/vueltas/hora, estado a 15 Hz e interpolación 150 ms atrás) reutilizando directamente `fu-net.js` y `peerjs.min.js`.
- **Archivos a modificar:**
  - `game/js/main.js` (flujo de sala, sincronización de lobby/largada, pose interpolada de autos remotos, manejo limpio de desconexiones y `leave()` en `endRace()`/`pagehide`).
  - `game/index.html` y `game/css/style.css` (pantalla `#online` y botón en menú principal).
  - `scripts/check-vendor.mjs` (registrar `peerjs.min.js` en la verificación de vendor).
- **Archivos nuevos:**
  - `game/vendor/peerjs.min.js` (MIT, desde `web_online/peerjs.min.js`)
  - `LICENSES/peerjs-MIT.txt`
  - `game/js/net.js` (módulo ESM limpio que encapsula `fu-net.js` + buffer de interpolación 150 ms y timeouts de reconexión/error).
- **Recursos de Fórmula Ultimate necesarios:** `web_online/fu-net.js`, `web_online/peerjs.min.js`, referencia de `referencia_godot/scripts/net.gd`, `hud.gd` (`net_*`) y `race.gd` (`_setup_net`).
- **Dependencias:** Etapas 4 (Modo Fantasma), 5 (circuitos) y 7 (rendimiento consolidado). **Bloqueada hasta que Etapas 1–7 estén aprobadas.**
- **Riesgos técnicos:**
  - Broker público `0.peerjs.com` puede caerse o tener latencia; sin servidor **TURN**, conexiones entre dos celulares en 4G/5G detrás de NAT simétrico fallarán.
  - Desincronización de salida si un cliente tarda más en construir la pista (mitigar con handshake `ready` antes de iniciar semáforo).
- **Pruebas automatizadas:**
  - Test Playwright con 2 contextos simultáneos (anfitrión + invitado) usando señalización local o mock de transporte: crear sala → unirse con código → handshake `ready` → largar → completar 1 vuelta → resultados consistentes → salir sin errores ni fugas GPU.
- **Pruebas manuales (PC y celular):**
  - 2 navegadores en PC en la misma red; 1 PC + 1 celular en Wi-Fi; 2 celulares en redes móviles distintas (documentar si se requiere TURN antes de abrir a producción).
- **Criterios objetivos de aceptación:** Sala de 2–4 jugadores completa una carrera en modo fantasma sin congelamientos; desconexión de un jugador no cuelga la carrera; 0 impacto en modo offline/single-player cuando no se usa Online.
- **Checkpoints Git:** Entrada `v0.8.0-performance` → Salida `v0.9.0-online`.

---

## 4. Mapa de Dependencias y Secuencia Recomendada

```text
v0.1.0-prototype (CONGELADO)
   │
   ▼
[Etapa 0] Assets offline (.m4a + .webp PBR + decisiones) ──► v0.1.1-assets-prep
   │
   ├──► [Etapa 1] Audio impactos + Música + 4 sliders + iOS Unlock ──► v0.2.0-audio
   │       │
   │       ▼
   │    [Etapa 2] Estabilidad visual auto + cámara (sin cambiar física) ──► v0.3.0-visual-stability
   │       │
   │       ▼
   │    [Etapa 3] Escenarios PBR CC0 + Luz nocturna + Hora del día ──► v0.4.0-visuals-lighting
   │       │
   │       ▼
   │    [Etapa 4] Controles mobile-first + Reglas móvil + Fantasma + PWA + Branding ──► v0.5.0-mobile-first
   │       │
   │       ▼
   │    [Etapa 5] 6 Circuitos originales de Fórmula Ultimate ──► v0.6.0-fu-circuits
   │       │
   │       ▼
   │    [Etapa 6] Campeonato 10 fechas + Qualy + Progresión + Mejoras ──► v0.7.0-championship
   │       │
   │       ▼
   │    [Etapa 7] Rendimiento móvil gama media + PC (OPT-02 + limpieza) ──► v0.8.0-performance
   │       │
   │       ▼
   │    [Etapa 8] Salas Online P2P (solo tras consolidar Etapas 1–7) ──► v0.9.0-online
```

---

## 5. Estrategia Global de Pruebas y Preservación de Checkpoints

### Reglas de disciplina Git y regresión
1. **Inmutabilidad:** `v0.1.0-prototype` nunca se reescribe ni se mueve. Cada etapa se desarrolla sobre el tag anterior y cierra con su propio tag anotado solo tras pasar sus criterios de aceptación.
2. **Batería de regresión obligatoria al cerrar TODA etapa:**
   - `node --check game/js/*.js`
   - `npm run check:vendor`
   - `phase1_final_audit_test.mjs` (12/12, 0 fugas GPU, 0 errores WebGL)
   - `opt01a_alphatex_harness.mjs verify`, `opt01b_verify.mjs`, `opt05a_verify.mjs verify` (si se tocó `textures.js` o el ciclo de carga)
   - `playable_assessment.mjs` (flujo completo PC + viewport iPhone 16)
   - `npm run verify:quick` *(documentando aparte el flake preexistente de doble toque Overtake bajo SwiftShader si ocurre)*
3. **Separación de pruebas automatizadas vs. hardware real:**
   - Las pruebas Playwright/SwiftShader validan lógica, ciclo de vida GPU, ausencia de errores y contratos funcionales, **nunca** FPS reales ni tacto/audio físico.
   - Las pruebas de **Etapas 1, 2, 4, 7 y 8** requieren validación manual explícita en **PC con GPU real** y **celular real (iPhone 16 Safari y/o Android gama media)** antes de dar el salto a producción.

---

## 6. Primera Tarea Concreta Recomendada

Una vez que des tu aprobación explícita, la primera tarea ejecutable más segura, rápida y de mayor retorno inmediato es:

> **Paquete de arranque: Etapa 0 (subconjunto audio) + Etapa 1 — Corrección del audio de impactos, música del menú, 4 sliders, mezcla por cámara y desbloqueo iOS Safari.**

**Por qué empezar aquí:**
1. Atiende directamente tus prioridades **#1 y #2** desde el primer commit.
2. Tiene **cero acoplamiento** con la física, los materiales PBR, los circuitos o los controles táctiles.
3. No toca ninguno de los archivos con optimizaciones gráficas congeladas (`textures.js`, `car.js`, `env.js`, `fx.js`, `trackBuilder.js`), minimizando a casi cero el riesgo de regresión.
4. Deja listo el desbloqueo de audio en Safari iOS antes de las pruebas en celular de las etapas siguientes.
