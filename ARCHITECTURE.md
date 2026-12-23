# Arquitectura técnica — APEX GP

## Visión general

- **Tipo:** aplicación web estática, de una sola página. Usa módulos ES nativos y un `importmap`. No hay bundler, transpilación ni backend.
- **Motor gráfico:** Three.js r170 (WebGL 2), incluido en `game/vendor/`.
- **Recursos 100 % procedurales:**
  - Texturas dibujadas en `<canvas>` al arrancar.
  - Geometría de coches, circuitos y escenario generada por código.
  - Sonido sintetizado con WebAudio.
  - **No hay archivos de imagen, modelo 3D ni audio.**
- **Único recurso externo:** la fuente Titillium Web, desde Google Fonts.
- **Persistencia:** `localStorage`, con las claves `apexgp.*`.
- **Idioma:** todo el texto visible está en español, dentro de `index.html` y `main.js`.

## Mapa de módulos

```mermaid
graph TD
  HTML[index.html<br/>DOM menús/HUD/táctil + importmap] --> MAIN
  CSS[css/style.css] -.estilo.-> HTML
  MAIN[main.js<br/>bucle, pantallas, carrera,<br/>cámaras, HUD, entrada, calidad]
  MAIN --> TRACKS[tracks.js<br/>TRACKS ×12, TEAMS ×10]
  MAIN --> TB[trackBuilder.js<br/>malla de pista y escenario]
  MAIN --> CAR[car.js<br/>modelo de monoplaza + LOD]
  MAIN --> PHY[physics.js<br/>PHYS, CarPhysics, colisiones]
  MAIN --> AI[ai.js<br/>AIDriver]
  MAIN --> AUD[audio.js<br/>GameAudio WebAudio]
  MAIN --> FX[fx.js<br/>posprocesado, partículas, frenadas]
  MAIN --> ENV[env.js<br/>cielo, luces, niebla, IBL]
  MAIN --> TEX[textures.js<br/>texturas en canvas]
  TB --> TEX
  TB --> PHY
  TB --> ENV
  TB --> BGU[addons/utils/BufferGeometryUtils]
  CAR --> TEX
  CAR --> BGU
  CAR --> RBG[addons/geometries/RoundedBoxGeometry]
  ENV --> TEX
  FX --> TEX
  FX --> PASS[addons/postprocessing/Pass<br/>FullScreenQuad]
  AI --> PHY
  THREE[(vendor/three.module.js r170)]
  MAIN & TB & CAR & PHY & AI & FX & ENV & TEX --> THREE
```

- `tracks.js` y `audio.js` no importan nada.
- Solo 3 de los 18 addons de `vendor/addons/` se importan en tiempo de ejecución: `BufferGeometryUtils`, `RoundedBoxGeometry` y `Pass` (`FullScreenQuad`).
- Los otros 15 son restos de la primera ronda, cuando se usaban `EffectComposer`, `UnrealBloomPass`, `SMAA`, `Sky`, `Reflector`, `Lensflare` y `RoomEnvironment`. Se conservan porque formaban parte del proyecto publicado y no deben omitirse (ver `INVENTORY.md`).

## Módulos

