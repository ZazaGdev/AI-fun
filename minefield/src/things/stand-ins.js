import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace } from 'three/webgpu';
import { SOIL, SQUARES, centreOf } from '../field/layout.js';
import { POSE } from '../field/sod-pose.js';
import { liftOf } from '../field/sod-shape.js';
import { FLAG, PLATE } from '../play/pick.js';

// Plain stand-ins until the plates and the flags are built.
const INK = ['#1f3fd0', '#1c7a22', '#c4211c', '#12206e', '#7c1512', '#0c7a7c', '#111111', '#6d6d6d'];

function numeral(digit) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#d9d6c8';
  context.fillRect(0, 0, 256, 256);
  context.fillStyle = INK[digit - 1];
  context.font = 'bold 224px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(digit), 128, 142);
  const map = new CanvasTexture(canvas);
  Object.assign(map, { colorSpace: SRGBColorSpace, anisotropy: 8 });
  return new MeshStandardNodeMaterial({ map, roughness: 0.55, color: 0x707070 });
}

export function createStandIns(scene) {
  const plate = new PlaneGeometry(PLATE.wide, PLATE.high);
  const stake = new BoxGeometry(0.018, PLATE.up, 0.018);
  const iron = new MeshStandardNodeMaterial({ color: 0x2a2018, roughness: 0.7, metalness: 0.4 });
  const faces = INK.map((_, i) => numeral(i + 1));
  const rod = new CylinderGeometry(0.008, 0.008, FLAG.high, 8);
  const cloth = new BufferGeometry();
  cloth.setAttribute('position', new BufferAttribute(new Float32Array([0, FLAG.high, 0, 0, FLAG.high - 0.13, 0, FLAG.wide, FLAG.high - 0.065, 0.02]), 3));
  cloth.computeVertexNormals();
  const red = new MeshStandardNodeMaterial({ color: 0x7a1109, roughness: 0.9, side: DoubleSide });

  const plates = [];
  const flags = [];
  for (let square = 0; square < SQUARES; square++) {
    const [x, z] = centreOf(square);
    const sign = new Group();
    const face = new Mesh(plate, faces[0]);
    face.position.set(0, PLATE.up, 0.012);
    face.rotation.x = -0.6;
    const post = new Mesh(stake, iron);
    post.position.y = PLATE.up / 2;
    sign.add(face, post);
    sign.position.set(x, SOIL, z);
    sign.visible = false;
    const flag = new Group();
    const stick = new Mesh(rod, iron);
    stick.position.y = FLAG.high / 2;
    flag.add(stick, new Mesh(cloth, red));
    flag.position.set(x, 0, z);
    flag.visible = false;
    for (const group of [sign, flag]) {
      group.traverse((mesh) => Object.assign(mesh, { castShadow: true, receiveShadow: true }));
      scene.add(group);
    }
    plates.push({ group: sign, face });
    flags.push(flag);
  }

  return {
    // Shown for one picture at loading, because a material's first drawing stops the game for a sixth of a second.
    warm() {
      plates.forEach(({ group, face }, i) => {
        group.visible = true;
        face.material = faces[i % faces.length];
      });
      for (const flag of flags) flag.visible = true;
    },
    update(stage, poses) {
      const { board, moves, now } = stage;
      for (let square = 0; square < SQUARES; square++) {
        const move = moves.get(square);
        const number = board.numberAt(square);
        const shown = number > 0 && move && now > move.start + 0.05;
        plates[square].group.visible = Boolean(shown);
        if (shown) plates[square].face.material = faces[number - 1];
        flags[square].visible = board.isFlagged(square);
        flags[square].position.y = poses[square * POSE + 1] + 0.05 - liftOf(square);
      }
    },
  };
}
