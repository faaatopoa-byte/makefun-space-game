// Keyboard and mouse input. Held keys give a thrust vector each frame; one-shot
// presses (launch, pause, restart) are queued as flags the loop takes once, so a
// press between frames is never lost. Mouse clicks are reported in screen space
// and the main loop turns them into course targets or button presses.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const UP = new Set(['KeyW', 'ArrowUp']);
const DOWN = new Set(['KeyS', 'ArrowDown']);
const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const SCAN_KEYS = new Set(['KeyE', 'Space']);
const CONFIRM = new Set(['Enter', 'Space']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas, toLogical) {
  const held = { up: false, down: false, left: false, right: false, scan: false, boost: false };
  let actions = 0;
  const clicks = [];
  const mouse = { x: 0, y: 0, inside: false };
  let interacted = false;

  function markInteracted() {
    interacted = true;
  }

  window.addEventListener('keydown', (event) => {
    markInteracted();
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (SCAN_KEYS.has(event.code)) {
      held.scan = true;
      // The scan keys double as confirm on the non-play screens (title,
      // debrief, failed, paused), where a confirm press starts or resumes
      // the mission. During play the confirm action is ignored, so holding
      // E or Space to scan and dock is unaffected. Space sits in both sets;
      // without this line the scan branch would swallow it first.
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') held.boost = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (SCAN_KEYS.has(event.code)) held.scan = false;
    else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') held.boost = false;
  });

  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    held.up = held.down = held.left = held.right = held.scan = held.boost = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toLogical(event.clientX, event.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.inside = true;
  });

  canvas.addEventListener('pointerdown', (event) => {
    markInteracted();
    const p = toLogical(event.clientX, event.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    clicks.push({ x: p.x, y: p.y });
  });

  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
  });

  return {
    mouse,
    hasInteracted() {
      return interacted;
    },
    /** The input for one simulation step, in the shape mission.step expects. */
    stepInput() {
      return {
        thrustX: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        thrustY: (held.down ? 1 : 0) - (held.up ? 1 : 0),
        boost: held.boost,
        scan: held.scan,
        dock: held.scan,
      };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}
