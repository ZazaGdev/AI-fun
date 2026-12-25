import { growRoots, mirroredRoots } from '../fur/roots.js';
import { buildPaw } from './paw-mesh.js';

onmessage = ({ data: { side, count, seed } }) => {
  const mesh = buildPaw();
  const grown = growRoots(mesh, count, seed);
  const roots = side < 0 ? mirroredRoots(grown) : grown;
  postMessage({ roots, mesh: side > 0 ? mesh : null }, [roots.buffer]);
};
