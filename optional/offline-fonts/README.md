# Fuente Titillium Web sin internet (opcional)

El juego carga la fuente **Titillium Web** desde Google Fonts (`game/index.html`, líneas 11–13).
Sin internet el juego funciona igual (lo comprueba `npm run verify -- --offline`), pero los textos
usan la fuente de respaldo (`"Saira", "Arial", sans-serif`) y el aspecto de la interfaz cambia un poco.

Esta carpeta trae la misma fuente (mismos pesos: 400, 600, 700, 900 y 700 itálica; subconjuntos latin y latin-ext),
descargada de Google Fonts. Licencia: SIL Open Font License 1.1 (uso y redistribución libres).

**No está enlazada en el juego por defecto**, para que `game/` siga siendo idéntico al original.
Para usarla sin internet:

1. Copia esta carpeta a `game/fonts/`.
2. En `game/index.html`, sustituye las tres líneas de Google Fonts por:
   ```html
   <link href="./fonts/titillium-web.css" rel="stylesheet">
   ```
3. Las fuentes de las texturas del coche (`car.js`, `FONT`) usan la misma familia: no hace falta tocar nada más.
