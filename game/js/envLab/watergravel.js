// [envLab] Agua y grava.
// Agua (circuitos con láminas de agua reales del juego: Albert Park, Marina Bay, Montreal, Montecarlo, Zandvoort,
// Yas Marina): mismo plano y nivel que el original, material nuevo:
//   · color por profundidad y espuma en la orilla a partir de la distancia firmada REAL a la orilla (waterD de
//     trackBuilder horneada en una textura 512² sobre la zona visible);
//   · dos capas de normales cruzadas que se aplanan con la distancia (sin ruido lejano) y límite de luminancia
//     especular (sin "luciérnagas" del sol o de los focos); reflejos solo del mapa de entorno existente
//     (sin reflexión planar: no se vuelve a dibujar la escena).
// Grava (circuitos con trampas de grava reales: Monza, Spa, Suzuka, Interlagos, Zandvoort): se reconstruyen las
// MISMAS zonas de grava (surfL/surfR del juego, mismos límites laterales) con relieve: labio junto a la
// escapatoria, cubeta, talud contra el muro y fundido en los extremos; material con celdas de piedra,
// rastrillado paralelo a la pista y roderas de salidas de pista, solo cerca de la cámara.
import * as THREE from 'three';
import { addPatch, worldPosPatch, rand, sstep, LabGeo, CAM_DECL, labU } from './common.js';

