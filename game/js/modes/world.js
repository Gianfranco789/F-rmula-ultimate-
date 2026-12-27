// FORMULA ULTIMATE — Mundo del automovilismo del Modo historia (puro: sin THREE ni DOM; probado en Node).
// Equipos de F1 y F2, pilotos con atributos, reputación / rendimiento / potencial separados, contratos,
// objetivos contextuales, evaluación de temporada, continuidad contractual (renovación, no renovación,
// despido, cesión), ofertas y negociación, y mercado de pilotos que también mueve a la IA.
// Determinista: toda la aleatoriedad sale del generador con semilla guardado en world.rng.

export const NATS = ['España', 'Argentina', 'México', 'Brasil', 'Italia', 'Francia', 'Reino Unido', 'Alemania', 'Japón', 'Países Bajos', 'Australia', 'EE. UU.', 'Chile', 'Colombia', 'Uruguay', 'Bélgica', 'Finlandia', 'Canadá', 'Suecia', 'Dinamarca'];
const FIRST = ['Lucas', 'Mateo', 'Diego', 'Hugo', 'Marco', 'Théo', 'Oliver', 'Jonas', 'Kenta', 'Daan', 'Liam', 'Ethan', 'Tomás', 'Santiago', 'Bruno', 'Elias', 'Aaro', 'Noah', 'Felipe', 'Álvaro', 'Iker', 'Luca', 'Rafael', 'Nico', 'Emil', 'Yuki', 'Arjun', 'Gabriel', 'Leo', 'Owen', 'Julián', 'Pablo', 'Victor', 'Mikael', 'Sami', 'Adrián', 'Enzo', 'Maxime', 'Ryo', 'Joaquín', 'Lorenzo', 'Isaac', 'Simón', 'Andrés', 'Kai'];
const LAST = ['Vidal', 'Correa', 'Brandt', 'Halloran', 'Okada', 'Visser', 'Lemaire', 'Castell', 'Ferrand', 'Marchetti', 'Ruiz', 'Sandoval', 'Kowal', 'Nyström', 'Achterberg', 'Ibáñez', 'Delacroix', 'Montes', 'Arrieta', 'Quiroga', 'Tamura', 'Holm', 'Rinaldi', 'Duarte', 'Salgado', 'Pereyra', 'Kessler', 'Lindahl', 'Moreira', 'Beaumont', 'Vance', 'Oyarzun', 'Faraday', 'Esteve', 'Navas', 'Ritter', 'Kuroda', 'Valois', 'Mendes', 'Aguirre', 'Strand', 'Barlow', 'Cifuentes', 'Rocha', 'Ward'];

