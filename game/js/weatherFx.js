// FORMULA ULTIMATE — Clima y luz en pista (solo aspecto; la lluvia la decide race.weather, js/weather.js).
//  · hilos de lluvia en un volumen que envuelve a la cámara, con la velocidad relativa del coche
//  · estela de agua detrás de cada coche según velocidad y agua en pista, y resplandor de la luz trasera de lluvia
//  · reflejo plano del asfalto mojado (alta/ultra/media) dibujado antes de la escena: cielo, focos, gradas, rótulos y coches
//  · gotas en la lente / visera (pase final) · sombra de contacto y sombras de foco bajo los coches · conos y halos de los focos
import * as THREE from 'three';
import { WU } from './worldKit.js';
import { getLight } from './textures.js';
import { createEnvProbe } from './envProbe.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const MAXC = 24;

export function createWeatherFx({ scene, camera, track, env, quality, cars = [], final = null, def = track.def }) {
  const night = def.hora === 'noche', dusk = def.hora === 'crepusculo', baja = quality === 'baja', group = new THREE.Group(); group.name = 'clima'; scene.add(group);
  const nR = { baja: 420, media: 1100, alta: 2600, ultra: 4200 }[quality] || 1100, cel = getLight(), nS = { baja: 9, media: 18, alta: cel ? 18 : 30, ultra: cel ? 30 : 42 }[quality] || 18, res = { baja: 0, media: 256, alta: cel ? 256 : 384, ultra: cel ? 384 : 640 }[quality] || 0;
  const light = new THREE.Color(night ? '#cfd6e4' : dusk ? '#cdb4a8' : '#cfd5da').multiplyScalar(night ? .55 : dusk ? .5 : .62), T = { value: 0 };
  WU.uWet.value = WU.uDry.value = WU.uRain.value = WU.uReflOn.value = 0;

  // ---------------------------------------------------------------- hilos de lluvia
  const quadIdx = [0, 1, 2, 0, 2, 3];
  const rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); rg.setIndex(quadIdx);
  { const s = new Float32Array(nR * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); rg.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); rg.instanceCount = nR; }
  const rm = new THREE.ShaderMaterial({
    uniforms: { T, uC: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uA: { value: 0 }, uL: { value: light }, uFall: { value: new THREE.Vector3(1.6, -9.6, .9) } },
    vertexShader: `attribute vec4 aS; uniform float T, uA; uniform vec3 uC, uV, uFall; varying float vA; varying float vY;
      void main(){ vec3 B = vec3(26., 13., 26.); vec3 fall = uFall * (.85 + .3 * aS.w); vec3 p = mod(aS.xyz * B + fall * T - uC, B) - B * .5 + uC;
        vec3 rel = fall - uV; vec3 tail = -rel * .0165; vec3 q = p + tail * position.y; vec4 a = viewMatrix * vec4(p, 1.), b = viewMatrix * vec4(p + tail, 1.); vec2 d = normalize((b.xy / min(-.1, b.z)) - (a.xy / min(-.1, a.z)) + 1e-5); vec4 v = viewMatrix * vec4(q, 1.);
        float w = max(.0022, -v.z * .00075); v.xy += vec2(-d.y, d.x) * position.x * w; vY = position.y; float dist = -v.z;
        vA = uA * smoothstep(.6, 2.2, dist) * (1. - smoothstep(7., 13., dist)) * step(aS.w * .85 + .05, uA * 1.4 + .1); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'uniform vec3 uL; varying float vA, vY; void main(){ gl_FragColor = vec4(uL * 1.5, vA * .34 * sin(vY * 3.1416)); }',
    transparent: true, depthWrite: false
  });
  const rain = new THREE.Mesh(rg, rm); rain.frustumCulled = false; rain.renderOrder = 8; rain.visible = false; rain.name = 'clima_lluvia'; group.add(rain);

  // ---------------------------------------------------------------- estelas de agua
  const A = Array.from({ length: MAXC }, () => new THREE.Vector4(0, -999, 0, 0)), D = Array.from({ length: MAXC }, () => new THREE.Vector4(0, 1, 0, 0));
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); sg.setIndex(quadIdx);
  const nc = Math.min(MAXC, cars.length);
  { const s = new Float32Array(nc * nS * 4), c = new Float32Array(nc * nS); for (let i = 0; i < nc * nS; i++) { c[i] = i % nc; s[i * 4] = Math.random(); s[i * 4 + 1] = Math.random(); s[i * 4 + 2] = Math.random(); s[i * 4 + 3] = (Math.floor(i / nc) + Math.random() * .8) / nS; } sg.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); sg.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 1)); sg.instanceCount = nc * nS; }
  const sm = new THREE.ShaderMaterial({
    uniforms: { T, uA: { value: A }, uD: { value: D }, uL: { value: light }, uW: { value: 0 }, fogC: { value: new THREE.Color() } },
    vertexShader: `attribute vec4 aS; attribute float aC; uniform float T, uW; uniform vec4 uA[${MAXC}], uD[${MAXC}]; varying vec2 vQ; varying float vA, vG, vR, vR0;
      void main(){ int c = int(aC + .5); vec4 a = uA[c], d = uD[c]; float v = a.w, L = .75 + .75 * aS.z; float ph = fract(T / L + aS.w), age = ph * L; vec2 f = d.xy; float th = d.z * age * .5; f = vec2(f.x * cos(th) - f.y * sin(th), f.x * sin(th) + f.y * cos(th)); vec2 s = vec2(f.y, -f.x);
        float k = clamp(v / 70., 0., 1.4), sd = aS.x > .5 ? 1. : -1.; vec3 p = a.xyz; p.xz -= d.xy * 2.1; p.xz -= f * v * age * .9; p.xz += s * (sd * (.55 + .3 * aS.y) + (aS.y - .5) * age * 2.6); p.y += .22 + age * (1.1 + 1.5 * aS.z) * k * (d.w > .5 ? .55 : 1.);
        float sz = (.3 + age * (1.5 + 1.6 * aS.y)) * (.55 + .5 * k); vec4 q = viewMatrix * vec4(p, 1.); float ro = aS.y * 6.28 + age; vec2 e = position.xy; e = vec2(e.x * cos(ro) - e.y * sin(ro), e.x * sin(ro) + e.y * cos(ro)); q.xy += e * sz; vQ = position.xy; vG = clamp((p.y - a.y) * .5 + e.y * .3, 0., 1.); vR0 = exp(-age * 9.);
        vA = uW * smoothstep(9., 55., v) * smoothstep(0., .06, ph) * (1. - ph) * (1. - ph) * (d.w > .5 ? .22 : .62) * smoothstep(1.2, 5., -q.z); if (vA < .003) q = vec4(2e5); vR = aS.x; gl_Position = projectionMatrix * q; }`,
    fragmentShader: `uniform vec3 uL; varying vec2 vQ; varying float vA, vG, vR, vR0; float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ float r = length(vQ); if (r > 1.) discard; float a = (1. - r) * (1. - r) * (.35 + 1.1 * n(vQ * 2.6 + vR * 40.) * n(vQ * 6. + vR * 17.) * 2.); gl_FragColor = vec4(uL * (.72 + .5 * vG) + vec3(.9, .03, .02) * vR0 * .5, clamp(a * vA, 0., 1.)); }`,
    transparent: true, depthWrite: false
  });
  const spray = new THREE.Mesh(sg, sm); spray.frustumCulled = false; spray.renderOrder = 6; spray.visible = false; spray.name = 'clima_estelas'; group.add(spray);

  // ---------------------------------------------------------------- sombra de contacto y sombras de foco; resplandor de la luz de lluvia
  const lamps = track.lamps || [], perCar = 1 + (night && !baja ? 3 : 0), im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    vertexShader: 'attribute float aK; varying vec2 vQ; varying float vK; void main(){ vQ = position.xz * 2.; vK = aK; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vQ; varying float vK; void main(){ vec2 q = abs(vQ); float a = (1. - smoothstep(.45, 1., q.x)) * (1. - smoothstep(.62, 1., q.y)); vec2 w = abs(vQ * vec2(1.175, 2.95)) - vec2(.79, 1.72); float t = exp(-dot(w * vec2(3.4, 2.6), w * vec2(3.4, 2.6)) * 1.5); gl_FragColor = vec4(0., 0., 0., (1. - (1. - a * .85) * (1. - .8 * t)) * vK); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), Math.max(1, nc * perCar));
  const aK = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, nc * perCar)), 1); im.geometry.setAttribute('aK', aK); im.frustumCulled = false; im.renderOrder = 2; im.name = 'clima_sombras'; group.add(im);
  const glowG = new THREE.InstancedBufferGeometry(); glowG.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); glowG.setIndex(quadIdx); { const c = new Float32Array(Math.max(1, nc)); for (let i = 0; i < nc; i++) c[i] = i; glowG.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 1)); glowG.instanceCount = nc; }
  const glow = new THREE.Mesh(glowG, new THREE.ShaderMaterial({ uniforms: { uA: { value: A }, uD: { value: D }, uK: { value: 0 } },
    vertexShader: `attribute float aC; uniform vec4 uA[${MAXC}], uD[${MAXC}]; varying vec2 vQ; varying float vF; void main(){ int c = int(aC + .5); vec4 a = uA[c], d = uD[c]; vec3 p = a.xyz; p.xz -= d.xy * 2.62; p.y += .34; vec4 q = viewMatrix * vec4(p, 1.); vec3 e = normalize(cameraPosition - p); vF = smoothstep(-.1, .5, dot(e.xz, -d.xy)); q.xyz *= .985; q.xy += position.xy * (.34 + min(1.2, -q.z * .009)); vQ = position.xy; gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'uniform float uK; varying vec2 vQ; varying float vF; void main(){ float r = length(vQ); float a = exp(-r * r * 7.) - .001; gl_FragColor = vec4(vec3(1.5, .045, .02) * a * uK * vF, 1.); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glow.frustumCulled = false; glow.renderOrder = 7; glow.visible = false; glow.name = 'clima_luces'; group.add(glow);

  // ---------------------------------------------------------------- conos y halos de los focos
  let cone = null, halo = null;
  if ((night || dusk) && lamps.length) {
    const P = [], U = [], I = [], S = 9; for (const l of lamps) { const h = l.big ? 24 : 10.8, tx = l.x + l.fx * (l.big ? 14 : 5), tz = l.z + l.fz * (l.big ? 14 : 5), R0 = l.big ? 1.6 : .8, R1 = l.big ? 11 : 6, b = P.length / 3; for (let q = 0; q <= S; q++) { const a = q / S * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); P.push(l.x + c * R0, l.y - .2, l.z + s * R0, tx + c * R1, l.y - h + .4, tz + s * R1); U.push(q / S, 1, q / S, 0); if (q < S) { const k = b + q * 2; I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (!baja) { cone = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uK: { value: .02 } }, vertexShader: 'varying vec2 vU; varying float vF; void main(){ vU = uv; vec4 q = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); vF = pow(abs(dot(n, normalize(-q.xyz))), 1.6) * smoothstep(3., 22., -q.z) * (1. - smoothstep(60., 420., -q.z)); gl_Position = projectionMatrix * q; }',
      fragmentShader: 'uniform float uK; varying vec2 vU; varying float vF; void main(){ gl_FragColor = vec4(vec3(1., .96, .88) * vF * uK * vU.y * vU.y * 4., 1.); }', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); cone.frustumCulled = false; cone.renderOrder = 5; cone.name = 'clima_conos'; group.add(cone); } else g.dispose();
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(l => [l.x + l.fx * .5, l.y, l.z + l.fz * .5]), 3)); hg.setAttribute('aN', new THREE.Float32BufferAttribute(lamps.flatMap(l => [l.fx, l.big ? 1 : .6, l.fz]), 3));
    halo = new THREE.Points(hg, new THREE.ShaderMaterial({ uniforms: { uK: { value: .5 }, uH: { value: 700 } }, vertexShader: 'attribute vec3 aN; varying float vF; uniform float uH; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.); vec3 e = normalize(cameraPosition - position); vF = clamp(.35 + dot(e.xz, aN.xz), .12, 1.) * (1. - smoothstep(200., 900., -q.z)) * smoothstep(4., 20., -q.z); gl_PointSize = min(260., uH * 5.5 * aN.y / max(1., -q.z) + 3.); gl_Position = projectionMatrix * q; }', fragmentShader: 'uniform float uK; varying float vF; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); a = a * a * a * .7 + exp(-r * r * 60.) * .8; gl_FragColor = vec4(vec3(1., .95, .86) * a * vF * uK, 1.); }', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.frustumCulled = false; halo.renderOrder = 6; halo.name = 'clima_halos'; group.add(halo);
  }

  // ---------------------------------------------------------------- reflejo plano
  let rt = null; const vc = new THREE.PerspectiveCamera(), n = new THREE.Vector3(), o = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), size = new THREE.Vector2(), LAY = 3; let reflOn = false, tagged = 0;
  const tag = () => { tagged = 1; const on = (x) => x.layers.enable(LAY); scene.traverse(x => { if (x.isLight || /^mundo_(kit|rotulos|arboles|semaforo|arboles3d)$|^pista_horizonte$/.test(x.name) || x === env.sky || x === halo) on(x); }); for (const c of cars) c.model.root.traverse(x => { if (x.isMesh) on(x); }); };
  // sonda de reflejos de la carrocería y dos focos reales (uno por lado) que siguen al jugador: brillos que recorren el coche
  const me = cars.find(c => c.isPlayer), hq = quality === 'alta' || quality === 'ultra', quieta = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches, probe = createEnvProbe({ scene, track, env, lamps, quality, night, quieta }), pDir = new THREE.Vector3(), pl = [];
  if (night && hq && lamps.length && track.updateWorld) for (const s of [-1, 1]) { const l = new THREE.PointLight('#fff3df', 0, 0, 2); l.castShadow = false; l.userData.noShadow = true; l.userData.L = lamps.filter(q => q.s === s); if (l.userData.L.length) { group.add(l); pl.push(l); } }
  const focos = (p) => { for (const l of pl) { const L = l.userData.L; let b = 0, bd = 1e9; for (let k = 0; k < L.length; k++) { const d = Math.hypot(L[k].x - p.x, L[k].z - p.z); if (d < bd) { bd = d; b = k; } } const q = L[b], per = (q.big ? 96 : 60) * .5, w = clamp(1 - (bd - (q.big ? 14 : 6)) / per, 0, 1); l.position.set(q.x, q.y, q.z); l.intensity = (q.big ? 900 : 230) * w * w * (3 - 2 * w); } };
  scene.userData.prePass = (renderer, cam) => {
    if (probe && me) { const p = me.phys, r = me.model.root.position; pDir.set(Math.sin(p.heading), 0, Math.cos(p.heading)); const hid = [rain, spray, im, glow, cone, halo].filter(x => x && x.visible); hid.forEach(x => x.visible = false); probe.render(renderer, r, pDir, Math.abs(p.v)); hid.forEach(x => x.visible = true); }
    if (!reflOn || !res) return; if (!tagged) tag();
    renderer.getDrawingBufferSize(size); WU.uRes.value.copy(size); const w = Math.round(res * size.x / size.y), h = res; if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: false }); WU.tRefl.value = rt.texture; } else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const nn = track.nearest(cam.position.x, cam.position.z, 3, cam.position.y, 30); if (nn.i < 0) { WU.uReflOn.value = 0; return; }
    const N = track.N, i = nn.i, k = Math.round(26 / track.ds), a = track.pts[i], b = track.pts[(i + k) % N], c = track.pts[(i - k + N) % N]; cam.getWorldDirection(v1); const f = v1.x * track.tan[i].x + v1.z * track.tan[i].z >= 0 ? b : c; v2.subVectors(f, a).normalize(); v3.crossVectors(v2, track.side[i]); n.copy(v3).multiplyScalar(v3.y < 0 ? -1 : 1).normalize(); o.copy(a); o.y += .06;
    // cámara simétrica respecto al plano del asfalto (imagen volteada en x: el sombreador la deshace)
    const refl = (p, dir) => { const d = (dir ? p.dot(n) : p.dot(n) - o.dot(n)) * 2; return p.addScaledVector(n, -d); };
    vc.position.copy(cam.position); refl(vc.position); v2.set(0, 0, -1).applyQuaternion(cam.quaternion); refl(v2, true); v3.set(0, 1, 0).applyQuaternion(cam.quaternion); refl(v3, true); vc.up.copy(v3); v2.add(vc.position); vc.lookAt(v2); vc.projectionMatrix.copy(cam.projectionMatrix); vc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); vc.layers.set(LAY); vc.updateMatrixWorld(); vc.fov = cam.fov;
    const old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; group.visible = !!halo; const hid = [rain, spray, im, glow, cone].filter(x => x && x.visible); hid.forEach(x => x.visible = false); WU.uReflOn.value = 0; WU.tRefl.value = null;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, vc); renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; group.visible = true; hid.forEach(x => x.visible = true); WU.uReflOn.value = 1; WU.tRefl.value = rt.texture;
  };

  // ---------------------------------------------------------------- por fotograma
  let alto = innerHeight; const medir = () => { alto = innerHeight; }; addEventListener('resize', medir);
  const camP = new THREE.Vector3(), camV = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), q5 = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), cD = new Float64Array(3), cI = new Int32Array(3); let first = true, lens = 0; const setU = (k, v) => { const u = final?.()?.uniforms?.[k]; if (u) u.value = v; };
  return {
    group,
    update(dt, w, cam = camera, opt = {}) {
      T.value = (T.value + dt) % 997; const wet = w ? w.wet || 0 : 0, rn = w ? w.rain || 0 : 0; WU.uWet.value = wet; WU.uDry.value = w ? w.dryLine || 0 : 0; WU.uRain.value = rn;
      if (dt > 1e-4 && !first) { v1.subVectors(cam.position, camP).divideScalar(dt); if (v1.length() < 130) camV.lerp(v1, Math.min(1, dt * 12)); else camV.set(0, 0, 0); } camP.copy(cam.position); first = false;
      rain.visible = rn > .015; rm.uniforms.uC.value.copy(cam.position); rm.uniforms.uV.value.copy(camV); rm.uniforms.uA.value = clamp(.35 + rn * .8, 0, 1) * Math.min(1, rn * 8);
      spray.visible = wet > .06; sm.uniforms.uW.value = clamp(wet * 1.5, 0, 1); glow.visible = wet > .1 || rn > .05; glow.material.uniforms.uK.value = glow.visible ? ((T.value * 4) % 1 < .5 ? 1 : .18) : 0;
      let j = 0;
      for (let c = 0; c < nc; c++) {
        const car = cars[c], r = car.model.root, p = car.phys, vis = r.visible, h = p.renderHeading ?? p.heading, dc = r.position.distanceTo(cam.position); A[c].set(r.position.x, vis ? r.position.y : -999, r.position.z, vis ? Math.abs(p.v) : 0); D[c].set(Math.sin(h), Math.cos(h), p.yawRate || 0, car.isPlayer ? 1 : 0);
        const show = vis && dc < 160; q4.copy(r.quaternion); m4.compose(p3.copy(r.position).addScaledVector(UP, .045), q4, s3.set(2.35, 1, 5.9)); im.setMatrixAt(j, m4); aK.array[j++] = show ? (night ? .7 : baja ? .75 : .62) : 0;
        if (perCar > 1) {
          // los tres focos más próximos, sin crear una lista por auto y cuadro
          cD.fill(1e9); if (show) for (let i = 0; i < lamps.length; i++) { const dx = r.position.x - lamps[i].x, dz = r.position.z - lamps[i].z, d = dx * dx + dz * dz; if (d >= 3600 || d >= cD[2]) continue; let q = 2; while (q && d < cD[q - 1]) { cD[q] = cD[q - 1]; cI[q] = cI[q - 1]; q--; } cD[q] = d; cI[q] = i; }
          for (let q = 0; q < 3; q++) { if (cD[q] > 3600) { aK.array[j] = 0; im.setMatrixAt(j++, m4); continue; } const l = lamps[cI[q]], d = Math.sqrt(cD[q]), H = l.big ? 24 : 10.8, len = clamp(1.0 * d / H, 0, 2.6), ux = (r.position.x - l.x) / (d || 1), uz = (r.position.z - l.z) / (d || 1), al = Math.abs(ux * D[c].x + uz * D[c].y), W2 = 2 + 3.4 * (1 - al), L2 = 5.4 - 3.2 * (1 - al) + len; q5.setFromAxisAngle(UP, Math.atan2(ux, uz)); m4.compose(p3.set(r.position.x + ux * len * .55, r.position.y + .04 + q * .004, r.position.z + uz * len * .55), q5, s3.set(W2, 1, L2)); im.setMatrixAt(j, m4); aK.array[j++] = .34 * Math.max(0, 1 - d / 60); }
        }
      }
      if (me && pl.length) focos(me.model.root.position);
      im.instanceMatrix.needsUpdate = true; aK.needsUpdate = true;
      if (cone) cone.material.uniforms.uK.value = (night ? .022 : .008) + .075 * rn; if (halo) { halo.material.uniforms.uK.value = (night ? .55 : .25) + .5 * rn; halo.material.uniforms.uH.value = alto / 1.1; }
      reflOn = wet > .1 && !!res; if (!reflOn) WU.uReflOn.value = 0;
      // gotas: crecen con la lluvia y con el agua que levantan los coches de delante
      let ahead = 0; if (wet > .1) for (let c = 0; c < nc; c++) if (!cars[c].isPlayer && A[c].y > -900) { const dx = A[c].x - cam.position.x, dz = A[c].z - cam.position.z, d = Math.hypot(dx, dz); if (d < 45) { cam.getWorldDirection(v1); if ((dx * v1.x + dz * v1.z) / d > .85) ahead = Math.max(ahead, (1 - d / 45) * wet); } }
      const want = clamp(rn * .9 + ahead * .6, 0, 1); if (opt.techo) lens = 0; else lens += (want - lens) * Math.min(1, dt * (want > lens ? 1.2 : .35)); setU('lens', lens < .02 ? 0 : lens); setU('visor', opt.cockpit ? 1 : 0); setU('mojado', clamp(wet * 1.4, 0, 1)); setU('lensT', T.value); setU('lensV', clamp(camV.length() / 80, 0, 1));
    },
    probe,
    dispose() {
      removeEventListener('resize', medir); probe?.dispose();
      delete scene.userData.prePass; WU.uReflOn.value = WU.uWet.value = WU.uDry.value = WU.uRain.value = 0; WU.tRefl.value = null; setU('lens', 0); if (rt) rt.dispose(); rt = null;
      group.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); im.dispose(); scene.remove(group);
    }
  };
}
