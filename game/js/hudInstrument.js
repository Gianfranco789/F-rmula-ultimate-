// FORMULA ULTIMATE — Instrumento de pilotaje abierto (dirección visual: HUD de conducción de F1 25).
// Composición en tríptico sin placa: dial de Overtake · marcha libre con ala de luces de cambio · dial de RPM/velocidad.
// Todo en un único SVG construido una vez; cada fotograma solo cambia atributos cuando el valor cambia.

const NS = 'http://www.w3.org/2000/svg';
export const INST_W = 560, INST_H = 214;

// rango ligado a la física (physics.js): corte a 12 200 rpm, cambio ascendente a ~11 770 rpm (96,5 % de la marcha)
export const RPM_MIN = 4000, RPM_CUT = 12200, SHIFT_LO = 9000, SHIFT_HI = 11700;
const RPM_ZONES = [[0, .61, '#F3F2EE'], [.61, .85, '#F0403A'], [.85, 1, '#9C6CFF']];
const SHIFT_COL = ['#2BD46E', '#2BD46E', '#2BD46E', '#F0403A', '#F0403A', '#F0403A', '#9C6CFF', '#9C6CFF'];
const SEG_OFF = 'rgba(243,242,238,.10)';

const R = 70, LC = [92, 128], RC = [468, 128], A0 = Math.PI * .75, SPAN = Math.PI * 1.5;
const pol = (cx, cy, r, a) => [+(cx + Math.cos(a) * r).toFixed(2), +(cy + Math.sin(a) * r).toFixed(2)];
const arc = (cx, cy, r, a0, a1) => { const [x0, y0] = pol(cx, cy, r, a0), [x1, y1] = pol(cx, cy, r, a1); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`; };

let refs = null;
const last = {};

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
}
const setAttr = (key, e, name, v) => { if (last[key] !== v) { last[key] = v; e.setAttribute(name, v); } };
const setText = (key, e, v) => { v = String(v); if (last[key] !== v) { last[key] = v; e.textContent = v; } };

function dial(svg, [cx, cy], majorEvery) {
  el('circle', { cx, cy, r: R + 14, fill: 'url(#fuDisc)' }, svg);
  const N = 54;
  for (let i = 0; i <= N; i++) {
    const a = A0 + SPAN * i / N, major = i % majorEvery === 0;
    const [x0, y0] = pol(cx, cy, R + 7, a), [x1, y1] = pol(cx, cy, R + (major ? 13 : 10), a);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: major ? 'rgba(243,242,238,.75)' : 'rgba(243,242,238,.32)', 'stroke-width': major ? 1.6 : 1 }, svg);
  }
  el('path', { d: arc(cx, cy, R, A0, A0 + SPAN), stroke: 'rgba(243,242,238,.14)', 'stroke-width': 7, fill: 'none' }, svg);
}
// arco que se rellena con stroke-dasharray sobre pathLength = 100
function fillArc(svg, [cx, cy], z0, z1, color, glow = true) {
  return el('path', { d: arc(cx, cy, R, A0 + SPAN * z0, A0 + SPAN * z1), pathLength: 100, stroke: color, 'stroke-width': 7, fill: 'none', 'stroke-dasharray': '0 100', ...(glow ? { filter: 'url(#fuGlow)' } : {}) }, svg);
}

export function buildInstrument(svg) {
  if (!svg || svg.childElementCount) return;
  svg.setAttribute('viewBox', `0 0 ${INST_W} ${INST_H}`);
  const defs = el('defs', {}, svg);
  defs.innerHTML = `
    <radialGradient id="fuDisc" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#0c0d10" stop-opacity=".72"/><stop offset=".78" stop-color="#0c0d10" stop-opacity=".58"/><stop offset="1" stop-color="#0c0d10" stop-opacity="0"/></radialGradient>
    <filter id="fuGlow" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="fuLift" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000" flood-opacity=".7"/></filter>`;

  // ---- dial izquierdo: energía de Overtake ----
  dial(svg, LC, 9);
  const otArc = fillArc(svg, LC, 0, 1, '#D8D9D5');
  el('text', { x: LC[0], y: LC[1] - 24, 'text-anchor': 'middle', class: 'fi-lbl' }, svg).textContent = 'OVERTAKE';
  const otPct = el('text', { id: 'hEnergyPct', x: LC[0], y: LC[1] + 14, 'text-anchor': 'middle', class: 'fi-val', filter: 'url(#fuLift)' }, svg);
  const otState = el('text', { id: 'hudOtState', x: LC[0], y: LC[1] + 36, 'text-anchor': 'middle', class: 'fi-state' }, svg);

  // ---- dial derecho: aro de RPM por zonas + velocidad + rpm exactas ----
  dial(svg, RC, 6);
  for (const [z0, z1, c] of RPM_ZONES) el('path', { d: arc(RC[0], RC[1], R, A0 + SPAN * z0, A0 + SPAN * z1), stroke: c, 'stroke-opacity': .22, 'stroke-width': 7, fill: 'none' }, svg);
  const rpmArcs = RPM_ZONES.map(([z0, z1, c]) => fillArc(svg, RC, z0, z1, c));
  el('text', { x: RC[0], y: RC[1] - 24, 'text-anchor': 'middle', class: 'fi-lbl' }, svg).textContent = 'KM/H';
  const speed = el('text', { id: 'hSpeed', x: RC[0], y: RC[1] + 14, 'text-anchor': 'middle', class: 'fi-val', filter: 'url(#fuLift)' }, svg);
  const rpmTxt = el('text', { id: 'hRpm', x: RC[0], y: RC[1] + 36, 'text-anchor': 'middle', class: 'fi-sub' }, svg);

  // ---- ala de luces de cambio: 15 segmentos inclinados que convergen hacia el centro ----
  const segW = 22, gap = 4, topY = 22, segH = 12;
  // sin placa de fondo (tapaba los diales): cada segmento lleva su propio contorno oscuro para leerse sobre el cielo
  const band = el('g', { id: 'leds', filter: 'url(#fuGlow)' }, svg);
  const stages = [];   // stages[k] = segmentos de la etapa k (0 = par exterior, 7 = centro)
  for (let k = 0; k < 8; k++) {
    const off = (7 - k) * (segW + gap), y = topY + k * 2.4;
    const xs = k === 7 ? [280 - segW / 2] : [280 - segW / 2 - off, 280 - segW / 2 + off];
    stages.push(xs.map(x => el('polygon', { points: `${x + 4},${y} ${x + segW + 4},${y} ${x + segW - 4},${y + segH} ${x - 4},${y + segH}`, fill: SEG_OFF, stroke: 'rgba(8,9,11,.55)', 'stroke-width': 1.2, 'paint-order': 'stroke' }, band)));
  }

  // ---- marcha libre ----
  const gear = el('text', { id: 'hGear', x: 280, y: 166, 'text-anchor': 'middle', class: 'fi-gear', filter: 'url(#fuLift)' }, svg);

  // ---- pedales (freno ◂ | ▸ acelerador) + ayudas ----
  const pw = 64;
  el('rect', { x: 280 - pw, y: 186, width: pw * 2, height: 4, fill: 'rgba(243,242,238,.14)' }, svg);
  const brk = el('rect', { id: 'pedBrk', x: 280, y: 186, width: 0, height: 4, fill: '#F0403A' }, svg);
  const thr = el('rect', { id: 'pedThr', x: 280, y: 186, width: 0, height: 4, fill: '#2BD46E' }, svg);
  el('rect', { x: 279, y: 183, width: 2, height: 10, fill: 'rgba(243,242,238,.7)' }, svg);
  const tc = el('text', { id: 'aidTc', x: 280 - pw - 8, y: 192, 'text-anchor': 'end', class: 'fi-aid' }, svg); tc.textContent = 'TC';
  const abs = el('text', { id: 'aidAbs', x: 280 + pw + 8, y: 192, 'text-anchor': 'start', class: 'fi-aid' }, svg); abs.textContent = 'ABS';

  refs = { otArc, otPct, otState, rpmArcs, speed, rpmTxt, stages, gear, brk, thr, tc, abs, pw };
  for (const k in last) delete last[k];
}

