# Verificación de la exportación

Fecha: 16/12/2026. Entorno: Linux, Node 22.23.5, npm 10.9.9, Chromium (Playwright 1.63.0) sin GPU, con render por software (SwiftShader).

## 1. Integridad: ¿es el mismo juego que está publicado?

**Sí, byte a byte.**
- Se compararon los SHA-256 de los **31 archivos** de `game/` con los que Claude Artifacts informa para la versión publicada `1797399841-3881`.
- Resultado: **31/31 idénticos**.
- No hay ningún archivo en el artifact que falte aquí, ni al revés.

**`game/vendor/` es Three.js oficial sin tocar:**
- `npm run check:vendor` da **19/19** archivos idénticos a `three@0.170.0` de npm.
- `three.module.js` es `build/three.module.min.js`.

**El código no se modificó.** Lo único añadido está **fuera** de `game/`:
- servidor (`server.mjs`)
- `package.json` y `package-lock.json`
- scripts de verificación
- documentación
- fuente opcional
- licencias
- historial

## 2. ¿Funciona fuera de Claude Artifacts?

**Sí.** Se sirvió `game/` con `server.mjs` en `localhost`, sin ningún componente de Claude, y se ejecutó `scripts/verify.mjs`.

| Ejecución | Resultado | Registro |
|---|---|---|
| Completa (12 circuitos), desde una **copia limpia** con `npm ci` | **35/35** | `docs/verificacion/verify-completo-12-circuitos.log` |
| Rápida (3 circuitos) | **26/26** | `docs/verificacion/verify-rapido.log` |
| Rápida **sin internet** (todo lo externo bloqueado) | **26/26** (sin la fuente Titillium, con la de respaldo) | `docs/verificacion/verify-offline.log` |

### Qué se comprueba

**Carga:**
- Sin errores de JavaScript ni de consola.
- Ningún recurso local falla.
- Three.js r170 cargado desde `vendor/`.

**Datos:**
- **12 circuitos**: Monza, Montecarlo, Silverstone, Spa-Francorchamps, Suzuka, Interlagos, Marina Bay, Sakhir, Albert Park, Montreal, Zandvoort y Yas Marina.
- **10 equipos**: Aurora GP, Vortex Racing, Halcón Motorsport, Nébula Team, Titán Energía, Solaris F1, Kronos Corse, Zenit Racing, Céfiro Grand Prix y Meridiano.

**Menús:**
- Existen las 9 pantallas.
- Se abren y se ven: garaje, circuitos, ajustes y controles.

**Carrera completa en cada uno de los 12 circuitos:**
- Piloto automático, de la fase `intro` a `done`.
- Física, IA, colisiones, vueltas y resultados, sin errores.

**Cámaras:** la tecla C recorre las 4 vistas (1→2→3→0).

**Pausa:** se abre y se cierra con Escape.

**Penalización:** al sacar el coche de la pista, `penalty` pasa de 0 a 1 y aparece el aviso «LÍMITES DE PISTA +1 s PENALIZACIÓN» arriba en el centro.

**Modo adelantamiento:**
- Con el coche a menos de 1 s del de delante, se pisa, suelta y vuelve a pisar la flecha arriba.
- Se activa (`overtakeActive = true`).

**HUD:**
- Visible durante la carrera.
- Pantalla de resultados al terminar.

**Calidad:** carreras en Media y Alta sin errores (Baja se usa en las 12 carreras).

**Controles táctiles:** existen y se ven los controles de acelerador, freno, pausa y cámara, además de la zona de dirección.

**Capturas en local** (1280×720, calidad Media), en `docs/verificacion/`:
- menú: `local-menu.png`
- garaje: `local-garaje.png`
- Montecarlo de día: `local-carrera-montecarlo.png`
- Marina Bay de noche: `local-carrera-marinabay.png`

**Herramientas originales:** `tools/legacy/dbg.js` funciona contra `server.mjs` (comprobado).

## 3. Qué NO está verificado

No se declara verificado lo que no se pudo medir aquí:

1. **FPS reales.** No hay GPU en este entorno: no se midió en un iPhone 16 ni en un PC. Los archivos son los mismos que en el artifact, así que el rendimiento debería ser igual o algo mejor sin el iframe, pero **no está medido**.
2. **Calidad visual con GPU real.** Las capturas son con render por software. Se ven igual que las del artifact, pero no se compararon píxel a píxel.
3. **Audio.** La prueba confirma que no hay errores, pero nadie lo escuchó.
4. **Mando físico y táctil real.**
   - Solo se probó la presencia de los controles táctiles y el doble toque **por teclado**. El táctil y el mando usan la misma función `detectOvertake`.
   - Falta probar con un mando y con un teléfono de verdad.
5. **Pantalla completa y bloqueo en horizontal en móvil.** Dependen del navegador del dispositivo (ver `MIGRATION.md`, punto 6).

## 4. Qué no se exporta, y por qué

| Elemento | Motivo |
|---|---|
| Progreso guardado (victorias, ajustes) de quien jugó en el artifact | Está en `localStorage` del navegador, no en el proyecto. Se puede pasar a mano (`MIGRATION.md`) |
| La conversación y el razonamiento de los subagentes | No son archivos del proyecto. Se incluye lo escrito: notas, especificaciones, guía, resumen e historial git |
| `node_modules/` | Se regenera con `npm ci` (versiones fijadas en `package-lock.json`) |

Fuera de eso, **no falta ningún archivo**: el contenido completo del artifact y del repositorio de trabajo original (código, herramientas, notas e historial) está en esta carpeta.

## Repetir la verificación

```bash
npm ci && npx playwright install chromium
npm run check:integrity && npm run check:vendor
npm run verify            # o verify:quick / verify:offline;  APEX_GPU=1 para usar la GPU
```
