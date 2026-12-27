# Sonido de motor: grabaciones usadas

Archivos del juego: `game/assets/motores/{f1,f2,fx}.mp3` y `motores.json`. Se generan con `tools/motores/convertir.py`.
Licencias comprobadas en la página de cada sonido el 2026-12-26. Se descargó la vista previa en MP3 de alta calidad de
freesound.org (el original exige cuenta; no se creó ninguna).

| Uso | Grabación | Autor | Licencia | Página |
|---|---|---|---|---|
| Bucles F1 (`f1.mp3`) y golpe de cambio | "F-1raceCar-IdleAndRaceStartDemo.wav": demostración de un Red Bull Renault V8 de F1 (2012), Sydney Motorsport Park, 10-03-2013, según su autor | Ears68 | CC0 1.0 | https://freesound.org/people/Ears68/sounds/181187/ |
| Bucles F2 (`f2.mp3`) | "6-cyl-V-6-FormulaRaceCar-comeToStart-Burnout-Start-and Climb-056.wav": monoplaza en una subida de montaña, Canberra, abril de 2013 | Ears68 | CC0 1.0 | https://freesound.org/people/Ears68/sounds/185152/ |
| Pasada de un rival (`fx.mp3`) | "Indy Car Passby": un IndyCar en Indianapolis Motor Speedway | MichaelSearsAudio | CC BY 4.0 | https://freesound.org/people/MichaelSearsAudio/sounds/670114/ |

Atribución (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/): «Indy Car Passby» de MichaelSearsAudio,
recortada, filtrada, con el nivel cambiado y comprimida de nuevo.
CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

## Qué son y qué no son
- **No es el sonido de un F1 2026 ni de un F2 actual.** No se encontró ninguna grabación libre, cercana y estable, de un V6 turbo
  híbrido de F1. La base de F1 es un V8 atmosférico real; la de F2, un monoplaza que su autor titula como V6 (su descripción
  no identifica el motor). Ambas se transponen para que la frecuencia de encendido sea la de un V6 a las rpm del juego
  (rpm/20) y se mezclan con el sintetizador de cigüeñal propio (`engineSynth.js`).
- La capa sin acelerador se deriva de la de gas (filtro, combustión irregular, crepitar) y del sintetizador; no es una grabación.
- Turbo, válvula de descarga, petardeo, zumbido eléctrico, viento y neumáticos siguen siendo sintetizados.

## Regenerar
Guardar las tres vistas previas como `s181187.mp3`, `s185152.mp3` y `s670114.mp3` en una carpeta y ejecutar
`python3 -I tools/motores/convertir.py CARPETA` (numpy, scipy, ffmpeg, node).
