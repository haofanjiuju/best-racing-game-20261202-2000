// Sunset GP — a top-down arcade circuit racer. Every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race. */
export const LAPS = 3;

/** Half the track's width, in pixels. */
export const TRACK_HALF = 56;

/** The circuit's centreline, as control points for a closed Catmull-Rom spline. A long main
 * straight, a fast right kink, a tight hairpin, an S-bend and a sweeping last corner back onto
 * the straight — a shape you can recognise from one screenshot. */
export const TRACK_POINTS = [
  [230, 560], [210, 380], [260, 220], [430, 130], [640, 110],
  [850, 120], [1010, 190], [1050, 450], [915, 505], [780, 465],
  [700, 600], [560, 640], [380, 630],
];

export const CAR = {
  length: 34,
  width: 18,
  /** px/s^2 of engine acceleration on tarmac. */
  accel: 400,
  /** px/s^2 of braking. */
  brake: 760,
  /** Top speed on tarmac, px/s. */
  topSpeed: 460,
  /** Top speed on grass, px/s. */
  grassTopSpeed: 200,
  /** Top reverse speed, px/s. */
  reverseTop: 150,
  /** Steering rate at full lock, rad/s, scaled by speed. */
  steerRate: 2.9,
  /** Extra drag on grass, 1/s. */
  grassDrag: 1.15,
  /** Rolling drag on tarmac, 1/s. */
  drag: 0.22,
};

/** The four drivers: the player plus three rivals. */
export const DRIVERS = [
  { name: 'YOU', color: '#e5383b', dark: '#8f1d20', number: '7', skill: 1.0, human: true },
  { name: 'NOVA', color: '#2f7fe0', dark: '#174a8f', number: '12', skill: 0.985, human: false },
  { name: 'PIKA', color: '#f2b705', dark: '#8a6a00', number: '23', skill: 0.965, human: false },
  { name: 'VIOLET', color: '#8b46e0', dark: '#4c1d8f', number: '44', skill: 0.945, human: false },
];

export const PALETTE = {
  backdrop: '#1c2b1a',
  grassA: '#3f7a33',
  grassB: '#37702c',
  grassPatch: '#2f6126',
  asphalt: '#3a3d44',
  asphaltEdge: '#e8e8e8',
  centreLine: '#f2c94c',
  curbRed: '#d43d2f',
  curbWhite: '#f5f2ea',
  startLine: '#f5f2ea',
  panel: 'rgba(12, 16, 24, 0.78)',
  text: '#f2f4f6',
  muted: '#aab2bd',
  accent: '#f2b705',
  dust: 'rgba(214, 196, 150, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-gp.best-ms';
