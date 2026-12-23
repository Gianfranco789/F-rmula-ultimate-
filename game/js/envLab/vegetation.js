// [envLab] Vegetación 3D con LOD.
// Original: árboles de tarjetas cruzadas (3 planos) instanciados sobre un atlas, en dos mallas (cerca/lejos).
// Experimental: los MISMOS árboles (posición, giro, altura y color por instancia leídos de las mallas originales)
// se sustituyen cerca de la cámara por árboles 3D procedurales:
//   LOD0 (detalle completo) < R1  ·  LOD1 (racimos fusionados) < R2  ·  tarjetas originales > R2
// con fundido por tramado entre niveles (sin popping) evaluado por instancia, no por fragmento.
// Coste: instanciado por (celda espacial × especie × parte); las celdas fuera de rango se ocultan (culling por
// distancia) y three descarta por frustum cada celda; solo el LOD0 cercano proyecta sombra (caja de sombras de
// 36 m alrededor del jugador). Sin transparencia (alphaTest / alpha-to-coverage como las tarjetas originales).
import * as THREE from 'three';
import { labU, addPatch, IGN, CAM_DECL } from './common.js';
import { SPECIES, speciesModel, barkTex, leafTex } from './trees3d.js';

// celda del atlas original → especie 3D
const CELL_SP = { 0: 'oak', 1: 'hornbeam', 2: 'eucalyptus', 3: 'plane', 4: 'spruce', 5: 'fir', 6: 'palm', 7: 'poplar' };
const RANGES = { baja: [22, 60], media: [30, 90], alta: [40, 120], ultra: [60, 170] };
// Presupuesto de triángulos por nivel (todas las especies, corteza+hojas). Si el bosque es denso, los radios
// efectivos se recortan y las tarjetas originales toman el relevo antes: el coste queda acotado.
const BUDGET = { baja: [40e3, 120e3], media: [80e3, 200e3], alta: [150e3, 350e3], ultra: [300e3, 600e3] };

