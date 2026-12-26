export function titleView(seconds) {
  return {
    x: 2.1 + Math.sin(seconds / 11) * 0.45,
    z: 3.5 + Math.sin(seconds / 17) * 0.2,
    eye: 2.4 + Math.sin(seconds / 13) * 0.1,
    // Turned this far, or the hanging bullet would be lost in the white behind the words.
    yaw: 1.1 + Math.sin(seconds / 15) * 0.06,
    pitch: -0.12,
  };
}
