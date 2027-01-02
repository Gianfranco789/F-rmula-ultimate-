// Cielo, iluminación, niebla y mapa de entorno (IBL) según la hora del circuito.
// Ronda 2: paleta natural (estilo simulador) y coste por fotograma mínimo:
//  - el cielo procedural (degradado + sol + nubes + estrellas) se hornea UNA vez en un cubemap pequeño;
//    la cúpula visible solo muestrea ese cubemap (sin ruido fbm por píxel en cada fotograma);
//  - una luz direccional con sombras (mapa según calidad) + hemisférica; sin luces de relleno extra;
//  - destello de lente solo en calidad alta y con sol.
import * as THREE from 'three';
import * as T from './textures.js';
import { solEn } from './circuitData.js';
import { luzDe } from './luzHorneada.js';

// Sombras en dos cascadas: la luz 0 lleva la caja cercana (nítida, delante de la cámara) y la luz 1 (intensidad 0) una caja
// grande que solo se redibuja al avanzar. Donde acaba la cercana se funde con la lejana. Se activa solo si la luz 1 es negra.
{
  const a = 'directionalLightShadow = directionalLightShadows[ i ];', k = 'lights_fragment_begin', src = THREE.ShaderChunk[k];
  const b = src.indexOf(a), e = src.indexOf('#endif', b);
  if (b > 0 && e > b && !src.includes('FU_CASC')) THREE.ShaderChunk[k] = src.slice(0, e) + `
		#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1 /* FU_CASC */
		if ( receiveShadow && directLight.visible && dot( directionalLights[ 1 ].color, vec3( 1. ) ) < 1e-5 ) {
			vec3 fuC = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; vec2 fuE = abs( fuC.xy - .5 ) * 2.; float fuK = smoothstep( .8, .98, max( fuE.x, fuE.y ) );
			if ( fuK > 0. ) directLight.color *= mix( 1., getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), fuK );
		}
		#endif
		` + src.slice(e);
}

// Con mapa de entorno el cielo ya se refleja en él: la hemisférica solo aporta luz difusa (desde r188 three también la suma al reflejo y quedaba dos veces)
{
  const k = 'lights_fragment_begin', src = THREE.ShaderChunk[k], a = src.indexOf('#ifdef USE_ANISOTROPY\n\t\tvec3 radianceNormal'), z = src.lastIndexOf('#endif');
  if (a > 0 && z > a && !src.includes('FU_HEMI')) THREE.ShaderChunk[k] = src.slice(0, a) + `#ifdef USE_ENVMAP /* FU_HEMI */
	vec3 radiance = vec3( 0. );
	vec3 clearcoatRadiance = vec3( 0. );
	#else
	` + src.slice(a, z) + '#endif\n' + src.slice(z);
}

// Perspectiva aérea: la bruma se enciende con el color del sol al mirar hacia él y queda fría al lado contrario (da profundidad)
{
  const k = 'fog_fragment', src = THREE.ShaderChunk[k], a = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
  if (src.includes(a)) THREE.ShaderChunk[k] = src.replace(a, `vec3 fuFog = fogColor;
	#if defined( STANDARD ) && NUM_DIR_LIGHTS > 0
		{ float fuS = max( dot( - normalize( vViewPosition ), directionalLights[ 0 ].direction ), 0. ); fuFog = fogColor * ( .9 + .1 * fuS ) + directionalLights[ 0 ].color * ( .03 * fuS * fuS + .085 * pow( fuS, 8. ) ); }
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fuFog, fogFactor );`);
}

