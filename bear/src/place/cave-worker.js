import { buildCave } from './cave.js';

onmessage = () => {
  const mesh = buildCave();
  postMessage(mesh, [mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer, mesh.open.buffer, mesh.crack.buffer]);
};
