import { FIRST_TRAIN } from '../sim/levels/first-train.js';

// Only what stands inside the room can throw a shadow worth seeing.
export const OCCLUDERS = FIRST_TRAIN.boxes.filter((box) => ['column', 'kiosk', 'lift'].includes(box.kind));

// In metres. Not zero, because a shadow edge must be soft, and only a way past a corner is shorter than this.
export const SOFT = 0.14;

export function seen(p, q) {
  const long = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  let light = 1;
  for (const { min, max } of OCCLUDERS) {
    let near = 0;
    let far = 1;
    for (let axis = 0; axis < 3; axis++) {
      const way = q[axis] - p[axis] || 1e-5;
      const a = (min[axis] - p[axis]) / way;
      const b = (max[axis] - p[axis]) / way;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    const through = Math.min(1, Math.max(0, ((far - near) * long) / SOFT));
    light *= 1 - through * through * (3 - 2 * through);
  }
  return light;
}

const vec = (v) => `vec3(${v.map((n) => n.toFixed(3)).join(', ')})`;

export const SHADOW_GLSL = `
const int BOX_COUNT = ${OCCLUDERS.length};
const vec3 BOX_MIN[BOX_COUNT] = vec3[BOX_COUNT](${OCCLUDERS.map((box) => vec(box.min)).join(', ')});
const vec3 BOX_MAX[BOX_COUNT] = vec3[BOX_COUNT](${OCCLUDERS.map((box) => vec(box.max)).join(', ')});

float seen(vec3 p, vec3 q) {
  vec3 way = q - p;
  float long_ = length(way);
  way = mix(way, vec3(1e-5), vec3(equal(way, vec3(0.0))));
  vec3 inv = 1.0 / way;
  float light = 1.0;
  for (int i = 0; i < BOX_COUNT; i++) {
    vec3 a = (BOX_MIN[i] - p) * inv;
    vec3 b = (BOX_MAX[i] - p) * inv;
    vec3 lo = min(a, b);
    vec3 hi = max(a, b);
    float near = max(max(lo.x, lo.y), max(lo.z, 0.0));
    float far = min(min(hi.x, hi.y), min(hi.z, 1.0));
    light *= 1.0 - smoothstep(0.0, ${SOFT.toFixed(3)}, max(far - near, 0.0) * long_);
  }
  return light;
}
`;
