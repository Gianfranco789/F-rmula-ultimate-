// FORMULA ULTIMATE — Datos y persistencia del Garaje 3D, libreas, mejoras y escudería de campeonato.

const KEY_PREFIX = 'fu.';

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  try {
    localStorage.setItem(KEY_PREFIX + key, JSON.stringify(val));
  } catch { }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

import { hasOfficial } from './liveries.js';
export const PATTERNS = [
  { id: 'oficial', label: 'Escudería' },
  { id: 'clasico', label: 'Diagonal' },
  { id: 'bloque', label: 'Bloque' },
  { id: 'franja', label: 'Franja' },
  { id: 'chevron', label: 'Chevrón' },
  { id: 'bicolor', label: 'Bicolor' }
];

export const FINISHES = [
  { id: 'brillante', label: 'Brillante', roughness: 0.34, metalness: 0.06, clearcoat: 0.9, clearcoatRoughness: 0.08 },
  { id: 'satinado', label: 'Satinado', roughness: 0.48, metalness: 0.14, clearcoat: 0.32, clearcoatRoughness: 0.28 },
  { id: 'mate', label: 'Mate', roughness: 0.62, metalness: 0.03, clearcoat: 0, clearcoatRoughness: 0 },
  { id: 'metalico', label: 'Metálico', roughness: 0.26, metalness: 0.58, clearcoat: 0.85, clearcoatRoughness: 0.1 }
];

export const NUM_FONTS = [
  { id: 'barlow', label: 'Competición', css: '"Barlow Condensed", "Arial Narrow", sans-serif' },
  { id: 'mono', label: 'Técnica', css: '"IBM Plex Mono", ui-monospace, monospace' },
  { id: 'classic', label: 'Clásica', css: 'Impact, "Arial Black", sans-serif' },
  { id: 'geo', label: 'Editorial', css: '"IBM Plex Sans", system-ui, sans-serif' }
];

// «OFICIAL» = los patrocinadores que lleva ese coche en la realidad; el resto, «equipo:marca» de assets/sponsors (prueba privada)
export const SPONSOR_LABELS = {
  OFICIAL: 'Los del equipo (original)', 'mercedes:petronas': 'Petronas', 'mercedes:microsoft': 'Microsoft', 'mercedes:snapdragon': 'Snapdragon', 'ferrari:hp': 'HP', 'ferrari:shell': 'Shell', 'ferrari:ceva': 'CEVA Logistics',
  'redbull:oracle': 'Oracle', 'redbull:redbull': 'Red Bull', 'redbull:mobil1': 'Mobil 1', 'mclaren:gemini': 'Gemini', 'mclaren:okx': 'OKX', 'mclaren:dropbox': 'Dropbox', 'racingbulls:visa': 'Visa', 'alpine:bwt': 'BWT', 'alpine:eni2': 'Eni', 'alpine:msc': 'MSC',
  'audi:revolut': 'Revolut', 'audi:castrol': 'Castrol', 'williams:atlassian': 'Atlassian', 'williams:komatsu': 'Komatsu', 'williams:barclays': 'Barclays', 'astonmartin:aramco': 'Aramco', 'astonmartin:coinbase': 'Coinbase', 'haas:haas': 'Haas', 'cadillac:twg': 'TWG', 'cadillac:ifs': 'IFS', NINGUNO: 'Ninguno'
};
export const SPONSOR_CATALOG = Object.keys(SPONSOR_LABELS);

export const EDITORIAL_SWATCHES = [
  '#F3F2EE', '#202327', '#E85B32', '#B31B1B', '#183C8C', '#0E5B42',
  '#D4A237', '#899096', '#10141A', '#2B5B84', '#6E1E2B', '#D8D9D5'
];

// Límites seguros de posición y escala para patrocinadores sobre la librea
export const SPONSOR_BOUNDS = {
  side: { zMin: -0.65, zMax: 0.15, yMin: 0.36, yMax: 0.54, sMin: 0.72, sMax: 1.32 },
  rear: { zMin: -2.56, zMax: -2.30, yMin: 0.72, yMax: 0.88, sMin: 0.75, sMax: 1.25 },
  nose: { zMin: 1.25, zMax: 1.70, sMin: 0.75, sMax: 1.30 }
};

