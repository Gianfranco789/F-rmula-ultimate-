// FORMULA ULTIMATE — Ficha real de cada circuito: hora de largada, posición del sol, tono del asfalto, pianos y escapatorias.
// SOL: [elevación°, azimut° desde el norte hacia el este] en la largada, a mitad de carrera y al final. Calculado (NOAA/Almanac,
//   error < 0,1°) con la fecha y la hora local oficiales del GP y la latitud/longitud del trazado. El juego está orientado al norte
//   (+x este, +z sur), así que el azimut del motor es 180 − azimut real (azimMotor). Horarios: calendario oficial 2026
//   (formula1.com / autosport.com); Sakhir no se corrió en 2026: se usa la última edición (13-4-2025, 18:00).
// ESCAPATORIAS, PIANOS y PINTURA: transcritos a mano de la vista aérea (Esri World Imagery, sólo consulta) y de OpenStreetMap
//   (© colaboradores de OpenStreetMap). Metros desde la meta en el sentido de carrera, ±10 m. No se copia ninguna imagen.
//   zonas: 'L|R desde hasta perfil…'  perfil = franjas desde el borde de pista: c césped/tierra · v césped regado (circuitos del desierto) · r grava · a asfalto · k asfalto pintado
//          color arena; el número es la distancia al borde (m) donde acaba la franja; sin número = hasta la barrera.
//   pinta: 'L|R desde hasta d0 d1 color'   muro: 'L|R desde hasta metros' (sólo trazados urbanos: dónde se aleja la barrera)
//   pianos: tramos de piano además de los que salen de la curvatura (salidas de curva)
const C = { verde: '#138060', teal: '#17806a', azul: '#1a4a8e', rojo: '#b8313a', amarillo: '#d3bd48', blanco: '#d2d2cd', marino: '#1a2150', lila: '#7f78c8', arena: '#c3b492', cielo: '#4577a8', aqua: '#349685', noche: '#2d4680', salmon: '#e2696a', ocre: '#dcb84e', gris: '#8d9093' };

