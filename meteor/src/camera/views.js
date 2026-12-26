export const VIEWS = {
  terrace: { key: '1', name: 'Terrace', from: [398.6, 43.6, 22], to: [150, 6, 0], fov: 46, follow: { tilt: 17, widen: 9, film: 'terrace' } },
  street: { key: '2', name: 'Street', from: [318, 16.8, 2], to: [150, 9, 2], fov: 42, follow: { tilt: 10, widen: 4, jets: 9 } },
  // It must stand about 120 m or more from the hit, or the fire of the first seconds fills the whole view.
  roof: { key: '3', name: 'Roof', from: [276.5, 33.9, 28], to: [150, 16, 2], fov: 58, follow: { tilt: 13, widen: 6, jets: 10 } },
  promenade: { key: '4', name: 'Promenade', from: [55, 5.1, 3], to: [150, 9.5, 4], fov: 50, follow: { tilt: 4, widen: 0, jets: 8 } },
  above: { key: '5', name: 'Above', from: [-70, 95, 175], to: [165, 4, -5], fov: 45, follow: { tilt: 3, widen: 0, film: 'above' } },
};