export const UPGRADE_DEFS = [
  {
    key: 'power',
    name: 'Unidad de potencia',
    short: 'Motor',
    stat: 'potencia',
    desc: 'Aumenta entrega de par y velocidad punta. Visual: escape de titanio térmico y aleta de refrigeración.',
    effectPerLvl: '+0,5 % potencia',
    visual: 'Escape titanio + branquias motor'
  },
  {
    key: 'aero',
    name: 'Paquete aerodinámico',
    short: 'Aero',
    stat: 'aero',
    desc: 'Incrementa carga en curva rápida y estabilidad. Visual: planos de inmersión, bargeboards y placas traseras.',
    effectPerLvl: '+0,5 % carga aero',
    visual: 'Diveplanes + bargeboards + aletas'
  },
  {
    key: 'chassis',
    name: 'Chasis y suspensión',
    short: 'Manejo',
    stat: 'manejo',
    desc: 'Mejora el paso por curva y respuesta del eje delantero. Visual: aletas de suelo en carbono y aros aero.',
    effectPerLvl: '+0,5 % agarre mecánico',
    visual: 'Suelo carbono + aros aerodinámicos'
  },
  {
    key: 'brakes',
    name: 'Frenos y energía Overtake',
    short: 'Frenos/OT',
    stat: 'brakes',
    desc: 'Acorta la distancia de frenada y optimiza el consumo de Overtake. Visual: discos cerámicos y aletas de difusor.',
    effectPerLvl: '+2,5% frenada · +8% energía OT',
    visual: 'Frenos cerámicos + aletas de difusor'
  }
];

export const CHAMP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

const MATTE_TEAMS = new Set(); // ningún equipo real usa acabado mate por defecto

export function defaultPatternForTeam(team) {
  if (hasOfficial(team.id)) return 'oficial';
  const idx = Math.abs([...String(team.id || 'fu')].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)) % 3;
  return ['clasico', 'bloque', 'franja'][idx];
}

export function defaultLiveryForTeam(team) {
  return {
    id: 'stock-' + team.id,
    name: 'Diseño oficial',
    c1: team.c1 || '#202327',
    c2: team.c2 || '#E85B32',
    c3: team.c3 || '#F3F2EE',
    pattern: defaultPatternForTeam(team),
    finish: MATTE_TEAMS.has(team.id) ? 'mate' : 'brillante',
    num: clamp(Number(team.num) || 7, 1, 99),
    numFont: 'barlow',
    sponsors: {
      side: { name: 'OFICIAL', z: -0.30, y: 0.45, scale: 1.0 },
      rear: { name: 'OFICIAL', z: -2.42, y: 0.80, scale: 1.0 },
      nose: { name: 'OFICIAL', z: 1.45, scale: 1.0 }
    }
  };
}

const OLD_STOCK = {
  'mercedes': ['#c5cacf#00a19c#111317'],
  'ferrari': ['#d40000#f5f4ef#ffd200'],
  'redbull': ['#16213e#e10a1e#ffc906'],
  'mclaren': ['#ff8000#14161a#f5f4ef'],
  'racingbulls': ['#f2f3f5#1634cc#e3001b'],
  'alpine': ['#0a7fd6#ff87bc#0b1a3a'],
  'haas': ['#eceef0#e6002b#17191c'],
  'audi': ['#b9bec4#121315#f50537'],
  'williams': ['#1b4fd8#0a1e3c#f5f4ef'],
  'astonmartin': ['#00594f#cedc00#f5f4ef'],
  'cadillac': ['#141517#eef0f2#9aa1a8'],
  'f2-invicta': ['#101114#d4af37#f3f2ee'],
  'f2-hitech': ['#15181c#e8e9ea#7cc6e8'],
  'f2-campos': ['#0e3a8a#f39200#ffffff'],
  'f2-dams': ['#1f4fa6#ffffff#e23b3b'],
  'f2-mp': ['#ff6a13#14233f#ffffff'],
  'f2-prema': ['#d71f2b#f3f2ee#1a1a1a'],
  'f2-rodin': ['#0c0c0c#c9a227#2f8f5b'],
  'f2-art': ['#2a2e35#c9ced6#e2231a'],
  'f2-aix': ['#0e0f12#b8f02a#f3f2ee'],
  'f2-var': ['#13226b#e63946#ffffff'],
  'f2-trident': ['#0b1f4b#7ec8e3#d8d9d5']
};

