import { BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { SQUARES, centreOf } from '../field/layout.js';
import { POSE } from '../field/sod-pose.js';
import { liftOf } from '../field/sod-shape.js';
import { FLAG } from '../play/pick.js';

// Plain stand-ins until the flags are built.
export function createStandIns(scene) {
  const iron = new MeshStandardNodeMaterial({ color: 0x2a2018, roughness: 0.7, metalness: 0.4 });
  const rod = new CylinderGeometry(0.008, 0.008, FLAG.high, 8);
  const cloth = new BufferGeometry();
  cloth.setAttribute('position', new BufferAttribute(new Float32Array([0, FLAG.high, 0, 0, FLAG.high - 0.13, 0, FLAG.wide, FLAG.high - 0.065, 0.02]), 3));
  cloth.computeVertexNormals();
  const red = new MeshStandardNodeMaterial({ color: 0x7a1109, roughness: 0.9, side: DoubleSide });

  const flags = [];
  for (let square = 0; square < SQUARES; square++) {
    const [x, z] = centreOf(square);
    const flag = new Group();
    const stick = new Mesh(rod, iron);
    stick.position.y = FLAG.high / 2;
    flag.add(stick, new Mesh(cloth, red));
    flag.position.set(x, 0, z);
    flag.visible = false;
    flag.traverse((mesh) => Object.assign(mesh, { castShadow: true, receiveShadow: true }));
    scene.add(flag);
    flags.push(flag);
  }

  return {
    warm() {
      for (const flag of flags) flag.visible = true;
    },
    update(stage, poses) {
      for (let square = 0; square < SQUARES; square++) {
        flags[square].visible = stage.board.isFlagged(square);
        flags[square].position.y = poses[square * POSE + 1] + 0.05 - liftOf(square);
      }
    },
  };
}
