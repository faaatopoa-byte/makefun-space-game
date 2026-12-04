// The screenshot scenes behind ?shot=cover|howto|discovery|debrief. Each one plays
// the real game forward from a fresh mission: an autopilot steers the ship with the
// same thrust input a player gives, scans planets by holding the scan input inside
// range, and docks at Homeport to end the survey. Nothing is placed by hand, so a
// scene is a moment a short game really reaches, and one seed always stages it.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './mission.js';
import { shipSpeed } from './ship.js';

const MAX_STEPS = 60 * 240;

function planetByName(mission, name) {
  return mission.sector.planets.find((p) => p.name === name);
}

/**
 * One autopilot step toward a point: thrust along the gap between the wanted
 * velocity (fast far away, gentle close in) and the ship's actual velocity.
 * That is how a player flies too: thrust, drift, then thrust back to brake.
 */
function steerToward(mission, tx, ty, options) {
  const ship = mission.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const maxSpeed = options.maxSpeed || 330;
  const wantedSpeed = Math.min(maxSpeed, dist * 1.15);
  const wantedVx = dist > 0.01 ? (dx / dist) * wantedSpeed : 0;
  const wantedVy = dist > 0.01 ? (dy / dist) * wantedSpeed : 0;
  let thrustX = wantedVx - ship.vx;
  let thrustY = wantedVy - ship.vy;
  const mag = Math.hypot(thrustX, thrustY);
  if (mag < 9) {
    thrustX = 0;
    thrustY = 0;
  }
  const speed = shipSpeed(ship);
  const aligned = speed < 90 || (ship.vx * dx + ship.vy * dy) / (speed * Math.max(dist, 1)) > 0.72;
  // Boost is thirsty: the autopilot only spends it with a healthy tank, the
  // way a careful player flies the long legs home.
  const boost = Boolean(options.boost) && dist > 620 && aligned && mission.state.fuel > 45;
  mission.step(STEP, {
    thrustX,
    thrustY,
    boost,
    scan: Boolean(options.scan),
    dock: Boolean(options.dock),
  });
  return dist;
}

function flyTo(mission, tx, ty, arriveDist, options) {
  const opts = options || {};
  for (let i = 0; i < MAX_STEPS; i += 1) {
    const dist = steerToward(mission, tx, ty, opts);
    if (dist <= arriveDist && shipSpeed(mission.ship) <= (opts.stopSpeed || 70)) return true;
    if (mission.state.screen !== SCREEN_PLAY) return false;
  }
  return false;
}

function holdPosition(mission, tx, ty, seconds, options) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    steerToward(mission, tx, ty, { maxSpeed: 90, ...(options || {}) });
    if (mission.state.screen !== SCREEN_PLAY) return;
  }
}

/** Fly to a planet's south hover point and scan it the way a player does. */
function scanPlanet(mission, name) {
  const planet = planetByName(mission, name);
  const hoverX = planet.x;
  const hoverY = planet.y + planet.radius + 62;
  flyTo(mission, hoverX, hoverY, 26, { boost: true, stopSpeed: 55 });
  for (let i = 0; i < MAX_STEPS && !planet.scanned; i += 1) {
    steerToward(mission, hoverX, hoverY, { maxSpeed: 80, scan: true });
    if (mission.state.screen !== SCREEN_PLAY) return;
  }
}

function startMission(mission) {
  mission.reset();
  mission.state.screen = SCREEN_PLAY;
}

/** Cover: three planets scanned, course set for Anhara, ship mid-burn toward it. */
function stageCover(mission) {
  startMission(mission);
  scanPlanet(mission, 'Vesperine');
  scanPlanet(mission, 'Koldra');
  scanPlanet(mission, 'Brumel');
  const anhara = planetByName(mission, 'Anhara');
  mission.setTarget({ kind: 'planet', ref: anhara });
  // A southern detour first, then wait out Brumel's discovery card, so the frame
  // catches the ship well into its burn with a full engine trail.
  flyTo(mission, 1750, 1900, 60, { boost: true, stopSpeed: 200 });
  for (let i = 0; i < 16 && mission.state.card; i += 1) {
    holdPosition(mission, 1750, 1900, 0.5, {});
  }
  for (let i = 0; i < MAX_STEPS; i += 1) {
    const dist = steerToward(mission, anhara.x, anhara.y, { boost: false });
    if (dist <= 320) break;
    if (mission.state.screen !== SCREEN_PLAY) return;
  }
  // Raw thrust toward Anhara, so the captured frame shows the burn, not a coast.
  // Five steps only: the ship stays outside scan range, course still set.
  for (let i = 0; i < 5; i += 1) {
    mission.step(STEP, {
      thrustX: anhara.x - mission.ship.x,
      thrustY: anhara.y - mission.ship.y,
      boost: false,
      scan: false,
      dock: false,
    });
  }
}

/** Discovery: Anhara's scan has just landed, ring still spreading, cache revealed. */
function stageDiscovery(mission) {
  startMission(mission);
  scanPlanet(mission, 'Vesperine');
  scanPlanet(mission, 'Brumel');
  scanPlanet(mission, 'Koldra');
  const anhara = planetByName(mission, 'Anhara');
  mission.setTarget({ kind: 'planet', ref: anhara });
  // Scan Anhara from its north-east side so the revealed cache sits in frame
  // and the ship stays clear of the planet's name label. The hover sits a
  // little lower than the planet's shoulder, which also keeps the seeded
  // asteroid north of Anhara out of the HUD band in the captured frame.
  const hoverX = anhara.x + 130;
  const hoverY = anhara.y - 90;
  flyTo(mission, hoverX, hoverY, 26, { boost: true, stopSpeed: 55 });
  for (let i = 0; i < MAX_STEPS && !anhara.scanned; i += 1) {
    steerToward(mission, hoverX, hoverY, { maxSpeed: 80, scan: true });
    if (mission.state.screen !== SCREEN_PLAY) return;
  }
  // Just past the landing: both scan rings are mid-spread, the card is fresh.
  holdPosition(mission, hoverX, hoverY, 0.45, {});
}

/** Debrief: a five-planet survey flown home and docked. */
function stageDebrief(mission) {
  startMission(mission);
  scanPlanet(mission, 'Vesperine');
  scanPlanet(mission, 'Brumel');
  scanPlanet(mission, 'Koldra');
  scanPlanet(mission, 'Anhara');
  const cache = mission.sector.caches.find((c) => c.linkedPlanet === 'Anhara');
  if (cache && cache.revealed) {
    flyTo(mission, cache.x, cache.y, 30, { boost: true, stopSpeed: 160 });
  }
  scanPlanet(mission, 'Mirenna');
  const homeCache = mission.sector.caches.find((c) => c.linkedPlanet === 'Mirenna');
  if (homeCache && homeCache.revealed) {
    flyTo(mission, homeCache.x, homeCache.y, 30, { boost: false, stopSpeed: 160 });
  }
  const home = mission.sector.homeport;
  flyTo(mission, home.x + 40, home.y - 30, 30, { boost: true, stopSpeed: 45 });
  for (let i = 0; i < MAX_STEPS && mission.state.screen === SCREEN_PLAY; i += 1) {
    steerToward(mission, home.x + 40, home.y - 30, { maxSpeed: 60, dock: true });
  }
}

/** Stage the named scene. Unknown names fall back to the title screen. */
export function stageShot(name, mission) {
  if (name === 'cover') stageCover(mission);
  else if (name === 'discovery') stageDiscovery(mission);
  else if (name === 'debrief') stageDebrief(mission);
  else {
    mission.reset();
    mission.state.screen = SCREEN_TITLE;
  }
}