// colores en sRGB (THREE.Color los pasa a lineal)
const PRESETS = {
  // mediodía: cielo limpio y algo velado, luz blanca
  dia: {
    elev: 44, azim: 35, sun: '#ffeaca', sunI: 6, hemiSky: '#aab9cf', hemiGround: '#7a6f5a', hemiI: .68,
    zenith: '#3a6fb0', horizon: '#bcd2e4', ground: '#9aa6ad', glow: '#fff4dc', glowAmt: .25, glowPow: 30, sunSize: .0008, sunDisc: 30,
    cloudCover: .55, cloudCol: '#ffffff', cloudShade: '#a9b4c2', cloudScale: .55, streak: 1.6, cloudAmt: .85,
    fog: '#b9cadb', fogD: .00021, exposure: .9, expoLluvia: .33, envI: .92, horizonSharp: .5, groundEnv: '#5e625e'
  },
  // tarde: sol bajo cálido, contraste suave
  atardecer: {
    elev: 18, azim: 118, sun: '#ffcf9a', sunI: 3.9, hemiSky: '#a9b9d6', hemiGround: '#5a4c3a', hemiI: .7,
    zenith: '#4a6696', horizon: '#e8c8a4', ground: '#a08c7c', glow: '#ffbe80', glowAmt: .6, glowPow: 9, sunSize: .0013, sunDisc: 22,
    cloudCover: .5, cloudCol: '#ffe6cc', cloudShade: '#7a7484', cloudScale: .45, streak: 2.4, cloudAmt: .85,
    fog: '#d6c4b2', fogD: .00017, exposure: 1.12, envI: .9, horizonSharp: .55, groundEnv: '#45473a'
  },
  // crepúsculo: sol rozando el horizonte, cielo anaranjado y azul profundo
  crepusculo: {
    elev: 7, azim: 104, sun: '#ffb87c', sunI: 4.2, hemiSky: '#c6bcc4', hemiGround: '#6a5c52', hemiI: 1.35,
    zenith: '#28386a', horizon: '#f0a878', ground: '#7a6458', glow: '#ff9a58', glowAmt: .85, glowPow: 7, sunSize: .0007, sunDisc: 16,
    cloudCover: .58, cloudCol: '#ffc49a', cloudShade: '#4c4466', cloudScale: .4, streak: 3, cloudAmt: .75,
    fog: '#a88f8a', fogD: .00015, exposure: 1.18, envI: .85, horizonSharp: .45, groundEnv: '#4a3e34'
  },
  // ocaso: solo para la escena de entrada (portada y menú). Sol enorme y bajo, cielo naranja a violeta, contraluz
  ocaso: {
    elev: 6, azim: 104, sun: '#ff9d52', sunI: 5.2, hemiSky: '#a99cc0', hemiGround: '#7a5a48', hemiI: 1.9,
    zenith: '#2b2f66', horizon: '#ff8a4a', ground: '#6a4a44', glow: '#ff7a30', glowAmt: 1.25, glowPow: 5, sunSize: .0016, sunDisc: 22,
    cloudCover: .55, cloudCol: '#ffa066', cloudShade: '#5a3f66', cloudScale: .4, streak: 3.4, cloudAmt: .85,
    fog: '#c98566', fogD: .00026, exposure: 1.24, envI: 1.25, horizonSharp: .4, groundEnv: '#4a3428'
  },
  // noche con focos: cielo casi negro con contaminación lumínica tenue
  noche: {
    elev: 64, azim: 300, sun: '#fff6ea', sunI: 3.7, hemiSky: '#98a0b4', hemiGround: '#4c4a48', hemiI: .62,
    zenith: '#04070f', horizon: '#2a2a36', ground: '#121216', glow: '#8aa0ff', glowAmt: 0, glowPow: 60, sunSize: 0, sunDisc: 0,
    cloudCover: .62, cloudCol: '#3a3846', cloudShade: '#111119', cloudScale: .35, streak: 2, cloudAmt: .55,
    fog: '#171922', fogD: .0002, exposure: 1.0, envI: .8, horizonSharp: .3, groundEnv: '#1a1a1e', stars: 1
  }
};

