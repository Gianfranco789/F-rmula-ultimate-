# Migración desde Claude Artifacts a un entorno local (Google Antigravity)

## Resumen

El código del juego **no usa ninguna API propia de Claude Artifacts**: ni `window.claude`, ni conectores, ni base de datos del artifact, ni el *runtime contract*. Lo publicado era una web estática (HTML, CSS y módulos ES).

Por eso la migración consiste en **servirla con cualquier servidor HTTP**. No hace falta reescribir ni sustituir ningún componente.

En la tabla de abajo está cada punto que depende del entorno, cómo se resolvió y qué hay que tener en cuenta.

## Dependencias del entorno de Claude Artifacts y cómo se sustituyen

| # | Qué era en Claude Artifacts | Dónde | Sustitución local | ¿Pierde funcionalidad? |
|---|---|---|---|---|
| 1 | **Alojamiento:** claude.ai servía los 31 archivos dentro de un iframe aislado | — | `server.mjs` (Node, sin dependencias) o cualquier servidor estático que sirva `game/` | No |
| 2 | **Versionado y publicación** con `publish_files`; versiones como `1797399841-3881` | — | Git. El historial completo (9 commits) está en `docs/historial/apex-gp-historial-git.bundle` (`git clone apex-gp-historial-git.bundle apex-gp-historia`) | No |
| 3 | **Etiqueta `<meta name="claude:search" …>`**: metadatos para buscar el artifact | `game/index.html` línea 6 | No hace nada fuera de Claude. Se conserva sin cambios; se puede borrar sin efecto alguno | No |
| 4 | **Título de la pestaña.** Claude mostraba el título del artifact, «APEX GP — Leyendas de la Fórmula» | `game/index.html`, `<title>` | El `<title>` del archivo es «APEX GP — Campeonato de Monoplazas»; en local se verá ese. Cámbialo si quieres el otro (es solo texto) | No |
| 5 | **`localStorage` del artifact:** ajustes, equipo, circuito, vueltas, dificultad, trayectoria | `main.js` líneas 19–22 | El navegador guarda los datos por *origen*. Los del artifact se quedan con el origen de claude.ai y **no pasan solos** a `http://localhost:8765`. Ver «Pasar el progreso» abajo. Si cambias de puerto o de dominio, el origen cambia y los datos guardados también | No (solo el progreso ya guardado) |
| 6 | **Pantalla completa y bloqueo en horizontal** dentro del iframe | `main.js` líneas 553–557 | En local la página no va dentro de un iframe, así que funciona igual o mejor. En iPhone, Safari no permite pantalla completa ni bloqueo de orientación para páginas normales: es una limitación de iOS, no del port. El código ya lo tolera (`.catch`) y muestra el aviso de girar el teléfono | No |
| 7 | **Mando (Gamepad API)** | `main.js` líneas 437 y 522 | Chrome solo la ofrece en *contextos seguros*: HTTPS o `localhost`. Con `http://localhost` funciona. Desde el teléfono por `http://192.168.x.x` **no** hay mando; usa HTTPS (punto 9) | No con localhost o HTTPS |
| 8 | **Fuente Titillium Web** desde Google Fonts | `game/index.html` líneas 11–13 | Igual que en el artifact: necesita internet. Sin conexión el juego funciona (comprobado con `npm run verify:offline`) pero usa la fuente de respaldo. Para no depender de internet: `optional/offline-fonts/` (instrucciones dentro) | No (con el kit offline) |
| 9 | **HTTPS:** claude.ai ya era HTTPS | — | En local, `http://localhost` cuenta como seguro. Para probar en el móvil con todo activo (mando, instalación como app) sirve `game/` por HTTPS: un túnel (`cloudflared`, `ngrok`), un certificado de `mkcert`, o un alojamiento estático (GitHub Pages, Netlify, Firebase Hosting). No hace falta tocar el código | No |
| 10 | **Política de caché del CDN de Artifacts** | — | `server.mjs` envía `Cache-Control: no-cache` para que, al desarrollar, siempre veas la última versión | No |
| 11 | **Tipos MIME:** Artifacts servía `.js` como `text/javascript` | — | Los módulos ES lo exigen; `server.mjs` lo hace. Si usas otro servidor, confirma que sirve `.js` como JavaScript | No |
| 12 | **Herramientas de prueba del entorno de Claude Code** | `tools/legacy/*.js`, `docs/historial/AGENTS-original.md` | Usan `require('playwright')` y `http://localhost:8765` (el puerto por defecto de `server.mjs`). Funcionan con `npm install` y `node server.mjs` en marcha. `tools/legacy/package.json` las marca como CommonJS. Las rutas absolutas `/home/user/f1/…` y `/tmp/claude-0/…` de la guía y las notas eran del contenedor anterior: cámbialas por las tuyas | No |
| 13 | **Flujo de subagentes de Claude Code** (rondas de constructores y revisores) | `docs/historial/` | Es proceso, no código. En Antigravity, usa `ARCHITECTURE.md` y `docs/historial/AGENTS-original.md` como contexto para sus agentes | — |