| Módulo | Líneas | Responsabilidad | API pública |
|---|---|---|---|
| `main.js` | 1344 | Arranque, almacenamiento, ajustes y calidad, resolución dinámica, pantallas y menú, garaje (showroom 3D), selección de circuito, entrada (teclado, mando, táctil, doble toque), orientación, carrera (fases, paso fijo), cámaras, HUD, minimapa, torre de posiciones, avisos y penalizaciones, resultados y trayectoria | `window.__game` (pruebas) |
| `tracks.js` | 140 | Datos de los 12 circuitos: polilínea central, perfil de cotas, ancho, vueltas, hora del día, tema visual, agua. Datos de los 10 equipos: colores, piloto, número, estadísticas | `TRACKS`, `TEAMS`, `ESCALA` |
| `trackBuilder.js` | 1317 | A partir de un `def` de `TRACKS`: remuestrea la línea, calcula tangentes, normales y curvatura, la trazada ideal y el perfil de velocidad. Construye la malla de asfalto, pianos, escapatorias, muros, vallas, parrilla, pórtico y semáforo, gradas, boxes, edificios, árboles (atlas de 8 especies en tarjetas instanciadas), agua, barcos y focos nocturnos. Ajusta la densidad según la calidad | `buildTrack(def, quality)` → `track` |
| `car.js` | 1101 | Monoplaza procedural: casco por *loft*, alerones con perfil aerodinámico, halo, pontones, fondo plano, ruedas y neumáticos por compuesto. Librea por equipo pintada en canvas. 3 niveles de detalle (≈22,8 k / 5,3 k / 1,3 k triángulos). Animación de ruedas, dirección y luz de lluvia | `buildCar(team, {isPlayer, compound})`, `animateCar(model, phys, dt, time)`, `carStats()` |
| `physics.js` | 624 | Constantes `PHYS`. Coche con dos ejes, neumáticos con curva de agarre y deriva, transferencia de carga, carga aerodinámica, motor con 8 marchas y limitador, frenada con reparto y ABS, control de tracción, marcha atrás. Contacto con muros y pianos, límites de pista y penalización, modo adelantamiento, vueltas y tiempos. Colisiones entre coches | `PHYS`, `CarPhysics`, `resolveCarCollisions(cars)` |
| `ai.js` | 360 | Pilotos IA: trazada (en caché por pista), perfil de velocidad según la pericia, adelantamiento por huecos, defensa, errores aleatorios, recuperación tras atascos, uso del modo adelantamiento | `AIDriver(phys, skill, seed).control(...)` |
| `env.js` | 208 | Ajustes de iluminación por hora (`dia`, `atardecer`, `crepusculo`, `noche`): sol, hemisferio, cielo con shader propio, niebla, mapa de entorno (PMREM), exposición | `setupEnvironment(scene, renderer, def)`, `getPreset(hora)`, `makeSkyMaterial(P)` |
| `fx.js` | 255 | Posprocesado propio y ligero: escena en HDR (half float, MSAA 4× en Alta), *bloom* a ½ y ¼ de resolución, pasada final (tonemapping ACES, gradación de color por hora o `LOOKS`, viñeta, desenfoque por velocidad, golpe, destello). Partículas (humo, chispas) y marcas de frenada | `createComposer(...)`, `makeParticleSystems(scene, q)`, `Particles`, `SkidMarks` |
| `textures.js` | 1598 | Todas las texturas en canvas: asfalto con normal, pianos, hierba, grava, hormigón, barreras, vallas, público, fachadas de día y de noche, atlas de árboles, cielo nocturno, publicidad con marcas ficticias, pantallas, etc. Generador aleatorio con semilla | `rng`, `tex`, `alphaTex`, `sim*`, `*Texture`, … |
| `audio.js` | 301 | Motor sintetizado según rpm y carga, neumáticos, viento, golpes, cambios de marcha, pitidos de semáforo, interfaz, aviso de penalización y modo adelantamiento | `GameAudio` |
| `index.html` | 236 | Las 9 pantallas (`loading`, `menu`, `garage`, `tracks`, `settings`, `controls`, `hud`, `pause`, `results`), HUD, controles táctiles, aviso de girar el teléfono, `importmap` | — |
| `css/style.css` | 483 | Estilo inspirado en las transmisiones de F1: `#E10600`, `#15151E`, `#38383F`, `#949498`, fuente Titillium Web, diseño para pantallas apaisadas | — |

## Shaders (GLSL en línea, dentro de los módulos)

No hay archivos `.glsl`: todos los shaders están dentro del JavaScript.

| Dónde | Shader |
|---|---|
| `env.js` `SKY_VS` / `SKY_FS` | Cielo procedural: degradado, sol, halo y nubes |
| `env.js` `CUBE_FS` | Cielo a partir de un cubemap, con transparencia |
| `fx.js` `Particles` | Partículas puntuales con textura y color por vértice |
| `fx.js` `SkidMarks` | Marcas de frenada con transparencia |
| `fx.js` `BrightShader`, `BlurShader`, `FinalShader` | Extracción de brillos, desenfoque separable y pasada final (ACES, gradación de color, viñeta, velocidad, golpe, destello) |
| `trackBuilder.js` línea 1189 | `onBeforeCompile` en el material de las matas de hierba (normal fija hacia arriba) |
| `trackBuilder.js` línea 1278 (`treeMaterialPatch`) | `onBeforeCompile` en el material de los árboles |
| Shaders de los 15 addons no usados (`SMAAShader`, `OutputShader`, `CopyShader`, `LuminosityHighPassShader`) | Incluidos, no usados en tiempo de ejecución |

## Flujo de ejecución

