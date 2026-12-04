// Boot and the one loop: input is read every frame, the mission advances in fixed
// 1/60 s steps, and the renderer paints what is there. Screens: title, play,
// paused, debrief and failed. Clicks set courses and press the drawn buttons.
//
// ?seed=N fixes the sector layout. ?shot=cover|howto|discovery|debrief (with
// &seed=N) stages that scene through the real rules, paints it twice with the
// camera snapped, and sets window.__shotReady for a screenshot.
import { BEST_KEY, LAYOUT, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createMission,
  EVENT_CACHE_TAKEN,
  EVENT_DOCKED,
  EVENT_FAILED,
  EVENT_HIT,
  EVENT_SCAN_DONE,
  SCREEN_DEBRIEF,
  SCREEN_FAILED,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
} from './mission.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const mission = createMission(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off in private windows: the best then lasts this visit only.
  }
}

mission.state.best = readBest();

function runShot(name) {
  stageShot(name, mission);
  let painted = 0;
  function paint() {
    renderer.draw(mission, { dt: STEP, snapCamera: true, mouse: { x: -99, y: -99, inside: false } });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/** Turn a screen-space click into a course target: nearest planet, cache or home. */
function pickCourseTarget(click) {
  const cam = renderer.cameraPos();
  const wx = click.x + cam.x;
  const wy = click.y + cam.y;
  let best = null;
  let bestDist = 110;
  const consider = (target, x, y, radius) => {
    const dist = Math.hypot(wx - x, wy - y);
    if (dist <= Math.max(radius + 26, bestDist) && dist < bestDist + radius) {
      if (dist - radius < bestDist) {
        bestDist = dist - radius;
        best = target;
      }
    }
  };
  for (const planet of mission.sector.planets) {
    if (planet.scanned) continue;
    if (!planet.revealed && planet.nebula) continue;
    consider({ kind: 'planet', ref: planet }, planet.x, planet.y, planet.radius);
  }
  for (const cache of mission.sector.caches) {
    if (cache.revealed && !cache.taken) consider({ kind: 'cache', ref: cache }, cache.x, cache.y, 20);
  }
  consider({ kind: 'home' }, mission.sector.homeport.x, mission.sector.homeport.y, mission.sector.homeport.radius);
  return best;
}

function runGame() {
  const input = createInput(canvas, renderer.toLogical);
  let accumulator = 0;
  let last = performance.now();
  let audioUnlocked = false;

  function announce(message) {
    status.textContent = message;
  }

  function startMission() {
    mission.reset();
    mission.state.best = readBest();
    mission.state.screen = SCREEN_PLAY;
    accumulator = 0;
    announce('Survey started. Scan planets and bring samples home to Homeport.');
  }

  function finishMission() {
    if (mission.state.score > mission.state.best) {
      mission.state.best = mission.state.score;
      saveBest(mission.state.best);
    }
  }

  function handleClicks() {
    for (const click of input.takeClicks()) {
      audio.unlock();
      const button = renderer.buttons.find(
        (b) => click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h,
      );
      if (button) {
        audio.playClick();
        if (button.id === 'launch' || button.id === 'again') startMission();
        else if (button.id === 'resume') mission.state.screen = SCREEN_PLAY;
        continue;
      }
      if (mission.state.screen !== SCREEN_PLAY) continue;
      if (click.x >= LAYOUT.logX && click.y >= LAYOUT.logY) continue;
      const target = pickCourseTarget(click);
      if (target) {
        mission.setTarget(target);
        audio.playCourse();
        const name = target.kind === 'home' ? 'Homeport' : target.kind === 'cache' ? 'Fuel cache' : target.ref.name;
        announce(`Course set for ${name}.`);
      }
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    const screen = mission.state.screen;
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_DEBRIEF || screen === SCREEN_FAILED) startMission();
      else if (screen === SCREEN_PAUSED) mission.state.screen = SCREEN_PLAY;
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        mission.state.screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        mission.state.screen = SCREEN_PLAY;
        announce('Survey resumed.');
      }
    }
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN_DONE) {
      audio.playDiscovery();
      const entry = mission.state.log.find((e) => e.planetName);
      if (entry) announce(`Discovery: ${entry.text} Plus ${entry.samples} samples.`);
    }
    if (events & EVENT_CACHE_TAKEN) {
      audio.playCache();
      announce('Fuel cache taken.');
    }
    if (events & EVENT_HIT) {
      audio.playHit();
      announce(`Hull hit. Hull at ${Math.round(mission.state.hull)}.`);
    }
    if (events & EVENT_DOCKED) {
      audio.playDock();
      finishMission();
      announce(`Docked. Survey score ${mission.state.score}.`);
    }
    if (events & EVENT_FAILED) {
      audio.playFail();
      finishMission();
      announce(mission.state.failReason);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (input.hasInteracted() && !audioUnlocked) {
      audioUnlocked = true;
      audio.unlock();
    }
    handleClicks();
    handleActions();
    if (mission.state.screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && mission.state.screen === SCREEN_PLAY) {
        const events = mission.step(STEP, input.stepInput());
        handleEvents(events);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const ship = mission.ship;
    audio.update(
      ship.thrusting && mission.state.screen === SCREEN_PLAY,
      ship.boosting,
      mission.state.scanning,
      mission.state.scanProgress,
      mission.state.screen === SCREEN_PLAY && mission.state.fuel <= 25,
      mission.state.time,
    );
    renderer.draw(mission, { dt, snapCamera: false, mouse: input.mouse });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mission.state.screen === SCREEN_PLAY) {
      mission.state.screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Farlight Survey. Press Enter or click Launch survey to start.');
  requestAnimationFrame(frame);
}

// A handle for the headless playtest: it reads state and drives real input events.
window.__farlight = { mission, renderer };

if (shot) runShot(shot);
else runGame();
