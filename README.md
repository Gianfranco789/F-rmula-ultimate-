# Formula Ultimate (APEX GP)

Juego de carreras de monoplazas en 3D para el navegador, en español. Está hecho con Three.js r188 y JavaScript con módulos ES. Para jugar en local no hace falta compilar ni instalar paquetes.

> Proyecto no oficial, sin relación con la Fórmula 1, la FIA, los equipos, los pilotos ni los patrocinadores. Los nombres y las marcas pertenecen a sus titulares. Ver [`LICENSES/LOGOS.md`](LICENSES/LOGOS.md).

## Qué incluye

- 12 circuitos: Monza, Montecarlo, Silverstone, Spa-Francorchamps, Suzuka, Interlagos, Marina Bay, Sakhir, Albert Park, Montreal, Zandvoort y Yas Marina.
- Categorías F1 y F2, con 11 equipos cada una. La F2 es monomarca: el mismo coche para todos, DRS automático y reglas propias de reglajes, neumáticos y paradas.
- Carrera rápida, clasificación, campeonato y modo historia.
- Garaje para cambiar colores, diseño y mejoras del coche.
- Rebobinar unos 6 segundos, 3 veces por carrera (tecla Z o botón en pantalla).
- Boxes, desgaste de neumáticos, daños y límites de pista. La lluvia sale con la frecuencia real de cada Gran Premio.
- Overtake según el reglamento FIA 2026 (art. B7.2), con una batería que se recarga al frenar; sin Overtake, el mismo botón da el Boost.
- Teclado, mando y pantalla táctil en horizontal.

**Carrera en línea:** necesita el canal de salas de la plataforma donde se publicó el juego. Al ejecutarlo en local no está disponible.

## Jugar en local