const clamp01 = v => Math.min(1, Math.max(0, v));

// s: { kmh, gear, reverse, rpm, throttle, brake, energy, otActive, otAvail, tc, abs, tcOn, absOn, now }
export function updateInstrument(s) {
  if (!refs) return;
  const f = refs;
  // velocidad, marcha, rpm
  setText('spd', f.speed, s.kmh);
  setText('gear', f.gear, s.gear);
  setAttr('gearRev', f.gear, 'class', s.reverse ? 'fi-gear rev' : 'fi-gear');
  setText('rpm', f.rpmTxt, `${Math.round(s.rpm).toLocaleString('es-ES').replace(/\./g, ' ')} rpm`);
  // aro de RPM por zonas
  const rf = clamp01((s.rpm - RPM_MIN) / (RPM_CUT - RPM_MIN));
  RPM_ZONES.forEach(([z0, z1], i) => {
    const part = clamp01((rf - z0) / (z1 - z0)) * 100;
    setAttr('rz' + i, f.rpmArcs[i], 'stroke-dasharray', `${part.toFixed(1)} 100`);
  });
  // ala de luces de cambio: 8 etapas de 9 000 rpm al punto de cambio; parpadeo violeta al alcanzarlo
  const flash = s.rpm >= SHIFT_HI;
  const flashOn = flash && (s.now % 140 < 70);
  const stage = s.rpm < SHIFT_LO ? 0 : Math.min(8, Math.ceil((s.rpm - SHIFT_LO) / (SHIFT_HI - SHIFT_LO) * 8));
  for (let k = 0; k < 8; k++) {
    const col = flash ? (flashOn ? '#9C6CFF' : SEG_OFF) : k < stage ? SHIFT_COL[k] : SEG_OFF;
    for (let j = 0; j < f.stages[k].length; j++) setAttr(`seg${k}_${j}`, f.stages[k][j], 'fill', col);
  }
  // Overtake
  const e = clamp01(s.energy);
  setAttr('otArc', f.otArc, 'stroke-dasharray', `${(e * 100).toFixed(1)} 100`);
  setAttr('otCol', f.otArc, 'stroke', s.otActive ? '#E85B32' : '#D8D9D5');
  setText('otPct', f.otPct, `${Math.round(e * 100)}%`);
  const st = s.otActive ? 'ACTIVO' : s.otAvail ? 'DISPONIBLE' : s.otLocked ? 'NO HABILITADO' : e < .05 ? 'SIN ENERGÍA' : 'RESERVA';
  setText('otSt', f.otState, st);
  setAttr('otStCol', f.otState, 'fill', s.otActive ? '#E85B32' : s.otAvail ? '#F3F2EE' : '#899096');
  // pedales
  const b = clamp01(s.brake), t = clamp01(s.throttle);
  setAttr('brkX', f.brk, 'x', (280 - f.pw * b).toFixed(1));
  setAttr('brkW', f.brk, 'width', (f.pw * b).toFixed(1));
  setAttr('thrW', f.thr, 'width', (f.pw * t).toFixed(1));
  // ayudas: apagada · activada · interviniendo
  setAttr('tc', f.tc, 'fill', !s.tc ? '#545960' : s.tcOn ? '#D99B26' : '#D8D9D5');
  setAttr('abs', f.abs, 'fill', !s.abs ? '#545960' : s.absOn ? '#D99B26' : '#D8D9D5');
}