// Equipos reales de la temporada 2026 de Fórmula 2 (fuentes en docs/TEAM_DATA_SOURCES.md). Sede, fundación,
// títulos y alineación titular de la ronda 1 verificados; los títulos son los del FIA F2 (2017–2025), antes de que
// arranque la temporada 2026 del juego. Colores: aproximación de la librea. Sin logotipos oficiales (ver crest.js).
//  nivel: 1–5 (fuerza estructural e historial) · proyeccion: perfil deportivo · negocio: perfil negociador
//  potencia / aero / manejo: iguales para todos (F2_COCHE), porque la F2 es monomarca y el coche no se puede modificar.
//  trabajo: puesta a punto, estrategia y boxes; valoración de juego estimada según el orden competitivo de 2025–2026.
const P = (nombre, apellido, abrev, num, nat, nac, r) => ({ nombre, apellido, abrev, num, nat, nac, r });
export const F2_TEAMS = [
  { id: 'f2-invicta', nombre: 'Invicta Racing', codigo: 'INV', c1: '#f7ee1e', c2: '#131316', c3: '#f3f3f0', potencia: 86, aero: 86, manejo: 86, trabajo: 86,
    nivel: 5, fundado: 2024, sede: 'Attleborough, Reino Unido', titulosEquipos: 2, titulosPilotos: 2, proyeccion: 'Doble campeón de equipos vigente', negocio: 'elite',
    historia: 'Propiedad de Invicta Watch Group, empezó a competir en 2024 absorbiendo el equipo de F2 de Virtuosi Racing. Campeón de equipos en 2024 y 2025, y de pilotos con Gabriel Bortoleto (2024) y Leonardo Fornaroli (2025).',
    pilotos: [P('Rafael', 'Câmara', 'CAM', 1, 'Brasil', 2005, 74), P('Joshua', 'Dürksen', 'DUR', 2, 'Paraguay', 2003, 70)] },
  { id: 'f2-hitech', nombre: 'Hitech', codigo: 'HIT', c1: '#b9bfd6', c2: '#121317', c3: '#f1f2f4', potencia: 86, aero: 86, manejo: 86, trabajo: 84,
    nivel: 3, fundado: 2002, sede: 'Silverstone, Reino Unido', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Busca su primer título en F2', negocio: 'ambicioso',
    historia: 'Fundado en 2002 por Dennis Rushen y David Hayle, con sede en Silverstone. Debutó en F2 en 2020 y terminó cuarto en el campeonato de equipos en su primer año.',
    pilotos: [P('Ritomo', 'Miyata', 'MIY', 3, 'Japón', 1999, 70), P('Colton', 'Herta', 'HER', 4, 'EE. UU.', 2000, 74)] },
  { id: 'f2-campos', nombre: 'Campos Racing', codigo: 'CAM', c1: '#e3e9f3', c2: '#d31919', c3: '#f5b00c', potencia: 86, aero: 86, manejo: 86, trabajo: 87,
    nivel: 4, fundado: 1997, sede: 'Alzira, España', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Aspirante en alza', negocio: 'ambicioso',
    historia: 'Fundado en 1997 en Alzira (Valencia) por el expiloto de Fórmula 1 Adrián Campos; hoy lo dirige Adrián Campos Jr.',
    pilotos: [P('Noel', 'León', 'LEO', 5, 'México', 2004, 70), P('Nikola', 'Tsolov', 'TSO', 6, 'Bulgaria', 2006, 73)] },
  { id: 'f2-dams', nombre: 'DAMS Lucas Oil', codigo: 'DAM', c1: '#0e1850', c2: '#56b0f7', c3: '#eef3f8', potencia: 86, aero: 86, manejo: 86, trabajo: 85,
    nivel: 3, fundado: 1988, sede: 'Ruaudin, Francia', titulosEquipos: 1, titulosPilotos: 0, proyeccion: 'Campeón de equipos en 2019', negocio: 'equilibrado',
    historia: 'Fundado en 1988 por Jean-Paul Driot y René Arnoux, con sede en Ruaudin (Francia). Ha sido campeón de equipos en GP2 y en F2 (2019).',
    pilotos: [P('Dino', 'Beganovic', 'BEG', 7, 'Suecia', 2004, 69), P('Roman', 'Bilinski', 'BIL', 8, 'Polonia', 2004, 67)] },
  { id: 'f2-mp', nombre: 'MP Motorsport', codigo: 'MP', c1: '#fc6214', c2: '#131417', c3: '#f1f2f3', potencia: 86, aero: 86, manejo: 86, trabajo: 86,
    nivel: 4, fundado: 1995, sede: 'Westmaas, Países Bajos', titulosEquipos: 1, titulosPilotos: 1, proyeccion: 'Doblete de títulos en 2022', negocio: 'equilibrado',
    historia: 'Fundado en 1995 en Westmaas (Países Bajos). En 2022 ganó el título de pilotos con Felipe Drugovich y el de equipos de F2.',
    pilotos: [P('Gabriele', 'Minì', 'MIN', 9, 'Italia', 2005, 71), P('Oliver', 'Goethe', 'GOE', 10, 'Alemania', 2004, 67)] },
  { id: 'f2-prema', nombre: 'Prema Racing', codigo: 'PRE', c1: '#e01016', c2: '#f3f5f7', c3: '#128a2c', potencia: 86, aero: 86, manejo: 86, trabajo: 84,
    nivel: 5, fundado: 1983, sede: 'Grisignano di Zocco, Italia', titulosEquipos: 2, titulosPilotos: 3, proyeccion: 'Tres títulos de pilotos en F2', negocio: 'elite',
    historia: 'Fundado en 1983 en Grisignano di Zocco (Véneto). En F2 ganó los títulos de pilotos con Charles Leclerc (2017), Mick Schumacher (2020) y Oscar Piastri (2021), y el de equipos en 2020 y 2021.',
    pilotos: [P('Sebastián', 'Montoya', 'MON', 11, 'Colombia', 2005, 68), P('Mari', 'Boya', 'BOY', 12, 'España', 2004, 67)] },
  { id: 'f2-rodin', nombre: 'Rodin Motorsport', codigo: 'ROD', c1: '#101114', c2: '#e6ecf0', c3: '#8a9097', potencia: 86, aero: 86, manejo: 86, trabajo: 87,
    nivel: 4, fundado: 2024, sede: 'Farnham, Reino Unido', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Proyecto nuevo sobre la base de Carlin', negocio: 'ambicioso',
    historia: 'Nació en 2024 de la estructura del antiguo equipo Carlin, después de que el fabricante neozelandés Rodin Cars se convirtiera en su accionista mayoritario en 2023. Sede en Farnham (Inglaterra).',
    pilotos: [P('Martinius', 'Stenshorne', 'STE', 14, 'Noruega', 2006, 70), P('Alex', 'Dunne', 'DUN', 15, 'Irlanda', 2005, 74)] },
  { id: 'f2-art', nombre: 'ART Grand Prix', codigo: 'ART', c1: '#15171c', c2: '#ee1519', c3: '#f1f2f3', potencia: 86, aero: 86, manejo: 86, trabajo: 85,
    nivel: 5, fundado: 1996, sede: 'Saint-Pierre-du-Perray, Francia', titulosEquipos: 1, titulosPilotos: 3, proyeccion: 'Cantera histórica de campeones', negocio: 'elite',
    historia: 'Fundado en 1996 (como ASM) por Frédéric Vasseur y Nicolas Todt. Ganó los títulos de GP2 con Nico Rosberg (2005) y Lewis Hamilton (2006), y los de F2 con George Russell (2018), Nyck de Vries (2019) y Théo Pourchaire (2023), además del de equipos de 2023.',
    pilotos: [P('Kush', 'Maini', 'MAI', 16, 'India', 2000, 68), P('Tasanapol', 'Inthraphuvasak', 'INT', 17, 'Tailandia', 2005, 66)] },
  { id: 'f2-aix', nombre: 'AIX Racing', codigo: 'AIX', c1: '#49c32f', c2: '#111216', c3: '#f0f2f3', potencia: 86, aero: 86, manejo: 86, trabajo: 83,
    nivel: 2, fundado: 2024, sede: 'Andernach, Alemania', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Equipo joven, desde 2024', negocio: 'cantera',
    historia: 'Equipo de capital emiratí con base en Andernach (Alemania), creado en 2024 a partir de PHM Racing. Su primera victoria en F2 llegó en 2024 con Taylor Barnard en una carrera al sprint.',
    pilotos: [P('Emerson', 'Fittipaldi Jr.', 'FIT', 20, 'Brasil', 2007, 64), P('Cian', 'Shields', 'SHI', 21, 'Reino Unido', 2005, 61)] },
  { id: 'f2-var', nombre: 'Van Amersfoort Racing', codigo: 'VAR', c1: '#14161a', c2: '#f4590e', c3: '#a9aeb6', potencia: 86, aero: 86, manejo: 86, trabajo: 84,
    nivel: 2, fundado: 1975, sede: 'Zeewolde, Países Bajos', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Escuela de formación', negocio: 'cantera',
    historia: 'Fundado en 1975 por Frits van Amersfoort en Zeewolde (Países Bajos). Escuela clásica de categorías de formación: por su equipo de F3 europea pasó Max Verstappen en 2014.',
    pilotos: [P('Nico', 'Varrone', 'VAR', 22, 'Argentina', 2000, 65), P('Rafael', 'Villagómez', 'VIL', 23, 'México', 2001, 65)] },
  { id: 'f2-trident', nombre: 'Trident', codigo: 'TRI', c1: '#12128f', c2: '#ee2530', c3: '#f1f4f4', potencia: 86, aero: 86, manejo: 86, trabajo: 84,
    nivel: 2, fundado: 2006, sede: 'Milán, Italia', titulosEquipos: 0, titulosPilotos: 0, proyeccion: 'Busca su primer título en F2', negocio: 'cantera',
    historia: 'Fundado en 2006 por Maurizio Salvadori, con sede en Milán. Aún sin títulos en F2; ganó el campeonato de equipos de FIA F3 en 2021.',
    pilotos: [P('Laurens', 'van Hoepen', 'VHO', 24, 'Países Bajos', 2005, 67), P('John', 'Bennett', 'BEN', 25, 'Reino Unido', 2003, 64)] }
];
// identificadores de las parrillas ficticias anteriores (partidas antiguas): se detectan al cargar
export const LEGACY_TEAM_IDS = ['aurora', 'vortex', 'halcon', 'nebula', 'titan', 'solaris', 'kronos', 'zenit', 'cefiro', 'meridiano',
  'f2-rayo', 'f2-condor', 'f2-brisa', 'f2-atlas', 'f2-delta', 'f2-icaro', 'f2-nimbo', 'f2-orca', 'f2-pampa', 'f2-volta'];