## Pasar el progreso guardado (opcional)

Los datos están en el navegador donde jugaste el artifact, no en los archivos.

1. Abre el artifact y luego las herramientas de desarrollo (F12).
2. En la consola, elige el *frame* del juego y ejecuta:
   ```js
   copy(JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('apexgp.')))))
   ```
   Si el iframe del artifact no deja usar `localStorage`, ese paso falla. En ese caso no había nada guardado allí y no hay nada que pasar.
3. Abre `http://localhost:8765/`, entra en la consola y ejecuta (pegando lo que copiaste en el lugar indicado):
   ```js
   Object.entries(JSON.parse('PEGAR_AQUÍ')).forEach(([k, v]) => localStorage.setItem(k, v)); location.reload();
   ```

## Compatibilidad de navegadores (igual que en el artifact)

| Requisito | Motivo | Mínimo |
|---|---|---|
| `importmap` | Resolver `three` y `three/addons/` | Chrome/Edge 89, Firefox 108, Safari 16.4 (iOS 16.4) |
| WebGL 2 | Three.js r170 | Todos los navegadores actuales |
| Render targets *half float* y MSAA (Alta) | `fx.js` | WebGL 2 con `EXT_color_buffer_half_float` (iPhone 16: sí) |
| WebAudio | `audio.js` | Todos; el audio arranca con el primer toque o clic (regla de reproducción automática) |

## Posibles incompatibilidades en un entorno nuevo

- **Abrir con `file://`:** no funciona (bloqueo CORS de módulos). Usa siempre un servidor.
- **Bundlers (Vite, Webpack):** no hacen falta. Si se quiere migrar a Vite más adelante:
  - El `importmap` se reemplaza por `import 'three'` desde `node_modules`.
  - `package.json` ya fija `three@0.170.0`, la misma versión que `vendor/` (comprobado con `npm run check:vendor`).
  - Ese cambio sí tocaría `index.html`; por eso no se hizo en esta exportación.
- **Actualizar Three.js:**
  - `vendor/` está fijado en r170 a propósito.
  - Versiones más nuevas cambian APIs internas que el juego usa: `onBeforeCompile`, los nombres de chunks GLSL (`#include <normal_fragment_begin>`) y `FullScreenQuad`.
  - Actualizar exige volver a probar (`npm run verify`).
- **Aviso en consola** «UniformsUtils: textures of render targets cannot be cloned»: también salía en el artifact. Es inofensivo y viene de `fx.js` al clonar uniforms.
- **Puerto 8765 ocupado:** `PORT=3000 npm start`. Las herramientas de `tools/legacy/` siguen esperando el 8765.

## Lo que NO se pudo verificar (limitaciones reales)

- **Rendimiento real:**
  - Las pruebas usan Chromium sin GPU (SwiftShader, render por CPU).
  - No se midieron los FPS en un iPhone 16 ni en una GPU de escritorio.
  - Como los archivos son idénticos al artifact, el rendimiento local debería ser el mismo o mejor (sin iframe), pero **no está medido**.
- **Audio:** la prueba automática confirma que no hay errores, pero nadie escuchó el sonido.
- **Mando físico y gestos táctiles reales:**
  - Se comprobó que los controles táctiles existen y se muestran, y que el doble toque activa el modo adelantamiento **con teclado**. El táctil y el mando pasan por la misma función `detectOvertake`.
  - No se probó con un mando ni con un dedo de verdad.
- **Progreso guardado en el artifact:** no forma parte del proyecto (vive en tu navegador). Ver «Pasar el progreso».
- **Conversación y razonamiento de los subagentes:** no son archivos del proyecto. Lo que se conserva son las notas y especificaciones (`docs/historial/notas`), la guía (`AGENTS-original.md`), el resumen de cambios y el historial de git.
