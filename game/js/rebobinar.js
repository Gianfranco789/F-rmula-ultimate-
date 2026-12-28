// FORMULA ULTIMATE — Rebobinar: guarda la carrera cada medio segundo y permite volver unos segundos atrás tras un error.
// La copia es completa (posición, velocidad, gomas, daños, batería, límites de pista, IA y sanciones de TODOS los coches):
// al volver, nadie gana ni pierde nada que no tuviera en ese instante. Solo en carreras sin otras personas conectadas.
import * as THREE from 'three';
import { CarPhysics } from './physics.js';
export const REB = { usos: 3, atras: 6, paso: .5, max: 26, espera: .9 };
const FIJAS = new Set(['track', 'team', 'P', 'weather', 'car', 'prof', 'kPt', 'opts', 'C', 'model', 'events', 'tlRules', 'usedTyres']);
const copiable = (v) => v && typeof v === 'object' && !(v instanceof CarPhysics) && !(v instanceof THREE.Object3D) && !(v instanceof Map) && !(v instanceof Set) && !(ArrayBuffer.isView(v) && v.length > 64);
// foto = { o: el mismo objeto, v: sus valores }: al restaurar se reescribe el objeto original, así nadie pierde la referencia
function foto(o, n = 0) {
  if (ArrayBuffer.isView(o)) return { o, ta: o.slice() };
  const k = Object.keys(o), v = new Array(k.length);
  for (let i = 0; i < k.length; i++) { const x = o[k[i]]; v[i] = !FIJAS.has(k[i]) && n < 3 && copiable(x) ? foto(x, n + 1) : { x }; }
  return { o, k, v, n: Array.isArray(o) ? o.length : -1 };
}
function volver(f) {
  if (f.ta) { f.o.set(f.ta); return f.o; }
  if (f.n >= 0) f.o.length = f.n; else for (const k of Object.keys(f.o)) if (!f.k.includes(k) && !FIJAS.has(k)) delete f.o[k];
  for (let i = 0; i < f.k.length; i++) { const q = f.v[i]; f.o[f.k[i]] = 'x' in q ? q.x : volver(q); }
  return f.o;
}
const COCHE = ['prevPos', 'pitLapAsked', 'pitWant', 'dnf', 'dsq', 'eliminated', 'garage', 'lostFw', 'stillT'], CARRERA = ['time', 'lastPos', 'lastOvertakeT', 'assistT'];
const toma = (o, K) => K.map(k => o[k]), pone = (o, K, v) => K.forEach((k, i) => { o[k] = v[i]; });

export class Rebobinador {
  constructor(race) { this.r = race; this.L = []; this.quedan = REB.usos; this.t = REB.paso; this.act = null; this.avisoT = -99; }
  get puede() { const r = this.r, p = r.player.phys; return !this.act && this.quedan > 0 && r.phase === 'race' && !p.inPit && !p.finished && !r.player.dnf && this.L.length >= 5; }
  guardar(dt) {
    const r = this.r; if (this.act || r.phase !== 'race' || (this.t += dt) < REB.paso) return; this.t = 0;
    if (r.player.phys.inPit) { this.L.length = 0; return; }        // dentro de boxes no se rebobina: la cuadrilla ya está trabajando
    this.L.push({ suc: r.suc ? foto(r.suc.E) : null, av: r.cars.map(c => c.averia ? { ...c.averia } : null), vsc: r.vsc ? { o: r.vsc, v: { ...r.vsc } } : null, cool: r.rc?.vscCool, r: toma(r, CARRERA), st: foto(r.stats), c: r.cars.map(c => ({ c, v: toma(c, COCHE), pen: c.penLog?.length || 0, p: foto(c.phys), ai: c.ai ? foto(c.ai) : null, u: new Set(c.phys.usedTyres || []) })) });
    if (this.L.length > REB.max) this.L.shift();
  }
  poner(s) {
    if (s.suc) volver(s.suc); this.r.cars.forEach((c, k) => { c.averia = s.av[k]; }); pone(this.r, CARRERA, s.r); volver(s.st); this.r.vsc = s.vsc ? Object.assign(s.vsc.o, s.vsc.v) : null; if (this.r.rc && s.cool !== undefined) this.r.rc.vscCool = s.cool;
    for (const q of s.c) { pone(q.c, COCHE, q.v); if (q.c.model?.root) q.c.model.root.visible = !q.c.garage; if (q.c.penLog) q.c.penLog.length = Math.min(q.c.penLog.length, q.pen); volver(q.p); q.c.phys.usedTyres = new Set(q.u); q.c.phys.events = []; if (q.ai) volver(q.ai); q.c.phys.snapRenderState(); }
  }
  empezar() {
    if (!this.puede) return false; this.quedan--;
    const n = this.L.length, meta = Math.max(0, n - Math.round(REB.atras / REB.paso)); this.act = { i: n, meta, acc: 1, espera: 0 }; return true;
  }
  // devuelve true mientras la carrera está retrocediendo o esperando para soltarse
  avanzar(dt) {
    const a = this.act; if (!a) return false;
    if (a.i > a.meta) { a.acc += dt * 13; while (a.acc >= 1 && a.i > a.meta) { a.acc--; this.poner(this.L[--a.i]); } return true; }
    if ((a.espera += dt) < REB.espera) return true;
    this.L.length = a.meta + 1; this.t = 0; this.act = null; this.r.assistProf = null; return false;
  }
}