// perfil negociador de un equipo: margen salarial, paciencia y exigencia (según nivel y estilo)
export const NEGO = {
  elite:       { flex: .10, patience: 2, demand: 8, years: [1, 2],    label: 'Exigente · paga bien, apenas negocia' },
  ambicioso:   { flex: .16, patience: 2, demand: 4, years: [1, 2],    label: 'Firme · negocia poco' },
  equilibrado: { flex: .22, patience: 3, demand: 0, years: [1, 2, 3], label: 'Abierto a negociar' },
  cantera:     { flex: .30, patience: 4, demand: -4, years: [1, 2, 3], label: 'Flexible · presupuesto corto' },
  f1:          { flex: .18, patience: 3, demand: 0, years: [1, 2, 3], label: 'Equipo de F1' }
};
export const negoProfile = (t) => NEGO[t?.negocio] || (t?.cat === 'F1' ? NEGO.f1 : NEGO.equilibrado);

// ---------- aleatoriedad determinista ----------
export function rnd(w) { // mulberry32 sobre el estado guardado
  let a = (w.rng = (w.rng + 0x6D2B79F5) >>> 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (w, arr) => arr[Math.floor(rnd(w) * arr.length)];
const range = (w, a, b) => a + (b - a) * rnd(w);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; };
const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;

export const ability = (d) => (d.attrs.quali * .25 + d.attrs.race * .35 + d.attrs.tyre * .15 + d.attrs.control * .15 + d.attrs.exp * .10);
// fuerza del equipo: en F1, el coche; en F2 (coche idéntico), lo bien que trabaja
export const carRating = (t) => t.trabajo ?? (t.potencia + t.aero + t.manejo) / 3;

// ---------- creación ----------
function mkDriver(w, { cat, age, lo, hi, potLo, potHi, nombre, apellido, abrev, num, nat }) {
  const nm = nombre || pick(w, FIRST), ap = apellido || pick(w, LAST);
  const base = range(w, lo, hi);
  const a = () => round(clamp(base + range(w, -5, 5), 40, 99));
  const d = {
    id: 'd' + (w.nextId++), nombre: nm, apellido: ap, abrev: (abrev || ap.normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 3)).toUpperCase(),
    nat: nat || pick(w, NATS), num: num || 0, age, cat, isPlayer: false,
    attrs: { quali: a(), race: a(), tyre: a(), control: a(), exp: round(clamp(30 + (age - 18) * 5 + range(w, -6, 6), 10, 99)) },
    rep: 0, perf: 0, pot: 0, status: 'libre', teamId: null, contract: null, history: [], injuredRounds: 0
  };
  const ab = ability(d);
  d.perf = round(clamp(ab + range(w, -6, 6), 20, 99));
  d.pot = round(clamp(Math.max(ab + 2, range(w, potLo, potHi)), 30, 99));
  d.rep = round(clamp((cat === 'F1' ? 40 : 18) + (ab - 70) * 1.2 + (age - 20) * 1.1 + range(w, -8, 8), 5, 95));
  return d;
}

export const createDriver = mkDriver;
function salaryBase(cat, role, prestige) {
  if (cat === 'F2') return role === 'titular' ? 120 + prestige * 2.5 : 60;
  return role === 'titular' ? 900 + prestige * prestige * 1.3 : 250 + prestige * 6;
}

