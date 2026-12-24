import { ReadbackBuffer } from 'three/webgpu';

export const [EVERY, LAG] = [2, 6];

export const copyFor = (step) => (step < LAG ? null : Math.floor((step - LAG) / EVERY) * EVERY);

// Bodies that took whatever copy came last would move differently in every run, so a step waits for the one it needs.
export function createCopies(renderer, attribute, take) {
  const spare = Array.from({ length: LAG / EVERY + 3 }, () => new ReadbackBuffer(attribute.array.byteLength));
  const arrived = new Map();
  const waiting = new Map();
  let round = 0;
  const copies = {
    data: null, from: null,
    after(step) {
      if (step % EVERY) return;
      take();
      const mine = round;
      const buffer = spare.pop() ?? new ReadbackBuffer(attribute.array.byteLength);
      waiting.set(step, renderer.getArrayBufferAsync(attribute, buffer).then(({ buffer: bytes }) => {
        const data = new Float32Array(bytes.slice(0));
        buffer.release();
        spare.push(buffer);
        if (mine !== round) return;
        waiting.delete(step);
        arrived.set(step, data);
      }));
    },
    ready(step) {
      const need = copyFor(step);
      if (need === null) return true;
      if (copies.from === need) return true;
      if (!arrived.has(need)) return false;
      copies.data = arrived.get(need);
      copies.from = need;
      for (const old of arrived.keys()) if (old <= need) arrived.delete(old);
      return true;
    },
    wait: (step) => waiting.get(copyFor(step)),
    restart() {
      round++;
      arrived.clear();
      waiting.clear();
      copies.data = null;
      copies.from = null;
    },
  };
  return copies;
}
