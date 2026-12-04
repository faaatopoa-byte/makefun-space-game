// A small seeded random generator (mulberry32). The same seed always builds the same
// sector, which is what makes the screenshot scenes repeatable frame for frame.

export function createRandom(seed) {
  let state = seed | 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float between min and max, from the seeded generator. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** A random integer between min and max inclusive, from the seeded generator. */
export function intRange(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}
