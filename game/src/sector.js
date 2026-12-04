// The sector chart: Homeport, ten named planets, fuel caches, asteroid fields and
// nebulae. Planet positions are placed by hand so a survey route is a real decision:
// near planets pay few samples, far ones pay more and demand fuel planning. Rocks and
// star positions come from the seeded generator, so one seed always charts one sector.
import { WORLD } from './config.js';
import { intRange, range } from './random.js';

/** Homeport, the survey station every mission leaves from and must return to. */
export const HOMEPORT = { name: 'Homeport', x: 420, y: 2560, radius: 54 };

const PLANET_DEFS = [
  { name: 'Vesperine', x: 1450, y: 1650, radius: 46, samples: 3, style: 'ice', finding: 'ice geysers venting in the dark', light: '#bfe9ff', mid: '#6fb6d9', dark: '#2e5f7d' },
  { name: 'Brumel', x: 1650, y: 1420, radius: 38, samples: 4, style: 'bands', finding: 'amber storm bands circling a calm eye', light: '#ffd9a0', mid: '#d99a4e', dark: '#7d5222' },
  { name: 'Koldra', x: 2250, y: 1880, radius: 40, samples: 4, style: 'rock', finding: 'basalt plains cut by old lava channels', light: '#e8c39a', mid: '#b07a4a', dark: '#5f3c22' },
  { name: 'Anhara', x: 2350, y: 1550, radius: 52, samples: 5, style: 'crystal', ring: true, finding: 'crystal reefs ringing the equator', light: '#b8ffd9', mid: '#4ecf9a', dark: '#1f6b4a' },
  { name: 'Mirenna', x: 2600, y: 1900, radius: 48, samples: 6, style: 'ocean', moon: true, finding: 'a warm ocean under thin white cloud', light: '#a8e6ff', mid: '#3f9fd9', dark: '#1c5a85' },
  { name: 'Tavos', x: 2750, y: 1050, radius: 44, samples: 6, style: 'desert', finding: 'glass dunes left by an ancient impact', light: '#ffe3b3', mid: '#e0a75e', dark: '#8a5a28' },
  { name: 'Quillan', x: 2350, y: 650, radius: 36, samples: 6, style: 'ice', nebula: true, finding: 'frost feathers growing on dark stone', light: '#d6f2ff', mid: '#8fc3d9', dark: '#3d6b80' },
  { name: 'Lumenne', x: 1100, y: 650, radius: 34, samples: 5, style: 'ocean', nebula: true, finding: 'glowing plankton seas at the night line', light: '#b3ffe0', mid: '#4ed9b0', dark: '#1f7d5f' },
  { name: 'Sefra', x: 3400, y: 800, radius: 42, samples: 7, style: 'crystal', ring: true, finding: 'violet crystal towers in a dry sea bed', light: '#e3c8ff', mid: '#a678d9', dark: '#54307d' },
  { name: 'Dovak', x: 3550, y: 2400, radius: 50, samples: 7, style: 'volcano', finding: 'slow lava rivers feeding a black shore', light: '#ffb08a', mid: '#d95f3f', dark: '#6b2417' },
];

/** Fuel caches stay hidden until the planet they are tied to has been scanned. */
const CACHE_DEFS = [
  { x: 2680, y: 1600, linkedPlanet: 'Anhara' },
  { x: 2950, y: 1400, linkedPlanet: 'Tavos' },
  { x: 2900, y: 2250, linkedPlanet: 'Mirenna' },
];

const NEBULA_DEFS = [
  { x: 2350, y: 650, radius: 430, tint: '63, 208, 201' },
  { x: 1100, y: 650, radius: 390, tint: '217, 154, 78' },
  { x: 3150, y: 2550, radius: 340, tint: '111, 195, 255' },
];

const FIELD_DEFS = [
  { x: 1850, y: 2250, radius: 300, rocks: 24 },
  { x: 2850, y: 1850, radius: 300, rocks: 22 },
  { x: 1600, y: 900, radius: 280, rocks: 20 },
];

function buildAsteroids(random) {
  const rocks = [];
  for (const field of FIELD_DEFS) {
    for (let i = 0; i < field.rocks; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * field.radius;
      rocks.push(makeRock(random, field.x + Math.cos(angle) * dist, field.y + Math.sin(angle) * dist));
    }
  }
  for (let i = 0; i < 18; i += 1) {
    rocks.push(makeRock(random, range(random, 200, WORLD.width - 200), range(random, 200, WORLD.height - 200)));
  }
  return rocks;
}

function makeRock(random, x, y) {
  const radius = range(random, 10, 26);
  const points = [];
  const corners = intRange(random, 7, 10);
  for (let i = 0; i < corners; i += 1) {
    points.push(range(random, 0.62, 1.05));
  }
  return {
    x, y, radius, points,
    angle: random() * Math.PI * 2,
    spin: range(random, -0.25, 0.25),
    shade: range(random, 0.75, 1.1),
  };
}

function buildStars(random, count, sizeMax) {
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      size: range(random, 0.7, sizeMax),
      bright: range(random, 0.35, 1),
      twinkle: random() * Math.PI * 2,
    });
  }
  return stars;
}

/**
 * Build a fresh sector for one mission: planets unscanned and mostly unrevealed,
 * caches hidden, rocks and stars placed from the seed.
 */
export function buildSector(random) {
  const planets = PLANET_DEFS.map((def) => ({
    ...def,
    scanned: false,
    revealed: false,
    revealFade: 0,
    moonAngle: random() * Math.PI * 2,
  }));
  const caches = CACHE_DEFS.map((def) => ({ ...def, revealed: false, taken: false }));
  return {
    homeport: HOMEPORT,
    planets,
    caches,
    nebulae: NEBULA_DEFS.map((def) => ({ ...def })),
    fields: FIELD_DEFS.map((def) => ({ ...def })),
    asteroids: buildAsteroids(random),
    starsFar: buildStars(random, 420, 1.6),
    starsNear: buildStars(random, 220, 2.4),
  };
}

/** True when a point sits inside any asteroid field, where drag is heavier. */
export function insideAsteroidField(sector, x, y) {
  for (const field of sector.fields) {
    const dx = x - field.x;
    const dy = y - field.y;
    if (dx * dx + dy * dy < field.radius * field.radius) return true;
  }
  return false;
}

/** True when a point sits inside a nebula, where sensors reach less far. */
export function insideNebula(sector, x, y) {
  for (const nebula of sector.nebulae) {
    const dx = x - nebula.x;
    const dy = y - nebula.y;
    if (dx * dx + dy * dy < nebula.radius * nebula.radius) return true;
  }
  return false;
}