export async function create(ctx) {
  const { track, env, quality, lab, root } = ctx;
  const cards = [];
  track.group.traverse(o => { if (o.isInstancedMesh && o.name === 'pista_arboles') cards.push(o); });
  if (!cards.length) return { note: 'sin árboles en este circuito', enable() { }, disable() { }, dispose() { }, info: () => ({}) };
  const [R1, R2] = RANGES[quality] || RANGES.alta;
  const W1 = R1 * .25, W2 = R2 * .14;
  const [B0, B1] = BUDGET[quality] || BUDGET.alta;
  let r1e = R1, r2e = R2;
  const U = { uLabR: { value: new THREE.Vector4(-1, -1, 1, 1) }, uLabCam: labU.uLabCam };
  const tint = lab.night ? .55 : lab.dusk ? .85 : 1;

  // ---- fundido por instancia (distancia del origen de la instancia a la cámara de juego)
  const FADE_PARS = `uniform vec4 uLabR; varying float vLabTD;\n${IGN}` + CAM_DECL;
  const fadeVS = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLabTD;' + CAM_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvLabTD = distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xyz, uLabCam);\n#else\nvLabTD = 0.;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FADE_PARS);
  };
  // tier: 0 = LOD0, 1 = LOD1, 2 = tarjetas originales
  const fadeCode = (tier) => {
    const s = 'smoothstep(uLabR.x - uLabR.z, uLabR.x, vLabTD)', t = 'smoothstep(uLabR.y - uLabR.w, uLabR.y, vLabTD)';
    const keep = tier === 0 ? `n >= ${s}` : tier === 1 ? `n < ${s} && n >= ${t}` : `n < ${t}`;
    return `{ float n = labIGN(gl_FragCoord.xy); if (!(${keep})) discard; }`;
  };
  const fadePatch = (m, tier) => addPatch(m, 'treefade' + tier, (sh) => {
    Object.assign(sh.uniforms, U);
    fadeVS(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + fadeCode(tier));
  });

  // ---- materiales 3D (Lambert, como la escenografía del juego) con transluminiscencia de hoja
  const sunDir = env.sunDir.clone();
  const sunTr = { uLabSunDir: { value: sunDir }, uLabSunCol: { value: env.sun.color.clone().multiplyScalar(env.sun.intensity) } };
  const leafMat = (sp, tier) => {
    const m = new THREE.MeshLambertMaterial({ map: leafTex(sp.leaf, sp.leafCol), color: new THREE.Color(tint * .6, tint * .62, tint * .55), alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: quality === 'alta' || quality === 'ultra' });
    addPatch(m, 'leaf', (sh) => {
      Object.assign(sh.uniforms, sunTr);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLabSunDir, uLabSunCol;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { vec3 vdir = normalize(-vViewPosition); vec3 sv = normalize((viewMatrix * vec4(uLabSunDir, 0.)).xyz);
            float tr = pow(max(dot(-vdir, sv), 0.), 4.) * .8 + .1 * max(dot(-normal, sv), 0.);
            reflectedLight.directDiffuse += material.diffuseColor * uLabSunCol * tr * .22 * vec3(1.05, 1.1, .7); }`);
    });
    fadePatch(m, tier);
    return m;
  };
  const barkMat = (sp, tier) => {
    const t = barkTex(sp.bark, sp.barkCol);
    const m = new THREE.MeshLambertMaterial({ map: t.map, normalMap: t.normalMap, color: new THREE.Color(tint, tint, tint), vertexColors: true });
    fadePatch(m, tier);
    return m;
  };
  const depthMat = (leafMap, tier) => {
    const m = new THREE.MeshDepthMaterial({ map: leafMap, alphaTest: .5, depthPacking: THREE.RGBADepthPacking });
    fadePatch(m, tier);
    return m;
  };

  // ---- mallas instanciadas por celda × especie × nivel × parte
  const mats = new Map();
  const matFor = (spk, tier, part) => {
    const key = spk + tier + part;
    if (!mats.has(key)) { const sp = SPECIES[spk]; mats.set(key, part === 'bark' ? barkMat(sp, tier) : leafMat(sp, tier)); }
    return mats.get(key);
  };
  const group = new THREE.Group(); group.name = 'envLab_veg'; group.visible = false; root.add(group);
  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
  // Selección POR INSTANCIA (no por celdas): cada nivel es una InstancedMesh dinámica por especie y parte que se
  // rellena solo con los árboles dentro de su radio; se recalcula cuando la cámara se mueve > 3 m.
  let triL0 = {}, triL1 = {};
  let trees = [], meshes = new Map(), nInst = 0, nSkipped = 0, species = [], last = new THREE.Vector3(1e9, 0, 0), live = { lod0: 0, lod1: 0, tris: 0 };
  const clear = () => {
    for (const set of meshes.values()) for (const m of set) { m.customDepthMaterial?.dispose(); m.dispose(); m.removeFromParent(); }
    meshes = new Map(); trees = []; triL0 = {}; triL1 = {}; nInst = nSkipped = 0; last.set(1e9, 0, 0);
  };
  // (re)construcción a partir del estado ACTUAL de las tarjetas (landmarks puede recolocarlas u ocultarlas)
  const build = () => {
    clear();
    const count = {};
    for (const im of cards) {
      const aCell = im.geometry.attributes.aCell;
      for (let k = 0; k < im.count; k++) {
        im.getMatrixAt(k, m4); m4.decompose(pos, q, sc);
        if (sc.y < .01) continue; // oculto por otra categoría (p. ej. huella del peralte)
        // solo los árboles que pueden acercarse a menos de R2 de una cámara que circula por la pista
        const nn = track.nearest(pos.x, pos.z, Math.ceil((R2 + 30) / 25));
        if (nn.i < 0 || nn.d > R2 + 30) { nSkipped++; continue; }
        const u = aCell.getX(k), v = aCell.getY(k);
        const spk = CELL_SP[Math.round(u / .25) + (v > .25 ? 0 : 4)] || 'oak';
        if (im.instanceColor) im.getColorAt(k, col); else col.setRGB(1, 1, 1);
        const s = sc.y / SPECIES[spk].h * (spk === 'palm' ? 1.05 : .95);
        sc.setScalar(s); pos.y += .3; m4.compose(pos, q, sc);
        trees.push({ spk, x: pos.x, z: pos.z, m: m4.toArray(new Float32Array(16)), c: [col.r / tint, col.g / tint, col.b / tint] });
        count[spk] = (count[spk] || 0) + 1;
      }
    }
    nInst = trees.length;
    species = Object.keys(count);
    for (const spk of species) {
      const model = speciesModel(spk);
      const set = [];
      for (const tier of [0, 1]) for (const part of ['bark', 'leaves']) {
        const g = (tier === 0 ? model.g0 : model.g1)[part];
        const mesh = new THREE.InstancedMesh(g, matFor(spk, tier, part), count[spk]);
        mesh.count = 0; mesh.frustumCulled = false; // el conjunto ya está acotado por distancia
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, col.setRGB(1, 1, 1)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.receiveShadow = false;
        if (tier === 0) { mesh.castShadow = true; mesh.customDepthMaterial = depthMat(part === 'leaves' ? mesh.material.map : null, 0); }
        mesh.userData.tier = tier; mesh.userData.tris = g.index.count / 3;
        (tier === 0 ? triL0 : triL1)[spk] = ((tier === 0 ? triL0 : triL1)[spk] || 0) + g.index.count / 3;
        mesh.name = `labTree_${spk}_L${tier}_${part}`;
        group.add(mesh); set.push(mesh);
      }
      meshes.set(spk, set);
    }
  };
  build();
  const cand = [];
  const select = (p) => {
    // 1) candidatos dentro de R2, ordenados por distancia
    cand.length = 0;
    const rr = (R2 + 2) ** 2;
    for (const t of trees) {
      const dx = t.x - p.x, dz = t.z - p.z; t.d2 = dx * dx + dz * dz;
      if (t.d2 <= rr) cand.push(t);
    }
    cand.sort((a, b) => a.d2 - b.d2);
    // 2) radios efectivos según presupuesto (LOD0 primero, luego LOD1 sobre lo que queda fuera de LOD0)
    let a0 = 0, e1 = R1;
    for (const t of cand) { const d = Math.sqrt(t.d2); if (d > R1) break; a0 += triL0[t.spk]; if (a0 > B0) { e1 = d; break; } }
    const w1 = Math.min(W1, e1 * .3);
    let a1 = 0, e2 = R2;
    for (const t of cand) { const d = Math.sqrt(t.d2); if (d < e1 - w1) continue; a1 += triL1[t.spk]; if (a1 > B1) { e2 = d; break; } }
    const w2 = Math.min(W2, Math.max(4, (e2 - e1) * .4));
    e2 = Math.max(e2, e1 + w2 + 2);
    r1e = e1; r2e = e2;
    if (U.uLabR.value.x > 0) U.uLabR.value.set(e1, e2, w1, w2);
    // 3) rellenado de instancias
    const r0 = (e1 + 2) ** 2, r1 = (e2 + 2) ** 2, lo = Math.max(0, e1 - w1 - 1) ** 2;
    for (const set of meshes.values()) for (const m of set) m.count = 0;
    live = { lod0: 0, lod1: 0, tris: 0 };
    for (const t of cand) {
      const d2 = t.d2;
      if (d2 > r1) break;
      const set = meshes.get(t.spk);
      // banda de fundido: el árbol está en los dos niveles a la vez (el tramado decide por fragmento)
      const tiers = d2 < lo ? [0] : d2 < r0 ? [0, 1] : [1];
      for (const tier of tiers) for (const m of set) {
        if (m.userData.tier !== tier) continue;
        const k = m.count++;
        m.instanceMatrix.array.set(t.m, k * 16);
        m.instanceColor.array[k * 3] = t.c[0]; m.instanceColor.array[k * 3 + 1] = t.c[1]; m.instanceColor.array[k * 3 + 2] = t.c[2];
        live.tris += m.userData.tris;
      }
      if (d2 < r0) live.lod0++; if (d2 >= lo) live.lod1++;
    }
    for (const set of meshes.values()) for (const m of set) { if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, m.count * 3); m.instanceColor.needsUpdate = true; } m.visible = m.count > 0; }
  };
  const cardMats = [];
  for (const im of cards) { cardMats.push(im.material); if (im.customDepthMaterial) cardMats.push(im.customDepthMaterial); }
  for (const m of cardMats) fadePatch(m, 2);

  return {
    note: `${nInst} árboles 3D (${species.join(', ')}) · R ${R1}/${R2} m`,
    refresh() { build(); },
    enable() { U.uLabR.value.set(r1e, r2e, W1, W2); group.visible = true; last.set(1e9, 0, 0); },
    disable() { U.uLabR.value.set(-1, -1, 1, 1); group.visible = false; },
    update(cam) {
      const p = cam.position;
      if (Math.hypot(p.x - last.x, p.z - last.z) < 3) return;
      last.copy(p); select(p);
    },
    dispose() {
      clear();
      for (const m of mats.values()) m.dispose();
      group.removeFromParent();
    },
    info: () => ({ trees3d: nInst, skippedFar: nSkipped, liveLOD0: live.lod0, liveLOD1: live.lod1, liveTris: live.tris, R1, R2, R1eff: +r1e.toFixed(1), R2eff: +r2e.toFixed(1), budget: [B0, B1] })
  };
}
