// Efectos: partículas (humo, chispas, polvo), marcas de frenada y posprocesado.
// Presupuesto de render (ronda 2): la calidad máxima ('alta') es lo que un iPhone 16 mueve a 60 fps.
//  · baja: render directo a pantalla (tone mapping del propio renderer), sin pases.
//  · media/alta: escena → RT HDR (MSAA 4x sólo en alta; en GPU de teselas es casi gratis) → bloom barato
//    (umbral a 1/2 resolución + desenfoque separable a 1/4) → UN único pase final (desenfoque de velocidad de 4 muestras,
//    bloom, exposición, ACES, gradación, viñeta, golpe/destello y salida sRGB). Sin grano, sin rayos volumétricos, sin reflejos SSR.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import * as T from './textures.js';
import { usaLuz } from './luzHorneada.js';

export class Particles {
  constructor(scene, max, { additive = false, texture, sizeAtten = 380 } = {}) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: texture }, scale: { value: sizeAtten } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/max(.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC;
        void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb*t.rgb, t.a*vC.a); if(gl_FragColor.a<.004) discard; }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }
  emit(p, v, { color = [1, 1, 1], alpha = 1, size = 1, life = 1, grow = 1, drag = 1, grav = 0 } = {}) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([color[0], color[1], color[2], alpha], i * 4);
    this.size[i] = size; this.life[i] = life; this.maxLife[i] = life; this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav; this.alpha0[i] = alpha;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3, d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      this.col[i * 4 + 3] = this.alpha0[i] * f * Math.min(1, (1 - f) * 8 + .2);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}