export function createWorld({ seed = 20260101, year, f1Teams, player = null }) {
  const w = { version: 1, seed, rng: seed >>> 0, nextId: 1, year, teams: {}, drivers: {}, contracts: 0, log: [] };
  const allNums = new Set();
  const num = () => { let n; do { n = 2 + Math.floor(rnd(w) * 97); } while (allNums.has(n)); allNums.add(n); return n; };
  const addTeams = (list, cat) => list.forEach((t, i) => {
    const car = carRating(t);
    w.teams[t.id] = { ...t, cat, seats: 2, reserveSlots: cat === 'F1' ? 1 : 0, prestige: 0, budget: 0, car, academy: cat === 'F1' && i % 2 === 0 };
  });
  addTeams(f1Teams, 'F1'); addTeams(F2_TEAMS, 'F2');
  for (const cat of ['F1', 'F2']) {
    const ts = teamsOf(w, cat).sort((a, b) => b.car - a.car);
    ts.forEach((t, i) => { t.prestige = round(clamp((t.nivel ? 30 + t.nivel * 13 : 92 - i * 7) + range(w, -4, 4), 20, 99)); t.budget = round(salaryBase(cat, 'titular', t.prestige) * 2.6); });
  }
  // pilotos reales de la temporada (alineación titular de la ronda 1): atributos según su valoración de juego (r) y edad real
  const realDriver = (cat, pd) => {
    const age = Math.max(16, year - (pd.nac || year - 24));
    const r = pd.r || (cat === 'F1' ? 84 : 67);
    const up = age <= 21 ? 8 : age <= 24 ? 5 : age <= 28 ? 2 : 0;
    allNums.add(pd.num);
    const d = mkDriver(w, { cat, age, lo: r - 2, hi: r + 2, potLo: r + up - 1, potHi: r + up + 2, nombre: pd.nombre, apellido: pd.apellido, abrev: pd.abrev, num: pd.num, nat: pd.nat });
    d.real = true; d.nac = pd.nac || null;
    return d;
  };
  // F1: los dos titulares reales del equipo; se genera un reserva por equipo (ficticio) y agentes libres
  for (const t of teamsOf(w, 'F1')) {
    let d1, d2;
    if (Array.isArray(t.pilotos) && t.pilotos.length >= 2) { d1 = realDriver('F1', t.pilotos[0]); d2 = realDriver('F1', t.pilotos[1]); }
    else { // equipo sin alineación real (p. ej. la escudería propia del Garaje): piloto de referencia + compañero generado
      const [ini, ...rest] = String(t.piloto || 'P. Piloto').split(' ');
      const first = FIRST.find(n => n[0] === ini[0]) || pick(w, FIRST);
      d1 = mkDriver(w, { cat: 'F1', age: Math.round(range(w, 24, 33)), lo: 80, hi: 92, potLo: 82, potHi: 94, nombre: first, apellido: rest.join(' ') || 'Piloto', abrev: t.abrev, num: t.num });
      allNums.add(t.num);
      d2 = mkDriver(w, { cat: 'F1', age: Math.round(range(w, 21, 35)), lo: 74, hi: 88, potLo: 76, potHi: 92, num: num() });
    }
    const r = mkDriver(w, { cat: 'F1', age: Math.round(range(w, 20, 27)), lo: 66, hi: 78, potLo: 72, potHi: 88, num: num() });
    for (const [d, role] of [[d1, 'titular'], [d2, 'titular'], [r, 'reserva']]) { w.drivers[d.id] = d; sign(w, d, t, { role, years: 1 + Math.floor(rnd(w) * 3), salary: salaryFor(w, d, t, role) }); }
  }
  for (const t of teamsOf(w, 'F2')) for (let k = 0; k < 2; k++) {
    const pd = t.pilotos?.[k];
    const d = pd ? realDriver('F2', pd) : mkDriver(w, { cat: 'F2', age: Math.round(range(w, 18, 23)), lo: 58, hi: 76, potLo: 64, potHi: 92, num: num() });
    w.drivers[d.id] = d; sign(w, d, t, { role: 'titular', years: 1 + Math.floor(rnd(w) * 2), salary: salaryFor(w, d, t, 'titular') });
  }
  for (let k = 0; k < 6; k++) { const d = mkDriver(w, { cat: k < 3 ? 'F1' : 'F2', age: Math.round(range(w, 20, 31)), lo: 62, hi: 78, potLo: 66, potHi: 86 }); d.num = num(); w.drivers[d.id] = d; }
  if (player) {
    const d = mkDriver(w, { cat: 'F2', age: player.age || 19, lo: 63, hi: 66, potLo: 78, potHi: 82, nombre: player.nombre, apellido: player.apellido, nat: player.nat, num: player.num, abrev: player.abrev });
    if (allNums.has(d.num)) { for (const x of Object.values(w.drivers)) if (x.num === d.num) x.num = num(); }
    d.isPlayer = true; d.rep = 24; d.perf = round(ability(d)); d.pot = 80; d.money = 0;
    w.drivers[d.id] = d; w.playerId = d.id;
  }
  validateWorld(w);
  return w;
}

export const teamsOf = (w, cat) => Object.values(w.teams).filter(t => t.cat === cat);
export const player = (w) => w.drivers[w.playerId];
export function carRank(w, teamId) {
  const t = w.teams[teamId];
  return teamsOf(w, t.cat).sort((a, b) => b.car - a.car || a.id.localeCompare(b.id)).findIndex(x => x.id === teamId) + 1;
}
// equipo en el que corre (cesión incluida) y rol efectivo
export const raceTeamId = (d) => d.contract ? (d.contract.loan ? d.contract.loan.toTeamId : d.contract.teamId) : null;
export const effRole = (d) => d.contract ? (d.contract.loan ? d.contract.loan.role : d.contract.role) : null;
export function lineupOf(w, teamId, role = 'titular') {
  return Object.values(w.drivers).filter(d => d.status !== 'retirado' && d.injuredRounds <= 0 && raceTeamId(d) === teamId && effRole(d) === role && !d.tempOut)
    .concat(Object.values(w.drivers).filter(d => d.tempSeat === teamId));
}
export function teamDrivers(w, teamId) { return Object.values(w.drivers).filter(d => d.contract && (d.contract.teamId === teamId || raceTeamId(d) === teamId)); }

// ---------- contratos ----------
export function salaryFor(w, d, t, role) {
  const repK = 0.55 + d.rep / 100;
  return round(salaryBase(t.cat, role, t.prestige) * repK, -1);
}
export function sign(w, d, t, { role, years, salary, objectives = null, level = 'estandar', bonus = null, loan = null, from = null, clauses = null }) {
  const y0 = from ?? w.year;
  d.contract = {
    id: 'c' + (++w.contracts), teamId: t.id, role, from: y0, to: y0 + Math.max(1, years) - 1, salary, level,
    objectives: objectives || [], bonus: bonus || { signing: 0, podium: 0 },
    clauses: clauses || { release: round(salary * Math.max(1, years) * 0.8, -1), dismissal: role === 'titular' ? 0.25 : 0, compensation: 0.5, renewalOption: years >= 2, permanentOption: false },
    loan
  };
  d.status = role; d.teamId = t.id; d.cat = loan ? w.teams[loan.toTeamId].cat : t.cat;
  return d.contract;
}
export function release(w, d, reason) {
  if (d.contract) d.history.push({ year: w.year, teamId: d.contract.teamId, role: d.contract.role, end: reason });
  d.contract = null; d.status = 'libre'; d.teamId = null; d.tempSeat = null; d.tempOut = false;
}