export const FICHA = {
  monza: {
    largada: '6-9-2026 15:00', sol: [[45.3, 216.2], [40.7, 227.8], [35.2, 238]],
    asf: { tono: [.7, .71, .73], grava: [.92, .93, .95], edad: .15 },                 // reasfaltado completo en 2024: liso y oscuro (Pirelli)
    piano: { c: ['#1f7a48', '#f2f2ee', '#c8182a', '#f2f2ee'], paso: 2.3 },
    zonas: ['L 590 680 a14 c', 'R 590 635 a5 c', 'R 640 785 r', 'L 990 1230 r', 'L 1230 1640 r', 'L 1810 1845 a5 c', 'L 1845 1965 r', 'R 1825 1985 a', 'L 2165 2430 r', 'L 2520 2715 r', 'R 3630 3765 r', 'L 3765 3885 r', 'R 3820 3935 r', 'L 4805 4905 a', 'L 4905 5010 a8 r', 'L 5010 5230 r'],
    pinta: ['L 600 655 0 7 verde', 'R 590 630 0 4 verde', 'L 1812 1845 0 4 verde', 'R 1826 1985 0 5 verde', 'L 4805 4920 0 6 verde', 'L 4812 4900 6 12 blanco', 'L 4820 4888 12 19 rojo', 'L 4812 4870 19 26 blanco'],
    pianos: ['R 675 785', 'R 990 1220', 'L 1880 1968', 'L 2300 2425', 'L 2590 2720', 'R 3655 3800', 'R 3850 3970', 'R 4860 4940', 'L 5140 5230']
  },
  montecarlo: {
    largada: '7-6-2026 15:00', sol: [[61.9, 229.1], [53.9, 246.3], [44.9, 258.7]],
    asf: { tono: [.86, .88, .92], edad: .6, calle: 1 },       // calle muy lisa (Pirelli); marcas viales y tapas a la vista
    piano: { c: ['#c8102e', '#f2f2ee'], paso: 1.5 }, borde: 'a'
  },
  silverstone: {
    largada: '5-7-2026 15:00', sol: [[53.7, 226.7], [48.2, 240.6], [41.8, 252.3]],
    asf: { tono: [.93, .92, .88], grava: [.8, .74, .62], edad: .45 },
    piano: { c: ['#26282a', '#f0f0ec', '#26282a', '#f0f0ec', '#26282a', '#f0f0ec', '#c8182a', '#f0f0ec'], paso: 2.5 },
    zonas: ['L 190 260 c3 a', 'L 260 640 c3 a16 r', 'L 640 780 c3 a', 'L 780 880 c3 a14 c', 'R 320 625 c5 a16 r', 'R 740 830 c4 a12 c', 'R 850 990 c3 a9 r', 'R 1015 1048 c3 a20 r', 'R 1048 1192 a20 r', 'R 1192 1200 c3 a20 r', 'L 1950 2130 c2 r', 'R 1740 1850 c4 a15 c', 'L 2860 3130 c3 a14 r', 'L 3495 3560 c2 r', 'L 3560 3745 c3 a', 'L 3800 3870 a8 c', 'L 3870 3960 a5 r', 'R 3590 3735 c3 r', 'R 3975 4075 c6 r', 'L 4655 4755 c2 r', 'L 4755 5065 c2 a10 r', 'L 5090 5155 c2 r', 'R 5305 5360 c3 r', 'R 5370 5460 c8 r', 'L 5390 5600 c2 a10 r', 'L 5588 5762 a3 r', 'L 5762 5775 c3 r'],
    pinta: ['R 1050 1190 1.6 3 verde', 'L 3870 3920 1.6 3.4 verde', 'L 5590 5760 1.6 3 verde'],
    pianos: ['L 40 160', 'R 140 250', 'L 280 650', 'R 480 650', 'L 690 830', 'R 700 830', 'L 840 930', 'R 880 990', 'L 990 1020', 'R 1050 1190', 'L 1690 2200', 'R 1690 2080', 'L 2440 2560', 'L 2840 3060', 'R 2790 2930', 'R 3210 3360', 'L 3360 3430', 'L 3490 3745', 'R 3560 3870', 'L 3870 4000', 'R 3990 4120', 'L 4700 4760', 'R 4790 4900', 'L 4930 5080', 'R 5210 5290', 'L 5270 5330', 'R 5350 5420', 'L 5420 5530', 'R 5540 5570', 'L 5590 5760']
  },
  spa: {
    largada: '19-7-2026 15:00', sol: [[56.7, 214.4], [52, 229.9], [46.2, 242.7]],
    asf: { tono: [.84, .84, .82], grava: [.95, .97, .98], edad: .25 },                // reasfaltado completo «hace un par de años» (Pirelli 2026)
    piano: { c: ['#b82a2c', '#d8b43c'], paso: 2.25 },
    zonas: ['L 215 405 r', 'L 875 1045 a', 'L 1045 1290 a24 c', 'R 1080 1335 a16 c', 'R 2165 2520 a4 r', 'L 2265 2350 a', 'L 2435 2625 r', 'L 2835 3025 a6 r', 'R 3105 3150 a', 'R 3150 3255 a4 r', 'R 3620 3790 a10 r', 'R 3790 4180 a12 r', 'L 4265 4430 r', 'R 4410 4620 r', 'L 4755 5160 r', 'L 5160 5595 a8 r', 'R 5645 5760 a7 r', 'R 5760 6295 a5 r', 'L 6485 6640 a', 'R 6500 6580 a7 c', 'R 6635 6800 a14 c'],
    pinta: ['L 885 1050 1.7 6 rojo', 'L 885 1050 7.4 11 rojo', 'L 880 1055 11.4 18 amarillo', 'L 1062 1290 8 20 teal', 'R 1085 1330 1.7 7 amarillo', 'R 1090 1330 7 11.5 rojo', 'L 6485 6645 1.7 6.5 rojo', 'L 6485 6645 6.5 13 amarillo', 'R 6505 6578 0 6 teal', 'R 6640 6800 1.7 4 amarillo', 'R 6640 6800 4 6 rojo', 'R 6640 6800 6 7 blanco'],
    pianos: ['L 210 330', 'L 860 1010', 'R 880 1085', 'L 1065 1125', 'R 1085 1165', 'L 2105 2230', 'L 2350 2450', 'R 2290 2400', 'L 2740 2820', 'R 2975 3095', 'L 3585 3690', 'R 3500 3660', 'R 3690 3870', 'L 3825 3965', 'L 4205 4440', 'R 4300 4420', 'L 4980 5160', 'R 4940 5130', 'L 5300 5600', 'L 6485 6660']
  },
  suzuka: {
    largada: '29-3-2026 14:00', sol: [[47.8, 228.6], [40.6, 239.9], [32.5, 249]],
    asf: { tono: [.74, .72, .75], grava: [.86, .74, .64], edad: .12 },                // reasfaltado 2025-26 casi completo (Pirelli 2026)
    piano: { c: ['#c8182a', '#f2f2ee'], c2: ['#1e5a48', '#f2f2ee'], paso: 1.6 },  // interior rojo/blanco; salidas verde oscuro/blanco (aprox.)
    zonas: ['L 455 485 r', 'L 485 695 a12 r', 'L 695 750 r', 'L 955 1115 r', 'R 880 1030 r', 'R 1120 1325 c5 r', 'L 1285 1465 c5 r', 'R 1475 1905 r', 'L 2065 2315 r', 'L 2550 2650 c5 r', 'R 2635 2725 c4 r', 'L 2740 2805 c5 r', 'L 2975 3265 c4 r', 'R 2955 3055 r', 'L 3380 3440 c4 r', 'R 3555 3860 a14 r', 'R 3860 3970 r', 'R 4735 5005 a9 r', 'R 5005 5145 r', 'L 4900 5100 c6 r', 'L 5175 5265 a', 'L 5268 5465 r', 'R 5228 5335 r'],
    pinta: ['L 488 692 0 4 teal', 'R 3560 3870 0 4 teal', 'R 4738 4840 0 3 teal', 'L 5178 5262 0 24 teal'],
    pianos: ['R 440 500', 'L 575 692', 'L 860 910', 'R 960 1015', 'L 1040 1215', 'R 1250 1330', 'L 1330 1470', 'R 1470 1530', 'R 2050 2090', 'L 2110 2320', 'R 2215 2255', 'L 2690 2740', 'R 2740 2810', 'R 3310 3400', 'L 3560 3620', 'R 3620 3705', 'L 3720 3790', 'R 3775 3880', 'L 4715 4760', 'R 4840 4970', 'L 5270 5300']
  },
  interlagos: {
    largada: '8-11-2026 14:00', sol: [[58.9, 276.9], [48.3, 271.2], [37.7, 266.7]],
    asf: { tono: [.62, .62, .63], edad: .15 },                // reasfaltado completo: superficie nueva y más oscura (Pirelli 2024-26)
    piano: { c: ['#2a6a35', '#d9c75c'], paso: 1.32 },
    zonas: ['R 0 470 a', 'L 430 525 a8 c', 'R 600 940 a12 c', 'R 1375 1730 a', 'L 1990 2095 a', 'R 2055 2115 a', 'L 2335 2385 a', 'R 2925 3175 a', 'R 3600 4309 a7 c', 'L 3930 4160 a'],
    pinta: ['R 258 270 1.7 7 teal', 'R 270 345 3 18 teal', 'R 345 470 14 20 teal', 'L 435 525 0 6 teal', 'R 668 935 1.7 11 teal', 'R 1412 1552 1.7 26 teal', 'R 1552 1612 2 22 azul', 'R 1612 1725 1.7 14 teal', 'L 1998 2092 2 25 teal', 'R 2060 2112 2 16 azul', 'R 2928 3065 1.7 16 teal', 'R 3065 3170 11 16 teal', 'R 3600 4309 1.7 5.5 teal', 'L 3935 4155 2 13 teal'],
    pianos: ['L 290 395', 'L 540 830', 'R 730 860', 'L 1505 1615', 'R 1640 1722', 'L 2380 2650', 'R 2540 2640', 'L 2850 3035', 'L 3225 3390']
  },
  marinabay: {
    largada: '11-10-2026 20:00', sol: [[-17.2, 262.9], [-29.9, 262.5], [-42.5, 261.5]],
    asf: { tono: [1.06, 1.03, .98], edad: .75, calle: 1 },    // calle con tramos reasfaltados (Dromo 2022)
    piano: { c: ['#c8102e', '#f2f2ee'], paso: 1.6 }, borde: 'a',
    pinta: ['L 110 180 .2 2.2 marino', 'L 225 315 .2 2.2 marino', 'R 110 300 1.6 2.2 marino', 'R 4430 4600 .2 2.2 marino', 'R 4600 4927 .1 .8 ocre', 'R 0 100 .1 .8 ocre']
  },
  sakhir: {
    largada: '13-4-2025 18:00', sol: [[-.1, 280.7], [-11.2, 286.3], [-21.4, 292.6]],
    asf: { tono: [1.02, .99, .93], edad: .55, polvo: [.62, .5, .34, .3] },  // grauvaca muy abrasiva; arena arrastrada por el viento
    piano: { c: ['#c8182a', '#f2f2ee'], paso: 2 }, borde: 'k', arena: 1,
    zonas: ['L 0 420 v', 'L 420 545 v3 a8 v', 'L 545 625 a', 'L 625 700 v', 'L 700 910 k3 a15 k', 'R 470 505 a', 'R 505 650 a4 v', 'R 650 780 a', 'L 1395 1600 k2 a14 k', 'L 1655 2060 a', 'L 2060 2235 k3 a16 k', 'R 2075 2290 k2 a10 k', 'R 2500 2580 a', 'R 3300 3500 a', 'L 3600 3955 k3 a', 'R 3955 4060 k', 'L 4960 5412 v'],
    pinta: ['L 1655 2060 .6 26 tri', 'L 2595 3310 1.7 11 arco:cielo', 'R 2590 3290 1.7 9 arco:cielo', 'R 1880 2040 3 13 arco:salmon', 'R 3515 3755 1.7 12 arco:ocre', 'L 4170 4640 1.7 11 arco:salmon', 'R 4170 4640 1.7 10 arco:salmon', 'L 4755 4885 2 13 arco:salmon', 'L 3960 4080 1.7 12 arco:cielo'],
    pianos: ['R 655 790', 'L 1395 1515', 'R 1885 1965', 'L 2075 2245', 'R 2580 2690', 'L 3770 3955', 'L 4090 4195', 'L 4625 4735', 'L 4755 4945']
  },
  albertpark: {
    largada: '8-3-2026 15:00', sol: [[51.3, 322.9], [45.6, 309.6], [38.7, 299]],
    asf: { tono: [.84, .81, .81], grava: [.78, .64, .55], edad: .3 },                 // reasfaltado en enero de 2022 (Speedcafe)
    piano: { c: ['#c8182a', '#f2f2ee'], paso: 1.6 }, borde: 'a1.7 c',
    zonas: ['L 335 430 c3 r', 'L 1055 1155 c3 r', 'L 1850 1965 c2 r', 'L 2435 2475 a', 'L 2475 2530 c4 r', 'L 3415 3540 c3 r', 'L 4100 4175 c2 r', 'L 4365 4520 c4 r'],
    muro: ['L 335 430 20', 'L 1055 1155 18', 'L 1850 1965 20', 'L 2430 2530 14', 'L 3415 3540 20', 'L 4100 4175 14', 'L 4365 4520 12']
  },
  montreal: {
    largada: '24-5-2026 16:00', sol: [[44.3, 253.5], [36.6, 263], [28.8, 271.3]],
    asf: { tono: [.9, .88, .85], edad: .2 },                  // reasfaltado completo y pianos nuevos en 2024 (Pirelli)
    piano: { c: ['#c8182a', '#f2f2ee'], paso: 1.35 }, borde: 'a1.7 c',
    zonas: ['R 485 515 a', 'R 1445 1530 a', 'L 2195 2235 a', 'L 2885 2945 a', 'L 4105 4215 a'],
    pinta: ['L 290 375 .3 2 rojo'],
    muro: ['L 535 640 13', 'R 485 590 12', 'L 955 1035 8', 'R 1445 1540 14', 'L 1450 1545 8', 'L 2235 2330 14', 'L 2885 2945 13', 'L 4105 4215 13']
  },
  zandvoort: {
    largada: '23-8-2026 15:00', sol: [[46.2, 207.3], [42.3, 221.7], [37.2, 234.5]],
    asf: { tono: [1.16, 1.18, 1.2], grava: [1.1, 1.13, 1.12], edad: .85, polvo: [.6, .54, .42, .22] },  // asfalto claro, remendado por tramos y con arena de las dunas (Pirelli 2026)
    piano: { c: ['#c8182a', '#f2f2ee'], c2: ['#e8730c', '#f2f2ee'], paso: 1.6, paso2: 6.2 },
    zonas: ['L 365 418 a', 'L 418 570 c3 r', 'L 745 868 c3 r', 'R 1375 1470 a', 'L 1620 1955 c2 r', 'L 2090 2180 a3 r', 'L 2180 2320 a5 c', 'L 2320 2405 c2 r', 'R 2540 2705 c2 r', 'R 2775 2845 a', 'L 3125 3170 a', 'L 3170 3290 r', 'L 3555 3725 c2 r'],
    pinta: ['L 3128 3165 9 20 lila'],
    pianos: ['L 520 580', 'L 820 850', 'R 960 1030', 'L 1870 1930', 'L 2155 2320', 'R 2650 2690', 'R 3310 3370', 'L 3635 3705']
  },
  yasmarina: {
    largada: '6-12-2026 17:00', sol: [[6.1, 241.9], [-3, 246.6], [-12.2, 250.6]],
    asf: { tono: [.68, .67, .66], edad: .3 },
    piano: { c: ['#c8182a', '#f2f2ee'], paso: 3.2 }, borde: 'a', filo: 'azul',   // filete azul y blanco en todo el borde de pista
    zonas: ['L 470 590 k', 'L 1040 1195 a2 v', 'L 1540 1950 a2 v', 'L 3225 3960 a3 v', 'L 3985 4105 a2 k', 'R 635 765 a3 v', 'R 4325 4490 k'],
    pinta: ['R 240 470 1.5 18 azul', 'R 500 640 1.5 16 azul', 'L 860 1040 1.5 26 azul', 'L 1205 1300 1.5 26 azul', 'R 1285 1362 1.5 24 azul', 'L 1300 1445 1.5 14 azul', 'R 1362 1500 1.5 4 azul', 'R 2520 2710 1.5 22 azul', 'R 2770 2860 1.5 7 azul', 'R 3535 3910 1.5 20 azul', 'L 4105 4370 1.5 20 azul', 'L 4715 4795 1.5 18 azul', 'L 4960 5110 1.5 8 azul'],
    pianos: ['R 160 250', 'R 300 380', 'L 230 275', 'L 555 610', 'L 830 860', 'R 1080 1200', 'L 1200 1340', 'L 1940 2050', 'R 2430 2530', 'R 3440 3560', 'L 3500 3560', 'R 3575 3650', 'L 4130 4260', 'R 4240 4300', 'R 4770 4860', 'L 4800 4960']
  },
  imola: {
    largada: '18-5-2025 15:00', sol: [[56.3, 231.9], [49.5, 245.3], [41.9, 255.9]],   // última edición corrida
    asf: { tono: [.86, .84, .82], grava: [1.06, 1, .9], edad: .55 },
    piano: { c: ['#c8182a', '#f2f2ee'], paso: 2 },
    zonas: ['L 515 640 c2 r', 'R 440 460 a3 c', 'R 460 825 c2 r', 'R 1095 1290 c3 r', 'L 1175 1300 r', 'R 1428 1515 r', 'R 2090 2235 c1 r', 'R 2235 2400 c3 r', 'L 2500 2530 r', 'L 2530 2610 a6 r', 'L 2610 2665 a9 r', 'L 2665 2750 r', 'R 3118 3178 a', 'R 3178 3252 r', 'R 3252 3310 a', 'L 3785 3838 c3 r', 'L 3838 3890 c3 a', 'R 3888 4012 r', 'R 4018 4120 c1 r', 'L 4400 4610 c2 r', 'L 4610 4725 a'],
    pinta: ['L 460 490 0 3 verde', 'R 465 507 0 3 verde', 'L 650 690 0 3 verde', 'R 755 785 0 2 verde', 'L 1097 1130 0 3 verde', 'L 1298 1322 0 2 verde', 'L 2525 2568 0 5.5 verde', 'L 2568 2628 0 6 blanco', 'L 2628 2672 0 8 rojo', 'R 2616 2642 0 2 verde', 'L 3125 3160 0 2 verde', 'R 3130 3178 0 14 verde', 'R 3252 3308 0 14 verde', 'L 3155 3172 1 5 verde', 'L 4012 4060 0 4 verde'],
    pianos: ['L 35 155', 'R 368 450', 'R 502 556', 'L 574 616', 'R 706 778', 'R 980 1066', 'L 1206 1300', 'R 1176 1212', 'L 1425 1540', 'R 1535 1612', 'L 1728 1812', 'L 2055 2130', 'R 2154 2236', 'L 2334 2402', 'L 2532 2665', 'R 2740 2816', 'L 3030 3125', 'R 3182 3266', 'L 3582 3668', 'R 3690 3890', 'R 3930 4016', 'R 4070 4166', 'L 4200 4290', 'L 4455 4620']
  }
};