Hace falta [Node.js](https://nodejs.org/) 18 o posterior y un navegador con WebGL 2.

```bash
node server.mjs
```

Abre <http://localhost:8765/>. También sirve `npm start`.

No abras `game/index.html` con doble clic: los módulos necesitan un servidor HTTP.

Para usar otro puerto en Linux o macOS:

```bash
PORT=3000 node server.mjs
```

Para entrar desde un teléfono en la misma red (Linux o macOS):

```bash
npm run serve:lan
```

La consola muestra la dirección que hay que abrir. En PowerShell, define antes las variables:

```powershell
$env:HOST = "0.0.0.0"; node server.mjs
```

Las tipografías se cargan de Google Fonts. Sin internet, el juego usa las del sistema.

## Controles

| Acción | Teclado | Mando |
|---|---|---|
| Acelerar | W o ↑ | RT |
| Frenar; parado, marcha atrás | S o ↓ | LT |
| Girar | A y D o ← y → | Stick izquierdo |
| Overtake (solo F1) | Espacio, E o doble toque de W | A o doble toque de RT |
| Cambiar cámara | C | Y |
| Mirar atrás | B (mantener) | — |
| Pedir parada en boxes | P | — |
| Volver a la pista | R | B |
| Nivel de HUD | H | X |
| Columna de la torre | T | — |
| Pausa | Esc | Start |

En pantalla táctil, el pulgar izquierdo gira con los botones ◀ ▶ y el derecho acelera o frena (en Ajustes se puede cambiar a girar deslizando). En F1, el Overtake se activa deslizando el pulgar hacia arriba desde el acelerador o con el botón OT, sin dejar de acelerar. En F2 el DRS se abre solo en las zonas permitidas. La pantalla **Controles** del juego trae el detalle.

## Empaquetar

```bash
npm install
npm run build
```

Crea `dist/` con el JavaScript y el CSS comprimidos y los recursos del juego. Para usar otra carpeta:

```bash
node tools/empaquetar.mjs ruta/de/salida
```

La carpeta de salida se borra y se vuelve a crear. Si ya tiene otros archivos, el programa se detiene sin tocarla. El resultado es un sitio estático y también necesita un servidor HTTP.

## Pruebas

### Sin navegador

```bash
npm run test:modes              # reglas, campeonato, historia y guardado
node scripts/test-historia.mjs  # muchas temporadas del modo historia
node scripts/test-sim.mjs       # física, IA y carreras (unos minutos)
```

### Con navegador

```bash
npm install
npx playwright install chromium
npm run verify:quick            # menús, 3 circuitos y funciones principales
npm run verify                  # los 12 circuitos
npm run verify:offline          # versión rápida sin internet
```

Por defecto se dibuja por software. Para usar la tarjeta gráfica: `APEX_GPU=1 npm run verify`.

Hay pruebas específicas en `scripts/test-*-browser.mjs`, `scripts/test-online.mjs` y `scripts/test-carreras.mjs`. Se ejecutan con `node` y explican su uso en las primeras líneas. Las pruebas en línea simulan el canal de salas.

### Biblioteca incluida

```bash
npm install
npm run check:vendor            # compara game/vendor/ con three 0.188.0
```


## Estructura

```text
game/                 El juego: es la carpeta que sirve server.mjs
  index.html          Página, menús y HUD
  css/                Estilos
  js/                 Código del juego
    modes/            Campeonato, historia, reglamento y guardado
    envLab/           Laboratorio de entorno, desactivado por defecto
  assets/             Modelos, texturas, sonidos y mapas
  vendor/             Three.js y sus complementos
server.mjs            Servidor local sin dependencias
scripts/              Pruebas, mediciones y capturas
tools/                Empaquetado y generación de recursos
  blender/            Modelos y texturas
  trazados/           Circuitos, relieve y entorno
concept-showcase/     Prototipo visual independiente
optional/             Tipografía para uso sin internet
docs/                 Notas técnicas
LICENSES/             Licencias y procedencia de los recursos
```

Los programas de `tools/blender`, `tools/trazados`, `tools/logos` y `tools/voz` necesitan herramientas y datos que no vienen en el repositorio. No hacen falta para jugar.

## Parámetros útiles para desarrollo

| Parámetro | Efecto |
|---|---|
| `?auto=race` | Empieza una carrera |
| `&track=0` … `&track=11` | Elige el circuito, en el orden de la lista de arriba |
| `&q=baja`, `media`, `alta` o `ultra` | Cambia la calidad gráfica |
| `&autopilot=1` | La IA conduce tu coche |
| `?screen=garage` | Abre el Garaje |
| `&fps` | Muestra los fotogramas por segundo |

Ejemplo: <http://localhost:8765/?auto=race&track=3&q=media>

## Créditos y licencias

- **Mapas y ejes de los circuitos:** © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), bajo ODbL 1.0. Detalle en [`LICENSES/OPENSTREETMAP.md`](LICENSES/OPENSTREETMAP.md).
- **Relieve:** fuentes en [`tools/trazados/FUENTES.txt`](tools/trazados/FUENTES.txt).
- **Three.js:** MIT. Texto en [`LICENSES/three.js-MIT.txt`](LICENSES/three.js-MIT.txt).
- **Titillium Web:** SIL Open Font License 1.1.
- **Sonidos de choque:** mezclas de grabaciones CC0. Lista en [`LICENSES/CHOQUES.md`](LICENSES/CHOQUES.md).
- **Personas:** base de MakeHuman, CC0. Ver [`LICENSES/PERSONAS.md`](LICENSES/PERSONAS.md).
- **Voces de referencia:** OpenSLR 61, CC BY-SA 4.0. Ver [`LICENSES/VOCES.md`](LICENSES/VOCES.md).
- **Prototipo visual:** modelos CC BY 4.0 de CarlosCG31 y Qvist_Designs, y recursos CC0 de Poly Haven. Ver [`concept-showcase/ASSETS_LICENSES.md`](concept-showcase/ASSETS_LICENSES.md).

El proyecto todavía no tiene una licencia de uso definida: `package.json` indica `UNLICENSED`.