// objetivos deportivos contextuales: se fijan al firmar según coche, rol, calendario y nivel negociado
export function makeObjectives(w, teamId, role, nRaces, level = 'estandar') {
  const t = w.teams[teamId], rank = carRank(w, teamId), n = teamsOf(w, t.cat).length;
  const k = level === 'conservador' ? 0.75 : level === 'ambicioso' ? 1.25 : 1;
  const ease = (v) => Math.max(1, Math.round(v / k));
  const o = [];
  if (role === 'reserva') {
    o.push({ type: 'tests', target: Math.max(2, Math.round(nRaces * 0.25 * k)), label: 'Completar sesiones de test y desarrollo' });
    o.push({ type: 'testPace', target: round(clamp(1.2 / k, .6, 2), 2), label: 'Ritmo de test dentro del margen del titular (%)' });
    return o;
  }
  const expPos = (rank - 1) * 2 + 2; // posición de campeonato esperable con ese coche
  o.push({ type: 'champPos', target: Math.min(n * 2, ease(expPos + 1)), label: 'Posición final en el campeonato' });
  if (rank <= Math.ceil(n * 0.3)) o.push({ type: 'podiums', target: Math.max(1, Math.round(nRaces * (0.42 - rank * 0.06) * k)), label: 'Podios' });
  else o.push({ type: 'pointsPct', target: round(clamp((rank <= n * 0.7 ? 0.55 : 0.22) * k, .1, .9), 2), label: 'Carreras en los puntos (%)' });
  o.push({ type: 'teammate', target: round(clamp((rank <= 3 ? 0.45 : 0.38) * k, .2, .65), 2), label: 'Duelos ganados al compañero (%)' });
  o.push({ type: 'dnf', target: Math.max(1, Math.round(nRaces * 0.22 / k)), label: 'Abandonos máximos' });
  return o;
}

// cumplimiento de objetivos (0..1) con los datos reales de la temporada
export function evaluateObjectives(c, st, champPos, extra = {}) {
  const out = (c.objectives || []).map(ob => {
    let val, ratio;
    switch (ob.type) {
      case 'champPos': val = champPos; ratio = champPos ? clamp(1 - (champPos - ob.target) / Math.max(3, ob.target), 0, 1.2) : 0; break;
      case 'podiums': val = st.podiums; ratio = st.podiums / ob.target; break;
      case 'pointsPct': val = st.starts ? st.pointsRaces / st.starts : 0; ratio = val / ob.target; break;
      case 'teammate': { const n = st.h2h.w + st.h2h.l; val = n ? st.h2h.w / n : 0.5; ratio = val / ob.target; break; }
      case 'dnf': val = st.dnf; ratio = st.dnf <= ob.target ? 1 : clamp(1 - (st.dnf - ob.target) / 3, 0, 1); break;
      case 'tests': val = extra.tests || 0; ratio = val / ob.target; break;
      case 'testPace': val = extra.testGap ?? 9; ratio = val <= ob.target ? 1 : clamp(ob.target / val, 0, 1); break;
      default: val = 0; ratio = 1;
    }
    return { ...ob, value: typeof val === 'number' ? round(val, 2) : val, ratio: round(clamp(ratio, 0, 1.2), 2), met: ratio >= 1 };
  });
  return { items: out, score: out.length ? round(avg(out.map(x => Math.min(1, x.ratio))), 2) : 0.6 };
}

// ---------- evaluación de temporada (rendimiento, reputación y potencial por separado) ----------
export function seasonScore(w, d, season, standings) {
  const st = season.stats[d.id];
  if (!st || !st.starts) return null;
  const teamId = raceTeamId(d) || d.lastTeamId;
  const rank = teamId ? carRank(w, teamId) : 6;
  const expPos = (rank - 1) * 2 + 2;
  const avgFin = avg(st.race), avgQ = avg(st.quali.length ? st.quali : st.race);
  const rel = clamp((expPos - avgFin) / 6, -1, 1), relQ = clamp((expPos - avgQ) / 6, -1, 1);
  const n = st.h2h.w + st.h2h.l, h2h = n ? st.h2h.w / n : 0.5;
  const sd = Math.sqrt(avg(st.race.map(p => (p - avgFin) ** 2)));
  const cons = clamp(1 - sd / 7, 0, 1);
  const half = Math.floor(st.race.length / 2);
  const dev = half ? clamp((avg(st.race.slice(0, half)) - avg(st.race.slice(half))) / 4, -1, 1) : 0;
  const inc = (st.dnf + st.warnings / 5 + st.penalties) / Math.max(1, st.starts);
  const champPos = standings.findIndex(x => x.id === d.id) + 1;
  const score = clamp(52 + 22 * rel + 14 * (h2h - 0.5) * 2 + 8 * relQ + 6 * (cons - .5) * 2 + 6 * dev - 18 * inc + 30 * st.wins / st.starts, 5, 99);
  return { score: round(score), rel: round(rel, 2), relQ: round(relQ, 2), h2h: round(h2h, 2), cons: round(cons, 2), dev: round(dev, 2), inc: round(inc, 2), champPos, rank, expPos, stats: st };
}

export function applySeasonEvaluation(w, d, ev, cat) {
  if (!ev) { d.perf = round(clamp(d.perf * 0.92 + 3, 10, 99)); return; } // sin carreras: el rendimiento se enfría
  const catK = cat === 'F1' ? 1 : 0.6;
  d.perf = round(clamp(0.4 * d.perf + 0.6 * ev.score, 5, 99));
  const st = ev.stats;
  const title = ev.champPos === 1 ? 14 : ev.champPos <= 3 ? 5 : 0;
  d.rep = round(clamp(d.rep * (d.age > 33 ? 0.95 : 0.98) + (st.wins * 2.6 + st.podiums * 1.1 + title) * catK + (ev.score - 55) * 0.22, 3, 99));
  if (d.age < 26) d.pot = round(clamp(Math.max(ability(d) + 1, d.pot + (ev.score - 55) * 0.12 + ev.dev * 3), 20, 99));
  else d.pot = round(clamp(d.pot + (ability(d) + 2 - d.pot) * 0.35, 20, 99));
}

