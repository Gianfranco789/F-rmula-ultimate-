// FORMULA ULTIMATE — Telemetría para la charla con el ingeniero (puro): guarda la velocidad de cada coche en cada punto de la pista y, con
// la mejor vuelta válida de cada uno, dice en qué curva se pierde o se gana tiempo. Compara contra tu compañero (mismo coche) si marcó vuelta.
// Curvas con su número oficial: [número, nombre o '', metros desde la meta]
export const CURVAS = {
  monza: [[1, 'Rettifilo', 640], [4, 'Roggia', 1850], [6, 'primera de Lesmo', 2266], [7, 'segunda de Lesmo', 2572], [8, 'Ascari', 3660], [11, 'Parabólica', 4829]],
  montecarlo: [[1, 'Sainte Dévote', 112], [4, 'Casino', 790], [6, 'horquilla', 1170], [8, 'Portier', 1340], [10, 'chicana del puerto', 2010], [12, 'Tabac', 2281], [15, 'Piscina', 2620], [18, 'La Rascasse', 2831]],
  silverstone: [[3, 'Village', 682], [4, 'The Loop', 830], [6, 'Brooklands', 1792], [9, 'Copse', 2830], [13, 'Becketts', 3812], [15, 'Stowe', 4884], [16, 'Vale', 5310]],
  spa: [[1, 'La Source', 224], [5, 'Les Combes', 2300], [8, 'Bruxelles', 2974], [10, 'Pouhon', 3656], [12, 'Fagnes', 4342], [14, 'Campus', 4800], [18, 'Bus Stop', 6630]],
  suzuka: [[2, '', 592], [4, 'las Eses', 1134], [9, 'segunda de Degner', 2234], [11, 'horquilla', 2702], [13, 'Spoon', 3732], [15, '130R', 4752], [16, 'chicana', 5190]],
  interlagos: [[1, 'S de Senna', 336], [4, 'Descida do Lago', 1402], [6, 'Ferradura', 2134], [8, 'Laranjinha', 2328], [10, 'Bico de Pato', 2744], [12, 'Junção', 3236]],
  marinabay: [[1, '', 132], [3, '', 280], [5, '', 680], [7, 'Memorial', 1510], [8, '', 1724], [10, '', 2346], [13, '', 2768], [14, '', 3328], [16, '', 4054]],
  sakhir: [[1, '', 558], [4, '', 1354], [8, '', 2094], [10, '', 2566], [11, '', 3284], [13, '', 3962], [14, '', 4757]],
  albertpark: [[1, '', 332], [3, '', 1068], [6, '', 1858], [11, '', 4112], [12, '', 4354], [13, '', 4626]],
  montreal: [[2, 'S de Senna', 536], [3, '', 938], [6, '', 1462], [8, '', 2220], [10, 'horquilla', 2906], [13, 'última chicana', 4125]],
  zandvoort: [[1, 'Tarzan', 430], [3, 'Hugenholtz', 912], [8, '', 2328], [10, '', 2549], [11, '', 3167], [13, '', 3585]],
  yasmarina: [[1, '', 270], [5, 'horquilla', 1326], [6, '', 2520], [9, '', 3572], [12, '', 4231], [14, '', 4457], [16, '', 4979]],
  imola: [[2, 'Tamburello', 472], [5, 'variante Villeneuve', 1113], [7, 'Tosa', 1517], [9, 'Piratella', 2103], [11, 'Acque Minerali', 2629], [14, 'Variante Alta', 3139], [17, 'primera Rivazza', 3912], [18, 'segunda Rivazza', 4032]]
};
export const nombreCurva = ([n, nombre]) => `la curva ${n}${nombre ? ` (${nombre})` : ''}`;

export class Telemetria {
  constructor(race) { this.r = race; this.N = race.track.N; this.D = new Map(); }
  // una vez por fotograma: rellena los puntos recorridos desde el anterior
  tick() {
    const N = this.N; for (const c of this.r.cars) {
      if (c.garage || c.remote) continue; const p = c.phys, i = p.index; let d = this.D.get(c); if (!d) this.D.set(c, d = { v: new Float32Array(N), i, mejor: null, t: Infinity });
      let n = (i - d.i + N) % N; if (n > 40) n = 0; const v = Math.max(3, p.v); for (let k = 0; k <= n; k++) d.v[(i - k + N) % N] = v; d.i = i;
    }
  }
  vuelta(c, t) { const d = this.D.get(c); if (d && t < d.t) { d.t = t; (d.mejor ||= new Float32Array(this.N)).set(d.v); } }
  // diferencia por curva contra tu compañero o, si no hay, contra la mejor vuelta de la sesión: positivo = perdés
  resumen() {
    const me = this.r.player, yo = this.D.get(me), t = this.r.track, N = this.N, L = CURVAS[t.def?.id || this.r.def?.id]; if (!yo?.mejor || !L) return null;
    const otros = this.r.cars.filter(c => c !== me && this.D.get(c)?.mejor), mate = otros.find(c => c.team.id === me.team.id), ref = mate || otros.sort((a, b) => this.D.get(a).t - this.D.get(b).t)[0]; if (!ref) return null;
    const R = this.D.get(ref), m = (x) => Math.round(x / t.ds), suma = (a, b) => { let s = 0; for (let k = a; k < b; k++) { const i = (k + N) % N; if (yo.mejor[i] > 0 && R.mejor[i] > 0) s += t.ds / yo.mejor[i] - t.ds / R.mejor[i]; } return s; };
    const curvas = L.map(([n, nombre, x], k) => { const antes = k ? Math.min(110, (x - L[k - 1][2]) / 2) : 110, des = k < L.length - 1 ? Math.min(110, (L[k + 1][2] - x) / 2) : 110, a = m(x), e = suma(a - m(antes), a), s = suma(a, a + m(des)); return { n, nombre, d: +(e + s).toFixed(3), entra: +e.toFixed(3), sale: +s.toFixed(3), v: Math.round(R.mejor[a % N] * 3.6) }; });
    const total = suma(0, N); return { mate: !!mate, ref: ref.driverId || null, curvas, recta: +(total - curvas.reduce((a, c) => a + c.d, 0)).toFixed(3), total: +total.toFixed(3) };
  }
}