export const ficha = (id) => FICHA[id] || null;
// sol del motor en el momento f (0 largada, 1 final) de la carrera
export function solEn(id, f = .5) {
  const s = FICHA[id]?.sol; if (!s) return null;
  const k = Math.min(1.999, Math.max(0, f * 2)), i = Math.floor(k), t = k - i, a = s[i], b = s[i + 1];
  return { elev: a[0] + (b[0] - a[0]) * t, azim: 180 - (a[1] + (b[1] - a[1]) * t) };
}

// ---------------------------------------------------------------- escapatorias
const COD = { c: 0, r: 1, a: 2, k: 3, v: 4 }, BORDE = 2.1;
const perfil = (toks) => {
  const q = toks.map(t => [COD[t[0]], t.length > 1 ? +t.slice(1) : 1e3]);
  if (q.length === 1) { const t = q[0][0]; return t >= 2 ? [t, t, t, BORDE, BORDE] : [2, t, t, BORDE, BORDE]; }
  if (q.length === 2) return [q[0][0], q[1][0], q[1][0], q[0][1], q[0][1]];
  return [q[0][0], q[1][0], q[2][0], q[0][1], q[1][1]];
};
const tramo = (s, k) => { const p = s.split(' '); return { s: p[0] === 'R' ? 1 : -1, a: +p[1] * k, b: +p[2] * k, r: p.slice(3) }; };
const recorre = (track, a, b, f) => { const { N, ds } = track, i0 = Math.round(a / ds), i1 = Math.round(b / ds); for (let j = i0; j <= i1; j++) f(((j % N) + N) % N, j, i0, i1); };