// desarrollo de atributos de la IA (el jugador los desarrolla con sus datos reales en career.js)
export function developAI(w, d) {
  const ab = ability(d);
  const k = d.age < 23 ? 0.2 : d.age < 28 ? 0.1 : d.age < 32 ? 0.03 : -0.04;
  for (const key of ['quali', 'race', 'tyre', 'control']) {
    const delta = k > 0 ? (d.pot - ab) * k + range(w, -1.2, 1.2) : -0.8 + range(w, -0.8, 0.4);
    d.attrs[key] = round(clamp(d.attrs[key] + delta, 35, 99));
  }
  d.attrs.exp = round(clamp(d.attrs.exp + (d.status === 'titular' ? 4 : 2), 0, 99));
}

// ---------- continuidad contractual: renovación, no renovación, despido o cesión ----------
// Devuelve { outcome, detail } para el contrato de d tras evaluar la temporada (fulfil: 0..1).
export function continuityDecision(w, d, fulfil, ev) {
  const c = d.contract; if (!c) return null;
  const t = w.teams[c.teamId];
  const young = d.age <= 23, highPot = d.pot >= ability(d) + 6;
  const expiring = c.to <= w.year;
  const perfOk = d.perf >= 60 + (t.prestige - 50) * 0.25;
  if (c.loan) { // final de una cesión → decide el equipo propietario
    if (c.loan.until > w.year) return { outcome: 'continua', detail: 'La cesión sigue vigente' };
    return { outcome: 'fin_cesion', detail: 'Termina la cesión' };
  }
  if (!expiring) {
    // despido anticipado solo con incumplimiento grave y cláusula que lo permita; nunca por una mala carrera
    if (c.role === 'titular' && c.clauses.dismissal > 0 && fulfil < c.clauses.dismissal && !perfOk && !(young && highPot)) return { outcome: 'despido', detail: 'Incumplimiento grave de los objetivos firmados' };
    if (c.role === 'titular' && young && highPot && fulfil < 0.45 && t.prestige >= 60) return { outcome: 'cesion', detail: 'El equipo prefiere que gane experiencia en un entorno menos exigente' };
    return { outcome: 'continua', detail: 'Contrato vigente' };
  }
  if (d.age >= 37 || (d.age >= 34 && d.perf < 62)) return { outcome: 'no_renueva', detail: 'El equipo apuesta por un relevo generacional' };
  if (fulfil >= 0.6 || (perfOk && fulfil >= 0.45)) return { outcome: 'renovacion', detail: fulfil >= 0.85 ? 'Renovación con mejores condiciones' : 'Renovación' };
  if (young && highPot && fulfil >= 0.3) return t.cat === 'F1' && c.role === 'titular' && t.prestige >= 60 ? { outcome: 'cesion', detail: 'Cesión para seguir desarrollándose' } : { outcome: 'renovacion', detail: 'El equipo confía en su potencial' };
  return { outcome: 'no_renueva', detail: 'Objetivos no alcanzados' };
}

// ---------- valoración de pilotos por los equipos ----------
export function teamValue(w, t, d) {
  const top = t.prestige >= 75, mid = t.prestige >= 50;
  const youth = clamp((26 - d.age) / 8, 0, 1);
  const catAdj = d.cat === t.cat ? 0 : (t.cat === 'F1' ? -6 : 4); // saltar a F1 exige demostrar algo más
  const v = top ? d.perf * .55 + d.rep * .30 + d.pot * .15 : mid ? d.perf * .40 + d.rep * .20 + d.pot * .40 * (0.7 + 0.3 * youth) : d.perf * .35 + d.rep * .15 + d.pot * .50 * (0.7 + 0.3 * youth);
  return v + catAdj - (d.age > 34 ? (d.age - 34) * 3 : 0);
}
const seatThreshold = (t) => t.cat === 'F1' ? 54 + t.prestige * 0.22 : 40 + t.prestige * 0.12 + negoProfile(t).demand * 0.5;

export function vacancies(w, t, yearNext) {
  const holds = (d, role) => d.contract && d.status !== 'retirado' && d.contract.to >= yearNext && (
    (role === 'titular' && raceTeamId(d) === t.id && effRole(d) === 'titular' && (!d.contract.loan || d.contract.loan.until >= yearNext)) ||
    (role === 'titular' && d.contract.teamId === t.id && d.contract.loan && d.contract.loan.until < yearNext && d.contract.loan.returnRole === 'titular') ||
    (role === 'reserva' && d.contract.teamId === t.id && d.contract.role === 'reserva' && !d.contract.loan));
  // plazas reservadas: ofertas de mercado abiertas al jugador y propuestas de su propio equipo (renovación, cesión, regreso)
  const ph = (role) => (w.playerHolds || []).filter(h => h.teamId === t.id && h.role === role).length;
  const held = Object.values(w.drivers).filter(d => holds(d, 'titular')).length + (w.heldSeats?.[t.id]?.titular || 0) + ph('titular');
  const heldR = Object.values(w.drivers).filter(d => holds(d, 'reserva')).length + (w.heldSeats?.[t.id]?.reserva || 0) + ph('reserva');
  return { titular: Math.max(0, t.seats - held), reserva: Math.max(0, t.reserveSlots - heldR) };
}

