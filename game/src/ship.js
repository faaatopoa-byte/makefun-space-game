// The survey ship: thrust and drift physics, the engine trail, and exhaust particles.
// Thrust pushes the ship; momentum carries it. Drag is tiny, so stopping means
// thrusting against your own drift, which is the feel the whole game hangs on.
import { ASTEROID, RESOURCES, SHIP, WORLD } from './config.js';
import { insideAsteroidField } from './sector.js';

export function createShip(x, y) {
  return {
    x, y,
    vx: 0, vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    boosting: false,
    trail: [],
    particles: [],
    hitCooldown: 0,
    shake: 0,
  };
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

function turnToward(current, target, maxStep) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (diff > maxStep) return current + maxStep;
  if (diff < -maxStep) return current - maxStep;
  return target;
}

function spawnExhaust(ship, random, boost) {
  const back = ship.angle + Math.PI;
  const spread = (random() - 0.5) * 0.5;
  const speed = 60 + random() * 90;
  ship.particles.push({
    x: ship.x + Math.cos(back) * 14,
    y: ship.y + Math.sin(back) * 14,
    vx: ship.vx * 0.35 + Math.cos(back + spread) * speed,
    vy: ship.vy * 0.35 + Math.sin(back + spread) * speed,
    life: 0,
    maxLife: 0.35 + random() * 0.3,
    size: boost ? 3.4 : 2.4,
  });
  if (ship.particles.length > 160) ship.particles.splice(0, ship.particles.length - 160);
}

/**
 * Advance the ship one step. `thrustX` and `thrustY` form the wanted thrust
 * direction (each -1..1, zero when coasting). Returns the fuel burned this step.
 */
export function stepShip(ship, sector, dt, thrustX, thrustY, boost, random) {
  const mag = Math.hypot(thrustX, thrustY);
  ship.thrusting = mag > 0.05;
  ship.boosting = ship.thrusting && boost;
  let fuelBurned = 0;

  if (ship.thrusting) {
    const accel = ship.boosting ? SHIP.boostAccel : SHIP.thrustAccel;
    ship.vx += (thrustX / mag) * accel * dt;
    ship.vy += (thrustY / mag) * accel * dt;
    fuelBurned = (ship.boosting ? RESOURCES.boostFuelPerSecond : RESOURCES.thrustFuelPerSecond) * dt;
    const wanted = Math.atan2(thrustY, thrustX);
    ship.angle = turnToward(ship.angle, wanted, SHIP.turnRate * dt);
    spawnExhaust(ship, random, ship.boosting);
    if (ship.boosting) spawnExhaust(ship, random, true);
  } else if (shipSpeed(ship) > 24) {
    const driftDir = Math.atan2(ship.vy, ship.vx);
    ship.angle = turnToward(ship.angle, driftDir, SHIP.driftTurnRate * dt);
  }

  const dragK = insideAsteroidField(sector, ship.x, ship.y) ? SHIP.fieldDrag : SHIP.drag;
  const keep = Math.exp(-dragK * dt);
  ship.vx *= keep;
  ship.vy *= keep;

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The sector edge is a soft wall: the ship slides along it instead of leaving.
  const margin = 30;
  if (ship.x < margin) { ship.x = margin; ship.vx = Math.max(0, ship.vx); }
  if (ship.x > WORLD.width - margin) { ship.x = WORLD.width - margin; ship.vx = Math.min(0, ship.vx); }
  if (ship.y < margin) { ship.y = margin; ship.vy = Math.max(0, ship.vy); }
  if (ship.y > WORLD.height - margin) { ship.y = WORLD.height - margin; ship.vy = Math.min(0, ship.vy); }

  // Engine trail: a ribbon of recent positions, denser while thrusting.
  ship.trail.push({ x: ship.x, y: ship.y, thrust: ship.thrusting ? 1 : 0.35, age: 0 });
  if (ship.trail.length > SHIP.trailPoints) ship.trail.shift();
  for (const point of ship.trail) point.age += dt;

  for (let i = ship.particles.length - 1; i >= 0; i -= 1) {
    const p = ship.particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { ship.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }

  if (ship.hitCooldown > 0) ship.hitCooldown -= dt;
  if (ship.shake > 0) ship.shake = Math.max(0, ship.shake - dt * 2.2);
  return fuelBurned;
}

/**
 * Check the ship against every asteroid. A hard hit costs hull and bounces the
 * ship; a slow touch just pushes it clear. Returns hull damage dealt (0 if none).
 */
export function collideAsteroids(ship, sector) {
  let damage = 0;
  for (const rock of sector.asteroids) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const minDist = rock.radius + SHIP.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq === 0) continue;
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    ship.x = rock.x + nx * minDist;
    ship.y = rock.y + ny * minDist;
    const intoRock = -(ship.vx * nx + ship.vy * ny);
    if (intoRock > ASTEROID.hardImpactSpeed && ship.hitCooldown <= 0) {
      damage = Math.min(ASTEROID.maxDamage, (intoRock - 120) * ASTEROID.damageScale);
      ship.hitCooldown = ASTEROID.hitCooldown;
      ship.shake = 1;
    }
    if (intoRock > 0) {
      ship.vx += nx * intoRock * (1 + ASTEROID.bounce);
      ship.vy += ny * intoRock * (1 + ASTEROID.bounce);
    }
  }
  return damage;
}
