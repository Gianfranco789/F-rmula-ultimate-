# Entorno de los circuitos: OpenStreetMap
- Datos: **© colaboradores de OpenStreetMap**, licencia Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright · https://opendatacommons.org/licenses/odbl/1-0/
- Archivos derivados: `game/assets/geo/<id>.json` (12). Son una base de datos derivada y se distribuyen también bajo la ODbL 1.0. Se generan con `tools/trazados/entorno.py`.
- También `game/js/bosques.js` (máscaras de bosque, celdas de 40 m; `tools/trazados/bosques.py`), bajo la misma ODbL 1.0.
- Contenido: plantas y alturas de edificios, tribunas permanentes, agua y costa, calles y estacionamientos, puentes, muros, parques, bosques y árboles cartografiados.
- Atribución visible en el juego: Ajustes › Imagen › «Mapas de los circuitos».
- No proviene de OpenStreetMap (estimado, aproximado): la altura de los edificios sin `height` ni `building:levels`, unas 40 alturas públicas redondeadas (tabla `ALTURAS`),
  las tribunas desmontables (tabla `TEMPORALES`), los barcos amarrados, los coches aparcados, los árboles sueltos de praderas y el reparto de los pies dentro de cada bosque.
- Las fachadas son propias (calculadas en el sombreador); no se han copiado modelos ni fotografías.
