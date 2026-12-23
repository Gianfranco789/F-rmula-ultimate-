// Parte los autos de Blender (tools/modelos/*_completo.glb) en dos: el de carrera y el de máximo detalle (_hero), que solo usa el Garaje.
// npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer && node tools/partir-autos.mjs tools/modelos game/assets
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { prune, reorder } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import fs from 'fs';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const A = process.argv[2], O = process.argv[3], es = n => /^(hero__|wheel_hero)/.test(n);
for (const f of ['car_f1', 'car_f2']) for (const hero of [false, true]) {
  const d = await io.read(`${A}/${f}_completo.glb`); let k = 0; for (const n of d.getRoot().listNodes()) if (n.getMesh() && es(n.getName()) !== hero) { if (n.listChildren().length) console.log('hijos', n.getName()); n.dispose(); k++; }
  await d.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true })); d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const o = `${O}/${f}${hero ? '_hero' : ''}.glb`; await io.write(o, d); console.log(o, fs.statSync(o).size >> 10, 'KB', d.getRoot().listNodes().length, 'nodos', 'fuera', k);
}