// Encaja el instrumento: en táctil se centra en el hueco libre entre dirección y pedales; fuera, escala con la altura.
// Devuelve la distancia desde el borde inferior hasta la parte alta del instrumento (para colocar avisos encima).
export function layoutInstrument(dash, { touch, cockpit }) {
  if (!dash) return 0;
  let scale, left = innerWidth / 2;
  if (touch) {
    // dirección: botón ▶ (modo botones) o carril del volante deslizante en reposo (sin saltos mientras se arrastra)
    const btn = document.getElementById('tR')?.getBoundingClientRect();
    const wheel = document.getElementById('tWheel');
    let steerRight = btn && btn.width ? btn.right : 0;
    if (!steerRight && wheel && wheel.offsetWidth) {
      if (!wheel.parentElement.classList.contains('active')) layoutInstrument.wheelRight = wheel.getBoundingClientRect().right;
      steerRight = layoutInstrument.wheelRight || 0;
    }
    const brake = document.querySelector('#touch .t-brake')?.getBoundingClientRect();
    const l = steerRight ? steerRight + 10 : 0, r = brake && brake.width ? brake.left - 10 : innerWidth;
    scale = Math.min(.66, (r - l) / INST_W, innerHeight * .4 / INST_H);
    left = (l + r) / 2;
  } else {
    scale = Math.min(1.2, Math.max(.62, innerHeight / 1080)) * (cockpit ? .86 : 1);
  }
  dash.style.left = `${left.toFixed(1)}px`;
  dash.style.transform = `translateX(-50%) scale(${scale.toFixed(3)})`;
  const rect = dash.getBoundingClientRect();
  return Math.max(0, innerHeight - rect.top);
}
