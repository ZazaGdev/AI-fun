export const STREAMING = 0.75;

export const WOOD = {
  palm: (tall) => ({
    tall, radius: 0.16, mass: 420, carries: 24, stiff: 4e9,
    crown: { from: tall - 1.2, wide: 3, closed: 0.15, holds: 6000, most: STREAMING, swing: 1.9, lags: 0.7, hangs: 2.4 },
    root: { gives: 0.4, most: 0.22 },
  }),
  street: (tall) => ({
    tall, radius: 0.12, mass: 380, carries: 48, stiff: 1e10,
    crown: { from: tall * 0.5, wide: 2.2, closed: 0.22, holds: 11000, most: 0.4, swing: 2.6, lags: 0.6 },
    root: { gives: 0.3, most: 1.2, tears: 0.5 },
  }),
  yard: (tall) => ({
    tall, radius: 0.12, mass: 160, carries: 75, stiff: 3e9,
    crown: { from: tall * 0.5, wide: 1.6, closed: 0.22, holds: 9000, most: 0.4, swing: 2.8, lags: 0.6 },
    root: { gives: 0.35, most: 0.6 },
  }),
};