export async function create(ctx) {
  const { track, lab, root, def } = ctx;
  const group = new THREE.Group(); group.name = 'envLab_water'; group.visible = false; root.add(group);
  const notes = [];
  const parts = [];

  // ================================================================ AGUA
  const water = track.group.getObjectByName('pista_agua');
  let wat = null;
  if (water && lab.aguas.length) {
    const origMat = water.material;
    const night = lab.night;
    // textura de distancia a la orilla sobre la caja de la pista ± 900 m (fuera: aguas profundas)
    const bx = track.box, pad = 900;
    const x0 = bx.min.x - pad, x1 = bx.max.x + pad, z0 = bx.min.z - pad, z1 = bx.max.z + pad;
    const S = 512, data = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = x0 + (i + .5) / S * (x1 - x0), z = z0 + (j + .5) / S * (z1 - z0);
      const d = lab.waterD(x, z); // < 0 dentro del agua
      const v = Math.max(0, Math.min(1, -d / 60)); // 0 orilla → 1 a 60 m
      const o = (j * S + i) * 4; data[o] = v * 255; data[o + 1] = d > 0 ? 255 : 0; data[o + 2] = 0; data[o + 3] = 255;
    }
    const shore = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    shore.magFilter = THREE.LinearFilter; shore.minFilter = THREE.LinearFilter; shore.needsUpdate = true;
    const U = {
      uLabShore: { value: shore }, uLabShoreRect: { value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) },
      uLabTime: { value: 0 }, uLabMaxL: { value: night ? .22 : 1.6 },
      uLabDeep: { value: new THREE.Color(night ? '#06121a' : '#14272a') }, uLabShallow: { value: new THREE.Color(night ? '#12262a' : '#3b5248') },
      uLabFoam: { value: new THREE.Color(night ? '#5a646a' : '#dfe6e2') }, uLabCam: labU.uLabCam
    };
    const wm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: night ? .17 : .14, metalness: .02, normalMap: origMat.normalMap, normalScale: new THREE.Vector2(.3, .3), envMap: origMat.envMap, envMapIntensity: night ? .7 : .85 });
    worldPosPatch(wm);
    addPatch(wm, 'water', (sh) => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLabShore; uniform vec4 uLabShoreRect; uniform float uLabTime, uLabMaxL; uniform vec3 uLabDeep, uLabShallow, uLabFoam;${CAM_DECL}
        float labN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5), c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }`)
        .replace('#include <map_fragment>', `
          vec2 suv = (vLabWP.xz - uLabShoreRect.xy) * uLabShoreRect.zw;
          vec4 sh0 = (suv.x > 0. && suv.x < 1. && suv.y > 0. && suv.y < 1.) ? texture2D(uLabShore, suv) : vec4(1., 0., 0., 1.);
          float depth = sh0.r;
          float labDist = length(vLabWP - uLabCam);
          vec3 wcol = mix(uLabShallow, uLabDeep, smoothstep(0., .7, depth));
          // espuma: banda junto a la orilla, rota por ruido y que avanza/retrocede
          float fn = labN(vLabWP.xz * .35 + uLabTime * .15) * .6 + labN(vLabWP.xz * 1.3 - uLabTime * .2) * .4;
          float foam = (1. - smoothstep(.0, .035 + fn * .03, depth)) * smoothstep(.35, .65, fn + .25 * sin(uLabTime * .8 + depth * 40.));
          foam *= (1. - smoothstep(150., 400., labDist)) * ${night ? '.3' : '1.'};
          diffuseColor.rgb = mix(wcol, uLabFoam, foam * .85);
          float labFoam = foam;`)
        .replace('#include <normal_fragment_maps>', `
          {
            vec2 uvA = vNormalMapUv, uvB = vLabWP.xz * .045 + vec2(-uLabTime * .011, uLabTime * .007);
            vec3 nA = texture2D(normalMap, uvA).xyz * 2. - 1., nB = texture2D(normalMap, uvB).xyz * 2. - 1.;
            vec3 mapN = normalize(vec3(nA.xy + nB.xy, nA.z * nB.z));
            // aplanado con la distancia: sin centelleo de alta frecuencia en la lejanía
            mapN.xy *= normalScale * mix(1., .25, smoothstep(40., 420., labDist)) * (1. - labFoam);
            normal = normalize(tbn * mapN);
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .8, labFoam);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { float l = dot(reflectedLight.directSpecular, vec3(.2126, .7152, .0722)); if (l > uLabMaxL) reflectedLight.directSpecular *= uLabMaxL / l; }`);
    });
    // la ruta de normalMap con tbn requiere tangentes por derivadas (por defecto en three sin atributo tangent)
    wat = {
      on() { water.material = wm; },
      off() { water.material = origMat; },
      update(t) { U.uLabTime.value = t; },
      dispose() { if (water.material === wm) water.material = origMat; wm.dispose(); shore.dispose(); }
    };
    parts.push(wat);
    notes.push(`agua (${lab.aguas.length} lámina${lab.aguas.length > 1 ? 's' : ''})`);
  }

  // ================================================================ GRAVA
  const gravelOrig = track.group.getObjectByName('pista_gravel');
  let grav = null, gravTris = 0;
  if (gravelOrig && track.surfL && track.surfR) {
    const { N, pts, side, half, wallL, wallR, ds } = track;
    const apron = track.apron ?? 3.2;
    const G = new LabGeo();
    const r = rand(def.id.length * 31);
    const NC = 10;
    for (const s of [-1, 1]) {
      const surf = s > 0 ? track.surfR : track.surfL, W = s > 0 ? wallR : wallL;
      // tramos contiguos de grava (con vuelta por el final del circuito)
      const runs = []; let st = -1;
      for (let j = 0; j <= N; j++) { const on = j < N && surf[j] === 1; if (on && st < 0) st = j; if (!on && st >= 0) { runs.push([st, j - 1]); st = -1; } }
      if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === N - 1) { const l = runs.pop(); runs[0][0] = l[0] - N; }
      for (const [i0, i1] of runs) {
        const len = i1 - i0 + 1;
        // roderas: 0-2 salidas de pista por zona (posición lateral y longitudinal aleatorias)
        const ruts = []; for (let k = 0; k < (len > 30 ? 2 : len > 12 ? 1 : 0); k++) ruts.push({ j: i0 + Math.floor(r() * len * .6), lat: .2 + r() * .5, ang: (r() - .5) * .25 });
        let prev = null;
        for (let j = i0; j <= i1 + 1; j++) {
          const i = ((j % N) + N) % N;
          const mid = Math.min(W[i] - .3, half + apron), outer = W[i];
          if (outer - mid < .4) { prev = null; continue; }
          const endF = sstep(0, 6, j - i0) * sstep(0, 6, i1 + 1 - j); // fundido a los extremos
          const row = [];
          for (let c = 0; c <= NC; c++) {
            const u = c / NC, lat = mid + (outer - mid) * u;
            // perfil: labio (+3 cm) → cubeta (−9 cm) → talud contra el muro (+16 cm)
            let dy = .03 * (1 - sstep(0, .12, u)) - .09 * Math.sin(Math.min(1, u / .85) * Math.PI) * (u < .85 ? 1 : 0) + .16 * sstep(.82, 1, u);
            dy = .01 + dy * endF;
            const x = pts[i].x + side[i].x * s * lat, y = pts[i].y + dy, z = pts[i].z + side[i].z * s * lat;
            // atributo libre en color.g: intensidad de rodera; color.b: posición transversal
            let rut = 0;
            for (const R of ruts) { const dj = j - R.j; if (dj < 0 || dj > 40) continue; const lc = R.lat + dj * R.ang * .02; for (const off of [-.11, .11]) rut = Math.max(rut, Math.exp(-(((u - lc - off) * (outer - mid)) ** 2) / .05) * (1 - dj / 40)); }
            row.push(G.v(x, y, z, 0, 1, 0, lat, j * ds, 1, rut, u));
          }
          if (prev) for (let c = 0; c < NC; c++) { if (s < 0) G.quad(prev[c], row[c], row[c + 1], prev[c + 1]); else G.quad(prev[c], prev[c + 1], row[c + 1], row[c]); }
          prev = row;
        }
      }
    }
    if (G.count) {
      const g = G.build(); g.computeVertexNormals();
      gravTris = g.index.count / 3;
      const gm = new THREE.MeshLambertMaterial({ map: lab.M.gravel.map, color: new THREE.Color(.78, .75, .7) });
      worldPosPatch(gm);
      const UG = { uLabCam: labU.uLabCam };
      addPatch(gm, 'gravel', (sh) => {
        Object.assign(sh.uniforms, UG);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color; varying vec3 vLabG;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLabG = color;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLabG;${CAM_DECL}
          vec2 labH2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
          // celdas de Voronoi: distancia al borde (F2-F1) y valor aleatorio por piedra
          vec3 labVor(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8.; float id = 0.;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = labH2(i + g); vec2 rr = g + o - f; float d = dot(rr, rr);
              if (d < d1) { d2 = d1; d1 = d; id = labH2(i + g + 17.).x; } else if (d < d2) d2 = d; }
            return vec3(sqrt(d2) - sqrt(d1), id, d1); }`)
          .replace('#include <map_fragment>', `
            vec2 gp = vLabWP.xz;
            vec4 gt = texture2D(map, gp * .25) * .6 + texture2D(map, mat2(.8,-.6,.6,.8) * gp * .09 + .3) * .4;
            vec3 gcol = gt.rgb;
            float gd = length(vLabWP - uLabCam);
            float near = 1. - smoothstep(25., 90., gd);
            if (near > 0.) {
              vec3 v = labVor(gp * 9.);
              float stone = mix(.78, 1.18, v.y) * (.72 + .28 * smoothstep(0., .18, v.x));
              gcol *= mix(1., stone, near * .9);
            }
            // rastrillado paralelo a la pista (uv.x = distancia lateral en m)
            float rake = .5 + .5 * sin(vMapUv.x * 18.85);
            gcol *= 1. - .08 * rake * (1. - smoothstep(30., 120., gd)) * (1. - vLabG.y);
            // roderas: grava removida, más oscura y basta
            gcol *= 1. - .35 * vLabG.y;
            // talud y labio algo más limpios; centro de la cubeta más sucio
            gcol *= .93 + .1 * smoothstep(.75, 1., vLabG.z) + .05 * (1. - smoothstep(0., .1, vLabG.z));
            diffuseColor.rgb *= gcol;`);
      });
      const gmesh = new THREE.Mesh(g, gm);
      gmesh.name = 'labGravel'; gmesh.receiveShadow = true; gmesh.matrixAutoUpdate = false;
      group.add(gmesh);
      grav = {
        on() { gravelOrig.visible = false; },
        off() { gravelOrig.visible = true; },
        dispose() { gravelOrig.visible = true; g.dispose(); gm.dispose(); }
      };
      parts.push(grav);
      notes.push(`grava (${Math.round(gravTris / 1000)}k tri)`);
    }
  }


  return {
    note: notes.join(' · ') || 'sin agua ni trampas de grava en este circuito',
    enable() { group.visible = true; for (const p of parts) p.on(); },
    disable() { group.visible = false; for (const p of parts) p.off(); },
    update(cam, t) { wat?.update(t); },
    dispose() { for (const p of parts) p.dispose(); group.removeFromParent(); },
    info: () => {
      // puntos de interés para las capturas: índice de pista más cercano al agua y primer tramo de grava
      let wi = -1, wd = 1e9, gi = -1, gs = 1;
      if (wat) for (let i = 0; i < track.N; i += 2) { const d = lab.waterD(track.pts[i].x, track.pts[i].z); if (d < wd) { wd = d; wi = i; } }
      if (grav) { let best = 0; [track.surfL, track.surfR].forEach((sf, side) => { let run = 0; for (let i = 0; i < track.N; i++) { run = sf[i] === 1 ? run + 1 : 0; if (run > best) { best = run; gi = i - Math.floor(run / 2); gs = side ? 1 : -1; } } }); }
      return { water: !!wat, waterIdx: wi, waterGap: +wd.toFixed(1), gravelIdx: gi, gravelSide: gs, gravelTris: gravTris };
    }
  };
}
