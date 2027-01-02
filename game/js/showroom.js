// FORMULA ULTIMATE — Escenas 3D de Menú Principal (circuito al atardecer) y Garaje de Paddock.
// Mantiene reutilización de texturas en vivo (sin fugas GPU) y respeta el contrato Phase 1.
import * as THREE from 'three';
import { buildCar, updateCarUpgrades } from './car.js';
import { createGarageCrew } from './garageCrew.js';
import { createEscenario } from './escenario.js';
import * as TX from './textures.js';
import { liveryHash, effectiveTeamStats } from './garageData.js';
import { loadMenuSet, SHOTS } from './menuSet.js';

const clamp = THREE.MathUtils.clamp;

export const GARAGE_VIEWS = {
  trescuartos: { label: '3/4', az: 0.64, el: 0.19, dist: 7.3, lookY: 0.54, lookZ: 0.15 },
  frontal:     { label: 'Frontal', az: 0.0, el: 0.14, dist: 6.9, lookY: 0.50, lookZ: 0.45 },
  lateral:     { label: 'Lateral', az: Math.PI * 0.5, el: 0.15, dist: 7.7, lookY: 0.52, lookZ: 0.0 },
  trasera:     { label: 'Trasera', az: Math.PI - 0.42, el: 0.22, dist: 7.1, lookY: 0.56, lookZ: -0.25 },
  superior:    { label: 'Superior', az: 0.02, el: 1.28, dist: 8.6, lookY: 0.35, lookZ: 0.0 }
};

function makeConcreteTexture() {
  const [cv, ctx] = TX.makeCanvas(512, 512);
  ctx.fillStyle = '#2c3035';
  ctx.fillRect(0, 0, 512, 512);
  const rnd = TX.rng(42);
  // Variación tonal sutil de hormigón pulido
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = 2 + rnd() * 14;
    const v = 38 + Math.floor(rnd() * 24);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.08)`;
    ctx.fillRect(x, y, r, r);
  }
  // Juntas de dilatación arquitectónicas
  ctx.strokeStyle = 'rgba(14,16,19,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(243,242,238,0.06)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 512; i += 128) {
    ctx.beginPath(); ctx.moveTo(i + 1, 0); ctx.lineTo(i + 1, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i + 1); ctx.lineTo(512, i + 1); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.anisotropy = 4;
  return t;
}

// ---------------- estudio de presentación (menú principal) ----------------
// Fondo ciclorama grafito con degradado vertical (oscuro arriba, gris cálido tenue junto al suelo)
function makeCycloramaMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uLow: { value: new THREE.Color('#121419') }, uHigh: { value: new THREE.Color('#040405') }, uKey: { value: new THREE.Color('#2c3038') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 uLow, uHigh, uKey; varying vec3 vP;
      void main(){
        float h = clamp((vP.y + 9.) / 16., 0., 1.);
        vec3 c = mix(uLow, uHigh, pow(h, .55));
        // pool de luz difusa detrás del coche (sin bandas: ruido de tramado)
        float az = atan(vP.x, -vP.z);
        c += uKey * exp(-az * az * 2.2) * exp(-h * 3.5) * .55;
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        c += (n - .5) / 255.;
        gl_FragColor = vec4(c, 1.);
      }`
  });
}