export function sanitizeLivery(raw, fallbackTeam) {
  const base = defaultLiveryForTeam(fallbackTeam);
  if (!raw || typeof raw !== 'object') return base;
  // un diseño de serie guardado con los colores de versiones anteriores pasa a los de la escudería
  if ((OLD_STOCK[fallbackTeam.id] || []).includes(`${raw.c1}${raw.c2}${raw.c3}`.toLowerCase())) raw = { ...raw, c1: base.c1, c2: base.c2, c3: base.c3, pattern: base.pattern };
  const sp = raw.sponsors || {};
  const sb = SPONSOR_BOUNDS;
  const side = sp.side || {};
  const rear = sp.rear || {};
  const nose = sp.nose || {};
  return {
    id: String(raw.id || base.id),
    name: String(raw.name || base.name).slice(0, 28),
    c1: /^#[0-9a-fA-F]{6}$/.test(raw.c1 || '') ? raw.c1 : base.c1,
    c2: /^#[0-9a-fA-F]{6}$/.test(raw.c2 || '') ? raw.c2 : base.c2,
    c3: /^#[0-9a-fA-F]{6}$/.test(raw.c3 || '') ? raw.c3 : base.c3,
    pattern: PATTERNS.some(p => p.id === raw.pattern) ? raw.pattern : base.pattern,
    finish: FINISHES.some(f => f.id === raw.finish) ? raw.finish : base.finish,
    num: clamp(Math.round(Number(raw.num) || base.num), 1, 99),
    numFont: NUM_FONTS.some(f => f.id === raw.numFont) ? raw.numFont : base.numFont,
    sponsors: {
      side: {
        name: SPONSOR_CATALOG.includes(side.name) ? side.name : base.sponsors.side.name,
        z: clamp(Number(side.z ?? base.sponsors.side.z), sb.side.zMin, sb.side.zMax),
        y: clamp(Number(side.y ?? base.sponsors.side.y), sb.side.yMin, sb.side.yMax),
        scale: clamp(Number(side.scale ?? 1), sb.side.sMin, sb.side.sMax)
      },
      rear: {
        name: SPONSOR_CATALOG.includes(rear.name) ? rear.name : base.sponsors.rear.name,
        z: clamp(Number(rear.z ?? base.sponsors.rear.z), sb.rear.zMin, sb.rear.zMax),
        y: clamp(Number(rear.y ?? base.sponsors.rear.y), sb.rear.yMin, sb.rear.yMax),
        scale: clamp(Number(rear.scale ?? 1), sb.rear.sMin, sb.rear.sMax)
      },
      nose: {
        name: SPONSOR_CATALOG.includes(nose.name) ? nose.name : base.sponsors.nose.name,
        z: clamp(Number(nose.z ?? base.sponsors.nose.z), sb.nose.zMin, sb.nose.zMax),
        scale: clamp(Number(nose.scale ?? 1), sb.nose.sMin, sb.nose.sMax)
      }
    }
  };
}

export function liveryHash(liv) {
  if (!liv) return 'stock';
  const s = liv.sponsors || {};
  return [
    liv.c1, liv.c2, liv.c3, liv.pattern, liv.finish, liv.num, liv.numFont,
    s.side?.name, +(s.side?.z ?? 0).toFixed(2), +(s.side?.y ?? 0).toFixed(2), +(s.side?.scale ?? 1).toFixed(2),
    s.rear?.name, +(s.rear?.z ?? 0).toFixed(2), +(s.rear?.y ?? 0).toFixed(2), +(s.rear?.scale ?? 1).toFixed(2),
    s.nose?.name, +(s.nose?.z ?? 0).toFixed(2), +(s.nose?.scale ?? 1).toFixed(2)
  ].join('|');
}