// ---------- ofertas al jugador ----------
// Cada equipo calcula su interés con los mismos criterios que aplica a la IA, compitiendo con los candidatos reales.
export function generateOffers(w, opts = {}) {
  const p = player(w); const yNext = w.year + 1; const offers = [];
  const nRaces = opts.nRaces || 12;
  const pool = Object.values(w.drivers).filter(d => !d.isPlayer && d.status !== 'retirado' && (!d.contract || d.contract.to < yNext));
  for (const t of Object.values(w.teams)) {
    if (p.contract && p.contract.teamId === t.id && !p.contract.loan) continue; // la renovación llega por su propia vía
    const vac = vacancies(w, t, yNext);
    const vp = teamValue(w, t, p) + (rnd(w) - .5) * 4;
    const rivals = pool.map(d => teamValue(w, t, d)).sort((a, b) => b - a);
    const bestRival = rivals[Math.max(0, vac.titular - 1)] ?? 0;
    let role = null;
    if (vac.titular > 0 && vp >= seatThreshold(t) && vp >= bestRival - 3) role = 'titular';
    else if (t.cat === 'F1' && vac.reserva > 0 && (p.pot >= 74 || p.rep >= 45) && vp >= seatThreshold(t) - 14) role = 'reserva';
    if (!role) continue;
    const salary = salaryFor(w, p, t, role);
    const years = role === 'reserva' ? 1 : p.age <= 22 ? 2 : 1 + Math.floor(rnd(w) * 2);
    const interest = clamp((vp - seatThreshold(t)) / 20 + 0.5, 0.1, 1);
    const o = { id: 'of' + (w.nextId++), teamId: t.id, cat: t.cat, role, salary, years, level: 'estandar', interest: round(interest, 2), rounds: 0, patience: Math.max(1, negoProfile(t).patience - 1 + Math.round(interest * 1.5)), status: 'abierta', year: yNext, nRaces };
    // academia: un equipo de F1 con plaza de reserva puede ofrecer reserva + cesión a un equipo de F2 para seguir compitiendo
    if (role === 'reserva' && t.academy && p.cat === 'F2') {
      const f2 = teamsOf(w, 'F2').filter(x => vacancies(w, x, yNext).titular > 0).sort((a, b) => b.car - a.car)[0];
      if (f2) o.loan = { toTeamId: f2.id, role: 'titular', from: yNext, until: yNext, returnRole: 'reserva', permanentOption: false };
    }
    o.objectives = makeObjectives(w, o.loan ? o.loan.toTeamId : t.id, o.loan ? 'titular' : role, nRaces, o.level);
    offers.push(o);
  }
  offers.sort((a, b) => (b.cat === 'F1') - (a.cat === 'F1') || w.teams[b.teamId].prestige - w.teams[a.teamId].prestige);
  // los equipos que ofrecen reservan la plaza mientras el jugador decide (ofertas que compiten entre sí)
  w.heldSeats = {};
  for (const o of offers) { const h = (w.heldSeats[o.teamId] = w.heldSeats[o.teamId] || { titular: 0, reserva: 0 }); h[o.role]++; if (o.loan) { const h2 = (w.heldSeats[o.loan.toTeamId] = w.heldSeats[o.loan.toTeamId] || { titular: 0, reserva: 0 }); h2.titular++; } }
  return offers.slice(0, 6);
}

// negociación: el jugador propone { salary, years, role, level }. El equipo acepta, contraoferta o rechaza.
export function negotiate(w, offer, ask) {
  if (offer.status !== 'abierta') return { result: 'cerrada', offer };
  const t = w.teams[offer.teamId], p = player(w);
  offer.rounds++;
  const np = negoProfile(t);
  // margen salarial según el perfil del equipo: los grandes apenas se mueven; los pequeños, sí (pero parten de menos)
  const maxSalary = offer.salary * (1 + np.flex * (0.4 + offer.interest * 0.6)) * (ask.level === 'ambicioso' ? 1.08 : ask.level === 'conservador' ? 0.9 : 1);
  const yearsOk = offer.role === 'reserva' ? [1, 2] : p.age <= 23 ? np.years : np.years.filter(y => y <= 2);
  const notes = [];
  let ok = true;
  const counter = { ...offer };
  delete counter.patience; delete counter.rounds; delete counter.status; // la paciencia del equipo no se restaura con la contraoferta
  if (ask.role && ask.role !== offer.role) {
    if (ask.role === 'titular' && vacancies(w, t, offer.year).titular + (w.heldSeats?.[t.id]?.titular ? 0 : 0) > 0 && teamValue(w, t, p) >= seatThreshold(t) * 0.97) { counter.role = 'titular'; counter.loan = null; counter.salary = Math.max(counter.salary, salaryFor(w, p, t, 'titular') * 0.9); notes.push('Acepta ascenderte a titular'); }
    else { ok = false; notes.push('No hay plaza de titular para ti'); }
  }
  if (ask.years && !yearsOk.includes(ask.years)) { ok = false; counter.years = yearsOk.reduce((a, b) => Math.abs(b - ask.years) < Math.abs(a - ask.years) ? b : a); notes.push(`Duración aceptable: ${yearsOk.join(' o ')} temporada(s)`); }
  else if (ask.years) counter.years = ask.years;
  if (ask.level && ask.level !== counter.level) counter.level = ask.level;
  // los equipos exigentes no aceptan imponer objetivos conservadores a un piloto sin reputación
  if (ask.level === 'conservador' && np.demand > 0 && p.rep < 30 + np.demand * 2) { ok = false; counter.level = 'estandar'; notes.push(`${t.nombre} no rebaja sus objetivos: espera ganar`); }
  // pedir más años a un equipo exigente sin haber demostrado nada
  if (ask.years && ask.years > 1 && np.demand >= 8 && p.rep < 35 && offer.initial) { ok = false; counter.years = 1; notes.push('Solo firma una temporada con un debutante'); }
  if (ask.salary > maxSalary * (1.12 + np.flex)) { offer.patience -= np.demand > 0 ? 2 : 1; ok = false; counter.salary = round(maxSalary, -1); notes.push('La petición salarial está muy lejos de su presupuesto'); }
  else if (ask.salary > maxSalary) { ok = false; counter.salary = round(maxSalary, -1); notes.push('Contraoferta salarial'); }
  else counter.salary = round(ask.salary, -1);
  offer.patience--;
  counter.objectives = makeObjectives(w, counter.loan ? counter.loan.toTeamId : t.id, counter.loan ? 'titular' : counter.role, offer.nRaces || 12, counter.level);
  if (ok) { Object.assign(offer, counter); offer.status = 'aceptada_por_equipo'; return { result: 'acepta', offer, notes }; }
  if (offer.patience <= 0) { offer.status = 'retirada'; return { result: 'rechaza', offer, notes: [...notes, 'El equipo se retira de la negociación'] }; }
  Object.assign(offer, counter, { status: 'abierta' });
  return { result: 'contraoferta', offer, notes };
}

