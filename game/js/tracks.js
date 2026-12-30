import { TRACK_DATA } from './trackData.js';

// Circuitos reales (nombrados por ciudad/país) a escala 1:1. Eje, cotas, ancho y peralte por punto y relieve del entorno en
// trackData.js (generado con tools/trazados/relieve; ejes © colaboradores de OpenStreetMap). Coordenadas en metros: x hacia el este, z hacia el sur.
// El primer punto es la línea de meta, sobre la recta principal; el orden es el sentido de carrera.
// `width`: ancho medio (ficha); el ancho punto a punto va en points.w. `agua`: círculos [x, z, r] o polígonos.

// Escala real 1:1: longitud de vuelta oficial (metros). ESCALA_BASE se conserva sólo como referencia histórica.
export const ESCALA_BASE = 0.6;
export const ESCALA = 1;
export const REAL_LEN = {
  'it-1922': 5793, 'mc-1929': 3337, 'gb-1948': 5891, 'be-1925': 7004, 'jp-1962': 5807, 'br-1940': 4309,
  'sg-2008': 4927, 'bh-2002': 5412, 'au-1953': 5278, 'ca-1978': 4361, 'nl-1948': 4259, 'ae-2009': 5281, 'it-1953': 4909
};

// Puntos del circuito: [x, z, cota] con el ancho real y el peralte de cada punto en .w y .b (trackData.js, medido)
function build(id) {
  const D = TRACK_DATA[id], a = D.p, pts = [];
  pts.w = []; pts.b = [];
  for (let i = 0; i < a.length; i += 5) { pts.push([a[i], a[i + 1], a[i + 2]]); pts.w.push(a[i + 3]); pts.b.push(a[i + 4]); }
  pts.k = D.k; pts.realLen = REAL_LEN[id]; pts.relieve = D;
  return pts;
}