1. **Arranque** (`boot()` en `main.js`):
   - Lee los ajustes de `localStorage` y los parámetros de URL.
   - Crea el `WebGLRenderer`, con salida sRGB y tonemapping ACES.
   - Crea el showroom 3D del menú, compila los shaders y entra en modo `menu`.
   - Expone `window.__game`.
2. **Menús:**
   - `show(id)` cambia de pantalla.
   - Se navega con ratón, táctil, teclado o mando (`menuKey`, `pollMenuPad`).
   - En pantallas opacas no se dibuja el showroom, para ahorrar batería.
3. **`startRace()`:**
   - `buildTrack(def, calidad)` y `setupEnvironment(...)`.
   - Crea 10 coches: `CarPhysics`, `buildCar` y `AIDriver` para los rivales.
   - La pericia de la IA depende de la dificultad: `[[.86,.92],[.93,.975],[.97,1.0]]`.
   - El jugador sale 8º.
   - Prepara partículas y marcas de frenada, ajusta el presupuesto de sombras y crea el composer.
4. **Bucle `frame()`:**
   - `requestAnimationFrame`, con `dt` limitado a 0,1 s.
   - En carrera llama a `raceUpdate(dt)`, que avanza la física en **pasos fijos de 1/120 s**.
   - Fases de la carrera: `intro` → `lights` → `race` → `finish` → `done`.
   - En cada paso:
     - lee la entrada;
     - aplica la IA y la física;
     - procesa los eventos de física (`limites`, `adelantamientoModo`, `muro`, `contacto`, `marcha`, `vuelta`, `mejorVuelta`);
     - actualiza las colisiones, la clasificación, el HUD, la cámara, los efectos y el audio.
   - Después: `post.render()` y `updateDynRes()`.
5. **Resultados:**
   - Ordena por `finishTime + penalty`.
   - Guarda la trayectoria (`career`) y los mejores tiempos en `localStorage`.

## Sistemas clave

- **Modo adelantamiento:**
  - `main.js` (`detectOvertake`) detecta el doble toque del acelerador: pisar, soltar y volver a pisar en menos de 0,35 s, con histéresis para gatillos analógicos.
  - `physics.js` lo activa si estás a menos de `PHYS.otGap` = 1 s del coche de delante y desde la vuelta 1.
  - Da +14 % de potencia (`otPower`) durante 5 s de energía por vuelta (`otDuration`).
- **Límites de pista:**
  - `physics.js` calcula la rueda más interior según el ángulo del coche.
  - Si sale más allá del piano: `trackLimits++` y `penalty += 1`, y se emite el evento `limites`.
  - `main.js` muestra `#penBanner` arriba y centrado, con el texto «+1 s PENALIZACIÓN».
- **Cámaras:** Persecución, Persecución lejana, T-cam y Cabina (`updateCamera`). Además hay cámaras de introducción y de TV (`introCamera`, `tvCamera`).
- **Calidad** (`QUALITY` en `main.js` y `trackBuilder.js`):

  | | Baja | Media | Alta |
  |---|---|---|---|
  | Relación de píxeles | 0,75 | 1 | 1,5 |
  | Sombras | No | 512 | 1024 |
  | Posprocesado | No (render directo) | Bloom a media resolución | Bloom y MSAA 4× |
  | Árboles | 1000 | 3000 | 6000 |

  - Alta es el presupuesto de un iPhone 16.
  - La resolución dinámica escala la imagen entre 0,6 y 1 según el tiempo de cada frame.
  - En móvil la calidad por defecto es Media.
- **Persistencia** (`localStorage`): `apexgp.settings`, `apexgp.team`, `apexgp.track`, `apexgp.laps`, `apexgp.diff`, `apexgp.career`.

## Convenciones de coordenadas

- +z es el «adelante» del coche cuando `heading` = 0.
- La derecha del coche es `(-fz, 0, fx)`.
- `track.side[i]` apunta a la derecha de la pista. `lat` positivo significa a la derecha.
- Curvatura positiva significa curva a la derecha.
- Unidades: metros, segundos y m/s.
- Los trazados de `tracks.js` están escalados por `ESCALA` = 0,6 (Montecarlo 0,85, Spa 0,55).

## Presupuestos medidos (en carrera)

| Calidad | Draw calls | Triángulos |
|---|---|---|
| Alta | ≈113 | ≈0,68 M |
| Media | ≈106 | ≈0,44 M |
| Baja | ≈69 | ≈0,21 M |

Medidos con render por software. **No se han medido los FPS en un iPhone real.**
