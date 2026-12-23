// FORMULA ULTIMATE — Formula F226 Hero Vehicle Loader & Rig (CC BY 4.0 by CarlosCG31)
// Normalizes orientation (+Z forward, wheels grounded at y=0), generates seamless carbon & non-mirrored
// cylindrical tire UVs, bakes exact car-local coordinates for object-space clearcoat liveries, and adds
// precision 18" forged multi-spoke wheels with zero inner-bead light leak, 3D cross-drilled carbon-ceramic
// brake rotors, 6-piston monoblock calipers, machined titanium center-lock nuts, heat-blued exhaust,
// sculpted driver helmet/iridium visor, and multi-layer grounded contact AO.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  LIVERIES,
  createCarbonMaterial,
  createTyreMaterial,
  createBodyPaintMaterial,
  updateBodyPaintLivery,
  createForgedRimMaterial,
  createBrakeRotorMaterial,
  createHeatBluedExhaustMaterial,
  createMetalHardwareMaterial,
  createSteeringScreenMaterial,
  createRainLightMaterial,
  createContactShadowTexture
} from './materials.js';

let _cachedGltfScene = null;
let _contactTex = null;

async function loadBaseGLB() {
  if (_cachedGltfScene) return _cachedGltfScene.clone(true);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync('./assets/models/formula_f226.glb');
  _cachedGltfScene = gltf.scene;
  return _cachedGltfScene.clone(true);
}

