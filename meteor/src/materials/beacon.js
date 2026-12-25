import { MeshStandardNodeMaterial } from 'three/webgpu';
import { cos, float, max, positionWorld, uniform, vec3 } from 'three/tsl';

export function createBeaconMaterial(fields, pieces) {
  const time = uniform(0);
  const material = new MeshStandardNodeMaterial();
  material.positionNode = pieces.nodes().position();
  const pulse = max(0, cos(time.mul(Math.PI / 2))).pow(8).mul(9).add(float(0.7));
  material.colorNode = vec3(0.05, 0.045, 0.035);
  material.roughnessNode = float(0.12);
  material.metalnessNode = float(0);
  material.emissiveNode = vec3(1, 0.72, 0.36).mul(pulse).mul(fields.lamps.on(positionWorld.xz));
  return { material, update(now) { time.value = now; } };
}
