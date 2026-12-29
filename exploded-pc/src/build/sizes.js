// All in mm. +x front (white line, ports), +y up, +z the left glass side. Origin in the middle of the case.
// Where the makers' measures and photos of the real PC differ, these follow the photos (14 cm fans, a 42 cm radiator).

export const CASE = {
  x: 261, y: 266, z: 152,
  glass: 4,
  glassBottom: -238,
  roof: 243,
  floor: -232,
};

export const PILLAR = { from: -152, to: -86, line: -88, lineWidth: 3.6, button: { y: 99, z: -133 } };
export const PORTS = { y: -255, usbC: 35, usbA: [16, -4, -24, -44], audio: -62, bar: { from: -75, to: 50 } };
export const TOP_MESH = { x: [-233, 228], z: [-44, 126], seam: -52 };
export const RIGHT_VENTS = [{ x: [95, 212], y: [-205, 212] }, { x: [-62, 55], y: [-205, 212] }];
export const TRAY = { z: -43, to: 80 };

export const FAN140 = { size: 140, long: 142.4, deep: 28, hole: 132, hub: 48, screen: 40.6, cut: 35, screws: 124.5 };
export const FAN120 = { size: 120, long: 120, deep: 28, hole: 112, hub: 48, screen: 40.6, cut: 30, screws: 105 };

export const FANS = {
  top: [-152, -10, 132].map((x) => [x, 202, 56]),
  side: [140, -2.5, -145].map((y) => [155, y, -87]),
  bottom: [-141, 2, 145].map((x) => [x, -218, 52]),
  rear: [-244, 94, 84],
};

export const RADIATOR = { length: 458, thick: 27, wide: 140, at: [-10, 229.5, 56] };
export const HOSE = { radius: 6.5, length: 450 };

export const BOARD = { length: 244, height: 305, thick: 1.6, at: [-88, -5.5, -35.2] };
export const SOCKET = [-115, 72, -34.4];
export const PUMP = { size: 69.2, at: [-115, 72, 3] };
export const MEMORY = { x: [-49, -32], y: 62.5, length: 133.35, height: 42, thick: 8 };
export const CARD = { from: -238, to: 100, top: -8, thick: 50, back: -30, front: 102, board: 170, fan: 98, fans: [-177, -69, 39], fanZ: 36, text: { x: -170, y: -15 } };
export const DRIVE = { length: 80, width: 22, thick: 2 };
export const DRIVE_AT = [[-115, 9, -33.4], [-115, -78, -33.4]];
export const SLOTS = [-57.5, -49, -40.5, -32];

// [x0, y0, x1, y1, top in z], shared so that the collision boxes and the geometry cannot drift apart.
// Flat things under half a millimetre stay within the test's play and need no entry.
const bars = ([a, b, c, d], [e, f, g, h], top) => [[a, b, e, d, top], [g, b, c, d, top], [e, b, g, f, top], [e, h, g, d, top]];
export const SOCKET_FRAME = { outer: [-148.5, 24.5, -81.5, 125], inner: [-135.7, 51.3, -94.3, 92.7] };
export const ON_BOARD = {
  io: [-210, -6, -176, 140, 6],
  vrmLeft: [-175, 28, -151, 128, -6],
  vrmTop: [-168, 129, -62, 146, -8],
  chokes: [-78, 28, -67, 118, -25],
  caps: [-66.5, 30, -61.5, 116, -27],
  pcie1: [-164, -16, -75, -8, -30],
  pcie2: [-164, -129, -75, -121, -23.4],
  chipset: [-33, -116, 22, -61, -26.4],
  atx: [23, 11, 33, 63, -21],
  eps: [-196, 141, -171, 147, -23],
  sata: [22, -140, 34, -88, -24],
  audio: [-206, -152, -186, -72, -27],
  headers: [-150, -157, 18, -150, -28],
  m2a: [-74, -1, -66, 19, -32.5],
  m2b: [-74, -88, -66, -68, -32.5],
  standA: [-162, 4, -156, 14, -32.5],
  standB: [-162, -83, -156, -73, -32.5],
};
export const BOARD_SCREWS = [[-204, -22], [-204, -62], [-204, -154], [-60, -146], [28, -150], [28, -56], [28, 142], [-56, 143], [-182, 12]];
export const SOCKET_BARS = bars(SOCKET_FRAME.outer, SOCKET_FRAME.inner, -29);
// The slots under the two sticks are only their end latches: the stick itself fills the rest.
export const FREE_SLOTS = [SLOTS[0], SLOTS[2]].map((x) => [x - 2.6, -8, x + 2.6, 134, -28]);
export const LATCHES = [SLOTS[1], SLOTS[3]].flatMap((x) => [[x - 2.6, -8, x + 2.6, -4.4, -26], [x - 2.6, 129.6, x + 2.6, 135, -26]]);
export const DISK = { at: [153.5, -181, -134], size: [147, 101.85, 26.1] };
export const SUPPLY = { at: [-183, -157, -104], size: [150, 150, 86] };

