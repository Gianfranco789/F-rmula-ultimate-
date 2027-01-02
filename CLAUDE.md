# FORMULA ULTIMATE — Reglas del Proyecto

Juego de carreras F1/F2 en 3D para navegador: JavaScript puro (ES modules), Three.js 188 (WebGL 2), esbuild, modelos y luz horneada en Blender (`.glb` + meshopt + WebP).

## Equipos objetivo
- **Prioridad 1:** iPhone 16 (Chrome/WebKit, horizontal, calidad Alta). Cuidar VRAM y temperatura.
- **Prioridad 2:** Notebook con GTX 1050 Ti y 16 GB RAM (puede llevar extras visuales en Alta/Ultra).

## Límites estrictos (NO romper)
- NO tocar el velocímetro ni el diseño del HUD de carrera.
- NO tocar el manejo, físicas ni dificultad salvo aprobación explícita.
- NO usar KTX2 ni recursos de juegos comerciales. Todo debe ser gratuito u original.
- NO sumar draw calls ni luces dinámicas en carrera sin compensar costo.

## Reglas de eficiencia (ahorro de límites)
- Antes de editar varios archivos, usar `@explorador` para ubicar rutas y líneas exactas.
- Delegar cada tarea a su agente en `.claude/agents/`: `@modo-historia`, `@graficos-pbr`, `@rendimiento-vram`, `@qa-pipeline`.
- Paralelizar solo tareas independientes (ej. circuitos o capítulos distintos).
- Al terminar cambios de código, reportar: archivos tocados, impacto en VRAM/draw calls y cómo comprobarlo.
