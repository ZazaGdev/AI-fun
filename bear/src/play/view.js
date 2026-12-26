import { Euler, Vector3 } from 'three/webgpu';
import { FOV } from '../body/gait.js';
import { turnToDay, turnToWorld } from '../fish/space.js';

const held = (value, most) => Math.min(most, Math.max(-most, value));

export function viewOf(pose, look = { yaw: 0, pitch: 0 }) {
  const { head } = pose;
  const [down, up] = pose.tilt ?? [-Math.PI / 2, Math.PI / 2];
  return {
    x: head.x,
    y: head.y,
    z: head.z,
    yaw: head.yaw + held(look.yaw, pose.look.yaw),
    pitch: Math.min(up, Math.max(down, head.pitch + held(look.pitch, pose.look.pitch))),
    roll: head.roll,
    fov: FOV,
  };
}

export const forwardOf = ({ yaw, pitch }) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

// Turned round, because the rules count yaw to the right and pitch from level, the camera the other way and from a lowered head.
export function aimOf(view) {
  const [x, y, z] = turnToDay(forwardOf(view));
  return { yaw: Math.atan2(x, -z), pitch: Math.asin(y) };
}

export function rayOf(view, point, aspect) {
  const tall = Math.tan((view.fov * Math.PI) / 360);
  const way = new Vector3(point.x * tall * aspect, point.y * tall, -1).applyEuler(new Euler(view.pitch, view.yaw, view.roll, 'YXZ')).normalize();
  const [x, y, z] = turnToDay(way.toArray());
  return { yaw: Math.atan2(x, -z), pitch: Math.asin(y) };
}

export function anglesTo(from, to) {
  const [dx, dy, dz] = [to[0] - from.x, to[1] - from.y, to[2] - from.z];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export const worldOfAim = (yaw, pitch) => turnToWorld([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]);