// Openings in the board tray [x0, y0, x1, y1]; the collision box of the tray is open where a cable goes through.
export const TRAY_SLOTS = {
  pins24: [42, -12, 66, 62], upper: [42, 96, 66, 176], lower: [42, -128, 66, -52],
  cpu: [-190, 162, -112, 178], top: [-60, 162, 14, 178], card: [-168, -188, -90, -170], floor: [-30, -188, 36, -170],
};
export const CABLE_SLOTS = [TRAY_SLOTS.pins24, TRAY_SLOTS.cpu, TRAY_SLOTS.card].map(([a, b, c, d]) => [a + 1.5, b + 1.5, c - 1.5, d - 1.5]);

export const HOSE_CLIP = { wide: 10, deep: 15 };
export const HOSES = [
  [[-80.4, 84, 9], [-70, 84, 9], [-58, 82, 24], [-38, 72, 62], [-6, 60, 98], [36, 63, 117], [86, 94, 122], [138, 142, 114], [194, 170, 82], [215, 178, 52], [211, 216, 40]],
  [[-80.4, 62, 9], [-70, 62, 9], [-58, 59, 25], [-38, 48, 62], [-6, 38, 96], [40, 44, 118], [94, 82, 128], [150, 130, 118], [196, 162, 98], [216, 180, 74], [211, 216, 66]],
];

// `spread` is the direction the wires of a bundle lie side by side, `half` what one bundle claims about its middle line.
export const CABLES = {
  atx: {
    wires: [12, 2], gap: 3.4, spread: [0, 1, 0], half: [4.5, 21, 4.5], plug: [22, 12, -21, 36, 62, -9], end: [-108, -138, -106],
    course: [[29, 37, -10], [34, 37, 0], [46, 37, 0], [53.5, 37, -16], [54, 37, -44], [53, 34, -66], [30, -6, -90], [-20, -74, -100], [-70, -126, -106], [-100, -138, -106], [-108, -138, -106]],
  },
  eps: {
    wires: [8, 2], gap: 3.2, spread: [1, 0, 0], half: [14, 4.5, 4.5], halfAtEnd: [4.5, 13, 4.5], plug: [-197, 140, -23, -170, 148, -11], end: [-108, -104, -84],
    course: [[-183.5, 144, -12], [-183, 152, -4], [-178, 166, -12], [-172, 170, -30], [-170, 170, -52], [-158, 158, -72], [-128, 70, -80], [-96, -30, -84], [-88, -80, -84], [-97, -103, -84], [-108, -104, -84]],
  },
  card: {
    wires: [8, 2], gap: 3.1, spread: [1, 0, 0], half: [12.5, 4.5, 4.5], halfAtEnd: [4.5, 13, 4.5], plug: [-112, -19, 102, -88, -12, 114], end: [-108, -168, -126],
    course: [[-100, -15.5, 113], [-100, -19, 123], [-101, -44, 130], [-104, -108, 112], [-112, -170, 46], [-114, -181, -16], [-108, -180, -44], [-94, -178, -61], [-90, -175, -80], [-93, -172, -100], [-97, -169, -124], [-108, -168, -126]],
  },
};

