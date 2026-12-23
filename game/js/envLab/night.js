// [envLab] Iluminación nocturna por focos.
// Original: luz direccional "lunar" uniforme + calcomanías aditivas de charco sobre el asfalto (sin luz real
// sobre coches, muros ni gradas; sin oscuridad entre focos). Experimental (adaptado del LampField del showcase):
//  - las torres de focos REALES del circuito (las que ya coloca trackBuilder) pasan a ser focos con cono,
//    atenuación cuadrática con ventana y N·L, evaluados por fragmento en TODOS los materiales iluminados de la
//    escena (pista, muros, gradas, árboles y coches) mediante la ruta RE_Direct de three (Lambert y PBR);
//  - solo se evalúan los K focos más cercanos a la cámara (K por calidad); más allá de ~fade.y metros la luz
//    se funde con las calcomanías originales, que siguen cubriendo la distancia (sin saltos);
//  - la luz lunar y la hemisférica bajan para que haya oscuridad real entre focos.
// Sin luces de three adicionales (no multiplica programas ni pasadas de sombra).
import * as THREE from 'three';
import { labU, addPatch, worldPosPatch, eachMaterial, CAM_DECL } from './common.js';

const K_BY_Q = { baja: 8, media: 12, alta: 16, ultra: 24 };

export async function create(ctx) {
  const { scene, track, env, lab, quality, def } = ctx;
  if (!lab.lamps.length) {
    return { note: 'sin torres de focos en este circuito (hora: ' + def.hora + ')', enable() { }, disable() { }, dispose() { }, info: () => ({ lamps: 0 }) };
  }
  const K = K_BY_Q[quality] || 16;
  const night = lab.night;
  const urb = track.urbano;
  // aim: cada torre apunta al eje de la pista en su índice (el trazado real)
  const lamps = lab.lamps.map(L => {
    const p = track.pts[L.i];
    const aim = new THREE.Vector3(p.x - L.x, p.y - L.y, p.z - L.z).normalize();
    return { pos: new THREE.Vector3(L.x, L.y, L.z), aim, d: 0 };
  });
  const U = {
    uLabLampOn: { value: 0 },
    uLabLampPos: { value: Array.from({ length: K }, () => new THREE.Vector4()) },
    uLabLampDir: { value: Array.from({ length: K }, () => new THREE.Vector3(0, -1, 0)) },
    // color ~4200 K; intensidad calibrada contra la exposición nocturna del juego (env.js: exposure 1.3)
    uLabLampCol: { value: new THREE.Color(1, .9, .76) },
    uLabCone: { value: new THREE.Vector2(Math.cos(THREE.MathUtils.degToRad(urb ? 68 : 62)), Math.cos(THREE.MathUtils.degToRad(urb ? 30 : 26))) },
    uLabRange: { value: urb ? 60 : 95 },
    uLabFade: { value: new THREE.Vector2(170, 240) },
    uLabCam: labU.uLabCam
  };
  const I0 = (night ? (urb ? 520 : 980) : 520);

  const GLSL_PARS = `uniform float uLabLampOn; uniform vec4 uLabLampPos[${K}]; uniform vec3 uLabLampDir[${K}]; uniform vec3 uLabLampCol;
    uniform vec2 uLabCone; uniform float uLabRange; uniform vec2 uLabFade;` + CAM_DECL;
  const GLSL_LIGHT = `
    if (uLabLampOn > 0.) {
      float labNear = uLabLampOn * (1. - smoothstep(uLabFade.x, uLabFade.y, length(vLabWP - uLabCam)));
      if (labNear > 0.) for (int k = 0; k < ${K}; k++) {
        vec4 L = uLabLampPos[k];
        if (L.w <= 0.) continue;
        vec3 lv = L.xyz - vLabWP; float d2 = dot(lv, lv); float d = sqrt(d2); vec3 ldir = lv / d;
        float cone = smoothstep(uLabCone.x, uLabCone.y, dot(-ldir, uLabLampDir[k]));
        float q = d / uLabRange; float win = clamp(1. - q * q * q * q, 0., 1.); win *= win;
        float att = L.w * cone * win / (d2 + 9.);
        if (att < 1e-3) continue;
        IncidentLight labL; labL.color = uLabLampCol * att * labNear; labL.visible = true;
        labL.direction = normalize((viewMatrix * vec4(ldir, 0.)).xyz);
        RE_Direct(labL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    }`;
  const patched = [];
  const patchLit = (m) => {
    if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return;
    worldPosPatch(m);
    addPatch(m, 'lamps' + K, (sh) => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_PARS)
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + GLSL_LIGHT);
    });
    patched.push(m);
  };
  // charcos originales: se desvanecen cerca de la cámara (ahí manda la luz real) y siguen cubriendo la distancia
  const pools = track.group.getObjectByName('pista_charcos');
  if (pools) {
    worldPosPatch(pools.material);
    addPatch(pools.material, 'poolfade', (sh) => {
      sh.uniforms.uLabLampOn = U.uLabLampOn; sh.uniforms.uLabFade = U.uLabFade; sh.uniforms.uLabCam = U.uLabCam;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLabLampOn; uniform vec2 uLabFade;' + CAM_DECL)
        .replace('#include <opaque_fragment>', `gl_FragColor *= 1. - uLabLampOn * (1. - smoothstep(uLabFade.x * .85, uLabFade.y, length(vLabWP - uLabCam)));\n#include <opaque_fragment>`);
    });
  }
  // se parchean al activar (los coches se añaden a la escena después del circuito: se recorre la escena entera)
  const patchAll = () => eachMaterial(scene, (m, o) => { if (!o.isSprite && !patched.includes(m)) patchLit(m); });

  // calibración local de la categoría (no global): baja la luna y la hemisférica para recuperar oscuridad
  const base = { sun: env.sun.intensity, hemi: env.hemi.intensity, shadow: env.sun.shadow.intensity };
  // circuito urbano: la ciudad aporta luz ambiente (contaminación lumínica) → se atenúa menos
  const dim = night ? (urb ? { sun: .55, hemi: .9 } : { sun: .32, hemi: .62 }) : { sun: .85, hemi: .9 };

  const sorted = lamps.slice();
  const cam = new THREE.Vector3();
  return {
    note: `${lamps.length} torres reales · K=${K} por fragmento`,
    enable() {
      patchAll();
      U.uLabLampOn.value = 1;
      env.sun.intensity = base.sun * dim.sun; env.hemi.intensity = base.hemi * dim.hemi;
      env.sun.shadow.intensity = base.shadow * .8;
    },
    disable() {
      U.uLabLampOn.value = 0;
      env.sun.intensity = base.sun; env.hemi.intensity = base.hemi; env.sun.shadow.intensity = base.shadow;
    },
    update(camera) {
      cam.copy(camera.position);
      for (const L of sorted) L.d = L.pos.distanceToSquared(cam);
      sorted.sort((a, b) => a.d - b.d);
      for (let k = 0; k < K; k++) {
        const L = sorted[k];
        if (!L) { U.uLabLampPos.value[k].w = 0; continue; }
        U.uLabLampPos.value[k].set(L.pos.x, L.pos.y, L.pos.z, I0);
        U.uLabLampDir.value[k].copy(L.aim);
      }
    },
    dispose() { U.uLabLampOn.value = 0; },
    info: () => ({ lamps: lamps.length, K, patchedMaterials: patched.length })
  };
}
