---
name: verify
description: "Comprueba un cambio de FORMULA ULTIMATE usando el juego ya empaquetado e intentando romperlo. Usar antes de entregar o subir cualquier cambio que afecte lo que hace el juego, pero no para cambios que son solo de documentación o de pruebas."
user-invocable: true
---

Todo se corre desde la raíz del proyecto (donde está `package.json`).

1. **Empaquetar:** `npm run build`. Se prueba `dist/`, que es lo que recibe el jugador, no solo el código fuente.
2. **Intentar romperlo:** `node scripts/romper.mjs` corre los casos fijos (guardado roto, dos dedos a la vez, pérdida de foco,
   girar el teléfono, pausa repetida, salir a mitad de carga, archivos que no bajan, pantallas chicas y grandes).
   Con nombres corre solo esos: `node scripts/romper.mjs tactil salir`.
   Después, pensar qué podría romper **este** cambio y probarlo: valores raros o enormes, cortar a la mitad, hacer lo mismo
   dos veces, volver con una partida guardada vieja, la opción apagada, celular y computadora. Si un caso encuentra una
   falla real, se arregla el juego y el caso se agrega a `scripts/romper.mjs`.
3. **Mirarlo:** abrir las capturas de `test-results/romper/`. Que el código parezca bien no cuenta como prueba.
4. **Pruebas del área tocada:** las de `scripts/test-*.mjs` que correspondan. No se borran ni se aflojan para que pasen.
5. **Contar qué se corrió y qué mostró.** Si no empaquetó o no arrancó, dar el error. Decir qué no se probó: esto es un
   navegador simulado, no un teléfono real.

Los controles y el velocímetro aprobados no se rediseñan para pasar una prueba. Esta skill no sube nada: eso lo pide el usuario.
