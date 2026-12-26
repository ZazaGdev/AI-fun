// Seeds and clicks chosen by hand on src/rules/board.js; tests/film.test.js holds them to what a player could do.
export const PICTURES = 60;
export const STEP = 1 / PICTURES;
// Because the plan's half second through black is one fade out and one fade in.
export const FADE = 0.25;
export const MOST_SECONDS = 55;

export const GAMES = {
  lost: {
    seed: 5,
    seconds: 23,
    moves: [
      [1.2, 'open', 41],
      [2.9, 'flag', 53],
      [4.4, 'open', 16],
      [5.9, 'flag', 23],
      [7.4, 'open', 14],
      // A guess: the 1 beside it has its mine here or on one other square.
      [9.4, 'open', 39],
    ],
    zooms: [[1.8, 3.6, 0.06], [7.6, 8.8, 0]],
    rest: [1500, 930],
    leave: [1560, 880],
  },
  won: {
    seed: 4544,
    seconds: 26,
    moves: [
      [1.2, 'open', 40],
      [2.8, 'flag', 47],
      [3.9, 'open', 58],
      [5.0, 'flag', 59],
      [6.2, 'open', 66],
      [7.7, 'open', 46],
      [8.7, 'open', 37],
      [10.3, 'open', 11],
      [11.8, 'open', 15],
      [13.3, 'flag', 34],
      [14.3, 'open', 33],
      [15.3, 'open', 43],
      [16.6, 'open', 53],
      [18.2, 'open', 35],
      [19.5, 'open', 27],
      [20.6, 'open', 36],
      [22.2, 'open', 45],
    ],
    // No further, because at one notch of the wheel and more the outer rows and the counters leave the picture.
    zooms: [[3.0, 4.6, 0.06], [18.6, 20.4, 0]],
    rest: [1500, 930],
    leave: [1520, 910],
  },
};