export const TRACKS = [
  {
    id: 'monza', nombre: 'Monza', pais: 'Italia', tipo: 'circuito', hora: 'dia', width: 10, laps: 3, color: '#2e8b57',
    descripcion: 'El templo de la velocidad: rectas eternas entre árboles, chicanes y la Parabólica a fondo.',
    tema: { suelo: 'prado', arboles: 1.3, bosque: 'caduco', gradas: 3, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('it-1922')
  },
  {
    id: 'montecarlo', nombre: 'Montecarlo', pais: 'Mónaco', tipo: 'urbano', hora: 'dia', width: 10, laps: 3, color: '#c8102e',
    descripcion: 'Guardarraíles a centímetros, el Casino, la horquilla más lenta del mundo, el túnel y el puerto.',
    tema: { suelo: 'ciudad', edificios: 1.8, colina: .45, agua: [{ poli: [[60, 470], [215, 440], [190, 345], [122, 279], [126, 202], [106, 101], [70, 17], [96, -71], [197, -85], [274, -97], [394, -128], [496, -156], [581, -196], [679, -275], [730, -359], [754, -463], [760, -568], [845.99, -1250], [7500, -1500], [7500, 7500], [-7500, 7500], [-7500, 900], [-400, 560]] }], tunel: [0.415, 0.538], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('mc-1929')
  },
  {
    id: 'silverstone', nombre: 'Silverstone', pais: 'Reino Unido', tipo: 'circuito', hora: 'dia', width: 14, laps: 3, color: '#1f4e9c',
    descripcion: 'Antiguo aeródromo y curvas rapidísimas: Copse, el enlazado Maggotts-Becketts-Chapel y Stowe.',
    tema: { suelo: 'prado', arboles: .6, bosque: 'caduco', gradas: 4, nublado: 1, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('gb-1948')
  },
  {
    id: 'spa', nombre: 'Spa-Francorchamps', pais: 'Bélgica', tipo: 'circuito', hora: 'dia', width: 10, laps: 2, color: '#e3b100',
    descripcion: 'Bosques de las Ardenas, Eau Rouge-Raidillon cuesta arriba, Kemmel, Pouhon y Blanchimont.',
    tema: { suelo: 'prado', arboles: 1.8, bosque: 'conifera', gradas: 3, colina: 1.4, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('be-1925')
  },
  {
    id: 'suzuka', nombre: 'Suzuka', pais: 'Japón', tipo: 'circuito', hora: 'dia', width: 10, laps: 3, color: '#d7263d',
    descripcion: 'El único ocho del calendario: las eses, Degner, la horquilla, Spoon y la temible 130R.',
    tema: { suelo: 'prado', arboles: 1, bosque: 'mixto', gradas: 3, colina: 1, noria: 1, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('jp-1962')
  },
  {
    id: 'interlagos', nombre: 'Interlagos', pais: 'Brasil', tipo: 'circuito', hora: 'dia', width: 12, laps: 3, color: '#009c3b',
    descripcion: 'Antihorario, en un anfiteatro natural: la S de Senna cuesta abajo y la subida eterna a meta.',
    tema: { suelo: 'prado', arboles: .7, bosque: 'tropical', gradas: 3, ciudad: 1, colina: 1, kerb: ['#1d4fbf', '#f2f2ee'] },
    points: build('br-1940')
  },
  {
    id: 'marinabay', nombre: 'Marina Bay', pais: 'Singapur', tipo: 'urbano', hora: 'noche', width: 11, laps: 3, color: '#e4002b',
    descripcion: 'Bajo los focos entre rascacielos: curvas de 90°, el puente Anderson y la recta junto a la bahía.',
    tema: { suelo: 'ciudad', edificios: 1.6, rascacielos: 1, agua: [{ poli: [[-1884, 1200], [-1043, 886], [-762, 566], [-262, 542], [99, 571], [430, 573], [774, 660], [1547, 772], [2405, 1064], [2405, 2919], [-1888, 2919]] }], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('sg-2008')
  },
  {
    id: 'sakhir', nombre: 'Sakhir', pais: 'Baréin', tipo: 'circuito', hora: 'noche', width: 14, laps: 3, color: '#c8a23c',
    descripcion: 'Desierto iluminado por focos: frenadas brutales en la curva 1, la 4 y la horquilla 8.',
    tema: { suelo: 'desierto', arboles: .12, bosque: 'palmera', gradas: 3, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('bh-2002')
  },
  {
    id: 'albertpark', nombre: 'Albert Park', pais: 'Australia', tipo: 'urbano', hora: 'dia', width: 11, laps: 3, color: '#00843d',
    descripcion: 'Parque urbano alrededor del lago de Melbourne: rápido, fluido y con muros cerca.',
    tema: { suelo: 'prado', arboles: 1, bosque: 'eucalipto', gradas: 3, ciudad: 1, agua: [{ poli: [[-357, -1203], [-188, -1275], [-46, -1197], [39, -1006], [-3, -787], [28, -609], [-21, -465], [-131, -434], [-233, -555], [-335, -722], [-411, -898], [-429, -1066]] }], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('au-1953')
  },
  {
    id: 'montreal', nombre: 'Montreal', pais: 'Canadá', tipo: 'urbano', hora: 'dia', width: 11, laps: 3, color: '#d52b1e',
    descripcion: 'Isla en el río San Lorenzo: chicanes, la horquilla y el Muro de los Campeones.',
    tema: { suelo: 'prado', arboles: 1.1, bosque: 'caduco', gradas: 3, agua: [{ poli: [[-891, -2063], [-714, -1444], [-715, -975], [-709, -633], [-643, -267], [-543, 116], [-487, 419], [-282, 772], [185, 952], [841, 1038], [1308, 555], [1308, 2611], [-2613, 2612], [-2612, -2058]] }, { poli: [[307, -379], [127, -315], [-206, -1353], [-14, -1418]] }, { poli: [[618, -81], [787, -1125], [1048, -2058], [1682, -2057], [1309, -79]] }], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('ca-1978')
  },
  {
    id: 'zandvoort', nombre: 'Zandvoort', pais: 'Países Bajos', tipo: 'circuito', hora: 'dia', width: 12, laps: 3, color: '#ff6f00',
    descripcion: 'Entre dunas junto al mar del Norte: Tarzan, los peraltes de Hugenholtz y Arie Luyendyk.',
    tema: { suelo: 'dunas', arboles: .35, bosque: 'conifera', gradas: 4, colina: 1.2, agua: [{ poli: [[-507, -12683], [-483, -1015], [-444, 0], [-494, 1014], [-558, 12683], [-12683, 12683], [-12683, -12683]] }], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('nl-1948')
  },
  {
    id: 'yasmarina', nombre: 'Yas Marina', pais: 'Abu Dabi', tipo: 'circuito', hora: 'crepusculo', width: 14, laps: 3, color: '#3a7bd5',
    descripcion: 'Del día a la noche junto al puerto deportivo: horquilla, dos rectas largas y el hotel sobre la pista.',
    tema: { suelo: 'desierto', arboles: .25, bosque: 'palmera', gradas: 3, hotel: 1, barcos: 1, agua: [{ poli: [[557, -101], [795, -203], [947, -68], [1014, 338], [1099, 845], [946, 1268], [641, 1182], [502, 786], [639, 503], [506, 252]] }], kerb: ['#c8102e', '#f2f2ee'] },
    points: build('ae-2009')
  },
  // Circuitos históricos: van siempre al final de la lista y no cuentan en el calendario habitual (ver N_ACTUALES).
  {
    id: 'imola', nombre: 'Imola', pais: 'Italia', tipo: 'circuito', hora: 'dia', width: 11, laps: 3, color: '#b01e2e', historico: 1,
    descripcion: 'Circuito histórico, antihorario y entre colinas: Tamburello, Tosa, Piratella, Acque Minerali y las Rivazze.',
    tema: { suelo: 'prado', arboles: 1.1, bosque: 'caduco', gradas: 3, colina: 1, kerb: ['#c8102e', '#f2f2ee'] },
    points: build('it-1953')
  }
];

export const N_ACTUALES = TRACKS.filter(t => !t.historico).length;                       // calendario de hoy
export const HISTORICOS = TRACKS.map((t, i) => t.historico ? i : -1).filter(i => i >= 0);   // pistas donde la F1 corrió antes

for (const t of TRACKS) {
  let L = 0; const p = t.points;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  t.longitudKm = +((p.realLen || L) / 1000).toFixed(2);
  // el entorno definido en coordenadas (agua) se escala igual que el trazado
  const k = p.k || 1;
  if (k !== 1 && t.tema?.agua) t.tema.agua = t.tema.agua.map(a => a.poli ? { ...a, poli: a.poli.map(([x, z]) => [x * k, z * k]) } : Array.isArray(a) ? [a[0] * k, a[1] * k, a[2] * k] : a);
}
// distancia de carrera independiente de la escala: vueltas para un porcentaje de la distancia oficial de GP
// (305 km; Mónaco 260 km), siempre al menos 1 vuelta.
export const GP_DISTANCE_KM = (def) => def.id === 'montecarlo' ? 260.3 : 305;
export function lapsForDistance(def, pct) {
  const km = def.longitudKm || 5;
  return Math.max(1, Math.ceil(GP_DISTANCE_KM(def) * pct / km));
}

// Equipos reales de la temporada 2026 de Fórmula 1 (fuentes en docs/TEAM_DATA_SOURCES.md).
// Nombres, sedes, años y títulos verificados; los títulos cuentan hasta el final de 2025 (el juego arranca en 2026).
// potencia / aero / manejo son valoraciones de juego estimadas a partir del orden competitivo de 2025–2026.
// Colores: aproximación de la librea (no son colores oficiales de marca). Sin logotipos oficiales (ver crest.js).
// piloto / abrev / num: piloto de referencia del coche (Carrera rápida, Garaje); pilotos: alineación titular de la ronda 1.
const P = (nombre, apellido, abrev, num, nat, nac, r) => ({ nombre, apellido, abrev, num, nat, nac, r });
export const TEAMS = [
  { id: 'mercedes', nombre: 'Mercedes', oficial: 'Mercedes-AMG Petronas F1 Team', codigo: 'MER', piloto: 'G. Russell', abrev: 'RUS', num: 63,
    c1: '#17191b', c2: '#00c2b2', c3: '#c3c8cb', potencia: 97, aero: 96, manejo: 95,
    sede: 'Brackley, Reino Unido', debut: 1954, motor: 'Mercedes', titulosConstructores: 8, titulosPilotos: 9,
    perfil: 'Ocho títulos de constructores seguidos (2014–2021)',
    historia: 'Equipo oficial de Mercedes-Benz con sede en Brackley (Inglaterra). Debutó en 1954 y, en su etapa actual (desde 2010), encadenó ocho títulos de constructores entre 2014 y 2021.',
    pilotos: [P('George', 'Russell', 'RUS', 63, 'Reino Unido', 1998, 91), P('Kimi', 'Antonelli', 'ANT', 12, 'Italia', 2006, 89)] },
  { id: 'ferrari', nombre: 'Ferrari', oficial: 'Scuderia Ferrari HP', codigo: 'FER', piloto: 'C. Leclerc', abrev: 'LEC', num: 16,
    c1: '#c80a14', c2: '#f1f0ee', c3: '#15161a', potencia: 95, aero: 95, manejo: 96,
    sede: 'Maranello, Italia', fundado: 1929, debut: 1950, motor: 'Ferrari', titulosConstructores: 16, titulosPilotos: 15,
    perfil: 'La escudería con más títulos de constructores',
    historia: 'Fundada por Enzo Ferrari en 1929 y con sede en Maranello. Debutó en el Mundial en el GP de Mónaco de 1950 y suma 16 títulos de constructores y 15 de pilotos.',
    pilotos: [P('Charles', 'Leclerc', 'LEC', 16, 'Mónaco', 1997, 92), P('Lewis', 'Hamilton', 'HAM', 44, 'Reino Unido', 1985, 90)] },
  { id: 'redbull', nombre: 'Red Bull Racing', oficial: 'Oracle Red Bull Racing', codigo: 'RBR', piloto: 'M. Verstappen', abrev: 'VER', num: 3,
    c1: '#12185a', c2: '#d5121e', c3: '#ffc906', potencia: 95, aero: 95, manejo: 94,
    sede: 'Milton Keynes, Reino Unido', fundado: 2005, debut: 2005, motor: 'Red Bull Ford', titulosConstructores: 6, titulosPilotos: 8,
    perfil: 'Seis títulos de constructores · motor propio desde 2026',
    historia: 'Con sede en Milton Keynes, debutó en 2005 sobre la estructura de Jaguar (heredera de Stewart Grand Prix). Ganó los constructores en 2010–2013, 2022 y 2023, y ocho títulos de pilotos. En 2026 estrena motor propio Red Bull Ford.',
    pilotos: [P('Max', 'Verstappen', 'VER', 3, 'Países Bajos', 1997, 95), P('Isack', 'Hadjar', 'HAD', 6, 'Francia', 2004, 85)] },
  { id: 'mclaren', nombre: 'McLaren', oficial: 'McLaren Mastercard F1 Team', codigo: 'MCL', piloto: 'L. Norris', abrev: 'NOR', num: 1,
    c1: '#ff8000', c2: '#151618', c3: '#3aa0d8', potencia: 94, aero: 95, manejo: 95,
    sede: 'Woking, Reino Unido', fundado: 1963, debut: 1966, motor: 'Mercedes', titulosConstructores: 10, titulosPilotos: 13,
    perfil: 'Campeón de constructores 2024 y 2025',
    historia: 'Fundado por Bruce McLaren en 1963, debutó en Mónaco en 1966. Llega a 2026 como campeón vigente: diez títulos de constructores (los últimos, 2024 y 2025) y trece de pilotos, el último con Lando Norris en 2025.',
    pilotos: [P('Lando', 'Norris', 'NOR', 1, 'Reino Unido', 1999, 92), P('Oscar', 'Piastri', 'PIA', 81, 'Australia', 2001, 91)] },
  { id: 'racingbulls', nombre: 'Racing Bulls', oficial: 'Visa Cash App Racing Bulls F1 Team', codigo: 'RB', piloto: 'L. Lawson', abrev: 'LAW', num: 30,
    c1: '#eef0f2', c2: '#1238a8', c3: '#dc131c', potencia: 92, aero: 91, manejo: 91,
    sede: 'Faenza, Italia', debut: 2024, motor: 'Red Bull Ford', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Equipo hermano de Red Bull',
    historia: 'Equipo de la familia Red Bull con sedes en Faenza (Italia) y Milton Keynes. Compite con este nombre desde 2024 y en 2026 usa el nuevo motor Red Bull Ford.',
    pilotos: [P('Liam', 'Lawson', 'LAW', 30, 'Nueva Zelanda', 2002, 83), P('Arvid', 'Lindblad', 'LIN', 41, 'Reino Unido', 2007, 80)] },
  { id: 'alpine', nombre: 'Alpine', oficial: 'BWT Alpine F1 Team', codigo: 'ALP', piloto: 'P. Gasly', abrev: 'GAS', num: 10,
    c1: '#1e7ec6', c2: '#f07ebc', c3: '#17181b', potencia: 92, aero: 90, manejo: 91,
    sede: 'Enstone, Reino Unido', debut: 2021, motor: 'Mercedes', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Nueva etapa con motor Mercedes',
    historia: 'Equipo del grupo Renault con sede en Enstone (Inglaterra); compite como Alpine desde 2021. En 2026 pasa a usar motor Mercedes tras el cierre del programa de motores de Viry-Châtillon.',
    pilotos: [P('Pierre', 'Gasly', 'GAS', 10, 'Francia', 1996, 86), P('Franco', 'Colapinto', 'COL', 43, 'Argentina', 2003, 81)] },
  { id: 'haas', nombre: 'Haas', oficial: 'TGR Haas F1 Team', codigo: 'HAA', piloto: 'O. Bearman', abrev: 'BEA', num: 87,
    c1: '#e4e5e6', c2: '#e41114', c3: '#17191c', potencia: 91, aero: 90, manejo: 90,
    sede: 'Kannapolis, EE. UU.', debut: 2016, motor: 'Ferrari', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Equipo estadounidense desde 2016',
    historia: 'Fundado por Gene Haas, debutó en 2016. Sede principal en Kannapolis (Carolina del Norte), base europea en Banbury y oficina de diseño en Maranello. Motor Ferrari; desde 2026 lleva Toyota Gazoo Racing (TGR) en el nombre del equipo.',
    pilotos: [P('Oliver', 'Bearman', 'BEA', 87, 'Reino Unido', 2005, 84), P('Esteban', 'Ocon', 'OCO', 31, 'Francia', 1996, 84)] },
  { id: 'audi', nombre: 'Audi', oficial: 'Audi Revolut F1 Team', codigo: 'AUD', piloto: 'N. Hülkenberg', abrev: 'HUL', num: 27,
    c1: '#d3d4d3', c2: '#f02a1c', c3: '#151618', potencia: 90, aero: 90, manejo: 90,
    sede: 'Hinwil, Suiza', debut: 2026, motor: 'Audi', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Debutante de fábrica con motor propio',
    historia: 'Audi compró el 100 % de Sauber y debuta en 2026 como equipo oficial con motor propio. Trabaja desde Hinwil (Suiza), Neuburg an der Donau (Alemania) y Bicester (Reino Unido), con Mattia Binotto al frente.',
    pilotos: [P('Nico', 'Hülkenberg', 'HUL', 27, 'Alemania', 1987, 84), P('Gabriel', 'Bortoleto', 'BOR', 5, 'Brasil', 2004, 83)] },
  { id: 'williams', nombre: 'Williams', oficial: 'Atlassian Williams F1 Team', codigo: 'WIL', piloto: 'C. Sainz', abrev: 'SAI', num: 55,
    c1: '#1335e6', c2: '#f2f4f6', c3: '#36a9d6', potencia: 91, aero: 89, manejo: 89,
    sede: 'Grove, Reino Unido', debut: 1977, motor: 'Mercedes', titulosConstructores: 9, titulosPilotos: 7,
    perfil: 'Nueve títulos de constructores',
    historia: 'Fundado por Frank Williams y Patrick Head, con sede en Grove (Inglaterra). Debutó en 1977 y ganó nueve títulos de constructores y siete de pilotos entre 1980 y 1997.',
    pilotos: [P('Carlos', 'Sainz', 'SAI', 55, 'España', 1994, 88), P('Alexander', 'Albon', 'ALB', 23, 'Tailandia', 1996, 86)] },
  { id: 'astonmartin', nombre: 'Aston Martin', oficial: 'Aston Martin Aramco F1 Team', codigo: 'AMR', piloto: 'F. Alonso', abrev: 'ALO', num: 14,
    c1: '#0b6550', c2: '#c9dc2e', c3: '#141618', potencia: 88, aero: 90, manejo: 89,
    sede: 'Silverstone, Reino Unido', debut: 1959, motor: 'Honda', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Nueva era con Honda como motorista oficial',
    historia: 'La marca debutó en F1 en 1959; el equipo actual compite con este nombre desde 2021 en Silverstone. En 2026 empieza su asociación oficial con Honda.',
    pilotos: [P('Fernando', 'Alonso', 'ALO', 14, 'España', 1981, 89), P('Lance', 'Stroll', 'STR', 18, 'Canadá', 1998, 80)] },
  { id: 'cadillac', nombre: 'Cadillac', oficial: 'Cadillac Formula 1 Team', codigo: 'CAD', piloto: 'S. Pérez', abrev: 'PER', num: 11,
    c1: '#141517', c2: '#e9ebed', c3: '#9aa1a8', potencia: 89, aero: 88, manejo: 88,
    sede: 'Fishers, EE. UU.', debut: 2026, motor: 'Ferrari', titulosConstructores: 0, titulosPilotos: 0,
    perfil: 'Equipo debutante en 2026',
    historia: 'Proyecto de General Motors que debuta en 2026 con motor Ferrari. Tiene instalaciones en Fishers (Indiana), Concord (Carolina del Norte), Warren (Michigan) y Silverstone.',
    pilotos: [P('Sergio', 'Pérez', 'PER', 11, 'México', 1990, 85), P('Valtteri', 'Bottas', 'BOT', 77, 'Finlandia', 1989, 84)] }
];
