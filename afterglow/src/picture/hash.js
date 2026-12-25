export function hash(n, i) {
  let x = Math.imul(n + 1, 0x27d4eb2d) ^ Math.imul(i + 0x9e37, 0x165667b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