// textura de hormigón pulido para el suelo del estudio: color + rugosidad (manchas de pulido y microárido)
function makeStudioFloorMaps() {
  const S = 1024;
  const [cv, ctx] = TX.makeCanvas(S, S), [rc, rctx] = TX.makeCanvas(S, S);
  ctx.fillStyle = '#2b2e33'; ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(92,92,92)'; rctx.fillRect(0, 0, S, S);
  const rnd = TX.rng(7);
  for (let i = 0; i < 900; i++) { // nubes de pulido (baja frecuencia)
    const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 140, v = rnd();
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v > .5 ? '58,61,66' : '22,24,27'},.10)`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const gr = rctx.createRadialGradient(x, y, 0, x, y, r);
    const k = v > .5 ? 70 : 125;
    gr.addColorStop(0, `rgba(${k},${k},${k},.18)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    rctx.fillStyle = gr; rctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 26000; i++) { // microárido
    const x = rnd() * S, y = rnd() * S, v = 30 + rnd() * 40 | 0;
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},.5)`; ctx.fillRect(x, y, 1, 1);
  }
  // juntas de corte del pavimento (cada 4 m con repeat 10 → 2 por tesela)
  ctx.fillStyle = 'rgba(8,9,11,.65)'; rctx.fillStyle = 'rgb(200,200,200)';
  for (const t of [0, S / 2]) { ctx.fillRect(t, 0, 2, S); ctx.fillRect(0, t, S, 2); rctx.fillRect(t, 0, 2, S); rctx.fillRect(0, t, S, 2); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
  const rough = new THREE.CanvasTexture(rc);
  for (const t of [map, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.anisotropy = TX.getMaxAniso ? TX.getMaxAniso() : 8; }
  return { map, rough };
}

// Reflejo plano en el suelo (calidad Alta/Ultra): se renderiza la escena desde la cámara reflejada en un RT
// con mipmaps y el suelo lo muestrea en proyección, con desenfoque por rugosidad y Fresnel. Sin addons extra.
function patchFloorMaterial(mat, refl, { radius = 30, fadeIn = 9 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tRefl = refl.tex; sh.uniforms.uReflVP = refl.vp; sh.uniforms.uReflK = refl.k;
    sh.uniforms.uFloorR = { value: radius }; sh.uniforms.uFloorIn = { value: fadeIn };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPosR;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPosR = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform mat4 uReflVP; uniform float uReflK, uFloorR, uFloorIn; varying vec3 vWPosR;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fd = length(vWPosR.xz);
        float floorFade = mix(1.0, .1, smoothstep(uFloorIn, uFloorR, fd));
        diffuseColor.rgb *= floorFade;`)
      .replace('#include <opaque_fragment>', `
        if (uReflK > 0.0) {
          vec4 rc = uReflVP * vec4(vWPosR, 1.0);
          vec2 ruv = rc.xy / rc.w * .5 + .5;
          float edge = smoothstep(0., .06, ruv.x) * smoothstep(1., .94, ruv.x) * smoothstep(0., .06, ruv.y) * smoothstep(1., .94, ruv.y);
          float lod = 1.2 + roughnessFactor * 4.0;
          vec2 px = vec2(.0025, .0);
          vec3 rf = (textureLod(tRefl, ruv, lod).rgb * 2. + textureLod(tRefl, ruv + px, lod).rgb + textureLod(tRefl, ruv - px, lod).rgb
                   + textureLod(tRefl, ruv + px.yx * 1.6, lod).rgb + textureLod(tRefl, ruv - px.yx * 1.6, lod).rgb) / 6.;
          vec3 Vd = normalize(cameraPosition - vWPosR);
          float fres = .04 + .96 * pow(1. - clamp(Vd.y, 0., 1.), 5.);
          outgoingLight += rf * uReflK * edge * fres * (1. - roughnessFactor * .7) * (1. - smoothstep(uFloorIn * .6, uFloorR * .6, fd));
        }
        outgoingLight *= floorFade; // el suelo se funde con el ciclorama sin línea de horizonte
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'fu-floor-refl';
}

// Sombra de contacto horneada (estática: el coche del menú no se mueve). Se proyecta la profundidad del coche
// desde el suelo hacia arriba con una cámara ortográfica y se desenfoca dos veces: una capa nítida bajo
// neumáticos/suelo y otra ancha y suave (oclusión ambiental). Coste por fotograma: 2 planos transparentes.
const BLUR_FS = `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
  void main(){ vec4 c = texture2D(tDiffuse, vUv) * .2270270;
    c += (texture2D(tDiffuse, vUv + dir * 1.3846) + texture2D(tDiffuse, vUv - dir * 1.3846)) * .3162162;
    c += (texture2D(tDiffuse, vUv + dir * 3.2308) + texture2D(tDiffuse, vUv - dir * 3.2308)) * .0702703;
    gl_FragColor = c; }`;
function createContactShadow(renderer, { w = 5.6, d = 7.4, res = TX.getLight() ? 256 : 512 } = {}) {
  const rh = Math.round(res * d / w);
  const opt = { type: THREE.HalfFloatType };
  const rtRaw = new THREE.WebGLRenderTarget(res, rh, opt);
  const rtTmp = new THREE.WebGLRenderTarget(res, rh, opt);
  const rtSharp = new THREE.WebGLRenderTarget(res, rh, opt);
  const rtSoft = new THREE.WebGLRenderTarget(res, rh, opt);
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, .025, 1.1);
  cam.rotation.x = Math.PI / 2; // mira hacia arriba desde el suelo
  const depthMat = new THREE.MeshDepthMaterial();
  depthMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'float occ = pow(1.0 - fragCoordZ, 2.2); gl_FragColor = vec4(occ, occ, occ, 1.0);');
  };
  depthMat.side = THREE.DoubleSide;
  const blurMat = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat);
  quad.frustumCulled = false;
  const quadCam = new THREE.Camera();
  const blur = (src, dst, px, n) => {
    let a = src;
    for (let i = 0; i < n; i++) {
      blurMat.uniforms.tDiffuse.value = a.texture; blurMat.uniforms.dir.value.set(px / res, 0);
      renderer.setRenderTarget(rtTmp); renderer.render(quad, quadCam);
      blurMat.uniforms.tDiffuse.value = rtTmp.texture; blurMat.uniforms.dir.value.set(0, px / rh);
      renderer.setRenderTarget(dst); renderer.render(quad, quadCam);
      a = dst;
    }
  };
  // material de proyección: oscurece (multiplica) usando la ocupación horneada
  const mk = (tex, k) => new THREE.MeshBasicMaterial({ color: '#000', alphaMap: tex, transparent: true, opacity: k, depthWrite: false, toneMapped: false });
  const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
  // la cámara mira desde abajo con "arriba" = +z: la v del RT crece hacia +z, la del plano hacia -z
  { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); }
  const sharp = new THREE.Mesh(geo, mk(rtSharp.texture, .92)); sharp.position.y = .004; sharp.renderOrder = 1;
  const soft = new THREE.Mesh(geo, mk(rtSoft.texture, .78)); soft.position.y = .003; soft.renderOrder = 1;
  const group = new THREE.Group(); group.add(soft, sharp);
  function bake(scene, hide = []) {
    const prevT = renderer.getRenderTarget(), prevBg = scene.background, prevOv = scene.overrideMaterial, prevFog = scene.fog;
    const prevAuto = renderer.shadowMap.autoUpdate, prevClr = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
    const vis = hide.map(o => o.visible);
    hide.forEach(o => { o.visible = false; });
    group.visible = false;
    scene.background = null; scene.overrideMaterial = depthMat; scene.fog = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(rtRaw); renderer.clear(); renderer.render(scene, cam);
    blur(rtRaw, rtSharp, 3.4 / w, 2);
    blur(rtRaw, rtSoft, 5.5 * 3.4 / w, 3);
    scene.background = prevBg; scene.overrideMaterial = prevOv; scene.fog = prevFog;
    renderer.shadowMap.autoUpdate = prevAuto;
    renderer.setClearColor(prevClr, prevA);
    hide.forEach((o, i) => { o.visible = vis[i]; });
    group.visible = true;
    renderer.setRenderTarget(prevT);
  }
  return { group, bake };
}

export function createShowroom({ renderer, getQuality, disposeObject, teamColor }) {
  let set = null, crew = null, model = null;       // escenario de Blender (se carga aparte) y coche
  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#07080a');
  const fogStudio = new THREE.FogExp2('#07080a', 0.032);
  const fogGarage = new THREE.Fog('#191c20', 15, 38);
  sc.fog = fogStudio;

  const pm = new THREE.PMREMGenerator(renderer);
  const mkEm = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  const envPlane = (parent, w, h, mat, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
    parent.add(m);
    return m;
  };

  // ---------------- PMREM 1: estudio de fotografía de automoción ----------------
  // Caja oscura con softbox cenital grande (reflejos largos y limpios en la laca), tiras verticales laterales,
  // un contraluz frío, un rebote cálido muy tenue desde el suelo y la línea roja de marca al fondo.
  const studioEnvSc = new THREE.Scene();
  studioEnvSc.background = new THREE.Color('#050506');
  envPlane(studioEnvSc, 60, 60, mkEm('#121316', 1), 0, -0.5, 0, -Math.PI / 2);            // suelo
  envPlane(studioEnvSc, 9, 3.2, mkEm('#fff8ef', 7.0), 0, 7.5, 0.6, Math.PI / 2);          // softbox cenital
  envPlane(studioEnvSc, 9.6, 3.8, mkEm('#9aa0a8', 0.5), 0, 7.45, 0.6, Math.PI / 2);       // difusor
  envPlane(studioEnvSc, 1.3, 6.5, mkEm('#f3f5f8', 3.4), -8.5, 3.6, 2.5, 0, Math.PI / 2);  // tira izquierda
  envPlane(studioEnvSc, 1.3, 6.5, mkEm('#f3f5f8', 2.4), 8.5, 3.6, -1.5, 0, -Math.PI / 2); // tira derecha
  envPlane(studioEnvSc, 6.0, 1.0, mkEm('#f6f3ee', 2.6), 4.2, 2.0, 8.8, 0, Math.PI);       // relleno frontal bajo
  envPlane(studioEnvSc, 12, 4, mkEm('#c6d6f0', 1.6), -3, 4, -10);                          // contraluz frío
  envPlane(studioEnvSc, 30, 0.35, mkEm('#E10A1E', 3.0), 0, 0.55, -11);                     // línea de marca
  envPlane(studioEnvSc, 40, 10, mkEm('#1a1c20', 1), 0, 5, -12);                            // pared fondo
  envPlane(studioEnvSc, 40, 10, mkEm('#16181b', 1), 0, 5, 12, 0, Math.PI);
  const studioRT = pm.fromScene(studioEnvSc, 0.02);
  studioEnvSc.traverse(o => { if (o.geometry) o.geometry.dispose(); });

  // ---------------- PMREM 2: Garaje de paddock profesional ----------------
  const garageEnvSc = new THREE.Scene();
  garageEnvSc.background = new THREE.Color('#121418');
  envPlane(garageEnvSc, 14, 2.2, mkEm('#f3f2ee', 2.6), 0, 8.5, 0, Math.PI / 2);
  envPlane(garageEnvSc, 14, 1.4, mkEm('#f3f2ee', 2.0), -4.5, 8.2, 0, Math.PI / 2);
  envPlane(garageEnvSc, 14, 1.4, mkEm('#f3f2ee', 2.0), 4.5, 8.2, 0, Math.PI / 2);
  envPlane(garageEnvSc, 3, 6, mkEm('#d8d9d5', 1.0), -11, 3.5, 0, 0, Math.PI / 2);
  envPlane(garageEnvSc, 3, 6, mkEm('#d8d9d5', 0.95), 11, 3.5, 0, 0, -Math.PI / 2);
  const garageAccentPanel = envPlane(garageEnvSc, 18, 0.5, mkEm('#E10A1E', 1.3), 0, 1.6, -11);
  envPlane(garageEnvSc, 40, 40, mkEm('#1d2025', 1.0), 0, -0.5, 0, -Math.PI / 2);
  let garageRT = pm.fromScene(garageEnvSc, 0.02);

  sc.environment = studioRT.texture;
  sc.environmentIntensity = 1.0;

  // ---------------- reflejo plano compartido (suelo del estudio y del garaje) ----------------
  const refl = {
    tex: { value: null }, vp: { value: new THREE.Matrix4() }, k: { value: 0 },
    rt: null, scale: 0, cam: new THREE.PerspectiveCamera()
  };

  // ---------------- Grupo 1: Escena Menú Principal (estudio de presentación) ----------------
  const menuGroup = new THREE.Group();
  menuGroup.name = 'menuStudioScene';
  sc.add(menuGroup);

  const cyclo = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 18, 96, 1, true), makeCycloramaMaterial());
  cyclo.position.y = 8.4;
  cyclo.renderOrder = -2;
  menuGroup.add(cyclo);

  const floorMaps = makeStudioFloorMaps();
  const floorMat = new THREE.MeshStandardMaterial({ map: floorMaps.map, roughnessMap: floorMaps.rough, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.35 });
  patchFloorMaterial(floorMat, refl, { radius: 24, fadeIn: 7 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(26, 96), floorMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.016;
  ground.receiveShadow = true;
  menuGroup.add(ground);

  // plataforma de presentación: disco giratorio de aluminio cepillado enrasado con el suelo + aro de LED
  const deckMat = new THREE.MeshStandardMaterial({ color: '#202226', roughness: 0.72, metalness: 0.1, envMapIntensity: 0.22 });
  patchFloorMaterial(deckMat, refl, { radius: 24, fadeIn: 7 });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.95, 0.03, 128), deckMat);
  deck.position.y = -0.015; // cara superior enrasada en y = 0 (el coche apoya en ella)
  deck.receiveShadow = true;
  menuGroup.add(deck);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#E10A1E').multiplyScalar(1.6), toneMapped: true });
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.93, 3.965, 192), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002;
  menuGroup.add(ring);
  const bevel = new THREE.Mesh(new THREE.TorusGeometry(3.95, 0.012, 6, 192), new THREE.MeshStandardMaterial({ color: '#8d939b', roughness: 0.25, metalness: 1 }));
  bevel.rotation.x = Math.PI / 2; bevel.position.y = 0.0;
  menuGroup.add(bevel);

  // fondo arquitectónico: lamas verticales de luz difusa y línea roja de marca a ras de suelo (profundidad sin ruido)
  // paneles de luz difusa verticales (degradado: se apagan hacia arriba y hacia el suelo)
  const [pc, pctx] = TX.makeCanvas(64, 256);
  { const g = pctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.45, 'rgba(255,255,255,.9)'); g.addColorStop(.8, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = g; pctx.fillRect(0, 0, 64, 256);
    const h = pctx.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.3, 'rgba(0,0,0,0)'); h.addColorStop(.7, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
    pctx.globalCompositeOperation = 'destination-out'; pctx.fillStyle = h; pctx.fillRect(0, 0, 64, 256); }
  const panelTex = new THREE.CanvasTexture(pc);
  const bladeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9d2de').multiplyScalar(0.3), map: panelTex, transparent: true, depthWrite: false, fog: false });
  const bladeGeo = new THREE.PlaneGeometry(1.1, 9);
  for (let i = 0; i < 7; i++) {
    const a = -1.05 + i * 0.35;
    const m = new THREE.Mesh(bladeGeo, bladeMat);
    m.position.set(Math.sin(a) * 25.4, 4.6, -Math.cos(a) * 25.4);
    m.lookAt(0, 4.6, 0);
    menuGroup.add(m);
  }
  const brandMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#E10A1E').multiplyScalar(1.5), fog: false });
  const brandLine = new THREE.Mesh(new THREE.CylinderGeometry(25.3, 25.3, 0.05, 160, 1, true, Math.PI - 1.15, 2.3), brandMat);
  brandLine.material.side = THREE.BackSide;
  brandLine.position.y = 0.5;
  menuGroup.add(brandLine);

  // Luces del estudio: foco cenital suave con sombra (pool de luz), contraluz frío y relleno frontal tenue
  const sunLight = new THREE.SpotLight('#fff4e8', 700, 22, 0.44, 1.0, 2);
  sunLight.position.set(1.2, 9.5, 2.0);
  sunLight.target.position.set(0, 0, 0.1);
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.015;
  sunLight.shadow.radius = 5;
  sunLight.shadow.blurSamples = 16;
  sunLight.shadow.camera.near = 4; sunLight.shadow.camera.far = 14;
  menuGroup.add(sunLight, sunLight.target);

  const duskFill = new THREE.HemisphereLight('#aab4c4', '#141210', 0.32);
  menuGroup.add(duskFill);

  const menuRim = new THREE.DirectionalLight('#cddcf5', 1.6);
  menuRim.position.set(-7, 4.2, -9);
  menuGroup.add(menuRim);
  const menuKick = new THREE.DirectionalLight('#fff1e2', 0.55);
  menuKick.position.set(8, 2.2, 7);
  menuGroup.add(menuKick);

  // ---------------- Grupo 2: Garaje 3D (Box de paddock profesional) ----------------
  const garageGroup = new THREE.Group();
  garageGroup.name = 'paddockGarageScene';
  garageGroup.visible = false;
  sc.add(garageGroup);

  const concreteTex = makeConcreteTexture();
  const gFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.36, metalness: 0.08, envMapIntensity: 0.65 })
  );
  patchFloorMaterial(gFloor.material, refl, { radius: 16, fadeIn: 9 });
  gFloor.rotation.x = -Math.PI / 2;
  gFloor.receiveShadow = true;
  garageGroup.add(gFloor);

  // Delimitación de zona de trabajo de box en el piso
  const bayLineMat = new THREE.MeshBasicMaterial({ color: '#E10A1E', transparent: true, opacity: 0.72 });
  const bayBorder = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), bayLineMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.005, z);
    garageGroup.add(m);
  };
  bayBorder(4.4, 0.06, 0, 3.6);
  bayBorder(4.4, 0.06, 0, -3.6);
  bayBorder(0.06, 7.2, -2.2, 0);
  bayBorder(0.06, 7.2, 2.2, 0);

  // Arquitectura de boxes: paredes grafito, columnas acero, techo y pórticos de luz
  const gWallMat = new THREE.MeshStandardMaterial({ color: '#22262b', roughness: 0.76, metalness: 0.14 });
  const gPanelMat = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.58, metalness: 0.25 });
  const gSteelMat = new THREE.MeshStandardMaterial({ color: '#4c525a', roughness: 0.42, metalness: 0.65 });
  const gAccentMat = new THREE.MeshStandardMaterial({ color: '#E10A1E', roughness: 0.42, metalness: 0.18 });

  // Pared trasera y paredes laterales del box
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(17, 5.8, 0.35), gWallMat);
  backWall.position.set(0, 2.9, -6.4);
  backWall.receiveShadow = true;
  garageGroup.add(backWall);

  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.8, 15.5), gWallMat);
    sideWall.position.set(sx * 8.4, 2.9, 1.0);
    sideWall.receiveShadow = true;
    garageGroup.add(sideWall);
    // Franja horizontal de identidad en paredes laterales
    const sBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 13.5), gAccentMat);
    sBar.position.set(sx * 8.18, 2.65, 0.6);
    garageGroup.add(sBar);
    // Columnas estructurales de acero
    for (const cz of [-5.8, -1.2, 3.4, 7.8]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.34, 5.8, 0.34), gSteelMat);
      col.position.set(sx * 8.15, 2.9, cz);
      garageGroup.add(col);
    }
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 16.5), new THREE.MeshStandardMaterial({ color: '#181a1e', roughness: 0.85 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, 5.75, 1.0);
  garageGroup.add(ceiling);

  // Pórticos superiores de iluminación de taller (tiras LED editoriales blanco cálido)
  const lightStripMat = new THREE.MeshBasicMaterial({ color: '#F3F2EE' });
  for (const lx of [-2.4, 0, 2.4]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 7.6), gSteelMat);
    housing.position.set(lx, 5.35, 0);
    garageGroup.add(housing);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 7.3), lightStripMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(lx, 5.27, 0);
    garageGroup.add(strip);
  }

  // Banner de identidad de escudería (CanvasTexture reutilizada en vivo, 0 fugas GPU)
  const [bannerCv, bannerCtx] = TX.makeCanvas(1024, 256);
  const bannerTex = new THREE.CanvasTexture(bannerCv);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.anisotropy = 4;
  const bannerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 2.2),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.55, metalness: 0.08, emissive: '#ffffff', emissiveMap: bannerTex, emissiveIntensity: 0.12 })
  );
  bannerMesh.position.set(0, 3.35, -6.18);
  garageGroup.add(bannerMesh);

  // Pantallas técnicas discretas de telemetría (CanvasTexture reutilizada en vivo)
  const [teleCv, teleCtx] = TX.makeCanvas(512, 320);
  const teleTex = new THREE.CanvasTexture(teleCv);
  teleTex.colorSpace = THREE.SRGBColorSpace;
  const teleMat = new THREE.MeshStandardMaterial({ map: teleTex, roughness: 0.35, metalness: 0.1, emissive: '#ffffff', emissiveMap: teleTex, emissiveIntensity: 0.35 });
  for (const sx of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.48, 0.08), gSteelMat);
    frame.position.set(sx * 5.6, 2.35, -6.15);
    garageGroup.add(frame);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.34), teleMat);
    scr.position.set(sx * 5.6, 2.35, -6.10);
    garageGroup.add(scr);
  }

  // Equipamiento de boxes: muebles técnicos, carro de herramientas y rack de neumáticos
  const cabMat = new THREE.MeshStandardMaterial({ color: '#272b31', roughness: 0.48, metalness: 0.45 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#899096', roughness: 0.32, metalness: 0.72 });
  for (const cx of [-4.2, 4.2]) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.96, 0.78), cabMat);
    cab.position.set(cx, 0.48, -5.65); cab.castShadow = true; cab.receiveShadow = true;
    garageGroup.add(cab);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.05, 0.84), topMat);
    top.position.set(cx, 0.98, -5.65);
    garageGroup.add(top);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.05, 0.03), gAccentMat);
    trim.position.set(cx, 0.82, -5.25);
    garageGroup.add(trim);
  }
  // Racks laterales de neumáticos slick
  const tyreGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.32, 20);
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.82, metalness: 0.04 });
  const rimRingGeo = new THREE.TorusGeometry(0.24, 0.015, 8, 20);
  const rimRingMat = new THREE.MeshBasicMaterial({ color: '#E10A1E' });
  for (const sx of [-1, 1]) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.65, 2.6), gSteelMat);
    rack.position.set(sx * 7.45, 0.825, -2.5);
    rack.material = gPanelMat;
    garageGroup.add(rack);
    for (let k = 0; k < 4; k++) {
      const ty = new THREE.Mesh(tyreGeo, tyreMat);
      ty.rotation.z = Math.PI / 2;
      ty.position.set(sx * 7.25, 0.44 + (k % 2) * 0.76, -3.15 + Math.floor(k / 2) * 1.15);
      ty.castShadow = true;
      garageGroup.add(ty);
      const rg = new THREE.Mesh(rimRingGeo, rimRingMat);
      rg.rotation.y = Math.PI / 2;
      rg.position.set(sx * 7.08, ty.position.y, ty.position.z);
      garageGroup.add(rg);
    }
  }

  // Luces del taller (iluminación superior de box + relleno equilibrado)
  const garageKey = new THREE.SpotLight('#f7f6f2', 260, 28, 0.62, 0.72, 2);
  garageKey.position.set(1.4, 8.2, 2.2);
  garageKey.shadow.bias = -0.0004;
  garageGroup.add(garageKey);

  const garageFillL = new THREE.SpotLight('#eef1f6', 165, 26, 0.68, 0.82, 2);
  garageFillL.position.set(-6.5, 5.2, 4.5);
  garageGroup.add(garageFillL);

  const garageRim = new THREE.SpotLight('#d8e2f0', 145, 26, 0.68, 0.82, 2);
  garageRim.position.set(5.5, 4.4, -5.2);
  garageGroup.add(garageRim);

  garageGroup.add(new THREE.HemisphereLight('#e4e6ea', '#2c3037', 1.15));

  // Sombra de contacto horneada bajo el monoplaza (presente incluso en calidad Baja; resolución según calidad)
  const qNow = getQuality();
  const contactSh = createContactShadow(renderer, { res: qNow === 'ultra' ? 1024 : qNow === 'baja' ? 256 : 512 });

  const holder = new THREE.Group();
  holder.add(contactSh.group);
  sc.add(holder);
  // del escenario sólo se quita el suelo: mangueras, sopladores y carros también apoyan (lo pintado en el piso queda bajo el plano cercano)
  const bakeContact = () => { if (model) contactSh.bake(sc, [menuGroup, garageGroup, ...(set ? [set.floor] : []), ...(crew ? [crew.group] : [])]); };

  let lastGarageAccent = '';
  function paintGarageSignage(team, livery, upgrades) {
    const accent = teamColor(livery?.c2 ? livery : team) || '#E10A1E';
    const num = livery?.num ?? team.num;
    const stats = effectiveTeamStats(team, upgrades);
    // 1) Banner de identidad de escudería
    bannerCtx.fillStyle = '#1b1e23';
    bannerCtx.fillRect(0, 0, 1024, 256);
    bannerCtx.fillStyle = accent;
    bannerCtx.fillRect(0, 0, 22, 256);
    bannerCtx.fillRect(22, 228, 1002, 8);
    bannerCtx.fillStyle = 'rgba(243,242,238,0.06)';
    bannerCtx.font = '800 185px "Barlow Condensed", "Arial Narrow", sans-serif';
    bannerCtx.textAlign = 'right';
    bannerCtx.textBaseline = 'middle';
    bannerCtx.fillText(String(num), 988, 134);
    bannerCtx.textAlign = 'left';
    bannerCtx.fillStyle = '#899096';
    bannerCtx.font = '600 26px "IBM Plex Mono", monospace';
    bannerCtx.fillText(`BOX OFICIAL · #${num} · ${(team.abrev || 'FU').toUpperCase()}`, 56, 66);
    bannerCtx.fillStyle = '#F3F2EE';
    bannerCtx.font = '700 84px "Barlow Condensed", "Arial Narrow", sans-serif';
    bannerCtx.fillText(String(team.nombre || 'FORMULA ULTIMATE').toUpperCase(), 54, 146, 780);
    bannerCtx.fillStyle = '#D8D9D5';
    bannerCtx.font = '500 30px "IBM Plex Sans", sans-serif';
    bannerCtx.fillText(`${team.piloto || 'Piloto Oficial'}  ·  ${team.isCustom ? 'ESCUDERÍA DE CAMPEONATO' : 'PARRILLA OFICIAL'}`, 56, 202, 760);
    bannerTex.needsUpdate = true;

    // 2) Pantalla técnica de telemetría
    teleCtx.fillStyle = '#14171b';
    teleCtx.fillRect(0, 0, 512, 320);
    teleCtx.strokeStyle = 'rgba(216,217,213,0.16)';
    teleCtx.lineWidth = 2;
    teleCtx.strokeRect(10, 10, 492, 300);
    teleCtx.fillStyle = '#E10A1E';
    teleCtx.fillRect(10, 10, 492, 6);
    teleCtx.fillStyle = '#899096';
    teleCtx.font = '600 16px "IBM Plex Mono", monospace';
    teleCtx.fillText('TELEMETRÍA DE BANCO · SPECS', 26, 44);
    teleCtx.fillStyle = '#F3F2EE';
    teleCtx.font = '700 22px "Barlow Condensed", sans-serif';
    teleCtx.fillText(`${(team.nombre || '').toUpperCase()} // #${num}`, 26, 74);

    const bars = [
      ['POTENCIA', stats.potencia, upgrades?.power || 0],
      ['AERO', stats.aero, upgrades?.aero || 0],
      ['MANEJO', stats.manejo, upgrades?.chassis || 0],
      ['FRENOS/OT', stats.brakes, upgrades?.brakes || 0]
    ];
    bars.forEach(([label, val, lvl], idx) => {
      const y = 108 + idx * 34;
      teleCtx.fillStyle = '#899096';
      teleCtx.font = '600 13px "IBM Plex Mono", monospace';
      teleCtx.fillText(label, 26, y);
      teleCtx.fillStyle = '#252930';
      teleCtx.fillRect(142, y - 11, 240, 10);
      teleCtx.fillStyle = lvl > 0 ? '#E10A1E' : '#D8D9D5';
      teleCtx.fillRect(142, y - 11, Math.round(240 * clamp((val - 75) / 25, 0.1, 1)), 10);
      teleCtx.fillStyle = '#F3F2EE';
      teleCtx.fillText(`${val}  NV.${lvl}`, 394, y);
    });
    // Curva discreta de carga aerodinámica
    teleCtx.strokeStyle = 'rgba(232,91,50,0.85)';
    teleCtx.lineWidth = 2;
    teleCtx.beginPath();
    for (let i = 0; i <= 44; i++) {
      const x = 26 + i * 10.4;
      const y = 290 - Math.pow(i / 44, 1.8) * 44 - Math.sin(i * 0.35) * 3;
      i === 0 ? teleCtx.moveTo(x, y) : teleCtx.lineTo(x, y);
    }
    teleCtx.stroke();
    teleTex.needsUpdate = true;

    // Actualizar colores arquitectónicos (solo re-hornea PMREM si realmente cambió el acento)
    gAccentMat.color.set(accent);
    if (accent !== lastGarageAccent && !set) {
      lastGarageAccent = accent;
      garageAccentPanel.material.color.set(accent).multiplyScalar(1.25);
      if (curMode === 'garage') {
        sc.environment = null;
        garageRT.dispose();
        garageRT = pm.fromScene(garageEnvSc, 0.02);
        sc.environment = garageRT.texture;
      }
    }
  }

  function applyShadows() {
    const q = getQuality();
    const base = q === 'ultra' ? 2048 : q === 'alta' ? 1024 : q === 'media' ? 512 : 0;
    // foco del estudio: sombra nítida en el contacto y penumbra amplia (PCF con radio); el doble de resolución
    sunLight.shadow.radius = q === 'ultra' ? 6 : q === 'alta' ? 5 : 3;
    // reflejo plano del suelo: Ultra a 1/2 de resolución, Alta a 1/3; Media/Baja solo IBL
    refl.scale = q === 'ultra' ? .5 : q === 'alta' ? .34 : 0;
    refl.k.value = refl.scale ? .8 : 0;
    if (!refl.scale && refl.rt) { refl.tex.value = null; refl.rt.dispose(); refl.rt = null; }
    for (const [l, size] of [[sunLight, base * 2], [garageKey, base], ...(set ? [[set.key, base * 2]] : [])]) {
      l.castShadow = !!size;
      if (size && l.shadow.mapSize.x !== size) {
        l.shadow.mapSize.set(size, size);
        if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; }
      }
    }
  }
  applyShadows();

  // ---------------- Estado de modelo y cámaras ----------------
  let curTeamId = null;
  let curLivKey = '';
  let curUpgKey = '';
  let curMode = 'menu'; // 'menu' | 'garage'
  let menuContext = 'quick';

  const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 300);
  const camPos = new THREE.Vector3(6.8, 1.8, 6.2);
  const camLook = new THREE.Vector3(0, 0.54, 0.15);
  let t0 = 0, shift = 0.16, fov = 30;
  const _t = new THREE.Vector3(), _l = new THREE.Vector3();

  // Control de órbita 360° + zoom + vistas predefinidas del garaje
  const orbit = {
    view: 'trescuartos',
    az: GARAGE_VIEWS.trescuartos.az,
    el: GARAGE_VIEWS.trescuartos.el,
    dist: GARAGE_VIEWS.trescuartos.dist,
    lookY: GARAGE_VIEWS.trescuartos.lookY,
    lookZ: GARAGE_VIEWS.trescuartos.lookZ,
    tAz: GARAGE_VIEWS.trescuartos.az,
    tEl: GARAGE_VIEWS.trescuartos.el,
    tDist: GARAGE_VIEWS.trescuartos.dist,
    tLookY: GARAGE_VIEWS.trescuartos.lookY,
    tLookZ: GARAGE_VIEWS.trescuartos.lookZ
  };
  const drag = { on: false, x: 0, y: 0, v: 0 };

  // ---------------- escenario de Blender (garaje nocturno) ----------------
  // Mientras se carga —o si no se puede cargar— se mantienen el estudio y el box procedurales de arriba.
  let shot = 'continue', shotFrom = null, shotT = 1, shotDur = 1.15, lastTeam = null, orbitReady = false;
  const ready = loadMenuSet({ renderer, refl }).then(s => {
    if (!s) return false;
    set = s; sc.add(s.root); s.root.visible = true; menuGroup.visible = garageGroup.visible = false; sc.fog = null; sc.background.set('#05070b');
    sc.environment = s.captureEnv(sc, [holder]); applyShadows(); crew = createGarageCrew({ parent: sc, quality: getQuality }); if (model && lastTeam) crew.setTeam(lastTeam[0], model);
    if (lastTeam) syncSet(...lastTeam);
    studioRT.dispose(); garageRT.dispose(); pm.dispose();      // los entornos del estudio provisional ya no se usan
    bakeContact(); snapShot(shot); return true;
  }).catch(e => { console.warn('[menú] escenario 3D no disponible:', e); return false; });
  function syncSet(team, livery) { set.setTeam({ c1: livery?.c1 || team.c1, c2: teamColor(livery?.c2 ? livery : team), c3: livery?.c3 || team.c3 || '#ffffff', num: livery?.num ?? team.num }); }
  const _p0 = new THREE.Vector3(), _l0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _l1 = new THREE.Vector3(), _pm = new THREE.Vector3();
  function snapShot(k) { const s = SHOTS[k] || SHOTS.continue; camPos.set(...s.p); camLook.set(...s.l); fov = s.f; shotT = 1; }
  // vuelo entre zonas: curva que rodea el coche y se eleva a mitad de camino; se puede interrumpir en cualquier momento
  function flyTo(k, dur = 1.15) { if (!SHOTS[k]) k = 'continue'; if (k === shot && shotT >= 1) return; shot = k; shotFrom = { p: camPos.clone(), l: camLook.clone(), f: fov }; shotT = 0; shotDur = dur; orbitReady = false; }

  function setMode(mode) {
    const next = mode === 'garage' ? 'garage' : 'menu';
    if (curMode === next) return;
    curMode = next; orbitReady = false; if (next !== 'garage') crew?.finish();
    if (set) { holder.rotation.y = 0; if (next === 'menu') { shotFrom = { p: camPos.clone(), l: camLook.clone(), f: fov }; shotT = 0; } return; }
    menuGroup.visible = curMode === 'menu';
    garageGroup.visible = curMode === 'garage';
    sc.fog = curMode === 'garage' ? fogGarage : fogStudio;
    sc.background.set(curMode === 'garage' ? '#191c20' : '#07080a');
    sc.environment = curMode === 'garage' ? garageRT.texture : studioRT.texture;
    sc.environmentIntensity = curMode === 'garage' ? 0.92 : 1.0;
    // El auto en el garaje y en el menú permanece estático y bien asentado
    holder.rotation.y = 0;
  }

  function setView(viewKey) {
    const v = GARAGE_VIEWS[viewKey] || GARAGE_VIEWS.trescuartos;
    orbit.view = viewKey;
    // Elegir el camino angular más corto al cambiar de cámara
    const delta = Math.atan2(Math.sin(v.az - orbit.az), Math.cos(v.az - orbit.az));
    orbit.tAz = orbit.az + delta;
    orbit.tEl = v.el;
    orbit.tDist = v.dist;
    orbit.tLookY = v.lookY;
    orbit.tLookZ = v.lookZ;
  }

  function orbitBy(dx, dy) {
    orbit.view = 'custom';
    orbit.tAz -= dx * 0.0075;
    orbit.tEl = clamp(orbit.tEl + dy * 0.0055, 0.08, 1.32);
  }

  function zoomBy(delta) {
    orbit.tDist = clamp(orbit.tDist + delta, 4.4, 11.2);
  }

  function setTeam(team, livery = null, upgrades = null) {
    const livKey = livery ? liveryHash(livery) : 'stock';
    const upgKey = upgrades ? `${upgrades.power || 0}-${upgrades.aero || 0}-${upgrades.chassis || 0}-${upgrades.brakes || 0}` : '0-0-0-0';
    if (curTeamId === team.id && curLivKey === livKey && curUpgKey === upgKey && model) return;
    if (curTeamId === team.id && curLivKey === livKey && model) {
      curUpgKey = upgKey;
      updateCarUpgrades(model, upgrades, teamColor(livery?.c2 ? livery : team), disposeObject); if (curMode === 'garage') crew?.fit();
      paintGarageSignage(team, livery, upgrades);
      bakeContact();
      return;
    }
    lastTeam = [team, livery]; if (set && !escena.on && !enEscena) syncSet(team, livery);
    curTeamId = team.id;
    curLivKey = livKey;
    curUpgKey = upgKey;
    const prev = model; crew?.finish();
    if (model) {
      holder.remove(model.root);
      disposeObject(model.root);
      model = null;
    }
    model = buildCar(team, { isPlayer: true, showroom: true, hero: getQuality() !== 'baja', livery, upgrades });
    model.root.position.y = 0.0;
    model.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // la sombra de contacto horneada sustituye a la mancha difusa genérica del coche
    model.root.traverse(o => { if (o.userData && o.userData.blob) o.visible = false; });
    holder.add(model.root); crew?.setTeam(team, model);
    bakeContact(); if (prev && crew && curMode === 'garage') crew.paint(model, prev, livery?.c1 || team.c1);
    document.documentElement.style.setProperty('--team', teamColor(livery?.c2 ? livery : team));
    paintGarageSignage(team, livery, upgrades);
  }

  let carOn = true; function showCar(v) { if (v === carOn) return; carOn = v; holder.visible = v; if (crew?.root) crew.root.visible = v; }
  // teléfonos: el coche del Garaje solo existe mientras se ve, y en carrera el taller no ocupa memoria de vídeo (se vuelve a subir al regresar)
  function dropCar() { if (!model) return; crew?.finish(); holder.remove(model.root); disposeObject(model.root); model = null; curTeamId = curLivKey = null; }
  function lighten() {
    dropCar(); const seen = new Set(); sc.traverse(o => { if (o.isMesh && !o.geometry.userData?.shared) o.geometry.dispose(); for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t?.isTexture && !t.isRenderTargetTexture && !t.userData.suelto && !seen.has(t)) { seen.add(t); t.dispose(); } } if (o.isLight && o.shadow?.map) { o.shadow.map.dispose(); o.shadow.map = null; } });
  }
  // escenas del Modo historia: actores en el box y cámara propia
  const escena = createEscenario({ parent: sc });
  let enEscena = false;   // desde que se pide: mientras cargan los personajes, el coche del taller no repinta el box
  async function ponerEscena(e) { enEscena = true; if (!await ready) return false; syncSet(e.equipo, null); set.setInfo({ accent: teamColor(e.equipo) }); const ok = await escena.poner(e); return ok; }
  function quitarEscena() { enEscena = false; escena.quitar(); crew?.solo(null); if (lastTeam && set) { syncSet(...lastTeam); set.setInfo({ accent: teamColor(lastTeam[1]?.c2 ? lastTeam[1] : lastTeam[0]) }); } snapShot(shot); }
  function setMenuContext(ctxKey) {
    menuContext = ctxKey || 'quick';
    if (set) flyTo(menuContext); else shot = menuContext;
  }

  let shiftX = 0, shiftY = 0, uiShift = [0, 0];
  function updateSet(dt, narrow) {
    const asp = innerWidth / innerHeight, q = getQuality();
    set.update(dt, curMode === 'garage' ? 'garage' : shot, q); sc.environmentIntensity = (set.envK ?? 1) * 1.1; contactSh.group.visible = true;
    // barrido lento: las luces largas recorren la pintura aunque la cámara esté quieta
    sc.environmentRotation.y = Math.sin(t0 * .23) * .2; sc.environmentRotation.z = Math.sin(t0 * .17 + .8) * .05;
    let tx, ty;
    if (curMode === 'garage') {
      const d = 1 - Math.exp(-dt * 7.5); for (const [a, b] of [['az', 'tAz'], ['el', 'tEl'], ['dist', 'tDist'], ['lookY', 'tLookY'], ['lookZ', 'tLookZ']]) orbit[a] += (orbit[b] - orbit[a]) * d;
      const r = orbit.dist * (narrow ? 1.12 : .94), ce = Math.cos(orbit.el);
      // la cámara de inspección no atraviesa paredes, techo ni mobiliario
      _t.set(clamp(Math.sin(orbit.az) * ce * r, -7.2, 7.2), clamp(Math.sin(orbit.el) * r + .3, .32, 3.75), clamp(Math.cos(orbit.az) * ce * r, -6.9, 8.6)); _l.set(0, orbit.lookY, orbit.lookZ);
      const k = 1 - Math.exp(-dt * (orbitReady ? 9 : 4.2)); camPos.lerp(_t, k); camLook.lerp(_l, k); if (camPos.distanceTo(_t) < .05) orbitReady = true;
      fov += (34 - fov) * k; [tx, ty] = narrow ? [0, 0] : [-.13, .09];
    } else {
      const s = SHOTS[shot] || SHOTS.continue; _p1.set(...s.p); _l1.set(...s.l);
      // respiración de cámara: deriva lenta alrededor del punto de mira
      const dr = .05 * _p1.distanceTo(_l1); _p1.x += Math.sin(t0 * .19) * dr; _p1.y += Math.sin(t0 * .27 + 1) * dr * .3; _p1.z += Math.cos(t0 * .16) * dr;
      const f1 = s.f * (asp < 1.6 ? 1.12 : asp > 2 ? .96 : 1);
      if (shotT < 1 && shotFrom) {
        shotT = Math.min(1, shotT + dt / shotDur); const e = shotT < .5 ? 4 * shotT ** 3 : 1 - Math.pow(-2 * shotT + 2, 3) / 2;
        _p0.copy(shotFrom.p); _pm.addVectors(_p0, _p1).multiplyScalar(.5); const far = Math.min(1, _p0.distanceTo(_p1) / 9), rr = Math.hypot(_pm.x, _pm.z); if (rr < 4.4) { const kk = 4.4 / Math.max(.6, rr); _pm.x *= kk; _pm.z *= kk; } _pm.x = clamp(_pm.x, -7, 7); _pm.z = clamp(_pm.z, -6.5, 8); _pm.y = Math.min(3.3, _pm.y + far * 1.1);
        const a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e; camPos.set(_p0.x * a + _pm.x * b + _p1.x * c, _p0.y * a + _pm.y * b + _p1.y * c, _p0.z * a + _pm.z * b + _p1.z * c);
        _l0.copy(shotFrom.l); camLook.lerpVectors(_l0, _l1, e); fov = shotFrom.f + (f1 - shotFrom.f) * e;
      } else { camPos.copy(_p1); camLook.copy(_l1); fov = f1; }
      [tx, ty] = uiShift;
    }
    const ec = escena.update(dt); if (ec) { camPos.copy(ec.p); camLook.copy(ec.l); fov = ec.f * (asp < 1.6 ? 1.15 : 1); tx = 0; ty = .1; shiftX = 0; crew?.solo(escena.on.taller || []); }
    const k = 1 - Math.exp(-dt * 4); shiftX += (tx - shiftX) * k; shiftY += (ty - shiftY) * k;
    cam.position.copy(camPos); cam.lookAt(camLook); cam.fov = fov; cam.aspect = asp; cam.near = .08; cam.far = 120;
    cam.setViewOffset(innerWidth, innerHeight, -shiftX * innerWidth, shiftY * innerHeight, innerWidth, innerHeight); cam.updateProjectionMatrix();
    crew?.update(dt, innerHeight * renderer.getPixelRatio());
    renderReflection();
  }

  function update(dt) {
    t0 += dt;
    const narrow = innerWidth / innerHeight < 1.25;
    if (set) { updateSet(dt, narrow); return; }
    if (curMode === 'garage') {
      const damp = 1 - Math.exp(-dt * 7.5);
      orbit.az += (orbit.tAz - orbit.az) * damp;
      orbit.el += (orbit.tEl - orbit.el) * damp;
      orbit.dist += (orbit.tDist - orbit.dist) * damp;
      orbit.lookY += (orbit.tLookY - orbit.lookY) * damp;
      orbit.lookZ += (orbit.tLookZ - orbit.lookZ) * damp;

      const r = orbit.dist * (narrow ? 1.18 : 1.0);
      const cosE = Math.cos(orbit.el);
      _t.set(Math.sin(orbit.az) * cosE * r, Math.max(0.42, Math.sin(orbit.el) * r + 0.35), Math.cos(orbit.az) * cosE * r);
      _l.set(0, orbit.lookY, orbit.lookZ);
      camPos.lerp(_t, 1 - Math.exp(-dt * 8.5));
      camLook.lerp(_l, 1 - Math.exp(-dt * 8.5));
      const targetShift = narrow ? 0 : -0.14; // deja espacio al panel derecho del garaje
      shift += (targetShift - shift) * (1 - Math.exp(-dt * 6));
      fov += ((narrow ? 36 : 31) - fov) * (1 - Math.exp(-dt * 6));
    } else {
      // Menú principal 16:9: auto completo protagonista a la derecha en circuito al atardecer
      // Movimiento ambiental muy sutil, con ligera variación por opción activa del menú
      const ctxOffsets = {
        continue: { az: 0.72, h: 1.38, r: 8.6 },
        story:    { az: 0.88, h: 1.28, r: 8.9 },
        champ:    { az: 0.66, h: 1.48, r: 8.7 },
        quick:    { az: 0.76, h: 1.36, r: 8.5 },
        online:   { az: 0.94, h: 1.44, r: 9.0 },
        garage:   { az: 0.56, h: 1.26, r: 8.3 },
        settings: { az: 0.82, h: 1.52, r: 9.1 }
      };
      const cfg = ctxOffsets[menuContext] || ctxOffsets.quick;
      const az = cfg.az + Math.sin(t0 * 0.14) * 0.045;
      // vertical (móvil de pie): el FOV horizontal es muy estrecho → alejar bastante para que el coche entre entero
      const portrait = innerWidth / innerHeight < .8;
      const r = cfg.r * (portrait ? 2.05 : narrow ? 1.24 : 1.07);
      const h = cfg.h + Math.sin(t0 * 0.22) * 0.04;
      _t.set(Math.sin(az) * r, h, Math.cos(az) * r);
      _l.set(0, 0.56, 0.2);
      camPos.lerp(_t, 1 - Math.exp(-dt * 2.8));
      camLook.lerp(_l, 1 - Math.exp(-dt * 3.2));
      const targetShift = narrow ? 0.04 : 0.215; // columna izquierda despejada para navegación (coche a la derecha)
      shift += (targetShift - shift) * (1 - Math.exp(-dt * 4));
      fov += ((narrow ? 34 : 28) - fov) * (1 - Math.exp(-dt * 4));
    }
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    cam.fov = fov;
    cam.aspect = innerWidth / innerHeight;
    cam.setViewOffset(innerWidth, innerHeight, -shift * innerWidth, 0, innerWidth, innerHeight);
    cam.updateProjectionMatrix();
    renderReflection();
  }

  // reflejo plano: cámara reflejada respecto a y = 0, mismo encuadre (incluido el desplazamiento de vista)
  const _ds = new THREE.Vector2();
  function renderReflection() {
    if (!refl.scale || !model) return;
    renderer.getDrawingBufferSize(_ds);
    const w = Math.max(16, Math.round(_ds.x * refl.scale)), h = Math.max(16, Math.round(_ds.y * refl.scale));
    if (!refl.rt || refl.rt.width !== w || refl.rt.height !== h) {
      if (refl.rt) refl.rt.dispose();
      refl.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      refl.tex.value = refl.rt.texture;
    }
    cam.updateMatrixWorld();
    const rc = refl.cam;
    rc.position.set(cam.position.x, -cam.position.y, cam.position.z);
    rc.up.set(0, 1, 0);
    rc.lookAt(camLook.x, -camLook.y, camLook.z);
    rc.projectionMatrix.copy(cam.projectionMatrix);
    rc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    rc.updateMatrixWorld();
    refl.vp.value.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse);
    // solo el coche y los elementos luminosos se reflejan con nitidez; el suelo y la sombra de contacto se ocultan
    const hidden = [ground, deck, gFloor, contactSh.group, ring, bevel, ...(set ? [set.floor] : [])];
    const vis = hidden.map(o => o.visible);
    hidden.forEach(o => { o.visible = false; });
    const prevT = renderer.getRenderTarget(), prevAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(refl.rt);
    renderer.render(sc, rc);
    renderer.setRenderTarget(prevT);
    renderer.shadowMap.autoUpdate = prevAuto;
    hidden.forEach((o, i) => { o.visible = vis[i]; });
  }

  return {
    scene: sc,
    camera: cam,
    drag,
    orbit,
    applyShadows,
    setMode, showCar, dropCar, lighten, ready, flyTo, snapShot,
    get foco() { return camPos.distanceTo(camLook); },
    get set() { return set; }, get shot() { return shot; },
    // desplazamiento del encuadre para dejar sitio a la interfaz (fracción de ancho y alto)
    setShift(x, y = 0, now) { uiShift = [x, y]; if (now) { shiftX = x; shiftY = y; } },
    ponerEscena, quitarEscena, escena, get enEscena() { return enEscena; },
    setTeam,
    setMenuContext,
    setView,
    orbitBy,
    zoomBy,
    update,
    getModel: () => model
  };
}
