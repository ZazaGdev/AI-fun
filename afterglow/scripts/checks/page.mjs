import { GAME } from '../serve-frame.mjs';
import { playByHand } from './hand.mjs';

export async function page({ open, size }, out) {
  await playByHand(await open(`${GAME}#check`), 'page', size, out, null);
}