export class SkidMarks {
  constructor(scene, max = 3000) {
    this.max = max;
    this.pos = new Float32Array(max * 4 * 3);
    this.alpha = new Float32Array(max * 4);
    const idx = [];
    for (let i = 0; i < max; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.geo = g;
    const m = new THREE.ShaderMaterial({
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA=alpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(0.02,0.02,0.02,vA*.55); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.next = 0; this.last = new Map();
  }
  add(id, p, right, strength) {
    const prev = this.last.get(id);
    const w = .17;
    const l = { x: p.x - right.x * w, y: p.y + .095, z: p.z - right.z * w }, r = { x: p.x + right.x * w, y: p.y + .095, z: p.z + right.z * w };
    if (prev && Math.hypot(prev.l.x - l.x, prev.l.z - l.z) < 4) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const b = i * 12;
      this.pos.set([prev.l.x, prev.l.y, prev.l.z, prev.r.x, prev.r.y, prev.r.z, l.x, l.y, l.z, r.x, r.y, r.z], b);
      this.alpha.set([prev.s, prev.s, strength, strength], i * 4);
      this.geo.attributes.position.needsUpdate = true; this.geo.attributes.alpha.needsUpdate = true;
    }
    this.last.set(id, { l, r, s: strength });
  }
  cut(id) { this.last.delete(id); }
}

// ---------- posprocesado ----------
// NaN o infinito → negro de 1 píxel, mirando los bits (isnan y las comparaciones se pueden optimizar y desaparecer en la GPU del iPhone).
// Sin esto, un solo píxel inválido se extendía por el brillo en cuadrados negros.
const SANO = 'vec3 sano(vec3 c){ uvec3 e = floatBitsToUint(c) & 0x7f800000u; return any(equal(e, uvec3(0x7f800000u))) ? vec3(0.) : c; }\n';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const VSK = 'uniform vec2 k; varying vec2 vUv; void main(){ vUv=uv*k; gl_Position=vec4(position.xy,0.,1.); }';
const BrightShader = new THREE.ShaderMaterial({
  uniforms: { k: { value: new THREE.Vector2(1, 1) }, tDiffuse: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: .9 } },
  vertexShader: VSK,
  fragmentShader: SANO + `uniform sampler2D tDiffuse; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
    vec3 cap(vec3 c){ c = sano(c); float l = max(c.r, max(c.g, c.b)); return c * min(1., 6. / max(l, 1e-4)); }
    void main(){
      // 4 muestras bilineales = media de 16 texeles (antialias del umbral)
      // cada muestra se limita en luminancia (anti-"luciérnagas": un reflejo especular de 1 píxel no se
      // convierte en un halo; el bloom queda reservado a fuentes de luz de verdad)
      vec3 c = cap(texture2D(tDiffuse, vUv + texel*vec2(-1.,-1.)).rgb) + cap(texture2D(tDiffuse, vUv + texel*vec2(1.,-1.)).rgb)
             + cap(texture2D(tDiffuse, vUv + texel*vec2(-1.,1.)).rgb) + cap(texture2D(tDiffuse, vUv + texel*vec2(1.,1.)).rgb);
      c *= .25;
      float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * max(l - threshold, 0.) / max(l, 1e-4), 1.);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false
});
const BlurShader = new THREE.ShaderMaterial({
  uniforms: { k: { value: new THREE.Vector2(1, 1) }, tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
  vertexShader: VSK,
  // gaussiana de 9 texeles con 5 lecturas bilineales
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb * .227027;
      c += (texture2D(tDiffuse, vUv + dir*1.3846).rgb + texture2D(tDiffuse, vUv - dir*1.3846).rgb) * .316216;
      c += (texture2D(tDiffuse, vUv + dir*3.2308).rgb + texture2D(tDiffuse, vUv - dir*3.2308).rgb) * .070270;
      gl_FragColor = vec4(c, 1.);
    }`,
  depthTest: false, depthWrite: false, toneMapped: false
});
const FinalShader = {
  uniforms: {
    k: { value: new THREE.Vector2(1, 1) }, lim: { value: new THREE.Vector2(1, 1) }, limB: { value: new THREE.Vector2(1, 1) }, tDiffuse: { value: null }, tBloom: { value: null }, bloomK: { value: .3 }, exposure: { value: 1 },
    time: { value: 0 }, speed: { value: 0 }, boost: { value: 0 }, lines: { value: 0 }, hit: { value: 0 }, flash: { value: 0 },
    vignette: { value: .3 }, tone: { value: 0 }, aa: { value: 0 }, sharp: { value: .5 }, px: { value: new THREE.Vector2(1 / 1920, 1 / 1080) }, saturation: { value: 1.05 }, contrast: { value: 1.05 }, aspect: { value: 1.78 }, center: { value: new THREE.Vector2(.5, .52) },
    mojado: { value: 0 }, lens: { value: 0 }, lensT: { value: 0 }, lensV: { value: 0 }, visor: { value: 0 },
    tintShadow: { value: new THREE.Vector3(1, 1, 1) }, tintHigh: { value: new THREE.Vector3(1, 1, 1) }
  },
  vertexShader: VS,
  fragmentShader: SANO + `
    uniform sampler2D tDiffuse, tBloom; uniform vec2 k, lim, limB;
    vec4 T(vec2 u){ return vec4(sano(texture2D(tDiffuse, min(u * k, lim)).rgb), 1.); } vec4 TB(vec2 u){ return texture2D(tBloom, min(u * k, limB)); }
    uniform float tone, aa, sharp; uniform vec2 px; uniform float bloomK, exposure, time, speed, boost, hit, flash, vignette, saturation, contrast, aspect;
    uniform float lens, lensT, lensV, visor, mojado;
    uniform vec2 center; uniform vec3 tintShadow, tintHigh; varying vec2 vUv;
    vec3 RRTAndODTFit(vec3 v){ vec3 a = v*(v+.0245786)-.000090537; vec3 b = v*(.983729*v+.4329510)+.238081; return a/b; }
    vec3 aces(vec3 c){
      const mat3 I = mat3(vec3(.59719,.07600,.02840), vec3(.35458,.90834,.13383), vec3(.04823,.01566,.83777));
      const mat3 O = mat3(vec3(1.60475,-.10208,-.00327), vec3(-.53108,1.10813,-.07276), vec3(-.07367,-.00605,1.07602));
      c = O * RRTAndODTFit(I * (c * exposure / .6));
      return clamp(c, 0., 1.);
    }
    // Khronos PBR Neutral: respeta el color de la pintura/librea (presentación de producto en el menú)
    vec3 neutralTM(vec3 c){
      c *= exposure;
      float x = min(c.r, min(c.g, c.b));
      float off = x < .08 ? x - 6.25 * x * x : .04;
      c -= off;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < .76) return clamp(c, 0., 1.);
      float d = .24, np = 1. - d * d / (peak + d - .76);
      c *= np / peak;
      float g = 1. - 1. / (.15 * (peak - np) + 1.);
      return clamp(mix(c, vec3(np), g), 0., 1.);
    }
    // FXAA de calidad (búsqueda del borde) para los niveles sin MSAA: sigue cada escalón hasta sus dos puntas y corre la lectura sólo lo que
    // le falta a ese píxel. La variante compacta promediaba a lo largo del borde: emborronaba carteles y público y cortaba la malla de las vallas.
    float lumaC(vec3 c){ return sqrt(dot(c / (1. + c), vec3(.299, .587, .114))); }
    float LU(vec2 u){ return lumaC(T(u).rgb); }
    vec3 fxaa(vec2 uv){
      vec3 m = T(uv).rgb; float lM = lumaC(m), lD = LU(uv + vec2(0., -px.y)), lU = LU(uv + vec2(0., px.y)), lL = LU(uv + vec2(-px.x, 0.)), lR = LU(uv + vec2(px.x, 0.));
      float lMin = min(lM, min(min(lD, lU), min(lL, lR))), lMax = max(lM, max(max(lD, lU), max(lL, lR))), ra = lMax - lMin;
      if (ra < max(.035, lMax * .14)) return m;
      float lDL = LU(uv - px), lUR = LU(uv + px), lUL = LU(uv + vec2(-px.x, px.y)), lDR = LU(uv + vec2(px.x, -px.y)), dU = lD + lU, lr = lL + lR;
      float eH = abs(-2. * lL + lDL + lUL) + abs(-2. * lM + dU) * 2. + abs(-2. * lR + lDR + lUR), eV = abs(-2. * lU + lUL + lUR) + abs(-2. * lM + lr) * 2. + abs(-2. * lD + lDL + lDR);
      bool hz = eH >= eV; float l1 = hz ? lD : lL, l2 = hz ? lU : lR, g1 = l1 - lM, g2 = l2 - lM; bool uno = abs(g1) >= abs(g2); float gs = .25 * max(abs(g1), abs(g2)), st = hz ? px.y : px.x, la;
      if (uno) { st = -st; la = .5 * (l1 + lM); } else la = .5 * (l2 + lM);
      vec2 cu = uv; if (hz) cu.y += st * .5; else cu.x += st * .5; vec2 of = hz ? vec2(px.x, 0.) : vec2(0., px.y), u1 = cu - of, u2 = cu + of; float e1 = LU(u1) - la, e2 = LU(u2) - la; bool r1 = abs(e1) >= gs, r2 = abs(e2) >= gs;
      for (int i = 0; i < 6; i++) { if (r1 && r2) break; float q = i < 2 ? 1.5 : i < 4 ? 2. : 4.; if (!r1) { u1 -= of * q; e1 = LU(u1) - la; r1 = abs(e1) >= gs; } if (!r2) { u2 += of * q; e2 = LU(u2) - la; r2 = abs(e2) >= gs; } }
      float d1 = hz ? uv.x - u1.x : uv.y - u1.y, d2 = hz ? u2.x - uv.x : u2.y - uv.y, pf = .5 - min(d1, d2) / (d1 + d2); bool bien = ((d1 < d2 ? e1 : e2) < 0.) != (lM < la); float fo = bien ? pf : 0.;
      float av = (2. * (dU + lr) + lDL + lUL + lDR + lUR) / 12., sb = smoothstep(0., 1., clamp(abs(av - lM) / ra, 0., 1.)); fo = max(fo, sb * sb * .35);      // .35: apenas toca las líneas de un píxel (malla, cables)
      vec2 fu = uv; if (hz) fu.y += fo * st; else fu.x += fo * st; return T(fu).rgb;
    }
    // Curva de cámara para carrera (Uchimura): pie suave —las sombras conservan detalle— y hombro progresivo en las luces
    vec3 gt(vec3 x){ const float P = 1., a = 1.02, m = .22, l = .36, c = 1.12; float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1), CP = -C2 / P;
      vec3 w0 = 1. - smoothstep(vec3(0.), vec3(m), x), w2 = step(vec3(m + l0), x), w1 = 1. - w0 - w2; vec3 T = m * pow(max(x, 0.) / m, vec3(c)), S = P - (P - S1) * exp(CP * (x - S0)), L = m + a * (x - m); return T * w0 + L * w1 + S * w2; }
    // desaturación suave de las luces: los focos y el sol se van a blanco sin virar de tono
    vec3 film(vec3 c){ c *= exposure * 1.2; float pk = max(c.r, max(c.g, c.b)); c = mix(c, vec3(pk), smoothstep(1.2, 9., pk) * .75); return clamp(gt(c), 0., 1.); }
    vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(vec3(.0031308), c)); }
    // gotas sobre la lente (cámaras exteriores) o la visera (cabina): fijas que se evaporan y regueros que arrastra el aire
    float hL(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec3 dropsAt(vec2 uv, float sc, float t, float amt){ vec2 p = uv * vec2(aspect, 1.) * sc, i = floor(p), f = fract(p) - .5; float h = hL(i), life = fract(h * 13.7 + t * (.06 + .1 * h)); vec2 o = (vec2(hL(i + 1.7), hL(i + 4.3)) - .5) * .56; vec2 q = f - o; float R = mix(.06, .21, hL(i + 9.1)) * smoothstep(0., .08, life) * (1. - smoothstep(.55, 1., life)) * step(h, amt); float r = length(q * vec2(1., .88)); if (R < .01) return vec3(0.); float m = 1. - smoothstep(R * .55, R, r); return vec3(q / R * m, m); }
    vec3 lensFx(vec2 uv){ vec3 a = dropsAt(uv, 11., lensT, lens * .62) * .9; vec3 b = dropsAt(uv + 3.3, 23., lensT * 1.3, lens * .8) * .55;
      vec2 e = uv - .5; float an = visor > .5 ? 0. : 1.; vec2 g = vec2(uv.x * aspect * 9., uv.y * 1.6 + (visor > .5 ? -1. : 1.) * lensT * (.12 + .5 * lensV)); vec2 gi = floor(g); g.y += hL(vec2(gi.x, 3.)) * 5.; gi = floor(g); vec2 gf = fract(g) - .5; float gh = hL(gi + 5.); float wob = sin(uv.y * 26. + gh * 6.) * .07; float x = gf.x - (gh - .5) * .5 - wob; float tr = (1. - smoothstep(.0, .075, abs(x))) * smoothstep(-.5, -.1, gf.y) * (1. - smoothstep(.3, .5, gf.y)) * step(gh, lens * .5); vec3 c = vec3(x * 9. * tr, 0., tr * .7); float edge = mix(1., smoothstep(.05, .5, length(e)), .55); return (a + b + c) * edge; }
#ifdef FOCO
    // desenfoque de fondo (sólo repeticiones, podio y garaje en PC): 20 lecturas; lo que está en foco no se derrama ni recibe
    uniform sampler2D tZ; uniform vec4 foco; uniform vec2 cz;      // foco: distancia, margen nítido, radio máximo (px), fuerza
    float zL(vec2 u){ float z = texture2D(tZ, min(u * k, lim)).r; return cz.x * cz.y / (cz.y - z * (cz.y - cz.x)); }
    float cocD(float z){ return min(foco.z, foco.w * max(0., abs(z - foco.x) - foco.y) / z); }
    vec3 conFoco(vec2 u, out float c0){ float z0 = zL(u); c0 = cocD(z0); vec3 s = T(u).rgb; s /= 1. + s; float w = 1.;
      for (int i = 1; i <= 20; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) / 20.) * foco.z; vec2 q = u + vec2(cos(a), sin(a)) * r * px; float z = zL(q), c = cocD(z); if (z > z0) c = min(c, c0); float g = smoothstep(r - 1.2, r + .6, c); vec3 t = T(q).rgb; s += t / (1. + t) * g; w += g; }
      s /= w; return s / max(1. - s, vec3(.002)); }
#endif
    void main(){
      vec2 d = vUv - center; vec2 sUv = vUv; float lm = 0.; if (lens > .01) { vec3 lf = lensFx(vUv); sUv = clamp(vUv - lf.xy * .045, .002, .998); lm = lf.z; }
      float r = length(d * vec2(aspect, 1.)) / (.5 * aspect);
      vec3 col = lm > .01 ? T( sUv).rgb * (1. - .12 * lm) : aa > .5 ? fxaa(vUv) : T( vUv).rgb;
      float enf = 1.;
#ifdef FOCO
      float cF = 0.; if (lm < .01) { col = conFoco(vUv, cF); enf = 1. - clamp(cF, 0., 1.); }
#endif
      // nitidez de cámara: recupera el detalle fino que se lleva el suavizado de bordes (en espacio comprimido, sin halos)
      if (sharp * enf > 0. && lm < .01) { vec3 q = T( vUv + vec2(px.x, 0.)).rgb, w = T( vUv - vec2(px.x, 0.)).rgb, e = T( vUv + vec2(0., px.y)).rgb, s = T( vUv - vec2(0., px.y)).rgb;
        vec3 c0 = col / (1. + col), av = (q / (1. + q) + w / (1. + w) + e / (1. + e) + s / (1. + s)) * .25; c0 = clamp(c0 + clamp((c0 - av) * sharp * enf, -.05, .05), 0., .985); col = c0 / (1. - c0); }
      if (lens > .01) col = mix(col, TB( vUv).rgb + col * .9, .12 * lens);
      // desenfoque de velocidad: 4 muestras sólo en los bordes (el coche queda nítido)
      float blur = (speed * .006 + boost * .01) * smoothstep(.45, 1., r);
      if (blur > .0008) {
        col = col * .4 + (T( vUv - d*blur).rgb * .25 + T( vUv - d*blur*2.).rgb * .2 + T( vUv - d*blur*3.).rgb * .15);
      }
      col += TB( vUv).rgb * bloomK;
      // gradación (en lineal, antes del tone mapping)
      float l = dot(col, vec3(.2126,.7152,.0722));
      col = mix(vec3(l), col, saturation + .05 * mojado);
      col = .18 * pow(max(col, vec3(0.)) / .18, vec3(contrast + .09 * mojado));      // con lluvia la luz es plana: un poco más de contraste evita el aspecto lavado
      col *= mix(tintShadow, tintHigh, smoothstep(.02, .7, l));
      col = tone > 1.5 ? film(col) : tone > .5 ? neutralTM(col) : aces(col);
      col *= mix(1., (1. - smoothstep(.4, 1.3, r)), vignette);
      col = mix(col, col*vec3(1.25,.72,.68), hit*.5);
      col += flash * vec3(1.,.97,.9);
      gl_FragColor = vec4(toSRGB(clamp(col, 0., 1.)), 1.);
    }`
};

export function createComposer(renderer, scene, camera, quality, { samples, enfoque = false } = {}) {
  // MSAA del objetivo HDR: por defecto 4x en alta/ultra; el perfil móvil lo pide también en media
  const msaa = samples ?? ((quality === 'alta' || quality === 'ultra') ? 4 : 0);
  const direct = quality === 'baja';
  const final = { uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms) };
  let rt = null, rtA = null, rtB = null, rtB2 = null, fsq = null, finalMat = null, bright = null, blur = null;
  let disposed = false, esc = 1, focoMat = null, focoListo = false, focoOn = false, conZ = false;
  const size = new THREE.Vector2();
  const releaseRTs = () => {
    const targets = [rt, rtA, rtB, rtB2];
    const active = renderer.getRenderTarget();
    if (active && targets.includes(active)) renderer.setRenderTarget(null);
    if (finalMat) { finalMat.uniforms.tDiffuse.value = null; finalMat.uniforms.tBloom.value = null; }
    if (bright) bright.uniforms.tDiffuse.value = null;
    if (blur) blur.uniforms.tDiffuse.value = null;
    if (focoMat) focoMat.uniforms.tZ.value = null;
    for (const t of targets) if (t) { t.depthTexture?.dispose(); t.dispose(); }
    rt = rtA = rtB = rtB2 = null;
  };
  const alloc = () => {
    if (disposed) return;
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, size.x), h = Math.max(2, size.y);
    final.uniforms.aspect.value = w / h;
    final.uniforms.px.value.set(1 / w, 1 / h);
    final.uniforms.aa.value = msaa ? 0 : 1;
    if (direct) return;
    if (rt && rt.width === w && rt.height === h) { recorte(); return; }
    releaseRTs();
    rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa });
    if (conZ) { rt.depthTexture = new THREE.DepthTexture(w, h); focoMat.uniforms.tZ.value = rt.depthTexture; }
    const opt = { type: THREE.HalfFloatType, depthBuffer: false };
    rtA = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), opt);
    rtB = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), opt);
    rtB2 = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), opt);
    bright.uniforms.texel.value.set(1 / w, 1 / h);
    finalMat.uniforms.tDiffuse.value = rt.texture;
    finalMat.uniforms.tBloom.value = rtB.texture; recorte();
  };
  // resolución dinámica sin tirones: se dibuja en una parte del mismo búfer; volver a crearlo costaba varios fotogramas en el teléfono
  function recorte() {
    if (!rt) return; const w = rt.width, h = rt.height, W = Math.max(2, Math.round(w * esc)), H = Math.max(2, Math.round(h * esc)), u = final.uniforms;
    const kx = W / w, ky = H / h; u.k.value.set(kx, ky); u.lim.value.set(kx - .5 / w, ky - .5 / h); u.px.value.set(1 / W, 1 / H); bright.uniforms.k.value.set(kx, ky); blur.uniforms.k.value.set(kx, ky);
    u.limB.value.set(kx - .5 / rtB.width, ky - .5 / rtB.height);
    for (const t of [rt, rtA, rtB, rtB2]) { const a = Math.max(1, Math.ceil(t.width * kx)), b = Math.max(1, Math.ceil(t.height * ky)); t.viewport.set(0, 0, a, b); t.scissor.set(0, 0, a, b); t.scissorTest = esc < 1; }
  }
  if (!direct) {
    BrightShader.uniforms.tDiffuse.value = null; BlurShader.uniforms.tDiffuse.value = null;
    bright = BrightShader.clone(); blur = BlurShader.clone();
    finalMat = new THREE.ShaderMaterial({ uniforms: final.uniforms, vertexShader: FinalShader.vertexShader, fragmentShader: FinalShader.fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    fsq = new FullScreenQuad(finalMat);
  }
  alloc();
  const state = { scene, camera };
  function render() {
    if (disposed) return;
    const u = final.uniforms;
    u.exposure.value = renderer.toneMappingExposure;
    usaLuz(state.scene); state.scene.userData.prePass?.(renderer, state.camera);
    if (direct) { renderer.setRenderTarget(null); renderer.render(state.scene, state.camera); return; }
    if (!rt) return;
    renderer.setRenderTarget(rt); renderer.render(state.scene, state.camera);
    // bloom
    if (u.bloomK.value > 0) {
      fsq.material = bright; bright.uniforms.tDiffuse.value = rt.texture;
      renderer.setRenderTarget(rtA); fsq.render(renderer);
      fsq.material = blur;
      blur.uniforms.tDiffuse.value = rtA.texture; blur.uniforms.dir.value.set(2 / rtA.width, 0);
      renderer.setRenderTarget(rtB2); fsq.render(renderer);
      blur.uniforms.tDiffuse.value = rtB2.texture; blur.uniforms.dir.value.set(0, 1 / rtB.height);
      renderer.setRenderTarget(rtB); fsq.render(renderer);
    }
    if (focoOn) focoMat.uniforms.cz.value.set(state.camera.near, state.camera.far);
    fsq.material = focoOn ? focoMat : finalMat;
    renderer.setRenderTarget(null); fsq.render(renderer);
  }
  // Desenfoque de fondo. d: metros al sujeto (0 = apagado) · margen: metros nítidos a cada lado · px: radio máximo a 1080. En carrera no existe: ni
  // textura de profundidad ni programa; los dos se crean al pedirlo y entra cuando la placa terminó de compilarlo (sin tirón).
  function enfoca(d, margen = 2, radio = 6, fuerza = 1) {
    if (!enfoque || disposed || quality !== 'alta' && quality !== 'ultra') return false;
    if (!(d > 0)) { focoOn = false; return false; }
    if (!focoMat) {
      focoMat = new THREE.ShaderMaterial({ uniforms: { ...final.uniforms, tZ: { value: null }, foco: { value: new THREE.Vector4() }, cz: { value: new THREE.Vector2(.1, 1000) } }, defines: { FOCO: 1 }, vertexShader: FinalShader.vertexShader, fragmentShader: FinalShader.fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
      const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), focoMat); m.frustumCulled = false; s.add(m);
      const fin = () => { m.geometry.dispose(); if (!disposed) focoListo = true; }; renderer.compileAsync(s, camera).then(fin, fin);
    }
    if (!focoListo) return false;
    if (!conZ) { conZ = true; releaseRTs(); alloc(); }
    const e = final.uniforms.px.value.y * 1080; focoMat.uniforms.foco.value.set(d, margen, radio / Math.max(.5, e), fuerza * radio / Math.max(.5, e)); return focoOn = true;
  }
  function look(name, venue) {
    const u = final.uniforms, L = { ...(LOOKS[name] || LOOKS.dia), ...(name === 'menu' ? null : GRADE[venue]) };
    u.saturation.value = L.sat; u.contrast.value = L.con; u.vignette.value = L.vig;
    u.tintShadow.value.set(...L.ts); u.tintHigh.value.set(...L.th);
    u.bloomK.value = L.bloom[0];
    u.tone.value = L.tone || 0; u.sharp.value = direct ? 0 : name === 'menu' ? .35 : .2;
    if (bright) bright.uniforms.threshold.value = L.bloom[1];
  }
  return {
    final, look, render, direct, enfoca, get enfocado() { return focoOn; }, samples: direct ? 0 : msaa,
    setScene(sc, cam) { state.scene = sc; state.camera = cam; },
    setHaze() { },
    setSize() { alloc(); },
    setScale(s) { esc = s; recorte(); }, get scale() { return esc; },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseRTs();
      if (fsq) { fsq.dispose(); fsq = null; }
      if (finalMat) { finalMat.dispose(); finalMat = null; }
      if (focoMat) { focoMat.dispose(); focoMat = null; focoOn = false; }
      if (bright) { bright.dispose(); bright = null; }
      if (blur) { blur.dispose(); blur = null; }
    }
  };
}