export function defaultUpgrades() {
  return { power: 0, aero: 0, chassis: 0, brakes: 0 };
}

export function sanitizeUpgrades(u) {
  const d = defaultUpgrades();
  if (!u || typeof u !== 'object') return d;
  return {
    power: clamp(Math.round(Number(u.power) || 0), 0, 3),
    aero: clamp(Math.round(Number(u.aero) || 0), 0, 3),
    chassis: clamp(Math.round(Number(u.chassis) || 0), 0, 3),
    brakes: clamp(Math.round(Number(u.brakes) || 0), 0, 3)
  };
}

export function effectiveTeamStats(team, upgrades) {
  const u = sanitizeUpgrades(upgrades);
  return {
    potencia: Math.min(99, Math.round((team.potencia || 92) + u.power * 1.5)),
    aero: Math.min(99, Math.round((team.aero || 92) + u.aero * 1.5)),
    manejo: Math.min(99, Math.round((team.manejo || 92) + u.chassis * 1.5)),
    brakes: Math.min(99, Math.round(90 + u.brakes * 3))
  };
}

// ---------------- Estado persistido del garaje ----------------
class GarageStore {
  constructor() {
    this.liveries = readJSON('liveries', {});       // { [teamId]: Livery }
    this.presets = readJSON('liveryPresets', {});   // { [teamId]: Livery[] }
    this.upgrades = readJSON('upgrades', {});       // { [teamId]: Upgrades }
    this.customTeam = readJSON('customTeam', null); // Escudería de campeonato del jugador
    this.championship = readJSON('championship', null);
    this.lastContext = readJSON('lastContext', { mode: 'quick', trackIdx: 0, teamId: 'mercedes' });
  }

  persist() {
    writeJSON('liveries', this.liveries);
    writeJSON('liveryPresets', this.presets);
    writeJSON('upgrades', this.upgrades);
    writeJSON('customTeam', this.customTeam);
    writeJSON('championship', this.championship);
    writeJSON('lastContext', this.lastContext);
  }

  getAllTeams(baseTeams) {
    return this.customTeam ? [...baseTeams, this.customTeam] : [...baseTeams];
  }

  getLivery(team) {
    return sanitizeLivery(this.liveries[team.id], team);
  }

  setLivery(team, liv) {
    this.liveries[team.id] = sanitizeLivery(liv, team);
    this.persist();
    return this.liveries[team.id];
  }

  restoreLivery(team) {
    const def = defaultLiveryForTeam(team);
    this.liveries[team.id] = def;
    this.persist();
    return def;
  }

  getPresets(team) {
    const stock = defaultLiveryForTeam(team);
    const saved = Array.isArray(this.presets[team.id]) ? this.presets[team.id].map(x => sanitizeLivery(x, team)) : [];
    return [stock, ...saved];
  }

  savePreset(team, liv, name) {
    const clean = sanitizeLivery({ ...liv, name: (name || liv.name || 'Diseño personalizado').trim() }, team);
    const list = Array.isArray(this.presets[team.id]) ? [...this.presets[team.id]] : [];
    const idx = list.findIndex(p => p.id === clean.id && !clean.id.startsWith('stock-'));
    if (idx >= 0) {
      list[idx] = clean;
    } else {
      clean.id = 'custom-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 999);
      list.push(clean);
    }
    this.presets[team.id] = list.slice(-12);
    this.liveries[team.id] = clean;
    this.persist();
    return clean;
  }

