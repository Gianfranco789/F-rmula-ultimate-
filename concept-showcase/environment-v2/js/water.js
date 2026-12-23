// Agua con profundidad (color por columna de agua, transparencia en la orilla), doble normal animada,
// espuma de orilla, reflejos IBL + reflexión plana opcional (Reflector r170 del juego, solo lectura).
import * as THREE from 'three';
import { Reflector } from '/game/vendor/addons/objects/Reflector.js';
import { waterNormalTexture } from '/game/js/textures.js';
import { addPatch, worldPosPatch, shared } from './core.js';

let _wn = null;
export function waterNormal() { if (!_wn) { _wn = waterNormalTexture(5); shared(_wn); } return _wn; }

export const waterTime = { value: 0 };
// opts: deep/shallow/foam colores, depthK, foamW, planar (bool), res (tamaño del RT), level
export function waterSurface({ w, d, cx = 0, cz = 0, nx = 160, nz = 160, level = 0, depthAt, deep = '#0c2a33', shallow = '#3d6b63', foam = '#e9efe9',
  depthK = .55, foamW = .9, planar = false, res = 1024, waveScale = 1, rough = .07, clarity = 1, envI = 1, maxL = 6 }) {
  const g = new THREE.PlaneGeometry(w, d, nx, nz); g.rotateX(-Math.PI / 2); g.translate(cx, level, cz);
  const pos = g.attributes.position, dep = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) dep[i] = depthAt(pos.getX(i), pos.getZ(i));
  g.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
  const tn = waterNormal();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rough, metalness: 0, transparent: true, envMapIntensity: envI, depthWrite: true });
  worldPosPatch(mat);
  const U = {
    tWN: { value: tn }, uT: waterTime, uDeep: { value: new THREE.Color(deep) }, uShallow: { value: new THREE.Color(shallow) }, uFoam: { value: new THREE.Color(foam) },
    uDK: { value: depthK }, uFW: { value: foamW }, uWS: { value: waveScale }, uClar: { value: clarity },
    tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uRefl: { value: 0 }, uFoamOn: { value: 1 }, uMaxL: { value: maxL }
  };
  mat.userData.waterU = U;
  addPatch(mat, 'water', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDepth; varying float vDepth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = aDepth;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vDepth; uniform sampler2D tWN, tRefl; uniform float uT, uDK, uFW, uWS, uClar, uRefl, uFoamOn, uMaxL; uniform vec3 uDeep, uShallow, uFoam; uniform mat4 uReflM;
      float w_h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float w_n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(w_h(i), w_h(i+vec2(1,0)), f.x), mix(w_h(i+vec2(0,1)), w_h(i+vec2(1,1)), f.x), f.y); }
      float wFoam; vec3 wNrm;`)
      .replace('#include <map_fragment>', `
      vec2 wp = vLWP.xz;
      float dpt = max(vDepth, 0.);
      float k = 1. - exp(-dpt * uDK);
      vec3 wc = mix(uShallow, uDeep, k);
      // espuma: banda en la orilla que respira con el oleaje + manchas sueltas
      float fn = w_n(wp * 1.6 + vec2(uT * .25, -uT * .18)) * .6 + w_n(wp * 4.1 - uT * .4) * .4;
      float band = 1. - smoothstep(0., uFW * (.65 + .35 * sin(uT * .9 + wp.x * .15 + wp.y * .11)), dpt);
      wFoam = clamp(band * smoothstep(.35, .7, fn + band * .35), 0., 1.) * uFoamOn;
      diffuseColor.rgb = mix(wc, uFoam, wFoam);
      diffuseColor.a = mix(mix(.35, .985, smoothstep(0., 2.2 / uClar, dpt)), 1., wFoam);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .85, wFoam);')
      .replace('#include <normal_fragment_maps>', `{
        vec2 uv1 = wp / (9. * uWS) + vec2(uT * .018, uT * .011), uv2 = wp / (23. * uWS) * mat2(.8,.6,-.6,.8) - vec2(uT * .009, -uT * .014);
        vec3 n1 = texture2D(tWN, uv1).xyz * 2. - 1., n2 = texture2D(tWN, uv2).xyz * 2. - 1.;
        vec3 n3 = texture2D(tWN, wp / (2.6 * uWS) + vec2(-uT * .05, uT * .04)).xyz * 2. - 1.;
        vec3 tn = normalize(vec3(n1.xy * .55 + n2.xy * .8 + n3.xy * .25, 1.));
        tn.xy *= mix(.35, 1., smoothstep(0., 1.5, dpt)); // agua más quieta en la orilla
        tn.xy *= mix(1., .3, smoothstep(60., 450., length(vViewPosition))); // lejos: menos detalle de normal (evita brillos de un píxel)
        wNrm = normalize(vec3(tn.x, tn.z, -tn.y));
        normal = normalize((viewMatrix * vec4(wNrm, 0.)).xyz);
      }`)
      .replace('#include <opaque_fragment>', `
      // sin luciérnagas: un píxel de especular extremo con normales animadas se convierte en un cuadrado con el bloom
      outgoingLight = min(outgoingLight, vec3(uMaxL));
      if (uRefl > .5) {
        vec4 rc = uReflM * vec4(vLWP, 1.);
        vec2 ruv = rc.xy / rc.w + wNrm.xz * .045;
        vec3 rcol = texture2D(tRefl, ruv).rgb;
        vec3 V = normalize(cameraPosition - vLWP);
        float fr = .02 + .98 * pow(1. - max(dot(wNrm, V), 0.), 5.);
        outgoingLight = mix(outgoingLight, rcol, fr * (1. - wFoam) * .92);
        diffuseColor.a = max(diffuseColor.a, fr);
      }
      #include <opaque_fragment>`);
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  const group = new THREE.Group(); group.add(mesh);
  let refl = null;
  if (planar) {
    const rg = new THREE.PlaneGeometry(w, d);
    refl = new Reflector(rg, { textureWidth: res, textureHeight: Math.round(res * .5625), clipBias: .003, multisample: 0 });
    refl.rotation.x = -Math.PI / 2; refl.position.set(cx, level, cz);
    refl.material.colorWrite = false; refl.material.depthWrite = false;
    refl.renderOrder = -1;
    refl.isReflector = true;
    const orig = refl.onBeforeRender, inv = new THREE.Matrix4();
    refl.onBeforeRender = (r, s, c) => {
      if (!U.uRefl.value) return;
      mesh.visible = false; s.userData.preReflect?.(); orig(r, s, c); s.userData.postReflect?.(); mesh.visible = true;
      inv.copy(refl.matrixWorld).invert();
      U.uReflM.value.copy(refl.material.uniforms.textureMatrix.value).multiply(inv);
    };
    U.tRefl.value = refl.getRenderTarget().texture;
    U.uRefl.value = 1;
    mat.envMapIntensity = envI * .35;
    group.add(refl);
  }
  return {
    group, mesh, mat, refl,
    setPlanar(on) { if (!refl) return; U.uRefl.value = on ? 1 : 0; refl.visible = on; mat.envMapIntensity = on ? envI * .35 : envI; },
    setFoam(on) { U.uFoamOn.value = on ? 1 : 0; }
  };
}