// Compute seamless triplanar box UVs for carbon weave meshes (in car-local meters)
function generateBoxUVs(geo, carMat4, scale = 6.5) {
  const pos = geo.attributes.position;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  const nMat = new THREE.Matrix3().getNormalMatrix(carMat4);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(carMat4);
    n.fromBufferAttribute(nrm, i).applyMatrix3(nMat).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ay >= ax && ay >= az) { uvs[i * 2] = v.x * scale; uvs[i * 2 + 1] = v.z * scale; }
    else if (ax >= az) { uvs[i * 2] = v.z * scale; uvs[i * 2 + 1] = v.y * scale; }
    else { uvs[i * 2] = v.x * scale; uvs[i * 2 + 1] = v.y * scale; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

// Generate longitudinal gradient UVs along car -Z for heat-blued exhaust tip
function generateExhaustUVs(geo, carMat4) {
  const pos = geo.attributes.position;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const pts = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(carMat4);
    pts[i * 3] = v.x; pts[i * 3 + 1] = v.y; pts[i * 3 + 2] = v.z;
    box.expandByPoint(v);
  }
  const lenZ = Math.max(0.05, box.max.z - box.min.z);
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    // u = 0 at engine side (max.z), u = 1 at hot rear exhaust exit (min.z)
    uvs[i * 2] = THREE.MathUtils.clamp((box.max.z - pts[i * 3 + 2]) / lenZ, 0, 1);
    uvs[i * 2 + 1] = 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

// Bake exact car-local positions (+Z forward, +Y up, X lateral) into `aCarPos` attribute
// so the object-space clearcoat livery works identically at any world position/rotation on track!
function bakeCarLocalPositions(geo, carMat4) {
  const pos = geo.attributes.position;
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(carMat4);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  geo.setAttribute('aCarPos', new THREE.BufferAttribute(out, 3));
}

// Generate exact cylindrical polar UVs for slick tires around each wheel's axle center!
// In car-local space (+Z nose, +Y up, +X left, -X right):
//   outSign = +1 for left wheels (center.x > 0), -1 for right wheels (center.x < 0).
//   u increases strictly left-to-right across the top of the tire on BOTH left & right wheels!
//   v = 0.02..0.28 outer sidewall, 0.29..0.71 flat tread, 0.72..0.98 inner sidewall.
function generateWheelUVs(geo, carMat4) {
  const pos = geo.attributes.position;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const pts = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(carMat4);
    pts[i * 3] = v.x; pts[i * 3 + 1] = v.y; pts[i * 3 + 2] = v.z;
    box.expandByPoint(v);
  }
  const center = box.getCenter(new THREE.Vector3());
  const outSign = center.x >= 0 ? 1 : -1;
  const halfW = Math.max(0.08, (box.max.x - box.min.x) * 0.5);
  const maxR = Math.max(0.25, (box.max.y - box.min.y) * 0.5);
  const rimR = maxR * 0.705; // matches actual 18-inch F226 tire inner bead (~0.72 * maxR)

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const dx = (pts[i * 3] - center.x) * outSign; // +halfW = outer sidewall, -halfW = inner sidewall
    const dy = pts[i * 3 + 1] - center.y;
    const dz = pts[i * 3 + 2] - center.z;
    const r = Math.hypot(dy, dz);
    // Flip longitudinal axis by -outSign so both left & right outer sidewalls read left-to-right!
    const u = 1.0 - (Math.atan2(dy, dz * (-outSign)) + Math.PI) / (Math.PI * 2);
    const axFrac = THREE.MathUtils.clamp(dx / halfW, -1, 1);
    const rFrac = THREE.MathUtils.clamp((r - rimR) / (maxR - rimR), 0, 1);

    let tv;
    if (r > maxR * 0.915) {
      // Flat tread band (v in [0.295..0.705])
      tv = 0.5 - axFrac * 0.205;
    } else if (axFrac >= 0) {
      // Outer sidewall (rim=0.02 -> shoulder=0.28)
      tv = 0.02 + rFrac * 0.26;
    } else {
      // Inner sidewall (shoulder=0.72 -> rim=0.98)
      tv = 0.98 - rFrac * 0.26;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = tv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return { center, halfW, maxR, outSign };
}

// Precision 18-inch Forged Multi-Spoke Motorsport Wheel + Sealed Inner Barrel +
// 3D Cross-Drilled Carbon-Ceramic Brake Rotor + 6-Piston Anodized Caliper + Titanium Center-Lock Nut
function buildForgedWheelAssembly(w, mats) {
  const g = new THREE.Group();
  g.name = `wheelRig_${w.name}`;
  g.position.copy(w.center);

  const s = w.outSign; // +1 on left side (+X), -1 on right side (-X)
  const R = w.maxR;
  const hw = w.halfW;
  const rimBeadR = R * 0.742; // seats tightly inside the 0.72*R tire bead -> zero light leak!

  // 1) Sealed dark forged inner wheel barrel (open-ended cylinder + deep inner bulkhead behind rotor)
  const barrelGeo = new THREE.CylinderGeometry(rimBeadR, rimBeadR, hw * 1.84, 48, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, mats.barrelMat);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  g.add(barrel);

  // Deep inner backing bulkhead disc sealing the tire cavity behind the brake rotor
  const backDiscGeo = new THREE.CircleGeometry(rimBeadR, 48);
  backDiscGeo.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
  const backDisc = new THREE.Mesh(backDiscGeo, mats.barrelMat);
  backDisc.position.x = s * (hw * 0.06);
  g.add(backDisc);

  // 2) Stepped machined forged outer rim lip, recessed inner bead flange & livery accent pinstripe
  const outerLipGeo = new THREE.TorusGeometry(R * 0.728, R * 0.024, 14, 56);
  outerLipGeo.rotateY(Math.PI / 2);
  const outerLip = new THREE.Mesh(outerLipGeo, mats.rimMetalMat);
  outerLip.position.x = s * (hw * 0.87);
  g.add(outerLip);

  const innerLipGeo = new THREE.TorusGeometry(R * 0.692, R * 0.017, 12, 56);
  innerLipGeo.rotateY(Math.PI / 2);
  const innerLip = new THREE.Mesh(innerLipGeo, mats.spokeDarkMat);
  innerLip.position.x = s * (hw * 0.79);
  g.add(innerLip);

  const pinstripeGeo = new THREE.TorusGeometry(R * 0.708, R * 0.0052, 8, 56);
  pinstripeGeo.rotateY(Math.PI / 2);
  const pinstripe = new THREE.Mesh(pinstripeGeo, mats.rimAccentMat);
  pinstripe.position.x = s * (hw * 0.858);
  g.add(pinstripe);

  // 3) Recessed forged central hub bell + 10 tapered, beveled 3D forged Y-split spokes
  const hubGeo = new THREE.CylinderGeometry(R * 0.205, R * 0.245, hw * 0.28, 32);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, mats.spokeDarkMat);
  hub.position.x = s * (hw * 0.59);
  g.add(hub);

  // Tapered CNC-forged spoke blade profile (wider at hub root, sleek taper along barrel, flared rim foot)
  const spokeLen = R * 0.50;
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.0155, 0);
  spokeShape.lineTo(0.0155, 0);
  spokeShape.lineTo(0.0085, spokeLen * 0.82);
  spokeShape.lineTo(0.0140, spokeLen);
  spokeShape.lineTo(-0.0140, spokeLen);
  spokeShape.lineTo(-0.0085, spokeLen * 0.82);
  spokeShape.closePath();

  const spokeBodyGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.003,
    bevelSegments: 2
  });
  spokeBodyGeo.translate(0, -spokeLen * 0.5, -0.009);
  spokeBodyGeo.rotateY(Math.PI / 2);

  // Subtle machined titanium front accent ridge tapering along spoke center
  const ribShape = new THREE.Shape();
  ribShape.moveTo(-0.0045, 0);
  ribShape.lineTo(0.0045, 0);
  ribShape.lineTo(0.0024, spokeLen * 0.92);
  ribShape.lineTo(-0.0024, spokeLen * 0.92);
  ribShape.closePath();
  const spokeRibGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 0.004, bevelEnabled: false });
  spokeRibGeo.translate(0, -spokeLen * 0.46, -0.002);
  spokeRibGeo.rotateY(Math.PI / 2);

  const numPairs = 5;
  for (let i = 0; i < numPairs; i++) {
    const baseAngle = (i / numPairs) * Math.PI * 2;
    for (const sideSign of [-1, 1]) {
      const a = baseAngle + sideSign * 0.21;
      const pivot = new THREE.Group();
      pivot.rotation.x = a;

      const spoke = new THREE.Mesh(spokeBodyGeo, mats.spokeDarkMat);
      spoke.position.set(s * (hw * 0.712), R * 0.442, sideSign * 0.015);
      spoke.rotation.z = -s * 0.25;
      spoke.rotation.x = sideSign * 0.14;
      spoke.castShadow = true;
      pivot.add(spoke);

      const rib = new THREE.Mesh(spokeRibGeo, mats.rimMetalMat);
      rib.position.set(s * (hw * 0.728), R * 0.442, sideSign * 0.015);
      rib.rotation.z = -s * 0.25;
      rib.rotation.x = sideSign * 0.14;
      pivot.add(rib);

      g.add(pivot);
    }
  }

  // 4) Precision 3D Cross-Drilled Carbon-Ceramic Brake Rotor + Vented Edge + Thermal Glow Ring
  const rotorR = R * 0.565;
  const rotorX = s * (hw * 0.34);

  const rotorEdgeGeo = new THREE.CylinderGeometry(rotorR, rotorR, 0.026, 40, 1, true);
  rotorEdgeGeo.rotateZ(Math.PI / 2);
  const rotorEdge = new THREE.Mesh(rotorEdgeGeo, mats.spokeDarkMat);
  rotorEdge.position.x = rotorX;
  g.add(rotorEdge);

  const rotorFaceGeo = new THREE.CircleGeometry(rotorR, 44);
  rotorFaceGeo.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
  const rotorFace = new THREE.Mesh(rotorFaceGeo, mats.brakeRotorMat);
  rotorFace.position.x = rotorX + s * 0.014;
  g.add(rotorFace);

  const glowGeo = new THREE.RingGeometry(rotorR * 0.50, rotorR * 0.96, 36);
  glowGeo.rotateY(Math.PI / 2);
  const glow = new THREE.Mesh(glowGeo, mats.brakeGlowMat);
  glow.position.x = rotorX + s * 0.018;
  g.add(glow);

  // 5) Sculpted Curved 3D 6-Piston CNC Monoblock Brake Caliper + Recessed Dark Rib Channel + Flush Bolts
  const calGroup = new THREE.Group();
  const calInnerR = rotorR * 0.62;
  const calOuterR = rotorR * 1.03;
  const calSpan = 0.92;
  const calCenterA = w.isFront ? -Math.PI * 0.72 : -Math.PI * 0.28;
  const calShape = new THREE.Shape();
  calShape.absarc(0, 0, calOuterR, calCenterA - calSpan * 0.5, calCenterA + calSpan * 0.5, false);
  calShape.absarc(0, 0, calInnerR, calCenterA + calSpan * 0.5, calCenterA - calSpan * 0.5, true);
  calShape.closePath();

  const calGeo = new THREE.ExtrudeGeometry(calShape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 3,
    curveSegments: 24
  });
  calGeo.translate(0, 0, -0.028);
  calGeo.rotateY(Math.PI / 2);

  const calMesh = new THREE.Mesh(calGeo, mats.caliperMat);
  calMesh.position.x = rotorX + s * 0.012;
  calMesh.castShadow = true;
  calGroup.add(calMesh);

  // Crisp dark machined stiffening rib & stencil channel across the curved outer face of the caliper
  const ribArcShape = new THREE.Shape();
  ribArcShape.absarc(0, 0, rotorR * 0.89, calCenterA - calSpan * 0.38, calCenterA + calSpan * 0.38, false);
  ribArcShape.absarc(0, 0, rotorR * 0.79, calCenterA + calSpan * 0.38, calCenterA - calSpan * 0.38, true);
  ribArcShape.closePath();
  const calRibGeo = new THREE.ExtrudeGeometry(ribArcShape, { depth: 0.008, bevelEnabled: false, curveSegments: 20 });
  calRibGeo.translate(0, 0, -0.004);
  calRibGeo.rotateY(Math.PI / 2);
  const calRib = new THREE.Mesh(calRibGeo, mats.spokeDarkMat);
  calRib.position.x = rotorX + s * 0.048;
  calGroup.add(calRib);

  // 4 flush recessed titanium monoblock bridge bolts (seated cleanly inside the dark rib channel)
  for (let k = -1.5; k <= 1.5; k += 1.0) {
    const ba = calCenterA + k * 0.21;
    const br = rotorR * 0.84;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.012, 8), mats.metalMat);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(rotorX + s * 0.051, Math.sin(ba) * br, -Math.cos(ba) * br);
    calGroup.add(bolt);
  }
  g.add(calGroup);

  // 6) Precision Machined Titanium 6-Point Center-Lock Nut + Stepped Collar + Recessed Socket
  const collarGeo = new THREE.CylinderGeometry(
    s > 0 ? R * 0.168 : R * 0.145,
    s > 0 ? R * 0.145 : R * 0.168,
    0.032, 28
  );
  collarGeo.rotateZ(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, mats.rimMetalMat);
  collar.position.x = s * (hw * 0.71);
  g.add(collar);

  const nutX = hw * 0.75;
  const nutBaseGeo = new THREE.CylinderGeometry(
    s > 0 ? R * 0.120 : R * 0.104,
    s > 0 ? R * 0.104 : R * 0.120,
    0.040, 6
  );
  nutBaseGeo.rotateZ(Math.PI / 2);
  const nut = new THREE.Mesh(nutBaseGeo, mats.metalMat);
  nut.position.x = s * nutX;
  g.add(nut);

  // Chamfered outer hex bevel cap + recessed machined dark hex socket + central axle spindle pin
  const nutBevelGeo = new THREE.CylinderGeometry(
    s > 0 ? R * 0.104 : R * 0.082,
    s > 0 ? R * 0.082 : R * 0.104,
    0.012, 6
  );
  nutBevelGeo.rotateZ(Math.PI / 2);
  const nutBevel = new THREE.Mesh(nutBevelGeo, mats.rimMetalMat);
  nutBevel.position.x = s * (nutX + 0.026);
  g.add(nutBevel);

  const socketGeo = new THREE.CylinderGeometry(R * 0.056, R * 0.056, 0.004, 6);
  socketGeo.rotateZ(Math.PI / 2);
  const socket = new THREE.Mesh(socketGeo, mats.barrelMat);
  socket.position.x = s * (nutX + 0.0325);
  g.add(socket);

  const lockRingGeo = new THREE.TorusGeometry(R * 0.098, R * 0.009, 10, 28);
  lockRingGeo.rotateY(Math.PI / 2);
  const lockRing = new THREE.Mesh(lockRingGeo, mats.lugNutMat);
  lockRing.position.x = s * (nutX + 0.018);
  g.add(lockRing);

  const pinGeo = new THREE.CylinderGeometry(R * 0.024, R * 0.024, 0.008, 16);
  pinGeo.rotateZ(Math.PI / 2);
  const pin = new THREE.Mesh(pinGeo, mats.metalMat);
  pin.position.x = s * (nutX + 0.0345);
  g.add(pin);

  return { group: g, nut, cal: calGroup, glow, barrel };
}