  duplicatePreset(team, liv) {
    const baseName = String(liv.name || 'Diseño').replace(/\s*\(Copia(?:\s+\d+)?\)$/i, '').slice(0, 20);
    const copy = sanitizeLivery({
      ...liv,
      id: 'custom-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 999),
      name: baseName + ' (Copia)'
    }, team);
    const list = Array.isArray(this.presets[team.id]) ? [...this.presets[team.id]] : [];
    list.push(copy);
    this.presets[team.id] = list.slice(-12);
    this.liveries[team.id] = copy;
    this.persist();
    return copy;
  }

  deletePreset(team, presetId) {
    if (!presetId || presetId.startsWith('stock-')) return;
    const list = Array.isArray(this.presets[team.id]) ? this.presets[team.id].filter(p => p.id !== presetId) : [];
    this.presets[team.id] = list;
    this.persist();
  }

  getUpgrades(team) {
    return sanitizeUpgrades(this.upgrades[team.id]);
  }

  setUpgradeLevel(team, key, level) {
    const cur = this.getUpgrades(team);
    cur[key] = clamp(Math.round(level), 0, 3);
    this.upgrades[team.id] = cur;
    this.persist();
    return cur;
  }

  saveCustomTeam(data) {
    const abrev = String(data.abrev || 'ULT').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'ULT';
    const team = {
      id: 'custom_champ',
      nombre: String(data.nombre || 'Escudería Propia').trim().slice(0, 26) || 'Escudería Propia',
      piloto: String(data.piloto || 'Piloto Oficial').trim().slice(0, 24) || 'Piloto Oficial',
      abrev: abrev.padEnd(3, 'X').slice(0, 3),
      num: clamp(Math.round(Number(data.num) || 11), 1, 99),
      pais: String(data.pais || 'Argentina').trim().slice(0, 20) || 'Argentina',
      c1: /^#[0-9a-fA-F]{6}$/.test(data.c1 || '') ? data.c1 : '#202327',
      c2: /^#[0-9a-fA-F]{6}$/.test(data.c2 || '') ? data.c2 : '#E85B32',
      c3: /^#[0-9a-fA-F]{6}$/.test(data.c3 || '') ? data.c3 : '#F3F2EE',
      potencia: 93,
      aero: 93,
      manejo: 93,
      isCustom: true
    };
    this.customTeam = team;
    // Sincronizar colores base si aún no tiene librea personalizada o si el usuario actualiza colores
    const curLiv = this.liveries[team.id];
    this.liveries[team.id] = sanitizeLivery({
      ...(curLiv || defaultLiveryForTeam(team)),
      c1: team.c1, c2: team.c2, c3: team.c3, num: team.num
    }, team);
    this.persist();
    return team;
  }

  startChampionship({ rounds, difficulty, teamId, allTeams }) {
    const n = clamp(rounds || 6, 3, 12);
    const standings = {};
    for (const t of allTeams) standings[t.id] = 0;
    this.championship = {
      active: true,
      rounds: n,
      round: 0,
      difficulty: clamp(difficulty ?? 1, 0, 2),
      teamId,
      standings,
      history: []
    };
    this.lastContext = { mode: 'championship', trackIdx: 0, teamId };
    this.persist();
    return this.championship;
  }

  recordChampionshipRound(sortedCars, trackName) {
    if (!this.championship || !this.championship.active) return null;
    const ch = this.championship;
    sortedCars.forEach((c, idx) => {
      const pts = CHAMP_POINTS[idx] || 0;
      ch.standings[c.team.id] = (ch.standings[c.team.id] || 0) + pts;
    });
    const playerIdx = sortedCars.findIndex(c => c.isPlayer);
    const playerPts = CHAMP_POINTS[playerIdx] || 0;
    ch.history.push({ round: ch.round + 1, track: trackName, pos: playerIdx + 1, pts: playerPts });
    ch.round++;
    if (ch.round >= ch.rounds) ch.active = false;
    this.persist();
    return { pos: playerIdx + 1, pts: playerPts, finished: !ch.active };
  }

  setLastContext(ctx) {
    this.lastContext = { ...this.lastContext, ...ctx };
    this.persist();
  }
}

export const garageStore = new GarageStore();