// "look" sobrio tipo retransmisión: color natural, contraste suave, viñeta leve
const LOOKS = {
  // menú (estudio): tone mapping neutro, contraste medio, viñeta de objetivo y bloom muy contenido (solo LED/luces)
  menu: { sat: 1.0, con: 1.08, vig: .5, ts: [.98, 1.0, 1.03], th: [1.01, 1.0, .99], bloom: [.1, 1.6], tone: 1 },
  dia: { sat: 1.12, con: 1.14, vig: .22, ts: [.97, 1.0, 1.03], th: [1.03, 1.0, .96], bloom: [.17, 1.25], tone: 2 },
  atardecer: { sat: 1.1, con: 1.09, vig: .26, ts: [.94, .98, 1.06], th: [1.05, 1.0, .93], bloom: [.22, 1.15], tone: 2 },
  ocaso: { sat: 1.14, con: 1.07, vig: .3, ts: [.95, .96, 1.07], th: [1.08, .99, .9], bloom: [.3, .95], tone: 2 },
  crepusculo: { sat: 1.1, con: 1.09, vig: .26, ts: [.96, .98, 1.05], th: [1.05, .99, .94], bloom: [.24, 1.0], tone: 2 },
  noche: { sat: 1.13, con: 1.18, vig: .26, ts: [.96, 1.0, 1.05], th: [1.02, 1.0, .98], bloom: [.3, 1.05], tone: 2 }
};
// etalonaje por sede (como la señal de televisión de cada país)
const GRADE = {
  monza: { con: 1.17, sat: 1.14, ts: [.95, .99, 1.04], th: [1.03, 1.0, .95] }, montecarlo: { sat: 1.08, th: [1.03, 1.0, .96] }, silverstone: { sat: .98, ts: [.97, 1.0, 1.05], th: [1.0, 1.0, 1.0] },
  spa: { sat: .99, ts: [.97, 1.01, 1.03], th: [1.03, 1.0, .95] }, suzuka: { sat: 1.03 }, interlagos: { sat: 1.09, th: [1.05, 1.0, .93] },
  marinabay: { sat: 1.09, ts: [.95, .99, 1.07] }, sakhir: { th: [1.05, 1.0, .94], ts: [.98, .99, 1.03] }, albertpark: { sat: 1.07 }, montreal: { sat: 1.03 }, zandvoort: { sat: 1.0, ts: [.98, 1.0, 1.04] }, yasmarina: { sat: 1.09 }, imola: { sat: 1.05, th: [1.04, 1.0, .94] }
};

// partículas limitadas por calidad
export function makeParticleSystems(scene, quality = 'media') {
  const k = quality === 'ultra' ? 1.3 : (quality === 'alta' || quality === 'ultra') ? 1 : quality === 'media' ? .6 : .3;
  return {
    smoke: new Particles(scene, Math.round(500 * k), { texture: T.smokeParticle(), sizeAtten: 420 }),
    sparks: new Particles(scene, Math.round(300 * k), { texture: T.softParticle(), additive: true, sizeAtten: 220 }),
    dust: new Particles(scene, Math.round(400 * k), { texture: T.smokeParticle(), sizeAtten: 420 })
  };
}
