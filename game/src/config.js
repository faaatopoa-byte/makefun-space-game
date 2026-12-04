// Farlight Survey: every tuning number, layout measure and colour token in one place.
// The play view is a fixed 1280x720 logical area; the sector itself is far larger and
// the camera moves through it. Design tokens follow a survey-instrument look: deep ink
// panels, one amber signal colour, teal instrument lines, sentence-case labels.

export const VIEW = { width: 1280, height: 720 };

/** The whole chartable sector, in world units. Homeport sits in the south-west. */
export const WORLD = { width: 4000, height: 3000 };

/** Fixed simulation step: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Screen layout: the top HUD band, the mission strip, the log panel, the minimap. */
export const LAYOUT = {
  hudHeight: 64,
  stripHeight: 40,
  logX: 984,
  logY: 116,
  logWidth: 280,
  // Tall enough for the newest log entries plus the planet checklist pinned
  // under them, with the panel ending well above the prompt bar.
  logHeight: 528,
  minimapX: 16,
  minimapY: 524,
  minimapWidth: 240,
  minimapHeight: 180,
  shipAnchorX: 492,
  shipAnchorY: 392,
};

export const SHIP = {
  radius: 14,
  thrustAccel: 300,
  boostAccel: 540,
  drag: 0.22,
  fieldDrag: 0.55,
  turnRate: 6.2,
  driftTurnRate: 3.0,
  trailPoints: 110,
};

export const RESOURCES = {
  fuelMax: 100,
  oxygenMax: 100,
  hullMax: 100,
  thrustFuelPerSecond: 1.5,
  boostFuelPerSecond: 4.6,
  oxygenPerSecond: 0.22,
  routeFuelPerUnit: 0.011,
  cacheFuel: 35,
  lowFuelAt: 25,
  lowOxygenAt: 25,
  // Below this speed an empty tank ends the run; above it the ship still
  // coasts on momentum and may reach a cache or Homeport.
  driftFailSpeed: 40,
};

export const SCAN = {
  rangePad: 190,
  seconds: 1.6,
  decayPerSecond: 0.6,
  sensorRange: 560,
  nebulaSensorRange: 300,
};

export const DOCK = {
  range: 150,
  seconds: 1.2,
  maxSpeed: 95,
};

export const ASTEROID = {
  hardImpactSpeed: 140,
  damageScale: 0.06,
  maxDamage: 12,
  bounce: 0.45,
  hitCooldown: 0.5,
};

export const SCORE = {
  perSample: 25,
  perPlanet: 100,
  perFuelLeft: 2,
  perHullLeft: 1,
};

/** Colour tokens. Every colour the renderer uses comes from here or a planet entry. */
export const PALETTE = {
  space: '#070b14',
  panel: '#0d1524',
  panelSoft: '#111c30',
  edge: '#24506b',
  edgeSoft: '#1a3247',
  text: '#eef4f8',
  muted: '#9db4c4',
  faint: '#63798c',
  amber: '#f2b04c',
  teal: '#3fd0c9',
  fuel: '#f2b04c',
  oxygen: '#6fc3ff',
  samples: '#8ef0b3',
  hull: '#ff8a70',
  warn: '#ff7a5c',
  good: '#7ee08a',
  route: '#f2b04c',
  shipBody: '#e8eef4',
  shipTrim: '#f2b04c',
  cockpit: '#7fe7ff',
  homeport: '#ffd98a',
  cache: '#8ef0b3',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_NUM = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'farlight-survey.best';
