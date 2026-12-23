# envLab — prueba de integración de entorno en el juego (SOLO DESARROLLO)

Experimento aislado y reversible. **Desactivado por defecto**: sin `?envlab=1` el juego no descarga ningún
archivo de esta carpeta y la construcción del circuito es la original (los ganchos de `trackBuilder.js`
quedan en `null`).

## Arranque

```bash
cd /home/user/formula-ultimate/apex-gp
npm start                       # node server.mjs → http://127.0.0.1:8765  (PORT=3000 npm start para otro puerto)
```

Abre el juego con el indicador y, opcionalmente, una carrera directa:

```
http://127.0.0.1:8765/index.html?envlab=1
http://127.0.0.1:8765/index.html?envlab=1&auto=race&track=7&q=alta          # Sakhir, calidad Alta
http://127.0.0.1:8765/index.html?envlab=1&auto=race&track=0&q=ultra&lab=all  # Monza, Ultra, todo activo
```

* Panel **ENV LAB · DEV ONLY** a la izquierda (solo existe con `?envlab=1`): una casilla por categoría,
  **Original** (apaga todo → entorno original al instante) y **Todo**. **F9** oculta/muestra el panel.
* `&lab=night,veg,land,arch,water` (o `all`) activa categorías al cargar; `&labui=0` oculta el panel.
* Consola: `__envlab.set('veg', true)`, `__envlab.all(false)`, `__envlab.state()`, `__envlab.info()`.
* Las categorías activas se recuerdan al pasar a la siguiente carrera de la misma sesión.

Índices de circuito: 0 Monza · 1 Montecarlo · 2 Silverstone · 3 Spa · 4 Suzuka · 5 Interlagos ·
6 Marina Bay · 7 Sakhir · 8 Albert Park · 9 Montreal · 10 Zandvoort · 11 Yas Marina. (Imola no existe en el juego.)

## Categorías

| id | qué cambia | original que sustituye / oculta |
|---|---|---|
| `night` | focos reales del circuito como luces con cono por fragmento (K más cercanos), luna/hemisférica atenuadas | charcos aditivos cercanos (los lejanos se mantienen, fundidos) |
| `veg` | árboles 3D (LOD0/LOD1) en las mismas posiciones que las tarjetas, fundido por tramado; presupuesto de triángulos por calidad (alta 150k+350k, ultra 300k+600k) que recorta los radios en bosques densos | tarjetas cercanas (descartadas por distancia, no borradas) |
| `land` | detalle de terreno (taludes, micro-relieve), relieve regional en Spa, peralte de Monza | árboles dentro de la huella del peralte (ocultos, restaurables) |
| `arch` | gradas con asientos instanciados, cerchas y cubierta en voladizo en los módulos reales | mallas de gradas originales (ocultas) |
| `water` | agua con orilla/espuma/profundidad real y límite especular; trampas de grava con relieve | material del agua (se intercambia), malla de grava original (oculta) |

## Herramientas

```bash
node scripts/capture-envlab.mjs <salida> [alta|ultra] [plan] [ancho] [alto]   # pares original/experimental
node scripts/perf-envlab.mjs [pistas] [calidades] [salida.json]               # coste por categoría y calidad
```

Ambas usan SwiftShader (render por software): los ms de render son solo comparativos, **no** son FPS de una GPU.

## Retirar el experimento

Borrar `game/js/envLab/`, `scripts/capture-envlab.mjs`, `scripts/perf-envlab.mjs` y los bloques marcados
`[envLab]` en `game/js/main.js` y `game/js/trackBuilder.js`.
