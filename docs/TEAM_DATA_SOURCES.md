# FORMULA ULTIMATE — Fuentes de los equipos y pilotos reales (temporada 2026)

Datos integrados en `game/js/tracks.js` (`TEAMS`, Fórmula 1) y `game/js/modes/world.js` (`F2_TEAMS`, Fórmula 2).
Consultados en diciembre de 2026. Regla aplicada: **ningún dato real se inventa**. Si un campo no se pudo verificar,
se deja vacío y no se muestra.

## Fuentes

| Dato | Fuente |
|---|---|
| Inscritos de F1 2026 (entrant, constructor, motor, pilotos y dorsales, cambios a mitad de temporada) | Wikipedia, «2026 Formula One World Championship», tabla *Entries* (cita las listas oficiales de inscritos de la FIA por GP) |
| Clasificación final de constructores 2026 (orden competitivo usado para las valoraciones) | misma página, *World Constructors' Championship standings* |
| Inscritos de F2 2026 (equipo, dorsales, pilotos, rondas) | Wikipedia, «2026 Formula 2 Championship», tabla de inscritos (cita las listas oficiales FIA por ronda) |
| Clasificación final de equipos F2 2026 | misma página, *Teams' Championship standings* |
| Campeones de pilotos y de equipos de FIA F2 2017–2025 | Wikipedia, «FIA Formula 2 Championship», secciones *Drivers' Championship* y *Teams' Championship* |
| Sede, fundación/debut, fundadores, títulos de F1 | Infobox de Wikipedia de cada equipo: Mercedes-Benz in Formula One, Scuderia Ferrari, Red Bull Racing, McLaren, Racing Bulls, Alpine F1 Team, Haas F1 Team, Audi in Formula One, Williams Racing, Aston Martin in Formula One, Cadillac in Formula One |
| Sede, fundación y fundadores de F2 | Infobox de Wikipedia: Campos Racing, Rodin Motorsport, Invicta Racing, MP Motorsport, DAMS, ART Grand Prix, Trident Motorsport, Hitech Grand Prix, Van Amersfoort Racing, Prema Racing, AIX Racing |
| Año de nacimiento de los 44 pilotos | plantilla `birth date` del artículo de Wikipedia de cada piloto |

## Convenciones

- **Títulos**: se cuentan hasta el final de 2025, porque la partida empieza en la temporada 2026.
  F1: Mundiales de constructores y de pilotos ganados por el equipo. F2: solo era FIA F2 (2017–2025); los títulos de GP2
  solo se citan en el texto de historia cuando están verificados (ART: Rosberg 2005, Hamilton 2006).
- **Alineaciones**: titulares de la ronda 1 de 2026. Cambios posteriores (no aplicados en el juego):
  F1 — Lawson sustituyó a Hadjar en Red Bull (rondas 12–14) y Tsunoda a Lawson en Racing Bulls; Haas retiró a Ocon tras
  México (Hirakawa ronda 19, Câmara 20–23). F2 — Câmara (Invicta) pasó a Haas tras la ronda 12 (Slater); Herta dejó Hitech
  (Bilinski); Montoya pasó de Prema a DAMS (Lacorte en Prema); Taponen sustituyó a Maini (ART) en la última ronda;
  Varrone dejó VAR (Yamakoshi, Ugochukwu); Pino sustituyó a Shields (AIX).
- **Edad**: año de la temporada − año de nacimiento (aproximación sin fecha exacta).
- **Valoraciones de juego** (`potencia`, `aero`, `manejo`, `r` de cada piloto, `nivel` 1–5 de F2): **estimaciones de juego**,
  no datos reales, ordenadas según los resultados de 2025–2026 y el historial. Orden de constructores 2026 usado:
  Mercedes, Ferrari, Red Bull, McLaren, Racing Bulls, Alpine, Haas, Audi, Williams, Aston Martin, Cadillac. Equipos F2 2026:
  Campos, Rodin, Invicta, MP, DAMS, ART, Trident, Hitech, VAR, Prema, AIX.
- **Perfiles de negociación F2** (`negocio`): élite = Prema, ART, Invicta (más títulos FIA F2); ambicioso = Campos, Rodin,
  Hitech; equilibrado = MP, DAMS; cantera = Trident, VAR, AIX. Los equipos de F1 usan el perfil `f1`.
- **Colores** (`c1`, `c2`, `c3`): aproximación visual de la librea, no colores oficiales de marca.
- **Pilotos ficticios**: el piloto del jugador (siempre marcado «TÚ»), los reservas de F1, los agentes libres y los jóvenes
  que genera el mercado en temporadas siguientes. No se usan nombres de reservas reales porque no se verificaron.
- AIX Racing dejó de existir tras 2026 (sus activos pasaron al proyecto LN4 Fusion de Lando Norris para 2027); en el juego
  sigue en la parrilla de las temporadas simuladas porque el mercado no elimina equipos.

## Escudos y logotipos — limitación

Los logotipos y escudos de los equipos son **marcas registradas** y ninguna de las fuentes consultadas concede licencia para
usarlos en este juego. Por eso **no se descargan ni se incrustan logotipos oficiales**, y se eliminaron los emblemas
inventados (rayo, ala, tridente…) que antes se presentaban como escudos.

`game/js/crest.js` dibuja ahora un **distintivo tipográfico neutro**: el código corto del equipo (MER, FER, RBR, PRE, ART…)
sobre una placa con los colores aproximados de su librea, con `title`/`aria-label`
«Distintivo del equipo (no es el logotipo oficial)». La API `crestSVG(team, opts)` se mantiene.

**Gancho para recursos con licencia**: si un equipo tiene `logoUrl` (p. ej. un archivo que el usuario añada en
`game/assets/logos/` con su licencia), `crestSVG` muestra esa imagen en lugar del distintivo. El juego no incluye ninguno.