export function acceptOffer(w, offer) {
  const p = player(w), t = w.teams[offer.teamId];
  // fichar estando bajo contrato con otro equipo: el nuevo equipo abona la cláusula de rescisión
  if (p.contract) release(w, p, p.contract.teamId === t.id ? 'renovado' : 'traspaso');
  const c = sign(w, p, t, { role: offer.role, years: offer.years, salary: offer.salary, objectives: offer.objectives, level: offer.level, loan: offer.loan || null, from: offer.year, bonus: { signing: round(offer.salary * 0.1, -1), podium: round(offer.salary * 0.02, -1) } });
  p.money = round((p.money || 0) + c.bonus.signing, -1);
  offer.status = 'firmada';
  if (w.heldSeats?.[t.id]) w.heldSeats[t.id][offer.role] = Math.max(0, w.heldSeats[t.id][offer.role] - 1);
  if (offer.loan && w.heldSeats?.[offer.loan.toTeamId]) w.heldSeats[offer.loan.toTeamId].titular = Math.max(0, w.heldSeats[offer.loan.toTeamId].titular - 1);
  w.playerHolds = []; // el jugador ya ha decidido: las propuestas de su equipo dejan de reservar plaza
  return c;
}

// ---------- mercado de pilotos (IA) ----------
// Llena las plazas libres de la temporada siguiente con candidatos reales (agentes libres, contratos que vencen,
// reservas y jóvenes de F2). El jugador nunca es fichado sin su decisión. Devuelve la lista de movimientos.
export function runMarket(w, yNext, { excludePlayer = true } = {}) {
  const moves = [];
  w.heldSeats = {};
  const free = () => Object.values(w.drivers).filter(d => d.status !== 'retirado' && !(excludePlayer && d.isPlayer) && (!d.contract || d.contract.to < yNext));
  const teams = Object.values(w.teams).sort((a, b) => (b.cat === 'F1') - (a.cat === 'F1') || b.prestige - a.prestige);
  for (const t of teams) {
    for (const role of ['titular', 'reserva']) {
      let vac = vacancies(w, t, yNext)[role];
      while (vac > 0) {
        // promociones internas primero: el reserva del propio equipo asciende si da la talla
        let cands = free();
        const internal = Object.values(w.drivers).filter(d => role === 'titular' && !(excludePlayer && d.isPlayer) && d.contract && d.contract.teamId === t.id && d.contract.role === 'reserva' && !d.contract.loan);
        cands = cands.concat(internal);
        if (t.cat === 'F2') cands = cands.filter(d => d.cat === 'F2' || d.perf < 72);
        cands = cands.filter(d => role === 'reserva' ? d.age <= 30 : true);
        if (!cands.length) cands = [newRookie(w, t.cat)];
        const best = cands.map(d => ({ d, v: teamValue(w, t, d) + (d.contract && d.contract.teamId === t.id ? 3 : 0) })).sort((a, b) => b.v - a.v || a.d.id.localeCompare(b.d.id))[0].d;
        const from = best.contract ? w.teams[best.contract.teamId].nombre : best.cat === t.cat ? 'agente libre' : 'otra categoría';
        if (best.contract) release(w, best, 'traspaso');
        sign(w, best, t, { role, years: best.age < 24 ? 2 : 1 + Math.floor(rnd(w) * 2), salary: salaryFor(w, best, t, role), from: yNext,
          objectives: makeObjectives(w, t.id, role, 12) });
        moves.push({ driverId: best.id, teamId: t.id, role, from });
        vac--;
      }
    }
  }
  return moves;
}

export function newRookie(w, cat = 'F2') {
  const d = mkDriver(w, { cat: 'F2', age: Math.round(range(w, 18, 20)), lo: 56, hi: 70, potLo: 64, potHi: 93 });
  const used = new Set(Object.values(w.drivers).filter(x => x !== d && x.status !== 'retirado').map(x => x.num));
  let tries = 0;
  do { d.num = 2 + Math.floor(rnd(w) * 97); } while (used.has(d.num) && ++tries < 400);
  w.drivers[d.id] = d;
  return d;
}

// ---------- consistencia ----------
// year: temporada que se comprueba (por defecto la actual; durante el mercado, la siguiente)
export function validateWorld(w, year = w.year) {
  const yr = year;
  const errs = [];
  const seatCount = {};
  for (const d of Object.values(w.drivers)) {
    if (d.status === 'retirado') { if (d.contract) errs.push(`${d.id} retirado con contrato`); continue; }
    const c = d.contract;
    if (!c) { if (d.status !== 'libre') errs.push(`${d.id} sin contrato pero con estado ${d.status}`); continue; }
    if (!w.teams[c.teamId]) errs.push(`${d.id} contrato con equipo inexistente`);
    if (c.to < c.from) errs.push(`${d.id} contrato con fechas inválidas`);
    if (c.loan) {
      if (!w.teams[c.loan.toTeamId]) errs.push(`${d.id} cesión a equipo inexistente`);
      if (c.loan.toTeamId === c.teamId) errs.push(`${d.id} cedido a su propio equipo`);
    }
    if (c.from > yr || c.to < yr) continue; // contrato futuro o ya vencido para la temporada comprobada
    let tid = c.teamId, role = c.role;
    if (c.loan && (c.loan.from ?? c.from) <= yr && c.loan.until >= yr) { tid = c.loan.toTeamId; role = c.loan.role; }
    if (role === 'titular') (seatCount[tid] = seatCount[tid] || []).push(d);
  }
  for (const [tid, ds] of Object.entries(seatCount)) if (ds.length > w.teams[tid].seats) errs.push(`${tid} tiene ${ds.length} titulares para ${w.teams[tid].seats} plazas (${ds.map(d => `${d.id}${d.isPlayer ? '*' : ''} ${d.contract.from}-${d.contract.to}${d.contract.loan ? ' cedido por ' + d.contract.teamId + ' hasta ' + d.contract.loan.until : ''}`).join(', ')})`);
  const nums = {};
  if (errs.length) throw new Error('Mundo inconsistente: ' + errs.join('; '));
  return true;
}
