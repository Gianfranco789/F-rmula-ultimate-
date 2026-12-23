// FORMULA ULTIMATE — Daños (puro): del impacto físico (variación de velocidad normal, punto local y dirección) a piezas dañadas
// y de piezas dañadas a prestaciones. Niveles: off · reducido (solo efectos leves, nunca abandono) · completo.
// Contrato: phys.damage = { fw, rw, floor, susp:[4], wheelOff:[4] }; eventos { type:'dano', part, amount }.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const DAMAGE_LEVELS = ['off', 'reducido', 'completo'];
export function createDamage() {
  return { fw: 0, rw: 0, floor: 0, susp: [0, 0, 0, 0], wheelOff: [false, false, false, false],
    // derivados (los recalcula refreshDamage)
    aeroK: 1, frontK: 1, dragK: 1, pull: 0, total: 0 };
}
export function repairDamage(phys, { wing = true, all = false } = {}) {
  const d = phys.damage;
  if (wing) d.fw = 0;
  if (all) { d.rw = 0; d.floor = 0; d.susp.fill(0); d.wheelOff.fill(false); }
  refreshDamage(phys);
}
export function refreshDamage(phys) {
  const d = phys.damage;
  // alerón delantero: −45 % de carga delantera si se pierde entero (subviraje); trasero y fondo: menos carga total y más arrastre
  d.frontK = 1 - .45 * d.fw;
  d.aeroK = (1 - .30 * d.rw) * (1 - .28 * d.floor) * (1 - .06 * d.fw);
  d.dragK = 1 + .05 * d.fw + .06 * d.rw + .03 * d.floor;
  d.pull = ((d.susp[1] - d.susp[0]) * .012 + (d.susp[3] - d.susp[2]) * .006) + (d.wheelOff[1] ? .03 : 0) - (d.wheelOff[0] ? .03 : 0);
  d.total = clamp(d.fw * .3 + d.rw * .3 + d.floor * .3 + Math.max(...d.susp) * .4, 0, 1);
  phys.damaged = d.total > .001 || d.wheelOff.some(Boolean);
  return d;
}
// dv: m/s absorbidos en la dirección normal · lx, lz: punto de contacto en ejes del coche (+x izquierda, +z delante)
// soft: 1 muro rígido … 0,35 barrera deformable
export function applyImpact(phys, dv, lx, lz, soft = 1, level = phys.damageLevel) {
  if (level === 'off' || !level || phys.ghost) return 0;
  const full = level === 'completo', d = phys.damage;
  const e = dv * soft;                                   // severidad equivalente contra un muro rígido
  if (e < (full ? 2.6 : 4)) return 0;
  const cap = full ? 1 : .45, k = full ? 1 : .45;
  const add = (part, a) => {
    a *= k; const b = d[part], n = Math.min(cap, b + a);
    if (n - b > .02) { d[part] = n; phys.events.push({ type: 'dano', part, amount: n }); }
  };
  const sev = clamp((e - 2.5) / 16, 0, 1.4);
  const side = lx > .35 ? 0 : lx < -.35 ? 1 : -1;       // 0 izquierda, 1 derecha
  if (lz > 1.6) add('fw', .18 + sev * 1.1);
  if (lz < -1.6) { add('rw', sev * .8); add('floor', sev * .35); }
  if (Math.abs(lz) <= 1.6) add('floor', sev * .7);
  // suspensión y ruedas: golpes laterales o en las esquinas
  if (side >= 0 && e > (full ? 5 : 7)) {
    const i = (lz >= 0 ? 0 : 2) + side, b = d.susp[i], n = Math.min(cap, b + sev * (Math.abs(lz) > .9 ? 1 : .5) * k);
    if (n - b > .02) { d.susp[i] = n; phys.events.push({ type: 'dano', part: 'susp', wheel: i, amount: n }); }
    const ty = phys.tyre && phys.tyre.w[i];
    if (full && ty && !ty.punct && e > 7 && phys.rand() < clamp((e - 6) / 18, 0, .7)) { ty.punct = true; phys.events.push({ type: 'pinchazo', wheel: i }); }
    if (full && e > 13 && !d.wheelOff[i] && phys.rand() < clamp((e - 11) / 12, 0, 1)) { d.wheelOff[i] = true; phys.events.push({ type: 'dano', part: 'rueda', wheel: i, amount: 1 }); }
  }
  refreshDamage(phys);
  // abandono: impacto muy fuerte o rueda arrancada (solo en «completo»)
  if (full && !phys.retired && (e > 21 || d.wheelOff.some(Boolean))) { phys.retired = true; phys.events.push({ type: 'abandono', reason: 'accidente' }); }
  return e;
}
