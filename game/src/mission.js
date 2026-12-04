// Mission rules: resources, scanning, caches, docking, failure and score.
// One step takes the player's input for that step and returns event flags, so the
// caller can play sounds and announce changes without the rules knowing about them.
import { DOCK, RESOURCES, SCAN, SCORE } from './config.js';
import { buildSector, insideNebula } from './sector.js';
import { collideAsteroids, createShip, shipSpeed, stepShip } from './ship.js';

export const EVENT_SCAN_DONE = 1;
export const EVENT_CACHE_TAKEN = 2;
export const EVENT_HIT = 4;
export const EVENT_DOCKED = 8;
export const EVENT_FAILED = 16;
export const EVENT_SCAN_START = 32;

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_DEBRIEF = 'debrief';
export const SCREEN_FAILED = 'failed';

export function createMission(random) {
  const sector = buildSector(random);
  const state = {
    screen: SCREEN_TITLE,
    time: 0,
    fuel: RESOURCES.fuelMax,
    oxygen: RESOURCES.oxygenMax,
    hull: RESOURCES.hullMax,
    samples: 0,
    scannedCount: 0,
    log: [],
    target: null,
    scanPlanet: null,
    scanProgress: 0,
    scanning: false,
    dockProgress: 0,
    card: null,
    routeTrail: [],
    trailTimer: 0,
    failReason: '',
    score: 0,
    lowFuelWarnedAt: -99,
    scanRing: null,
    best: 0,
  };
  const ship = createShip(sector.homeport.x + 90, sector.homeport.y - 40);
  ship.angle = -0.6;

  function reset() {
    const fresh = buildSector(random);
    sector.planets = fresh.planets;
    sector.caches = fresh.caches;
    sector.asteroids = fresh.asteroids;
    ship.x = sector.homeport.x + 90;
    ship.y = sector.homeport.y - 40;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -0.6;
    ship.trail.length = 0;
    ship.particles.length = 0;
    state.time = 0;
    state.fuel = RESOURCES.fuelMax;
    state.oxygen = RESOURCES.oxygenMax;
    state.hull = RESOURCES.hullMax;
    state.samples = 0;
    state.scannedCount = 0;
    state.log = [];
    state.target = null;
    state.scanPlanet = null;
    state.scanProgress = 0;
    state.scanning = false;
    state.dockProgress = 0;
    state.card = null;
    state.routeTrail = [{ x: ship.x, y: ship.y }];
    state.trailTimer = 0;
    state.failReason = '';
    state.score = 0;
    state.scanRing = null;
    addLog('Left Homeport. The sector is uncharted.');
  }

  function clockText() {
    const total = Math.floor(state.time);
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `T+${mm}:${ss}`;
  }

  function addLog(text, planetName, samplesGained) {
    state.log.unshift({
      time: clockText(),
      text,
      planetName: planetName || '',
      samples: samplesGained || 0,
    });
  }

  function distanceTo(x, y) {
    return Math.hypot(ship.x - x, ship.y - y);
  }

  /** Fuel a straight run to a point would roughly burn, for the route readout. */
  function estimateRouteFuel(x, y) {
    return Math.max(1, Math.round(distanceTo(x, y) * RESOURCES.routeFuelPerUnit));
  }

  function setTarget(target) {
    state.target = target;
  }

  function nearestScannable() {
    let best = null;
    let bestDist = Infinity;
    for (const planet of sector.planets) {
      if (planet.scanned) continue;
      const dist = distanceTo(planet.x, planet.y);
      if (dist <= planet.radius + SCAN.rangePad && dist < bestDist) {
        best = planet;
        bestDist = dist;
      }
    }
    return best;
  }

  function completeScan(planet) {
    planet.scanned = true;
    planet.revealed = true;
    planet.revealFade = 1;
    state.scannedCount += 1;
    state.samples += planet.samples;
    state.scanRing = { x: planet.x, y: planet.y, age: 0 };
    let cacheNote = '';
    for (const cache of sector.caches) {
      if (cache.linkedPlanet === planet.name && !cache.revealed) {
        cache.revealed = true;
        cacheNote = 'A fuel cache signal showed up nearby.';
      }
    }
    state.card = {
      planetName: planet.name,
      finding: planet.finding,
      samples: planet.samples,
      cacheNote,
      until: state.time + 5,
    };
    addLog(`${planet.name}: ${planet.finding}.`, planet.name, planet.samples);
    if (cacheNote) addLog(cacheNote);
    if (state.target && state.target.kind === 'planet' && state.target.ref === planet) state.target = null;
  }

  function finishScore() {
    state.score =
      state.samples * SCORE.perSample +
      state.scannedCount * SCORE.perPlanet +
      Math.max(0, Math.round(state.fuel)) * SCORE.perFuelLeft +
      Math.max(0, Math.round(state.hull)) * SCORE.perHullLeft;
    return state.score;
  }

  function fail(reason) {
    state.failReason = reason;
    finishScore();
    state.screen = SCREEN_FAILED;
  }

  /**
   * One fixed step of the mission. Input: { thrustX, thrustY, boost, scan, dock }.
   * Returns event flags for sounds and announcements.
   */
  function step(dt, input) {
    let events = 0;
    if (state.screen !== SCREEN_PLAY) return events;
    state.time += dt;

    // An empty tank means no thrust, but momentum still counts: the ship
    // coasts on its drift and can still reach a cache or Homeport. The run
    // only ends once the drift itself dies below the drifting threshold.
    const canThrust = state.fuel > 0;
    const burned = stepShip(
      ship,
      sector,
      dt,
      canThrust ? input.thrustX : 0,
      canThrust ? input.thrustY : 0,
      canThrust && input.boost,
      random,
    );
    state.fuel = Math.max(0, state.fuel - burned);
    if (state.fuel <= 0 && shipSpeed(ship) < RESOURCES.driftFailSpeed) {
      fail('The tanks ran dry and the ship drifted silent.');
      return events | EVENT_FAILED;
    }

    state.oxygen = Math.max(0, state.oxygen - RESOURCES.oxygenPerSecond * dt);
    if (state.oxygen <= 0) {
      fail('Oxygen ran out far from home.');
      return events | EVENT_FAILED;
    }

    const damage = collideAsteroids(ship, sector);
    if (damage > 0) {
      state.hull = Math.max(0, state.hull - damage);
      events |= EVENT_HIT;
      if (state.hull <= 0) {
        fail('The hull gave way after one rock too many.');
        return events | EVENT_FAILED;
      }
    }

    for (const rock of sector.asteroids) rock.angle += rock.spin * dt;

    // Sensors reveal planets: close range shows a name, nebulae hide them longer.
    for (const planet of sector.planets) {
      if (!planet.revealed) {
        const range = planet.nebula ? SCAN.nebulaSensorRange : SCAN.sensorRange;
        if (distanceTo(planet.x, planet.y) <= range) planet.revealed = true;
      }
      if (planet.revealed && planet.revealFade < 1) {
        planet.revealFade = Math.min(1, planet.revealFade + dt * 1.4);
      }
      planet.moonAngle += dt * 0.12;
    }

    // Scanning: hold the scan key inside range; progress decays when released.
    // Progress belongs to one planet: switching targets starts it over, so a
    // half-finished scan cannot be banked and spent on the next planet.
    const scannable = nearestScannable();
    if (scannable !== state.scanPlanet) state.scanProgress = 0;
    state.scanPlanet = scannable;
    if (scannable && input.scan) {
      if (state.scanProgress === 0) events |= EVENT_SCAN_START;
      state.scanning = true;
      state.scanProgress += dt / SCAN.seconds;
      if (state.scanProgress >= 1) {
        state.scanProgress = 0;
        state.scanning = false;
        completeScan(scannable);
        events |= EVENT_SCAN_DONE;
      }
    } else {
      state.scanning = false;
      state.scanProgress = Math.max(0, state.scanProgress - SCAN.decayPerSecond * dt);
    }

    // Fuel caches: fly through one to take its fuel.
    for (const cache of sector.caches) {
      if (cache.revealed && !cache.taken && distanceTo(cache.x, cache.y) <= 46) {
        cache.taken = true;
        state.fuel = Math.min(RESOURCES.fuelMax, state.fuel + RESOURCES.cacheFuel);
        addLog(`Fuel cache taken: +${RESOURCES.cacheFuel} fuel.`);
        state.card = {
          planetName: 'Fuel cache',
          finding: `tanks topped up by ${RESOURCES.cacheFuel}`,
          samples: 0,
          cacheNote: '',
          until: state.time + 3.5,
        };
        if (state.target && state.target.kind === 'cache' && state.target.ref === cache) state.target = null;
        events |= EVENT_CACHE_TAKEN;
      }
    }

    // Docking at Homeport ends the mission, but only at a gentle speed and
    // only once the survey has something to bring home: at least one planet
    // scanned. The ship spawns inside dock range, so without this gate a
    // held scan key would end the run seconds after launch.
    const homeDist = distanceTo(sector.homeport.x, sector.homeport.y);
    const dockOpen = state.scannedCount > 0;
    if (homeDist <= DOCK.range && shipSpeed(ship) <= DOCK.maxSpeed && input.dock && dockOpen) {
      state.dockProgress += dt / DOCK.seconds;
      if (state.dockProgress >= 1) {
        state.dockProgress = 0;
        finishScore();
        state.screen = SCREEN_DEBRIEF;
        addLog('Docked at Homeport. Samples delivered.');
        events |= EVENT_DOCKED;
      }
    } else {
      state.dockProgress = Math.max(0, state.dockProgress - dt * 1.5);
    }

    if (state.scanRing) {
      state.scanRing.age += dt;
      if (state.scanRing.age > 1.1) state.scanRing = null;
    }
    if (state.card && state.time > state.card.until) state.card = null;

    state.trailTimer += dt;
    if (state.trailTimer >= 0.25) {
      state.trailTimer = 0;
      state.routeTrail.push({ x: ship.x, y: ship.y });
      if (state.routeTrail.length > 800) state.routeTrail.shift();
    }

    return events;
  }

  /** The prompt line the HUD shows for what the player can do right now. */
  function currentPrompt() {
    if (state.screen !== SCREEN_PLAY) return '';
    const homeDist = distanceTo(sector.homeport.x, sector.homeport.y);
    if (homeDist <= DOCK.range) {
      if (state.scannedCount === 0) {
        return 'Docking opens after your first scan. Click a planet to set a course.';
      }
      if (shipSpeed(ship) > DOCK.maxSpeed) return 'Slow down to dock at Homeport.';
      return 'Hold E to dock and end the survey.';
    }
    if (state.scanPlanet) {
      if (state.scanning) return `Scanning ${state.scanPlanet.name}... hold steady.`;
      if (state.fuel <= 0) return `Tank empty, drifting. Hold E to scan ${state.scanPlanet.name} on the way past.`;
      return `Hold E to scan ${state.scanPlanet.name}.`;
    }
    if (state.fuel <= 0) {
      return 'Tank empty: drifting on momentum. Reach a cache or Homeport.';
    }
    if (state.fuel <= RESOURCES.lowFuelAt) {
      const cache = sector.caches.find((c) => c.revealed && !c.taken);
      if (cache) return 'Fuel low. The revealed cache can save this run.';
      return 'Fuel low. Homeport is the safe call.';
    }
    if (state.oxygen <= RESOURCES.lowOxygenAt) return 'Oxygen low. Start back to Homeport.';
    if (state.target) {
      const t = state.target;
      const name = t.kind === 'home' ? 'Homeport' : t.ref.name || 'Fuel cache';
      return `Course set: ${name}. Click another planet to change it.`;
    }
    return 'Click a planet to set a course. W A S D thrusts, Shift boosts.';
  }

  reset();
  state.screen = SCREEN_TITLE;
  return {
    state,
    sector,
    ship,
    reset,
    step,
    setTarget,
    estimateRouteFuel,
    distanceTo,
    currentPrompt,
    clockText,
    finishScore,
  };
}
