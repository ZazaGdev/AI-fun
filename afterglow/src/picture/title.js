export function titleView(seconds) {
  return {
    x: 4.3 + Math.sin(seconds / 11) * 0.9,
    z: 3.3 + Math.sin(seconds / 17) * 0.25,
    eye: 2.75 + Math.sin(seconds / 13) * 0.12,
    yaw: 0.92 + Math.sin(seconds / 15) * 0.07,
    pitch: -0.16,
  };
}