// Sculpted Formula Driver Helmet + Iridescent Iridium Mirror Visor + Carbon HANS Collar
function buildDriverAssembly(livery) {
  const g = new THREE.Group();
  g.name = 'driverAssembly';
  // Cockpit position in car-local space (+Z forward, +Y up)
  g.position.set(0, 0.74, -0.05);

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: livery.primary,
    metalness: 0.32,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    ior: 1.50,
    envMapIntensity: 0.95
  });
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: livery.secondary,
    metalness: 0.18,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.15
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: '#0c1526',
    metalness: 0.95,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    iridescence: 0.92,
    iridescenceIOR: 1.42,
    envMapIntensity: 1.95
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#0d1016', roughness: 0.72, metalness: 0.15 });
  const suitMat = new THREE.MeshStandardMaterial({ color: '#11141a', roughness: 0.88, metalness: 0.03 });

  // Aero helmet shell
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.132, 32, 24), shellMat);
  helmet.scale.set(0.96, 1.02, 1.18);
  helmet.castShadow = true;
  g.add(helmet);

  // Sculpted front chin intake vent
  const chinVent = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.022, 0.028), trimMat);
  chinVent.position.set(0, -0.048, 0.148);
  chinVent.rotation.x = 0.25;
  g.add(chinVent);

  // Crest aero stripe on helmet crown
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.032, 0.22), stripeMat);
  crest.position.set(0, 0.118, -0.015);
  crest.rotation.x = 0.12;
  g.add(crest);

  // Rear aero spoiler lip on helmet
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.078), stripeMat);
  spoiler.position.set(0, 0.02, -0.145);
  spoiler.rotation.x = -0.28;
  g.add(spoiler);

  // Curved iridescent iridium mirror visor (oriented toward +Z)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.1355, 28, 12, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.38, Math.PI * 0.19),
    visorMat
  );
  visor.scale.set(0.965, 1.02, 1.19);
  visor.rotation.y = -Math.PI * 0.5;
  g.add(visor);

  // Visor brow strip (sponsor band)
  const brow = new THREE.Mesh(
    new THREE.SphereGeometry(0.1368, 24, 6, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.335, Math.PI * 0.046),
    stripeMat
  );
  brow.scale.set(0.965, 1.02, 1.19);
  brow.rotation.y = -Math.PI * 0.5;
  g.add(brow);

  // Dark rubber visor gasket border
  const gasket = new THREE.Mesh(
    new THREE.SphereGeometry(0.1342, 24, 6, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.37, Math.PI * 0.21),
    trimMat
  );
  gasket.scale.set(0.964, 1.02, 1.188);
  gasket.rotation.y = -Math.PI * 0.5;
  g.add(gasket);

  // Carbon HANS collar & race suit shoulders inside cockpit
  const hans = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 10, 24, Math.PI * 1.25), trimMat);
  hans.rotation.x = Math.PI / 2;
  hans.rotation.z = Math.PI * 0.88;
  hans.position.set(0, -0.095, -0.01);
  g.add(hans);

  const shoulders = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.14, 18), suitMat);
  shoulders.scale.set(1.18, 1, 0.85);
  shoulders.position.set(0, -0.145, -0.02);
  g.add(shoulders);

  return { group: g, shellMat, stripeMat };
}

