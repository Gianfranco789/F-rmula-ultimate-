# Personas (pilotos, mecánicos e ingenieros)

Archivos: `game/assets/people.glb`, `people_cara_0..11.glb`, `people_cara_0..11.webp`, `people_frente_0..11.webp` (primer plano: poros, arrugas y barba dibujados por `people_heads.py`), `people_mask.webp`, `people_mask_mec.webp`, `people_n.webp`, `people_orm.webp`.

| Origen | Qué se usa | Licencia |
|---|---|---|
| MakeHuman / MPFB2, *system assets* (`makehuman_system_assets_cc0.zip`, files.makehumancommunity.org) | Malla humana base y sus formas, pieles, ojos, cejas, pestañas, dientes, peinados `short01`, `short02` y `short04` | CC0 1.0 |
| MPFB2 v209 (github.com/makehumancommunity/mpfb2) | Sólo como herramienta para generar el cuerpo dentro de Blender. No se distribuye con el juego | Código GPLv3; sus recursos y el resultado exportado, CC0 (`LICENSE.ASSETS.md`) |
| Titillium Web | Rotulación de patrocinadores rasterizada en la textura | SIL OFL 1.1 |
| Creación propia (`tools/blender/people_*.py`) | Mono con simulación de tela, casco, visera, HANS, guantes, botas, gorra, auriculares, pintura, esqueleto de control y todos los movimientos | Del proyecto |

Comprobación: las cabeceras de los recursos (`.mhclo`, `.mhmat`) declaran la liberación CC0 de septiembre de 2020 por Data Collection AB, Joel Palmius y Jonas Hauquier.

Las caras son combinaciones paramétricas de MakeHuman: no representan a ninguna persona real. Las marcas de los monos (VOLTEK, KAIRON, ORVELL, NIMBRA) son inventadas; que no coincidan con una marca registrada no se ha verificado legalmente.

Reconstrucción: `tools/blender/people_all.sh` (con `FU_MH` apuntando a la carpeta de MPFB2 y sus recursos).
