// Run with Node 24 in a checkout with the original Silk modules repository adjacent
// to silk-modules. Uses the original TypeScript writers without a transpiler.
import { writeFileSync } from 'node:fs'
import { writeHeaderDv } from '../../../../modules/lib/gfx/packages/gfx/src/core/framePacketHeader.ts'
import { writeMeshSync, writeLightSync } from '../../../../modules/lib/gfx/packages/gfx/src/core/framePacketMeshEncode.ts'
import { identity } from '../../../../modules/lib/gfx/packages/gfx/src/core/Mat4.ts'

const zero = { x: 0, y: 0, z: 0 }
const white = { x: 1, y: 1, z: 1 }
const point = { position: { x: 0, y: 0.75, z: 0.75 }, color: { x: 0, y: 0, z: 1 },
  intensity: 1, range: 3, showOrb: true, orbRadius: 0.125 }
const frame = { lights: [point], timeSec: 2,
  sun: { color: white, intensity: 4, directionToLight: { x: 0, y: 0, z: 1 } },
  postfx: { clustered: true, exposure: 1, bloomIntensity: 0.3, focusDist: 4, dofBlur: 0 } }
const camera = { fovYRad: 1, near: 0.01, far: 100, aspect: 1,
  target: zero, up: { x: 0, y: 1, z: 0 }, eye: { x: 0, y: 0, z: 3 },
  viewProj: identity, invViewProj: identity }
function draw(geometry, x, r, g) {
  return { geometry, unlit: true,
    modelMat4: [0.7,0,0,0, 0,0.7,0,0, 0,0,0.7,0, x,0,0.5,1],
    material: { baseColor: { r, g, b: 0, a: 1 }, emissive: zero, alphaCutoff: 0,
      metallic: 0, roughness: 0.4, clearcoat: 0, clearcoatRoughness: 0.08,
      sheenColor: zero, sheenRoughness: 0, transmission: 0, ior: 1.5, thickness: 0,
      attenuationDistance: Infinity, attenuationColor: white } }
}
const view = new DataView(new ArrayBuffer(752))
writeHeaderDv(view, frame, camera, view.byteLength, 2)
for (const error of [writeMeshSync(view, 352, draw('box', -0.5, 1, 0), 0),
  writeMeshSync(view, 528, draw('sphere', 0.5, 0, 1), 1), writeLightSync(view, 704, point, 0)]) {
  if (error) throw error
}
writeFileSync(new URL('./frame.bin', import.meta.url), view)