// tramos extra de piano y barrera deseada en los trazados urbanos (se llaman desde buildTrack antes de calcular los muros)
export function pianosReales(def, N, ds, L, R) {
  const F = FICHA[def.id]; if (!F?.pianos) return; const k = def.points.realLen ? N * ds / def.points.realLen : 1;
  for (const t of F.pianos.map(s => tramo(s, k))) recorre({ N, ds }, t.a, t.b, i => { (t.s > 0 ? R : L)[i] = 1; });
}
export function murosReales(def, N, ds, halfAt, L, R) {
  const F = FICHA[def.id]; if (!F?.muro) return; const k = def.points.realLen ? N * ds / def.points.realLen : 1;
  for (const t of F.muro.map(s => tramo(s, k))) recorre({ N, ds }, t.a, t.b, i => { const W = t.s > 0 ? R : L; W[i] = Math.max(W[i], halfAt[i] + +t.r[0]); });
}

// perfil por estación: { t0, t1, t2 (tipo de cada franja), a, b (dónde acaban la 1ª y la 2ª, m desde el borde) } por lado
export function escapatorias(track) {
  const F = FICHA[track.def.id]; if (!F) return null;
  const { N, ds } = track, k = N * ds / (track.def.points.realLen || N * ds), out = {};
  const base = perfil((F.borde || 'c').split(' '));
  for (const s of [-1, 1]) {
    const T = [new Uint8Array(N).fill(base[0]), new Uint8Array(N).fill(base[1]), new Uint8Array(N).fill(base[2])], a = new Float32Array(N).fill(base[3]), b = new Float32Array(N).fill(base[4]);
    for (const z of (F.zonas || []).map(q => tramo(q, k))) { if (z.s !== s) continue; const p = perfil(z.r); recorre(track, z.a, z.b, i => { for (let q = 0; q < 3; q++) T[q][i] = p[q]; a[i] = p[3]; b[i] = p[4]; }); }
    // límites redondeados: la grava y el asfalto entran y salen en curva, no a escuadra
    const sm = (v) => { let o = v; for (let q = 0; q < 2; q++) { const n = new Float32Array(N); for (let i = 0; i < N; i++) { let t = 0; for (let d = -4; d <= 4; d++) t += Math.min(30, o[(i + d + N) % N]); n[i] = t / 9; } o = n; } return o; };
    out[s > 0 ? 'R' : 'L'] = { t: T, a: sm(a), b: sm(b) };
  }
  return out;
}
// superficie a «lat» metros del eje: 0 césped/tierra · 1 grava · 2 asfalto · 3 asfalto pintado · 4 césped regado; -1 sin ficha (laboratorio)
export function tipoEn(track, i, s, lat) {
  const e = track.esc && (s > 0 ? track.esc.R : track.esc.L); if (!e) return -1;
  const d = lat - track.halfAt[i]; return e.t[d < e.a[i] ? 0 : d < e.b[i] ? 1 : 2][i];
}
const lin = (h) => { const n = parseInt(h.slice(1), 16), f = (v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return [f(n >> 16), f(n >> 8 & 255), f(n & 255)]; };
export const colorDe = (n) => lin(C[n] || n);

// pintura de las escapatorias: polígonos de color de vértice en la capa «paint» (una sola malla, sin texturas)
// h: { lado (sólo ese), G, P(i, lat, dy) → [x,y,z], W(i, s) barrera, halfAt (semianchura por estación), kw (ancho de piano) }
export function pintarEscapatorias(track, h) {
  const F = FICHA[track.def.id]; if (!F) return; const { N, ds } = track, k = N * ds / (track.def.points.realLen || N * ds), { G, P, halfAt, kw } = h, DY = .058, H = (j) => halfAt[((j % N) + N) % N];
  const V = (j, lat, c) => { const i = ((j % N) + N) % N, f = track.dark ? track.dark[i] : 1, [x, y, z] = P(i, lat, DY); return G.v(x, y, z, 0, 0, c[0] * f, c[1] * f, c[2] * f); };
  const quad = (j, s, a0, b0, a1, b1, c) => { if (b0 - a0 < .05 && b1 - a1 < .05) return; G.quadF(V(j, s * (H(j) + a0), c), V(j, s * (H(j) + b0), c), V(j + 1, s * (H(j + 1) + b1), c), V(j + 1, s * (H(j + 1) + a1), c), 0, 1, 0); };
  const banda = (s, i0, i1, d0, d1, c, rampa = 12) => {
    const L = i1 - i0, r = Math.max(1, Math.min(rampa, L * .3)), kb = s > 0 ? track.kerbR : track.kerbL;
    const lim = (j) => { const i = ((j % N) + N) % N, e = Math.min(1, (Math.min(j - i0, i1 - j) + .15) / r), w = h.W(i, s) - H(i) - .35, t = Math.sqrt(e), a = Math.min(w, Math.max(d0, kb[i] ? kw : 0)); return [a, Math.max(a, Math.min(w, d0 + (d1 - d0) * t))]; };
    let p = lim(i0); for (let j = i0; j < i1; j++) { const q = lim(j + 1); quad(j, s, p[0], p[1], q[0], q[1], c); p = q; }
  };
  for (const t of (F.pinta || []).map(q => tramo(q, k)).filter(t => !h.lado || t.s === h.lado)) {
    const i0 = Math.round(t.a / ds), i1 = Math.round(t.b / ds), d0 = +t.r[0], d1 = +t.r[1], mot = t.r[2], s = t.s, w = (j) => h.W(((j % N) + N) % N, s) - H(j) - .5;
    if (mot === 'tri') {                                      // mosaico de triángulos (Sakhir, curvas 5-7)
      const K = ['cielo', 'aqua', 'noche', 'cielo', 'noche', 'aqua'].map(colorDe), st = 4, fila = 7; let q = 0;
      for (let j = i0; j < i1; j += st, q++) for (let r = 0; d0 + r * fila < d1; r++) {
        const da = d0 + r * fila, db = da + fila, a = Math.min(da, w(j)), b = Math.min(db, w(j)), a2 = Math.min(da, w(j + st)), b2 = Math.min(db, w(j + st)); if (b - a < .3 && b2 - a2 < .3) continue;
        const f = (q + r) % 2, c1 = K[(q * 2 + r) % 6], c2 = K[(q + r * 2 + 3) % 6], A = (c) => V(j, s * (H(j) + a), c), B = (c) => V(j, s * (H(j) + b), c), D = (c) => V(j + st, s * (H(j + st) + a2), c), E = (c) => V(j + st, s * (H(j + st) + b2), c);
        const T = (x, y, z) => G.quadF(x, y, z, z, 0, 1, 0);
        if (f) { T(A(c1), B(c1), E(c1)); T(A(c2), E(c2), D(c2)); } else { T(A(c1), B(c1), D(c1)); T(B(c2), E(c2), D(c2)); }
      }
    } else if (mot.startsWith('arco:')) {                     // arabescos: medias lunas y rombos (interpretación propia de los dibujos reales)
      const c = colorDe(mot.slice(5)), esp = Math.round(13 / ds); let q = 0;
      for (let j = i0 + 3; j < i1 - 3; j += esp, q++) {
        const i = ((j % N) + N) % N, mx = Math.min(d1, w(j)), R = Math.min(5.2, (mx - d0) * .5); if (R < 1) continue; const cen = d0 + R, a0 = q * 2.1, tn = track.tan[i], sd = track.side[i];
        const pt = (rr, a) => { const al = Math.cos(a) * rr, la = Math.sin(a) * rr, [x, y, z] = P(i, s * (H(i) + cen + la), DY), f = track.dark ? track.dark[i] : 1, y2 = P((i + Math.round(al / ds) + N) % N, s * (H(i) + cen + la), DY)[1]; void sd; void y; return G.v(x + tn.x * al, y2, z + tn.z * al, 0, 0, c[0] * f, c[1] * f, c[2] * f); };
        const n = 9; let p = null; for (let e = 0; e <= n; e++) { const u = e / n, a = a0 + u * 3.9, g = Math.sin(u * Math.PI) * .34 + .03, r = [pt(R * (1 - g), a), pt(R, a)]; if (p) G.quadF(p[0], p[1], r[1], r[0], 0, 1, 0); p = r; }
        if (q % 2) { const r = R * .28; G.quadF(pt(r, 0), pt(r, 1.57), pt(r, 3.14), pt(r, 4.71), 0, 1, 0); }
      }
    } else banda(s, i0, i1, d0, d1, colorDe(mot));
  }
  if (F.filo) for (const s of h.lado ? [h.lado] : [-1, 1]) {                      // filete de borde continuo: banda de color entre dos líneas blancas (donde no hay piano)
    const kb = s > 0 ? track.kerbR : track.kerbL, c = colorDe(F.filo), w = colorDe('blanco');
    for (let j = 0; j < N; j++) { if (kb[j] || kb[(j + 1) % N]) continue; if (h.libre && !h.libre(j, s)) continue; quad(j, s, .02, 1.1, .02, 1.1, c); quad(j, s, 1.1, 1.32, 1.1, 1.32, w); }
  }
}
