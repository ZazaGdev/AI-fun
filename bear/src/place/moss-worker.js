import { growMoss } from './moss-grow.js';

onmessage = ({ data }) => {
  const pieces = growMoss(data.things, data.feet);
  postMessage(pieces, pieces.map((piece) => piece.data.buffer));
};