export async function createFormulaVehicle({ liveryKey = 'obsidianVolt', finishKey = 'gloss', compoundKey = null } = {}) {
  const livery = LIVERIES[liveryKey] || LIVERIES.obsidianVolt;
  const raw = await loadBaseGLB();

  // Root container oriented so Nose = +Z, Up = +Y, Wheels rest cleanly on Y = 0
  const root = new THREE.Group();
  root.name = 'formulaVehicle';

  const chassisPivot = new THREE.Group();
  // GLB has nose along -X; rotating +PI/2 around Y maps -X -> +Z, +Z -> +X (left), -Z -> -X (right)!
  chassisPivot.rotation.y = Math.PI / 2;
  chassisPivot.add(raw);
  root.add(chassisPivot);

  root.updateMatrixWorld(true);
  const initBox = new THREE.Box3().setFromObject(chassisPivot);
  // Seat wheels precisely on y = 0.000
  chassisPivot.position.y = -initBox.min.y;
  // Center X cleanly
  const initCenter = initBox.getCenter(new THREE.Vector3());
  chassisPivot.position.x = -initCenter.x;
  root.updateMatrixWorld(true);

  const rootInv = root.matrixWorld.clone().invert();

  // Materials
  const paintMats = {
    body: createBodyPaintMaterial(livery, finishKey, 'body'),
    frontWing: createBodyPaintMaterial(livery, finishKey, 'frontWing'),
    rearWing: createBodyPaintMaterial(livery, finishKey, 'rearWing'),
    endplate: createBodyPaintMaterial(livery, finishKey, 'endplate'),
    aero: createBodyPaintMaterial(livery, finishKey, 'aero')
  };
  const carbonGloss = createCarbonMaterial('structural');
  const carbonMatte = createCarbonMaterial('matte');
  const rimMat = createForgedRimMaterial(livery.secondary);
  const brakeRotorMat = createBrakeRotorMaterial();
  const exhaustMat = createHeatBluedExhaustMaterial();
  const metalMat = createMetalHardwareMaterial();
  const screenMat = createSteeringScreenMaterial();
  const rainLightMat = createRainLightMaterial();
  let tyreMat = createTyreMaterial(compoundKey || livery.compound);

  const barrelMat = new THREE.MeshStandardMaterial({
    color: '#0a0d12',
    roughness: 0.62,
    metalness: 0.35,
    side: THREE.DoubleSide
  });
  const spokeDarkMat = new THREE.MeshPhysicalMaterial({
    color: '#1b2029',
    metalness: 0.86,
    roughness: 0.26,
    clearcoat: 0.35,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.95
  });
  const rimMetalMat = new THREE.MeshStandardMaterial({
    color: '#6b7585',
    metalness: 0.92,
    roughness: 0.20,
    envMapIntensity: 1.25
  });
  const rimAccentMat = new THREE.MeshStandardMaterial({
    color: livery.secondary,
    metalness: 0.32,
    roughness: 0.22,
    envMapIntensity: 1.0
  });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: livery.caliper,
    metalness: 0.42,
    roughness: 0.20,
    clearcoat: 0.90,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25
  });
  const lugNutMat = new THREE.MeshStandardMaterial({
    color: livery.secondary,
    metalness: 0.85,
    roughness: 0.22,
    envMapIntensity: 1.35
  });
  const brakeGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.8, 0.48, 0.05),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const tyreMeshes = [];
  const wheelPivots = [];
  const wheelInfos = [];

  // Traverse and upgrade every single mesh in the CC BY 4.0 Formula F226 model
  raw.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const matName = obj.material?.name || '';
    const parentName = obj.parent?.name || '';
    const meshToCar = rootInv.clone().multiply(obj.matrixWorld);

    // Clone geometry per instance so cached GLB clone stays untouched
    const g = obj.geometry.clone();
    obj.geometry = g;

    if (matName === 'BodyLivery' || matName === 'material_0') {
      bakeCarLocalPositions(g, meshToCar);
      obj.material = paintMats.body;
    } else if (matName === 'FrontWingLivery') {
      bakeCarLocalPositions(g, meshToCar);
      obj.material = paintMats.frontWing;
    } else if (matName === 'RearWingLivery') {
      bakeCarLocalPositions(g, meshToCar);
      obj.material = paintMats.rearWing;
    } else if (matName === 'FrontEndplateLivery' || matName === 'RearEndplateLivery') {
      bakeCarLocalPositions(g, meshToCar);
      obj.material = paintMats.endplate;
    } else if (matName === 'AeroLivery') {
      bakeCarLocalPositions(g, meshToCar);
      obj.material = paintMats.aero;
    } else if (matName === 'Tyre') {
      const info = generateWheelUVs(g, meshToCar);
      obj.material = tyreMat;
      tyreMeshes.push(obj);
      wheelInfos.push({
        ...info,
        isRight: parentName.includes('right'),
        isFront: parentName.includes('front'),
        name: parentName
      });
    } else if (matName === 'Cover') {
      // Replaced by precision full-diameter 18" forged multi-spoke wheel & sealed barrel rig
      // (the GLB's Cover disc is 0.195m vs 0.268m tire bead, which caused the inner-bead gap)
      obj.visible = false;
      obj.material = rimMat;
    } else if (matName === 'Metal') {
      if (parentName.includes('wheel')) {
        // Replaced by precision machined titanium center-lock nut assembly
        obj.visible = false;
      } else if (parentName === 'exhaust') {
        generateExhaustUVs(g, meshToCar);
        obj.material = exhaustMat;
      } else {
        obj.material = metalMat;
      }
    } else if (matName === 'Screen') {
      obj.material = screenMat;
      obj.castShadow = false;
    } else if (matName === 'Redlight') {
      obj.material = rainLightMat;
      obj.castShadow = false;
    } else if (matName.startsWith('Carbon')) {
      generateBoxUVs(g, meshToCar, parentName.includes('cockpit') ? 9.0 : 6.5);
      obj.material = parentName.includes('cockpit') ? carbonMatte : carbonGloss;
    } else {
      generateBoxUVs(g, meshToCar, 6.5);
      obj.material = carbonGloss;
    }
  });

  // Build precision 3D 18-inch forged multi-spoke wheel, sealed barrel, brake rotor, caliper & center-lock nut
  const wheelMats = {
    barrelMat,
    spokeDarkMat,
    rimMetalMat,
    rimAccentMat,
    brakeRotorMat,
    brakeGlowMat,
    caliperMat,
    lugNutMat,
    metalMat
  };
  for (const w of wheelInfos) {
    const rig = buildForgedWheelAssembly(w, wheelMats);
    root.add(rig.group);
    wheelPivots.push({ info: w, ...rig });
  }

  // Add sculpted Driver Helmet + Iridescent Iridium Mirror Visor + HANS Collar inside cockpit
  const driver = buildDriverAssembly(livery);
  root.add(driver.group);

  // Grounded multi-layer contact AO shadow directly under floor, front wing & 4 tire patches
  if (!_contactTex) _contactTex = createContactShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 6.25),
    new THREE.MeshBasicMaterial({
      map: _contactTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.004, 0.12);
  shadowPlane.renderOrder = 2;
  root.add(shadowPlane);

  let curLivery = livery;
  let curFinish = finishKey;

  return {
    root,
    wheelInfos,
    shadowPlane,
    rainLightMat,
    setLivery(key) {
      const liv = LIVERIES[key];
      if (!liv) return;
      curLivery = liv;
      for (const m of Object.values(paintMats)) updateBodyPaintLivery(m, liv, curFinish);
      caliperMat.color.set(liv.caliper);
      lugNutMat.color.set(liv.secondary);
      rimAccentMat.color.set(liv.secondary);
      driver.shellMat.color.set(liv.primary);
      driver.stripeMat.color.set(liv.secondary);
      this.setCompound(liv.compound);
    },
    setFinish(fKey) {
      curFinish = fKey;
      for (const m of Object.values(paintMats)) updateBodyPaintLivery(m, curLivery, curFinish);
    },
    setCompound(hex) {
      tyreMat = createTyreMaterial(hex);
      for (const m of tyreMeshes) m.material = tyreMat;
    },
    setBrakeHeat(t) {
      const g = THREE.MathUtils.clamp(t, 0, 1);
      brakeGlowMat.opacity = g * 0.88;
      brakeGlowMat.color.setRGB(2.0 + g * 2.2, 0.32 + g * 0.65, 0.04 + g * 0.12);
    }
  };
}
