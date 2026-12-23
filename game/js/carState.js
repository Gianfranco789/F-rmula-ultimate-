// FORMULA ULTIMATE — Lleva a los modelos 3D lo que decide la física: compuesto montado, desgaste, daños y restos en pista.
// Usa las funciones de car.js si existen; si falta alguna, no hace nada.
import * as Car from './car.js';
const MAX = 14, LIFE = 14;

export class CarVisualState {
  constructor(scene, track) { this.scene = scene; this.track = track; this.items = []; this.t = 0; }
  // una vez por fotograma (el trabajo real solo se hace al cambiar algo; el desgaste, dos veces por segundo)
  update(cars, dt) {
    this.t += dt; const wear = this.t > .5; if (wear) this.t = 0;
    for (const c of cars) {
      const p = c.phys, m = c.model; if (!m || !p.tyre || c.garage) continue;
      if (c.shownTyre !== p.tyre.compound) { if (c.shownTyre !== undefined) Car.setCompound?.(m, p.tyre.compound); c.shownTyre = p.tyre.compound; }
      const d = p.damage;
      if (d && (p.damaged || c.shownDmg)) { const k = d.fw + d.rw * 3 + d.floor * 7 + d.susp[0] + d.susp[1] * 1.3 + d.susp[2] * 1.7 + d.susp[3] * 2.1 + (d.wheelOff[0] ? 20 : 0) + (d.wheelOff[1] ? 40 : 0) + (d.wheelOff[2] ? 80 : 0) + (d.wheelOff[3] ? 160 : 0); if (Math.abs(k - (c.shownDmg || 0)) > .01) { c.shownDmg = k; Car.applyDamage?.(m, d); } }
      if (wear && (c.isPlayer || c.near !== false)) Car.setTyreWear?.(m, p.tyre.w, p.tyre.temp);
    }
    if (this.items.length) this.debris(dt);
  }
  // piezas que saltan en un golpe: alerón, rueda o esquirlas de carbono
  spawn(c, e) {
    if (!Car.spawnDebris) return;
    const p = c.phys, big = e.part === 'rueda' ? 'wheel' : e.part === 'fw' && p.damage.fw > .55 && !c.lostFw ? 'fw' : null; if (big === 'fw') c.lostFw = true;
    const n = Math.min(4, 1 + Math.round((e.amount || .2) * 4));
    for (let i = 0; i < n; i++) {
      let mesh = null; try { mesh = Car.spawnDebris(i === 0 && big ? big : 'shard', c.model); } catch { return; } if (!mesh) continue;
      if (this.items.length >= MAX) this.scene.remove(this.items.shift().m);
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading), front = e.part === 'rw' ? -2.2 : 2.3, r = () => Math.random() - .5;
      mesh.position.set(p.pos.x + fx * front + r(), p.pos.y + .35, p.pos.z + fz * front + r());
      const v = p.v * (.35 + Math.random() * .5);
      this.scene.add(mesh); this.items.push({ m: mesh, i: p.index, vx: fx * v + r() * 7, vy: 2 + Math.random() * 4, vz: fz * v + r() * 7, s: r() * 16, q: r() * 14, t: 0, g: p.pos.y + (big === 'wheel' && i === 0 ? .34 : .03), roll: big === 'wheel' && i === 0 });
    }
  }
  debris(dt) {
    for (let k = this.items.length - 1; k >= 0; k--) {
      const d = this.items[k], m = d.m; d.t += dt;
      if (d.t > LIFE) { this.scene.remove(m); this.items.splice(k, 1); continue; }
      d.vy -= 9.81 * dt; m.position.x += d.vx * dt; m.position.y += d.vy * dt; m.position.z += d.vz * dt;
      m.rotation.x += d.s * dt; m.rotation.y += d.q * dt;
      if (m.position.y < d.g) { m.position.y = d.g; d.vy = Math.abs(d.vy) > 1 ? -d.vy * .32 : 0; const f = Math.exp(-dt * (d.roll ? .5 : 4) - (d.vy ? .15 : 0)); d.vx *= f; d.vz *= f; d.s *= d.vy ? .7 : Math.exp(-dt * 9); d.q *= d.vy ? .7 : Math.exp(-dt * 9); }
    }
  }
  clear() { for (const d of this.items) this.scene.remove(d.m); this.items.length = 0; }
}