// carácter de luz de cada sede: color del aire, bruma y nubosidad típicos del lugar en el mes del GP (aproximado, a partir del
// clima medio). La altura y la orientación del sol NO se eligen aquí: salen de circuitData.js (posición astronómica real).
const VENUE = {
  // septiembre, llanura padana: sol suave y calima clara
  monza: { horizon: '#cbd8e0', zenith: '#3d70ab', fog: '#c0cdd6', fogD: .00024, cloudCover: .6 },
  // junio en la Riviera: cielo limpio y luz dura
  montecarlo: { zenith: '#2c66ac', horizon: '#c4dbe9', cloudCover: .66, sunI: 5.82, fogD: .00016, hemiSky: '#c6c6c4', hemiGround: '#857a66', hemiI: .79, sun: '#ffeed4' },
  // julio inglés: nubes y claros
  silverstone: { zenith: '#5380b0', horizon: '#cfdae2', cloudCover: .42, cloudAmt: .95, sunI: 5.26, hemiI: .60 },
  // julio en las Ardenas: cúmulos y aire húmedo sobre el bosque
  spa: { zenith: '#4776ab', horizon: '#ced9de', fog: '#bccbd3', fogD: .00026, cloudCover: .46, cloudAmt: .92, sunI: 5.38 },
  // marzo en Mie: aire fresco y transparente
  suzuka: { zenith: '#4179b8', horizon: '#cadbe6', cloudCover: .57, sun: '#ffeace' },
  // noviembre en São Paulo: sol alto, nubes de desarrollo que anuncian chaparrón
  interlagos: { zenith: '#3f74b2', horizon: '#cfdbe2', fog: '#bfcdd6', cloudCover: .45, cloudShade: '#8f9aa9', cloudAmt: .92, sunI: 5.6 },
  // marzo en Melbourne: fin de verano, cielo azul profundo
  albertpark: { zenith: '#2f6cb4', horizon: '#c6dae6', fog: '#bdcfdb', cloudCover: .61, sunI: 5.94 },
  // fin de mayo en Quebec: tarde clara, sol que empieza a caer
  montreal: { zenith: '#3a74b6', horizon: '#c8d8e2', cloudCover: .53, sun: '#ffe6c4' },
  // agosto en la costa holandesa: velo marino y nubes bajas
  imola: { zenith: '#3f78b8', horizon: '#d8e2e6', cloudCover: .3, cloudAmt: .85, fogD: .00024, sunI: 5.71 },
  zandvoort: { zenith: '#5587b8', horizon: '#d6e0e4', cloudCover: .45, cloudAmt: .92, fogD: .00026, sunI: 5.38 },
  // el color de la niebla nocturna acompaña al resplandor de la ciudad (Marina Bay) o al desierto (Sakhir)
  // largada a las 17:00, con el sol a pocos grados: azul arriba y dorado sólo cerca del horizonte
  yasmarina: { zenith: '#3b5f9e', cloudCover: .62, cloudAmt: .5, horizon: '#e8bd98', horizonSharp: .36, glow: '#ffb377', glowAmt: .5, glowPow: 9, cloudCol: '#ffe0c2', cloudShade: '#8a86a0', sun: '#ffcb9c', hemiSky: '#c4c0c2', hemiGround: '#7d6e5c', fog: '#b3a49c' },
  marinabay: { horizon: '#4d4846', zenith: '#0a0f1e', fog: '#2b2930', hemiSky: '#b4b6c2', hemiGround: '#6e675c', hemiI: 1.0, sunI: 4.3, envI: .95, exposure: 1.1 }, sakhir: { horizon: '#2f2a30', zenith: '#04070f', cloudCover: .8 }
};
// de día se usa el sol de mitad de carrera; el crepúsculo arranca en la largada y evoluciona (setMomento)
// luz que devuelve el suelo de cada circuito: asfalto, pasto seco o verde, arena del desierto, granito de ciudad
const REBOTE = { monza: '#74705a', silverstone: '#6c7058', spa: '#646a58', suzuka: '#6e6856', interlagos: '#7c6a54', albertpark: '#6c7060', montreal: '#6e7066', imola: '#7a7058', zandvoort: '#8a7a5c', sakhir: '#6a563c', marinabay: '#6a6660', montecarlo: '#8a7c66', yasmarina: '#84705a' };
const solDe = (hora, id) => { if (hora === 'noche' || hora === 'ocaso') return {}; const s = solEn(id, hora === 'crepusculo' ? 0 : .5); return s ? { elev: Math.max(4, s.elev), azim: s.azim } : {}; };
const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`;
const SKY_FS = `
uniform vec3 zenith, horizon, ground, sunColor, sunDir, cloudCol, cloudShade, glowCol, moonDir;
uniform float skyAlpha;
uniform float sunSize, sunDisc, glowPow, glowAmt, cloudCover, cloudScale, cloudAmt, streak, time, stars, horizonSharp, clouds;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return v; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  float h = max(y, 0.);
  vec3 col = mix(horizon, zenith, pow(smoothstep(0., 1., h), horizonSharp));
  col = mix(col, horizon*1.04, exp(-h*28.)*.4);
  float sd = max(dot(d, sunDir), 0.);
  vec3 glow = glowCol * (pow(sd, glowPow)*glowAmt + pow(sd, 2.5)*glowAmt*.15) * (.4 + .6*exp(-h*3.));
  col += glow;
  if (y < 0.) col = mix(horizon, ground, (1. - smoothstep(-.08, 0., y)));
  float cl = 0.;
  if (clouds > .5 && y > 0.) {
    vec2 uv = d.xz / (y + .08) * cloudScale;
    uv.x *= 1. / streak; uv.y *= .9;
    float n = fbm(uv + vec2(time*.004, time*.0013));
    float n2 = fbm(uv*2.3 - vec2(time*.002, 0.));
    cl = smoothstep(cloudCover, cloudCover + .22, n*.75 + n2*.35) * smoothstep(0., .1, y) * cloudAmt;
    float lit = clamp(.5 + (n2 - .45)*1.6, 0., 1.);
    vec3 cc = mix(cloudShade, cloudCol, lit);
    cc += sunColor * pow(sd, 10.) * .6 + glowCol * pow(sd, 3.) * glowAmt * .3;
    cc = mix(cc, horizon, exp(-h*9.)*.6);
    col = mix(col, cc, cl);
  }
  float disc = smoothstep(1. - sunSize, 1. - sunSize*.55, sd);
  col += sunColor * disc * sunDisc * (1. - cl*.85) * step(0., y + .01);
  if (stars > .5 && y > 0.) {
    vec2 sp = d.xz / (y + .35) * 380.;
    vec2 ci = floor(sp);
    float st = hash(ci);
    col += vec3(.9,.95,1.) * smoothstep(.997, 1., st) * smoothstep(.15, .5, y) * (1. - cl) * .7 * smoothstep(.3,.1,length(fract(sp)-.5));
    float md = max(dot(d, moonDir), 0.);
    col += vec3(.85,.9,1.) * smoothstep(.99965, .9998, md) * 2.5 * (1. - cl*.7);
  }
  gl_FragColor = vec4(col, skyAlpha);
}`;

export function makeSkyMaterial(P) {
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - P.elev), THREE.MathUtils.degToRad(P.azim));
  return new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color(P.zenith) }, horizon: { value: new THREE.Color(P.horizon) }, ground: { value: new THREE.Color(P.ground) },
      sunColor: { value: new THREE.Color(P.sun) }, sunDir: { value: sunDir }, glowCol: { value: new THREE.Color(P.glow) },
      cloudCol: { value: new THREE.Color(P.cloudCol) }, cloudShade: { value: new THREE.Color(P.cloudShade) },
      moonDir: { value: new THREE.Vector3(-.5, .45, -.6).normalize() },
      sunSize: { value: P.sunSize }, sunDisc: { value: P.sunDisc }, glowPow: { value: P.glowPow }, glowAmt: { value: P.glowAmt },
      cloudCover: { value: P.cloudCover }, cloudScale: { value: P.cloudScale }, cloudAmt: { value: P.cloudAmt }, streak: { value: P.streak },
      skyAlpha: { value: 1 }, time: { value: 0 }, stars: { value: P.stars ? 1 : 0 }, horizonSharp: { value: P.horizonSharp }, clouds: { value: 1 }
    },
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false
  });
}

// cúpula barata: solo muestrea el cubemap horneado
// uOver: manto de nubes de lluvia que tapa el cielo horneado (nubes bajas en movimiento, dos octavas: barato)
const CUBE_FS = `uniform samplerCube cube; uniform float skyAlpha, uOver, uT, uDark, uTwi; uniform vec3 uOc0, uOc1, uNz, uNh; uniform vec2 uSd; varying vec3 vDir;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
void main(){ vec3 d = normalize(vDir); vec3 c = textureCube(cube, d).rgb;
  // evolución durante la carrera sin rehornear: uDark apaga el atardecer hacia la noche; uTwi añade la última claridad por donde se puso el sol
  if (uDark > .003) c = mix(c, mix(uNh, uNz, pow(max(d.y, 0.), .4)) + c * .05, uDark);
  if (uTwi > .003 && d.y > -.05) { float y = max(d.y, 0.), k = pow(dot(normalize(d.xz + 1e-4), uSd) * .5 + .5, 2.); c += uTwi * (vec3(.6, .25, .08) * exp(-y * 11.) * (.05 + .95 * k) + vec3(.03, .075, .16) * (.35 + .65 * k) * exp(-y * 1.8)); }
  if (uOver > .003) { float y = max(d.y, 0.); vec2 q = d.xz / (y + .16) * .9 + uT * vec2(.012, .005); float n = n2(q) * .5 + n2(q * 2.3 + 3.) * .28 + n2(q * 5.1) * .15 + n2(q * 11.) * .07; float w = n2(q * .45 + 9.);
    vec3 o = mix(uOc1, uOc0, smoothstep(.25, .8, n * .7 + w * .35)); o = mix(o, uOc0 * .92, exp(-y * 9.)); c = mix(c, o, uOver); }
  gl_FragColor = vec4(c, skyAlpha);
  // sólo actúan al dibujar directo al lienzo (Baja): con posproceso el color ya se corrige después
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function getPreset(hora, id) { const b = PRESETS[hora] || PRESETS.dia; return id && hora !== 'ocaso' ? { ...b, ...(VENUE[id] || {}), ...solDe(hora, id) } : b; }

export function setupEnvironment(scene, renderer, def) {
  const base = PRESETS[def.hora] || PRESETS.dia;
  const P = Object.assign({}, base, VENUE[def.id] || {}, solDe(def.hora, def.id), def.hora === 'ocaso' ? base : {}, def.azim !== undefined ? { azim: def.azim } : {});
  if (def.hora !== 'ocaso' && REBOTE[def.id]) P.hemiGround = REBOTE[def.id];
  const tema = def.tema || {};
  if (tema.nublado) { P.cloudCover = Math.max(.3, P.cloudCover - .2 * tema.nublado); P.cloudAmt = Math.min(1, P.cloudAmt + .1); P.sunI *= .85; }
  const night = def.hora === 'noche';
  // reparto de luz: el sol manda y el relleno del cielo queda por debajo y más frío; así las caras se separan y hay volumen
  if (!night) { const claro = 1 - .5 * (tema.nublado || 0); P.sunI *= 1 + .24 * claro; P.hemiI *= 1 - .12 * claro; P.envI *= 1 + .04 * claro; }
  // con focos: poco relleno y luz dirigida, para que haya zonas claras y oscuras y el coche se despegue del suelo
  else { P.hemiI *= .5; P.sunI *= 1.25; P.envI *= .8; }
  const q = def.calidad || 'media';
  renderer.toneMappingExposure = P.exposure;
  scene.fog = new THREE.FogExp2(P.fog, P.fogD *= night ? 1.4 : 2.3);
  scene.background = new THREE.Color(P.horizon);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - P.elev), THREE.MathUtils.degToRad(P.azim));

  // ---- hornear el cielo en un cubemap (una vez)
  const skyScene = new THREE.Scene();
  const bakeMat = makeSkyMaterial(P);
  bakeMat.uniforms.time.value = 37;
  skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), bakeMat));
  const cubeRT = new THREE.WebGLCubeRenderTarget(q === 'baja' || T.getLight() ? 512 : q === 'media' ? 768 : 1024, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: false });   // sin niveles ni profundidad: el cielo se ve siempre a su tamaño y es una sola esfera (en el teléfono, 92 MB → 13)
  const cubeCam = new THREE.CubeCamera(.1, 1000, cubeRT);
  cubeCam.update(renderer, skyScene);

  const oc = night ? ['#1b1c22', '#0b0c10'] : def.hora === 'crepusculo' ? ['#6d6570', '#3b3844'] : ['#a9afb5', '#6d747c'];
  const NZ = new THREE.Color('#060914'), NH = new THREE.Color('#2c2b38');
  const overU = { uTwi: { value: 0 }, uNz: { value: NZ }, uNh: { value: NH }, uSd: { value: new THREE.Vector2(1, 0) }, uOver: { value: 0 }, uT: { value: 0 }, uDark: { value: 0 }, uOc0: { value: new THREE.Color(oc[0]) }, uOc1: { value: new THREE.Color(oc[1]) } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { cube: { value: cubeRT.texture }, skyAlpha: { value: 1 }, ...overU },
    vertexShader: SKY_VS, fragmentShader: CUBE_FS, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false
  });

  // (el cielo es siempre opaco: con alfa 0 la calidad baja, que dibuja directo al lienzo, lo mostraba negro)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 24, 12), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  sky.onBeforeRender = (r, s, cam) => { sky.matrixWorld.makeTranslation(cam.position.x, cam.position.y, cam.position.z); };
  scene.add(sky);

  // ---- IBL (reflejos en pintura, cristales, agua): una vez, a partir del cielo + suelo (+ focos de noche)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const bakeEnv = (over, focos = night) => {
  const envScene = new THREE.Scene();
  skyMat.uniforms.cube.value = null; const envSkyMat = skyMat.clone(); skyMat.uniforms.cube.value = cubeRT.texture;      // el cubo no se puede clonar: se comparte
  envSkyMat.uniforms.cube.value = cubeRT.texture; envSkyMat.uniforms.skyAlpha.value = 1; envSkyMat.uniforms.uOver.value = over;
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), envSkyMat);
  envScene.add(envSky);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(390, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(P.groundEnv).multiplyScalar(1 - .45 * over) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -8; envScene.add(floor);
  if (!focos && def.hora !== 'ocaso') {
    // lo que rodea a la pista visto por la laca: arboleda y muros oscuros con borde irregular. Sin esta línea la pintura refleja un degradado liso y se ve plana
    const s = sunDir, band = new THREE.Mesh(new THREE.CylinderGeometry(300, 300, 90, 96, 1, true), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false,
      uniforms: { c0: { value: new THREE.Color(P.groundEnv).multiplyScalar(.42) }, c1: { value: new THREE.Color(P.fog).multiplyScalar(.5) }, sd: { value: new THREE.Vector2(s.x, s.z).normalize() }, ov: { value: over } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP; uniform vec3 c0, c1; uniform vec2 sd; uniform float ov;
        void main(){ float a = atan(vP.z, vP.x), h = 20. + 9. * sin(a * 7.) + 6. * sin(a * 17. + 2.) + 4. * sin(a * 41.) + 12. * step(.55, sin(a * 5. + 1.)), t = 1. - smoothstep(h - 3., h + 3., vP.y + 20.);
          float k = dot(normalize(vP.xz), sd); gl_FragColor = vec4(mix(c0, c1, .35 + .25 * k + .3 * ov) * (1.1 - .5 * k), t); }` }));
    band.position.y = 0; envScene.add(band);
    // resplandor ancho alrededor del sol: brillo largo y suave sobre la carrocería, además del destello puntual
    if (!over) { const g = new THREE.Mesh(new THREE.CircleGeometry(74, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(P.sun).multiplyScalar(3.4) } },
      vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xy / 74.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vQ; uniform vec3 c; void main(){ float r = length(vQ); gl_FragColor = vec4(c * pow(max(1. - r, 0.), 2.2), 1.); }' })); g.position.copy(s).multiplyScalar(290); g.position.y = Math.max(g.position.y, 40); g.lookAt(0, 0, 0); envScene.add(g); }
  }
  if (focos) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .96, .88).multiplyScalar(i % 3 ? 2.2 : 5.5), side: THREE.DoubleSide }));
      m.position.set(Math.cos(a) * 200, 60 + (i % 3) * 15, Math.sin(a) * 200); m.lookAt(0, 0, 0); envScene.add(m);
    }
  }
  const rt = pmrem.fromScene(envScene, 0.02, 0.1, 1000);
  envScene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt;
  };
  let envRT = bakeEnv(0), envWet = null, envNoche = null;
  let curEnv = null; const propios = [];
  // al anochecer el reflejo de día se apaga hasta igualar al nocturno (0,36 medido en asfalto, auto y fondo): así el cambio de uno a otro, con n = 0,6, no se ve
  const apagado = () => !envNoche || curEnv !== envRT.texture ? 1 : 1 - .64 * ss(.1, .6, B.noche);
  const atenua = () => { const k = apagado(); for (const q of propios) q.m.envMapIntensity = q.i * k; return k; };
  // en computadora la sonda de reflejos (envProbe.js) lleva el ambiente de los autos y lo repite cada pocos metros: pisarlo desde aquí lo hacía saltar
  const deAutos = (t, i) => { if (scene.userData.sondaViva) return; if (t) scene.environment = t; scene.environmentIntensity = i; };
  const applyEnv = (rt) => {
  const old = curEnv; curEnv = rt.texture; propios.length = 0;
  deAutos(rt.texture, P.envI);
  scene.traverse(o => {
    const m = o.material;
    if (m && m.isMeshStandardMaterial && m.userData.ownEnv !== undefined && (!m.envMap || m.envMap === old || m.envMap === curEnv) && !propios.some(q => q.m === m)) { m.envMap = rt.texture; propios.push({ m, i: m.userData.ownEnv * P.envI * (1 + ((m.userData.envFoco || 1) - 1) * (night || rt === envNoche ? 1 : 0)) }); }
  });
  atenua();
  };
  // Yas Marina: el reflejo nocturno (focos) se hornea al cargar para no dar un tirón cuando cae la noche en plena carrera
  const cae = def.hora === 'crepusculo' && !!solEn(def.id), anochece = def.id === 'sakhir' && night, B = { noche: night ? 1 : 0 }, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  applyEnv(envRT);
  if (cae && q !== 'baja') { overU.uDark.value = 1; skyMat.uniforms.uDark.value = 1; envNoche = bakeEnv(0, true); skyMat.uniforms.uDark.value = overU.uDark.value = 0; }
  pmrem.dispose();      // libera el búfer intermedio con todo horneado; si después llueve se rehace solo y se vuelve a soltar
  skyScene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  bakeMat.dispose();

  // ---- luces
  const hemi = new THREE.HemisphereLight(P.hemiSky, P.hemiGround, P.hemiI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(P.sun, P.sunI);
  sun.castShadow = q !== 'baja';
  const sm = sun.shadow; sun.userData.fina = !!def.sombraFina;
  const ms = q === 'ultra' ? 4096 : q === 'alta' || def.sombraFina ? 2048 : 1024;   // con el sol rasante cada texel se estira ×5 sobre el suelo: la portada pide más finura
  sm.mapSize.set(ms, ms);
  const ext = def.sombraFina ? 17 : q === 'ultra' ? 34 : q === 'alta' ? 30 : 27;
  sm.camera.left = -ext; sm.camera.right = ext; sm.camera.top = ext; sm.camera.bottom = -ext;
  sm.camera.near = 1; sm.camera.far = 600;
  sm.bias = -0.00008; sm.normalBias = .045;   // 0,0001 ≈ 6 cm: más despega la sombra de la goma
  sm.radius = def.sombraFina ? 4 : 2;
  // de noche varios focos reparten la luz: sombras más suaves y menos marcadas que con el sol
  if (night) { sm.intensity = .86; sm.radius = 5; }
  scene.add(sun); scene.add(sun.target);
  // cascada lejana
  // la cascada lejana redibuja media pista: cuanto menos seguido, menos tirones (sigue cubriendo de sobra lo que se ve delante)
  const farStep = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches ? .7 : .45;
  let far = null; const extF = q === 'ultra' ? 210 : 165;
  if (q !== 'baja') {
    far = new THREE.DirectionalLight('#000000', 0); far.castShadow = true; const fs = far.shadow; fs.mapSize.set(ms, ms);
    fs.camera.left = -extF; fs.camera.right = extF; fs.camera.top = extF; fs.camera.bottom = -extF; fs.camera.near = 1; fs.camera.far = 900; fs.bias = -.0004; fs.normalBias = .18; fs.radius = 1.4; if (night) { fs.intensity = .47; fs.radius = 2; }
    fs.autoUpdate = false; fs.needsUpdate = true; scene.add(far); scene.add(far.target);
  }
  // de noche la luz principal son los focos, casi cenitales
  const lightDir = night ? new THREE.Vector3(.25, 1, .35).normalize() : sunDir.clone();
  if (lightDir.y < .2 && !night) { lightDir.y = .2; lightDir.normalize(); }

  // (sin Lensflare: su prueba de oclusión copia el framebuffer y falla con el destino MSAA de 'alta' → cuadro negro;
  //  el disco solar del cielo ya pasa el umbral del bloom, que da el halo)

  const farAt = new THREE.Vector3(1e9, 0, 0), dirV = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const lx = new THREE.Vector3(), ly = new THREE.Vector3(), ejes = () => { lx.crossVectors(lightDir, _v.set(0, 1, 0)).normalize(); if (lx.lengthSq() < .01) lx.set(1, 0, 0); ly.crossVectors(lx, lightDir).normalize(); };
  ejes();
  // luz base del momento de la carrera (constante salvo en los circuitos donde anochece)
  Object.assign(B, { sunI: P.sunI, hemiI: P.hemiI, exp: P.exposure, envI: P.envI, fog: new THREE.Color(P.fog) }); const dir0 = lightDir.clone(), dirF = new THREE.Vector3(.25, 1, .35).normalize(), cSol = new THREE.Color(P.sun), cFoco = new THREE.Color('#fff6ea'), h0 = new THREE.Color(P.hemiSky), h1 = new THREE.Color('#98a0b4'), g0 = new THREE.Color(P.hemiGround), g1 = new THREE.Color('#4c4a48'), fogN = new THREE.Color('#1b1c26');
  let mom = -1;
  { const s0 = solEn(def.id, 0); if (s0) { const a = THREE.MathUtils.degToRad(s0.azim); overU.uSd.value.set(Math.sin(a), Math.cos(a)); skyMat.uniforms.uSd.value.copy(overU.uSd.value); } }
  const fogOc = new THREE.Color(night ? '#14151a' : def.hora === 'crepusculo' ? '#5a5560' : '#8d949a'); let envOn = 0;
  // con focos, la sombra de tribunas y muros ya está en el mapa horneado: en el mapa dinámico quedan sólo los coches (y se ahorra dibujar el circuito)
  let solAutos = false; const mundoSombra = (soloAutos) => { if (soloAutos === solAutos || !scene.userData.luz?.focos) return; solAutos = soloAutos; scene.traverse(o => { if (/^mundo_(kit|hitos|edificios)$/.test(o.name)) { if (soloAutos) { o.userData.dabaSombra = o.castShadow; o.castShadow = false; } else if (o.userData.dabaSombra) o.castShadow = true; } }); if (far) far.shadow.needsUpdate = true; };
  let disposed = false; scene.userData.foco = B.noche; scene.userData.luz = def.id ? luzDe(def.id) : null; if (night) mundoSombra(true);
  return {
    sun, hemi, sky, sunDir, preset: P,
    // f: 0 largada … 1 bandera a cuadros. Sólo hace algo donde anochece de verdad durante el GP: Yas Marina (se pone el sol a los
    // 34 min y termina de noche) y Sakhir (larga justo en el ocaso). Todo son uniformes y colores: sin rehornear ni luces nuevas.
    setMomento(f) {
      if (!cae && !anochece) return; f = Math.min(1, Math.max(0, f || 0)); if (Math.abs(f - mom) < .0015 && mom >= 0) return; mom = f;
      if (anochece) { skyMat.uniforms.uTwi.value = 1 - ss(0, .5, f); return; }
      // el sol se va del todo antes de que prendan los focos: en ese instante sin luz directa cambian la dirección y las sombras del circuito sin que se note
      const cs = 1 - ss(.06, .335, f), cf = ss(.335, .57, f), n = ss(.08, .62, f);
      mundoSombra(f > .335); B.noche = n; B.sunI = P.sunI * cs + 5.3 * cf; B.hemiI = P.hemiI + (.42 - P.hemiI) * n + 1.2 * Math.max(0, 1 - cs - cf); B.exp = P.exposure + (1.12 - P.exposure) * n; B.envI = P.envI + (.8 - P.envI) * n; B.fog.set(P.fog).lerp(fogN, n);
      sun.color.copy(cSol).lerp(cFoco, cf / Math.max(.001, cf + cs)); hemi.color.copy(h0).lerp(h1, n); hemi.groundColor.copy(g0).lerp(g1, n);
      const d = f > .335 ? dirF : dir0; if (lightDir.distanceToSquared(d) > 1e-9) { lightDir.copy(d); ejes(); farAt.x = 1e9; }
      skyMat.uniforms.uDark.value = n; skyMat.uniforms.uTwi.value = .55 * ss(.1, .3, f) * (1 - ss(.35, .8, f));
      if (!envWet || !envOn) { const e = envNoche && n > .6 ? envNoche : envRT; if (curEnv !== e.texture) applyEnv(e); const k = atenua(); deAutos(null, e === envNoche ? .8 : B.envI * (1 - .55 * n) * k); }
    },
    // clima: tapa el cielo, reduce el sol y funde la distancia. Rehornea el reflejo ambiente una sola vez.
    // reflejos de cielo cubierto, horneados en la carga si puede llover: hacerlo al empezar la lluvia era un tirón en plena vuelta
    preLluvia() { if (envWet || q === 'baja') return; const a = renderer.getRenderTarget(); envWet = bakeEnv(1); pmrem.dispose(); renderer.setRenderTarget(a); envOn = 0; },
    setWeather(w, dt = 0) {
      const k = w ? Math.min(1, Math.max(w.mode === 'nublado' ? .55 : 0, w.rain * 2.2, w.wet > .25 ? .55 + .3 * w.wet : w.wet * 1.4)) : 0, u = overU;
      if (this.over === undefined) this.over = k; else this.over += (k - this.over) * Math.min(1, dt * .35);
      const o = this.over; u.uOver.value = Math.min(1, o * 1.25); u.uT.value += dt; skyMat.uniforms.uOver.value = u.uOver.value; skyMat.uniforms.uT.value = u.uT.value;
      const heavy = o * (w ? .6 + .4 * w.rain : 1);
      sun.intensity = B.sunI * (night ? 1 - .12 * heavy : 1 - .8 * heavy); hemi.intensity = B.hemiI * (night ? 1 : 1 + .75 * heavy); scene.userData.foco = B.noche; scene.userData.nubes = 1 - heavy; sm.intensity = (1 - .14 * B.noche) * (1 - (night ? .1 : .35) * heavy); if (far) far.shadow.intensity = sm.intensity * (1 - .45 * B.noche); if (!night) sm.radius = (def.sombraFina ? 4 : 2) + 3 * heavy;
      scene.fog.density = P.fogD * (1 + 5.5 * heavy * (.35 + .65 * (w ? w.rain : 0))); scene.fog.color.copy(B.fog).lerp(fogOc, night ? .55 * o : .85 * o);
      renderer.toneMappingExposure = B.exp * (night ? 1 : 1 + (P.expoLluvia ?? .16) * heavy);
      if (o > .5 && !envWet) { const a = renderer.getRenderTarget(); envWet = bakeEnv(1); pmrem.dispose(); renderer.setRenderTarget(a); applyEnv(envWet); envOn = 1; } else if (envWet && envOn && o < .4) { applyEnv(envNoche && B.noche > .6 ? envNoche : envRT); envOn = 0; } else if (envWet && !envOn && o > .5) { applyEnv(envWet); envOn = 1; }
    },
    follow(p, cam) {
      // caja cercana: por delante de la cámara; ajuste a texel (sin parpadeo)
      _v.copy(p); const texel = (ext * 2) / sm.mapSize.x;
      if (cam) { cam.getWorldDirection(dirV); dirV.y = 0; dirV.normalize(); _v.copy(cam.position).addScaledVector(dirV, ext * .72); _v.y = p.y; if (_v.distanceTo(p) > ext * .8 && p.distanceTo(cam.position) < 60) _v.copy(p).addScaledVector(dirV, ext * .3); }
      if (far) { const d = Math.hypot(_v.x - farAt.x, _v.z - farAt.z); if (d > extF * farStep) { farAt.copy(_v); if (cam) farAt.addScaledVector(dirV, extF * .45); far.position.copy(farAt).addScaledVector(lightDir, 420); far.target.position.copy(farAt); far.target.updateMatrixWorld(); far.updateMatrixWorld(); farAt.copy(_v); far.shadow.needsUpdate = true; } }
      const a = Math.round(_v.dot(lx) / texel) * texel - _v.dot(lx);
      const b = Math.round(_v.dot(ly) / texel) * texel - _v.dot(ly);
      _v.addScaledVector(lx, a).addScaledVector(ly, b);
      sun.position.copy(_v).addScaledVector(lightDir, 300);
      sun.target.position.copy(_v);
      sun.target.updateMatrixWorld();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const active = renderer.getRenderTarget();
      if (active && (active === envRT || active === envWet || active === cubeRT || active === sun.shadow?.map || active === sun.shadow?.mapPass)) renderer.setRenderTarget(null);
      scene.environment = null; if (envWet) envWet.dispose(); if (envNoche) envNoche.dispose(); if (far) { far.dispose(); far.shadow.map = null; far.shadow.mapPass = null; }
      if (skyMat.uniforms?.cube) skyMat.uniforms.cube.value = null;
      envRT.dispose(); pmrem.dispose(); cubeRT.dispose(); skyMat.dispose(); sky.geometry.dispose();
      sun.dispose();
      if (sun.shadow) { sun.shadow.map = null; sun.shadow.mapPass = null; }
      hemi.dispose();
    }
  };
}
