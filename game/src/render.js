// Drawing only: mission state in, pixels out. The sector is drawn through a camera
// that follows the ship; the HUD, discovery log and minimap are screen-anchored and
// never move with the camera. Planet names, resource numbers and log text are sized
// to stay readable when the cover screenshot shrinks to judge size.
import { DOCK, FONT, FONT_NUM, LAYOUT, PALETTE, RESOURCES, SCAN, VIEW, WORLD } from './config.js';
import { SCREEN_DEBRIEF, SCREEN_FAILED, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './mission.js';
import { shipSpeed } from './ship.js';

const LOG_MAX_SHOWN = 6;

function hashCode(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededFrom(text) {
  let a = hashCode(text);
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0, ready: false };
  const buttons = [];
  const planetDetail = new Map();
  const lastCam = { x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function setFont(size, weight, numeric) {
    ctx.font = `${weight || 400} ${size}px ${numeric ? FONT_NUM : FONT}`;
  }

  function text(value, x, y, size, color, align, weight, numeric) {
    setFont(size, weight, numeric);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function panel(x, y, w, h, fill, edge) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // Survey-instrument corner ticks.
    ctx.strokeStyle = PALETTE.teal;
    ctx.lineWidth = 2;
    const t = 9;
    ctx.beginPath();
    ctx.moveTo(x, y + t); ctx.lineTo(x, y); ctx.lineTo(x + t, y);
    ctx.moveTo(x + w - t, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + t);
    ctx.moveTo(x + w, y + h - t); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - t, y + h);
    ctx.moveTo(x + t, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - t);
    ctx.stroke();
  }

  function labelPill(value, cx, y, size, fg, weight) {
    setFont(size, weight || 600);
    const w = ctx.measureText(value).width + 18;
    ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
    ctx.fillRect(cx - w / 2, y - size - 5, w, size + 11);
    ctx.strokeStyle = 'rgba(63, 208, 201, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - w / 2 + 0.5, y - size - 4.5, w - 1, size + 10);
    text(value, cx, y, size, fg, 'center', weight || 600);
    return w;
  }

  function wrapLines(value, maxWidth, size, weight) {
    setFont(size, weight || 400);
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = trial;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function updateCamera(mission, dt, snap) {
    const ship = mission.ship;
    const lookX = ship.vx * 0.22;
    const lookY = ship.vy * 0.22;
    let targetX = ship.x - LAYOUT.shipAnchorX + lookX;
    let targetY = ship.y - LAYOUT.shipAnchorY + lookY;
    targetX = Math.max(-160, Math.min(WORLD.width - 800, targetX));
    targetY = Math.max(-160, Math.min(WORLD.height - 560, targetY));
    if (snap || !camera.ready) {
      camera.x = targetX;
      camera.y = targetY;
      camera.ready = true;
    } else {
      const k = 1 - Math.exp(-4.2 * dt);
      camera.x += (targetX - camera.x) * k;
      camera.y += (targetY - camera.y) * k;
    }
    const shake = ship.shake;
    const t = mission.state.time;
    return {
      x: camera.x + (shake > 0 ? Math.sin(t * 71) * 4 * shake : 0),
      y: camera.y + (shake > 0 ? Math.cos(t * 63) * 4 * shake : 0),
    };
  }

  function drawStarLayer(stars, cam, factor, time) {
    const spanX = VIEW.width + 60;
    const spanY = VIEW.height + 60;
    for (const star of stars) {
      let sx = (star.x - cam.x * factor) % spanX;
      let sy = (star.y - cam.y * factor) % spanY;
      if (sx < 0) sx += spanX;
      if (sy < 0) sy += spanY;
      sx -= 30;
      sy -= 30;
      const twinkle = 0.75 + 0.25 * Math.sin(time * 1.6 + star.twinkle);
      ctx.globalAlpha = star.bright * twinkle;
      ctx.fillStyle = '#dfeaf2';
      ctx.beginPath();
      ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawNebulae(sector, cam) {
    for (const nebula of sector.nebulae) {
      const sx = nebula.x - cam.x;
      const sy = nebula.y - cam.y;
      if (sx < -nebula.radius || sy < -nebula.radius || sx > VIEW.width + nebula.radius || sy > VIEW.height + nebula.radius) continue;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, nebula.radius);
      grad.addColorStop(0, `rgba(${nebula.tint}, 0.16)`);
      grad.addColorStop(0.55, `rgba(${nebula.tint}, 0.08)`);
      grad.addColorStop(1, `rgba(${nebula.tint}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, nebula.radius, 0, Math.PI * 2);
      ctx.fill();
      const inner = ctx.createRadialGradient(sx - nebula.radius * 0.2, sy + nebula.radius * 0.15, 0, sx, sy, nebula.radius * 0.55);
      inner.addColorStop(0, `rgba(${nebula.tint}, 0.10)`);
      inner.addColorStop(1, `rgba(${nebula.tint}, 0)`);
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(sx, sy, nebula.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function planetDetails(planet) {
    if (planetDetail.has(planet.name)) return planetDetail.get(planet.name);
    const rnd = seededFrom(planet.name);
    const spots = [];
    for (let i = 0; i < 7; i += 1) {
      spots.push({ a: rnd() * Math.PI * 2, d: rnd() * 0.62, r: 0.1 + rnd() * 0.2 });
    }
    const cracks = [];
    for (let i = 0; i < 4; i += 1) {
      cracks.push({ a: rnd() * Math.PI * 2, len: 0.3 + rnd() * 0.45, bend: (rnd() - 0.5) * 0.9 });
    }
    const detail = { spots, cracks };
    planetDetail.set(planet.name, detail);
    return detail;
  }

  function drawPlanetBody(planet, sx, sy, time) {
    const r = planet.radius;
    const detail = planetDetails(planet);

    if (planet.ring) {
      ctx.strokeStyle = 'rgba(232, 238, 244, 0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.55, r * 0.42, -0.18, Math.PI * 0.95, Math.PI * 2.05);
      ctx.stroke();
    }

    const grad = ctx.createRadialGradient(sx - r * 0.38, sy - r * 0.38, r * 0.1, sx, sy, r * 1.05);
    grad.addColorStop(0, planet.light);
    grad.addColorStop(0.55, planet.mid);
    grad.addColorStop(1, planet.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.clip();

    if (planet.style === 'bands') {
      const bands = ['rgba(255,255,255,0.20)', 'rgba(125,82,34,0.35)', 'rgba(255,217,160,0.28)', 'rgba(125,82,34,0.30)'];
      bands.forEach((color, i) => {
        ctx.fillStyle = color;
        const by = sy - r + (i * r * 2) / bands.length + Math.sin(time * 0.2 + i) * 1.5;
        ctx.fillRect(sx - r, by, r * 2, (r * 2) / bands.length);
      });
      ctx.fillStyle = 'rgba(217, 95, 63, 0.55)';
      ctx.beginPath();
      ctx.ellipse(sx + r * 0.25, sy + r * 0.18, r * 0.3, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (planet.style === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(sx, sy - r * 0.82, r * 0.55, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.4;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(crack.a) * r * 0.15, sy + Math.sin(crack.a) * r * 0.15);
        ctx.lineTo(sx + Math.cos(crack.a + crack.bend) * r * crack.len, sy + Math.sin(crack.a + crack.bend) * r * crack.len);
        ctx.stroke();
      }
    } else if (planet.style === 'ocean') {
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      for (const spot of detail.spots.slice(0, 4)) {
        ctx.beginPath();
        ctx.ellipse(sx + Math.cos(spot.a) * r * spot.d, sy + Math.sin(spot.a) * r * spot.d, r * spot.r * 1.5, r * spot.r * 0.55, spot.a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(31, 125, 95, 0.35)';
      for (const spot of detail.spots.slice(4)) {
        ctx.beginPath();
        ctx.arc(sx + Math.cos(spot.a) * r * spot.d, sy + Math.sin(spot.a) * r * spot.d, r * spot.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (planet.style === 'crystal') {
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      for (const spot of detail.spots.slice(0, 5)) {
        const px = sx + Math.cos(spot.a) * r * spot.d;
        const py = sy + Math.sin(spot.a) * r * spot.d;
        const s = r * spot.r;
        // Slim shards, not trees: a tall narrow spike with a bright tip.
        ctx.beginPath();
        ctx.moveTo(px, py - s * 1.5);
        ctx.lineTo(px + s * 0.32, py + s * 0.6);
        ctx.lineTo(px - s * 0.32, py + s * 0.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (const spot of detail.spots.slice(0, 3)) {
        const px = sx + Math.cos(spot.a) * r * spot.d;
        const py = sy + Math.sin(spot.a) * r * spot.d - r * spot.r * 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (planet.style === 'volcano') {
      ctx.strokeStyle = 'rgba(255, 150, 80, 0.85)';
      ctx.lineWidth = 2;
      for (const crack of detail.cracks) {
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(crack.a) * r * 0.1, sy + Math.sin(crack.a) * r * 0.1);
        ctx.lineTo(sx + Math.cos(crack.a + crack.bend) * r * crack.len, sy + Math.sin(crack.a + crack.bend) * r * crack.len);
        ctx.lineTo(sx + Math.cos(crack.a + crack.bend * 1.6) * r * (crack.len + 0.25), sy + Math.sin(crack.a + crack.bend * 1.6) * r * (crack.len + 0.25));
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 190, 110, 0.9)';
      ctx.beginPath();
      ctx.arc(sx - r * 0.15, sy - r * 0.1, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Rock and desert share cratered ground.
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (const spot of detail.spots) {
        ctx.beginPath();
        ctx.arc(sx + Math.cos(spot.a) * r * spot.d, sy + Math.sin(spot.a) * r * spot.d, r * spot.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 1.2;
      for (const spot of detail.spots.slice(0, 3)) {
        ctx.beginPath();
        ctx.arc(sx + Math.cos(spot.a) * r * spot.d, sy + Math.sin(spot.a) * r * spot.d, r * spot.r, Math.PI * 1.1, Math.PI * 1.7);
        ctx.stroke();
      }
    }

    // Night side shading so each planet reads as a lit sphere.
    const shade = ctx.createLinearGradient(sx - r, sy, sx + r, sy);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.72, 'rgba(0,0,0,0.08)');
    shade.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = shade;
    ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    ctx.restore();

    ctx.strokeStyle = 'rgba(238, 244, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();

    if (planet.ring) {
      ctx.strokeStyle = 'rgba(232, 238, 244, 0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.55, r * 0.42, -0.18, Math.PI * 0.05, Math.PI * 0.95);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232, 238, 244, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.72, r * 0.47, -0.18, Math.PI * 0.05, Math.PI * 0.95);
      ctx.stroke();
    }

    if (planet.moon) {
      const mx = sx + Math.cos(planet.moonAngle) * r * 1.9;
      const my = sy + Math.sin(planet.moonAngle) * r * 0.9;
      ctx.fillStyle = '#c9d4de';
      ctx.beginPath();
      ctx.arc(mx, my, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(mx + r * 0.05, my, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlanet(mission, planet, cam, time) {
    const sx = planet.x - cam.x;
    const sy = planet.y - cam.y;
    const r = planet.radius;
    if (sx < -r * 2.4 || sy < -r * 2.4 || sx > VIEW.width + r * 2.4 || sy > VIEW.height + r * 2.4) return;
    const shipDist = mission.distanceTo(planet.x, planet.y);

    if (!planet.revealed) {
      // Nebula planets stay hidden until sensors get close; others show a dim "?".
      if (planet.nebula && shipDist > SCAN.nebulaSensorRange * 1.8) return;
      ctx.fillStyle = 'rgba(120, 140, 160, 0.20)';
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(157, 180, 196, 0.45)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      text('?', sx, sy + 11, 30, PALETTE.muted, 'center', 700);
      labelPill('uncharted', sx, sy + r + 26, 13, PALETTE.muted, 500);
      return;
    }

    ctx.globalAlpha = 0.35 + 0.65 * planet.revealFade;
    drawPlanetBody(planet, sx, sy, time);
    ctx.globalAlpha = 1;

    const isTarget = mission.state.target && mission.state.target.kind === 'planet' && mission.state.target.ref === planet;
    if (isTarget) {
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 2;
      const b = r + 14;
      const t = 12;
      ctx.beginPath();
      ctx.moveTo(sx - b, sy - b + t); ctx.lineTo(sx - b, sy - b); ctx.lineTo(sx - b + t, sy - b);
      ctx.moveTo(sx + b - t, sy - b); ctx.lineTo(sx + b, sy - b); ctx.lineTo(sx + b, sy - b + t);
      ctx.moveTo(sx + b, sy + b - t); ctx.lineTo(sx + b, sy + b); ctx.lineTo(sx + b - t, sy + b);
      ctx.moveTo(sx - b + t, sy + b); ctx.lineTo(sx - b, sy + b); ctx.lineTo(sx - b, sy + b - t);
      ctx.stroke();
    }

    if (planet.scanned) {
      ctx.fillStyle = PALETTE.good;
      ctx.beginPath();
      ctx.arc(sx + r * 0.72, sy - r * 0.72, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b2b16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + r * 0.72 - 4.5, sy - r * 0.72);
      ctx.lineTo(sx + r * 0.72 - 1.5, sy - r * 0.72 + 3.5);
      ctx.lineTo(sx + r * 0.72 + 4.5, sy - r * 0.72 - 3.5);
      ctx.stroke();
    }

    // Name labels sit below the planet, or above it when the planet is low in
    // the frame, so text never collides with the prompt bar or the frame edge.
    // A planet whose centre is well off-frame, behind the HUD bands, or hard
    // against a frame edge gets no label: a floating name with no planet
    // under it reads as a bug.
    const labelVisible = sx >= 24 && sx <= VIEW.width - 24 && sy >= LAYOUT.hudHeight + LAYOUT.stripHeight - r * 0.4 && sy <= VIEW.height - 6;
    if (!labelVisible) return;
    const sub = planet.scanned ? 'scanned' : `${planet.samples} samples`;
    const subColor = planet.scanned ? PALETTE.good : PALETTE.samples;
    if (sy + r + 62 <= 560) {
      labelPill(planet.name, sx, sy + r + 28, 17, PALETTE.text, 700);
      labelPill(sub, sx, sy + r + 52, 12.5, subColor, 600);
    } else {
      labelPill(planet.name, sx, sy - r - 14, 17, PALETTE.text, 700);
      labelPill(sub, sx, sy - r - 38, 12.5, subColor, 600);
    }
  }

  function drawHomeport(mission, cam, time) {
    const home = mission.sector.homeport;
    const sx = home.x - cam.x;
    const sy = home.y - cam.y;
    if (sx < -220 || sy < -220 || sx > VIEW.width + 220 || sy > VIEW.height + 220) return;
    const shipDist = mission.distanceTo(home.x, home.y);
    if (shipDist < DOCK.range * 2.4) {
      ctx.strokeStyle = 'rgba(255, 217, 138, 0.4)';
      ctx.setLineDash([6, 7]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, DOCK.range, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = PALETTE.homeport;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, home.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * 12, sy + Math.sin(a) * 12);
      ctx.lineTo(sx + Math.cos(a) * home.radius, sy + Math.sin(a) * home.radius);
      ctx.stroke();
      ctx.fillStyle = PALETTE.panelSoft;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * home.radius, sy + Math.sin(a) * home.radius, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.homeport;
    ctx.beginPath();
    ctx.arc(sx, sy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    const blink = Math.sin(time * 3.2) > 0.2;
    ctx.fillStyle = blink ? '#ffe9b0' : 'rgba(255, 233, 176, 0.25)';
    ctx.beginPath();
    ctx.arc(sx, sy - home.radius - 8, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (mission.state.dockProgress > 0) {
      ctx.strokeStyle = PALETTE.good;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, home.radius + 12, -Math.PI / 2, -Math.PI / 2 + mission.state.dockProgress * Math.PI * 2);
      ctx.stroke();
    }
    labelPill('Homeport', sx, sy + home.radius + 30, 16, PALETTE.homeport, 700);
    labelPill('dock here to finish', sx, sy + home.radius + 54, 12, PALETTE.muted, 500);
  }

  function drawCache(cache, cam, time) {
    if (!cache.revealed || cache.taken) return;
    const sx = cache.x - cam.x;
    const sy = cache.y - cam.y;
    if (sx < -80 || sy < -80 || sx > VIEW.width + 80 || sy > VIEW.height + 80) return;
    const bob = Math.sin(time * 2 + cache.x) * 2;
    ctx.strokeStyle = 'rgba(142, 240, 179, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy + bob, 17 + Math.sin(time * 2.6) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.cache;
    ctx.fillRect(sx - 8, sy - 10 + bob, 16, 20);
    ctx.fillStyle = '#0b2b16';
    ctx.fillRect(sx - 8, sy - 3 + bob, 16, 3);
    ctx.fillRect(sx - 3, sy - 14 + bob, 6, 4);
    labelPill(`Fuel cache +${RESOURCES.cacheFuel}`, sx, sy + 40, 13, PALETTE.cache, 700);
  }

  function drawAsteroids(sector, cam) {
    for (const rock of sector.asteroids) {
      const sx = rock.x - cam.x;
      const sy = rock.y - cam.y;
      if (sx < -40 || sy < -40 || sx > VIEW.width + 40 || sy > VIEW.height + 40) continue;
      const base = Math.round(92 * rock.shade);
      ctx.fillStyle = `rgb(${base}, ${base + 6}, ${base + 14})`;
      ctx.beginPath();
      rock.points.forEach((scale, i) => {
        const a = rock.angle + (i / rock.points.length) * Math.PI * 2;
        const px = sx + Math.cos(a) * rock.radius * scale;
        const py = sy + Math.sin(a) * rock.radius * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(220, 232, 240, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(sx + rock.radius * 0.2, sy + rock.radius * 0.15, rock.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRoute(mission, cam, time) {
    const state = mission.state;
    const ship = mission.ship;
    // Journey so far, faint under everything.
    if (state.routeTrail.length > 1) {
      ctx.strokeStyle = 'rgba(63, 208, 201, 0.20)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      state.routeTrail.forEach((point, i) => {
        const px = point.x - cam.x;
        const py = point.y - cam.y;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    if (!state.target) return;
    const t = state.target;
    const tx = t.kind === 'home' ? mission.sector.homeport.x : t.ref.x;
    const ty = t.kind === 'home' ? mission.sector.homeport.y : t.ref.y;
    const sx = ship.x - cam.x;
    const sy = ship.y - cam.y;
    const ex = tx - cam.x;
    const ey = ty - cam.y;
    ctx.strokeStyle = PALETTE.route;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    const name = t.kind === 'home' ? 'Homeport' : t.kind === 'cache' ? 'Fuel cache' : t.ref.name;
    const est = mission.estimateRouteFuel(tx, ty);
    // The estimate pill rides a quarter of the way along the route, offset to
    // the left of travel, so it clears the ship, the planet and its ring.
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy) || 1;
    const lx = sx + dx * 0.25 + (dy / len) * 30;
    const ly = sy + dy * 0.25 + (-dx / len) * 30;
    labelPill(`${name} · est. fuel ${est}`, lx, ly, 14, PALETTE.amber, 700);
  }

  function drawShip(mission, cam, time) {
    const ship = mission.ship;
    // Engine trail ribbon.
    const trail = ship.trail;
    for (let i = 1; i < trail.length; i += 1) {
      const a = trail[i - 1];
      const b = trail[i];
      const fade = i / trail.length;
      ctx.strokeStyle = `rgba(127, 231, 255, ${(0.08 + 0.5 * fade * b.thrust).toFixed(3)})`;
      ctx.lineWidth = 1.5 + 6 * fade * b.thrust;
      ctx.beginPath();
      ctx.moveTo(a.x - cam.x, a.y - cam.y);
      ctx.lineTo(b.x - cam.x, b.y - cam.y);
      ctx.stroke();
    }
    for (const p of ship.particles) {
      const fade = 1 - p.life / p.maxLife;
      ctx.globalAlpha = fade * 0.8;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.size * fade + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const sx = ship.x - cam.x;
    const sy = ship.y - cam.y;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = (ship.boosting ? 26 : 17) + Math.sin(time * 42) * 3.5;
      const grad = ctx.createLinearGradient(-12, 0, -12 - flame, 0);
      grad.addColorStop(0, 'rgba(255, 233, 176, 0.95)');
      grad.addColorStop(0.5, 'rgba(242, 176, 76, 0.75)');
      grad.addColorStop(1, 'rgba(242, 176, 76, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-11, -4.5);
      ctx.lineTo(-12 - flame, 0);
      ctx.lineTo(-11, 4.5);
      ctx.closePath();
      ctx.fill();
    }
    // Sleek survey dart: long nose, swept fins, amber spine, bright cockpit.
    ctx.fillStyle = PALETTE.shipBody;
    ctx.strokeStyle = '#16222f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(4, -5.5);
    ctx.lineTo(-6, -13);
    ctx.lineTo(-11, -13);
    ctx.lineTo(-8, -4);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-8, 4);
    ctx.lineTo(-11, 13);
    ctx.lineTo(-6, 13);
    ctx.lineTo(4, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.shipTrim;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(2, -2.4);
    ctx.lineTo(-8, 0);
    ctx.lineTo(2, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.cockpit;
    ctx.beginPath();
    ctx.arc(7, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Drift readout: a faint velocity whisker so momentum is visible at a glance.
    const speed = shipSpeed(ship);
    if (speed > 40) {
      ctx.strokeStyle = 'rgba(238, 244, 248, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + ship.vx * 0.14, sy + ship.vy * 0.14);
      ctx.stroke();
    }
  }

  function drawScanFx(mission, cam, time) {
    const state = mission.state;
    const ship = mission.ship;
    if (state.scanRing) {
      const age = state.scanRing.age;
      const sx = state.scanRing.x - cam.x;
      const sy = state.scanRing.y - cam.y;
      for (let i = 0; i < 2; i += 1) {
        const p = Math.max(0, age - i * 0.16) / 1.1;
        if (p <= 0 || p >= 1) continue;
        ctx.strokeStyle = `rgba(63, 208, 201, ${(0.75 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = 3 - p * 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 30 + p * 230, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (state.scanPlanet) {
      const planet = state.scanPlanet;
      const sx = planet.x - cam.x;
      const sy = planet.y - cam.y;
      ctx.strokeStyle = 'rgba(63, 208, 201, 0.30)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, planet.radius + SCAN.rangePad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (state.scanning || state.scanProgress > 0) {
        ctx.strokeStyle = 'rgba(127, 231, 255, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ship.x - cam.x, ship.y - cam.y);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.strokeStyle = PALETTE.teal;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx, sy, planet.radius + 12, -Math.PI / 2, -Math.PI / 2 + state.scanProgress * Math.PI * 2);
        ctx.stroke();
        const w = 190;
        const bx = ship.x - cam.x - w / 2;
        const by = ship.y - cam.y - 44;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.8)';
        ctx.fillRect(bx - 6, by - 20, w + 12, 34);
        text(`Scanning ${planet.name}`, bx + w / 2, by - 4, 13, PALETTE.teal, 'center', 700);
        ctx.fillStyle = PALETTE.edgeSoft;
        ctx.fillRect(bx, by, w, 7);
        ctx.fillStyle = PALETTE.teal;
        ctx.fillRect(bx, by, w * state.scanProgress, 7);
      }
    }
  }

  function drawWorld(mission, cam, time, mouse) {
    ctx.fillStyle = PALETTE.space;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawStarLayer(mission.sector.starsFar, cam, 0.3, time);
    drawNebulae(mission.sector, cam);
    drawStarLayer(mission.sector.starsNear, cam, 0.58, time);
    drawRoute(mission, cam, time);
    drawHomeport(mission, cam, time);
    for (const cache of mission.sector.caches) drawCache(cache, cam, time);
    drawAsteroids(mission.sector, cam);
    for (const planet of mission.sector.planets) drawPlanet(mission, planet, cam, time);
    drawScanFx(mission, cam, time);
    drawShip(mission, cam, time);
    if (mouse && mouse.inside && mission.state.screen === SCREEN_PLAY) {
      ctx.strokeStyle = 'rgba(238, 244, 248, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mouse.x - 14, mouse.y); ctx.lineTo(mouse.x - 5, mouse.y);
      ctx.moveTo(mouse.x + 5, mouse.y); ctx.lineTo(mouse.x + 14, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - 14); ctx.lineTo(mouse.x, mouse.y - 5);
      ctx.moveTo(mouse.x, mouse.y + 5); ctx.lineTo(mouse.x, mouse.y + 14);
      ctx.stroke();
    }
  }

  function resourceGroup(x, label, valueText, fraction, color, warn, time) {
    const blink = warn && Math.sin(time * 6) > -0.2;
    text(label, x, 24, 13, warn ? PALETTE.warn : PALETTE.muted, 'left', 600);
    text(valueText, x, 52, 26, warn && blink ? PALETTE.warn : PALETTE.text, 'left', 700, true);
    const barX = x + 64;
    const barW = 104;
    ctx.fillStyle = PALETTE.edgeSoft;
    ctx.fillRect(barX, 40, barW, 9);
    ctx.fillStyle = warn && blink ? PALETTE.warn : color;
    ctx.fillRect(barX, 40, barW * Math.max(0, Math.min(1, fraction)), 9);
    ctx.strokeStyle = 'rgba(238,244,248,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX + 0.5, 40.5, barW - 1, 8);
    if (warn) text('low', barX + barW + 6, 49, 12.5, PALETTE.warn, 'left', 700);
  }

  function drawHud(mission, time) {
    const state = mission.state;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, VIEW.width, LAYOUT.hudHeight);
    ctx.fillStyle = PALETTE.edge;
    ctx.fillRect(0, LAYOUT.hudHeight - 1, VIEW.width, 1);
    text('Farlight Survey', 16, 27, 18, PALETTE.text, 'left', 700);
    text(mission.clockText(), 16, 51, 15, PALETTE.teal, 'left', 600, true);
    text('mission clock', 92, 51, 12, PALETTE.faint, 'left', 500);

    resourceGroup(212, 'Fuel', String(Math.round(state.fuel)), state.fuel / RESOURCES.fuelMax, PALETTE.fuel, state.fuel <= RESOURCES.lowFuelAt, time);
    resourceGroup(452, 'Oxygen', String(Math.round(state.oxygen)), state.oxygen / RESOURCES.oxygenMax, PALETTE.oxygen, state.oxygen <= RESOURCES.lowOxygenAt, time);
    resourceGroup(692, 'Samples', String(state.samples), state.scannedCount / mission.sector.planets.length, PALETTE.samples, false, time);
    resourceGroup(932, 'Hull', String(Math.round(state.hull)), state.hull / RESOURCES.hullMax, PALETTE.hull, state.hull <= 30, time);

    text(`Planets ${state.scannedCount}/${mission.sector.planets.length}`, VIEW.width - 16, 30, 17, PALETTE.text, 'right', 700, true);
    text(state.best > 0 ? `Best score ${state.best}` : 'Survey in progress', VIEW.width - 16, 52, 12.5, PALETTE.muted, 'right', 500);
  }

  function drawMissionStrip(mission) {
    const y = LAYOUT.hudHeight;
    ctx.fillStyle = 'rgba(13, 21, 36, 0.92)';
    ctx.fillRect(0, y, VIEW.width, LAYOUT.stripHeight);
    ctx.fillStyle = PALETTE.edgeSoft;
    ctx.fillRect(0, y + LAYOUT.stripHeight - 1, VIEW.width, 1);
    text('Scan planets. Bring samples home to Homeport.', 16, y + 17, 14.5, PALETTE.text, 'left', 600);
    text('Far planets pay more samples. Watch your fuel.', 16, y + 35, 13, PALETTE.muted, 'left', 500);
    const t = mission.state.target;
    if (t) {
      const tx = t.kind === 'home' ? mission.sector.homeport.x : t.ref.x;
      const ty = t.kind === 'home' ? mission.sector.homeport.y : t.ref.y;
      const name = t.kind === 'home' ? 'Homeport' : t.kind === 'cache' ? 'Fuel cache' : t.ref.name;
      const dist = Math.round(mission.distanceTo(tx, ty));
      const est = mission.estimateRouteFuel(tx, ty);
      text(`Course: ${name}`, 700, y + 17, 14.5, PALETTE.amber, 'left', 700);
      text(`${dist} units · est. fuel ${est}`, 700, y + 35, 13, PALETTE.muted, 'left', 500, true);
    } else {
      text('No course set', 700, y + 17, 14.5, PALETTE.muted, 'left', 600);
      text('Click a planet to plan a route.', 700, y + 35, 13, PALETTE.faint, 'left', 500);
    }
  }

  function drawDiscoveryLog(mission) {
    const { logX: x, logY: y, logWidth: w, logHeight: h } = LAYOUT;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.94)', PALETTE.edge);
    text('Discovery log', x + 14, y + 26, 16, PALETTE.text, 'left', 700);
    text(`${mission.state.log.length} entries`, x + w - 14, y + 26, 12.5, PALETTE.muted, 'right', 500, true);
    ctx.fillStyle = PALETTE.edgeSoft;
    ctx.fillRect(x + 14, y + 36, w - 28, 1);
    const shown = mission.state.log.slice(0, LOG_MAX_SHOWN);
    let cy = y + 58;
    shown.forEach((entry, i) => {
      if (i > 0) {
        ctx.fillStyle = 'rgba(26, 50, 71, 0.8)';
        ctx.fillRect(x + 14, cy - 12, w - 28, 1);
      }
      text(entry.time, x + 14, cy, 12.5, PALETTE.teal, 'left', 600, true);
      if (entry.planetName) text(entry.planetName, x + 76, cy, 14.5, PALETTE.text, 'left', 700);
      cy += 17;
      const lines = wrapLines(entry.text, w - 28, 13, 400).slice(0, 2);
      for (const line of lines) {
        text(line, x + 14, cy, 13, PALETTE.muted, 'left', 400);
        cy += 16;
      }
      if (entry.samples > 0) {
        text(`+${entry.samples} samples`, x + 14, cy, 13, PALETTE.samples, 'left', 700, true);
        cy += 17;
      }
      cy += 9;
    });
    if (shown.length === 0) {
      text('Nothing found yet.', x + 14, cy, 13, PALETTE.muted, 'left', 400);
    }
  }

  function drawMinimap(mission, time) {
    const x = LAYOUT.minimapX;
    const y = LAYOUT.minimapY;
    const w = LAYOUT.minimapWidth;
    const h = LAYOUT.minimapHeight;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.94)', PALETTE.edge);
    text('Sector chart', x + 12, y + 21, 13.5, PALETTE.text, 'left', 700);
    text('Homeport SW', x + w - 12, y + 21, 11, PALETTE.faint, 'right', 500);
    const chartX = x + 14;
    const chartY = y + 30;
    const chartW = w - 28;
    const chartH = h - 42;
    const scale = Math.min(chartW / WORLD.width, chartH / WORLD.height);
    const ox = chartX + (chartW - WORLD.width * scale) / 2;
    const oy = chartY + (chartH - WORLD.height * scale) / 2;
    const px = (wx) => ox + wx * scale;
    const py = (wy) => oy + wy * scale;
    ctx.strokeStyle = PALETTE.edgeSoft;
    ctx.strokeRect(ox + 0.5, oy + 0.5, WORLD.width * scale - 1, WORLD.height * scale - 1);
    // Nebula hints and asteroid fields as faint washes.
    for (const nebula of mission.sector.nebulae) {
      ctx.fillStyle = `rgba(${nebula.tint}, 0.13)`;
      ctx.beginPath();
      ctx.arc(px(nebula.x), py(nebula.y), nebula.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const field of mission.sector.fields) {
      ctx.fillStyle = 'rgba(157, 180, 196, 0.12)';
      ctx.beginPath();
      ctx.arc(px(field.x), py(field.y), field.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // Route flown so far.
    if (mission.state.routeTrail.length > 1) {
      ctx.strokeStyle = 'rgba(63, 208, 201, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      mission.state.routeTrail.forEach((point, i) => {
        if (i === 0) ctx.moveTo(px(point.x), py(point.y));
        else ctx.lineTo(px(point.x), py(point.y));
      });
      ctx.stroke();
    }
    // Planned course.
    const t = mission.state.target;
    if (t) {
      const tx = t.kind === 'home' ? mission.sector.homeport.x : t.ref.x;
      const ty = t.kind === 'home' ? mission.sector.homeport.y : t.ref.y;
      ctx.strokeStyle = PALETTE.amber;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px(mission.ship.x), py(mission.ship.y));
      ctx.lineTo(px(tx), py(ty));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const planet of mission.sector.planets) {
      if (!planet.revealed) continue;
      if (planet.scanned) {
        ctx.fillStyle = planet.mid;
        ctx.beginPath();
        ctx.arc(px(planet.x), py(planet.y), 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(238, 244, 248, 0.7)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(200, 218, 230, 0.95)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px(planet.x), py(planet.y), 3.8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const cache of mission.sector.caches) {
      if (!cache.revealed || cache.taken) continue;
      ctx.fillStyle = PALETTE.cache;
      const cx = px(cache.x);
      const cy = py(cache.y);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 4);
      ctx.lineTo(cx + 4, cy);
      ctx.lineTo(cx, cy + 4);
      ctx.lineTo(cx - 4, cy);
      ctx.closePath();
      ctx.fill();
    }
    const home = mission.sector.homeport;
    ctx.fillStyle = PALETTE.homeport;
    ctx.fillRect(px(home.x) - 3.5, py(home.y) - 3.5, 7, 7);
    // Ship marker.
    const sx = px(mission.ship.x);
    const sy = py(mission.ship.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(mission.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -3.6);
    ctx.lineTo(-4, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    void time;
  }

  function drawPrompt(mission) {
    // The discovery card owns the bottom band while it is up.
    if (mission.state.card) return;
    const prompt = mission.currentPrompt();
    if (!prompt) return;
    setFont(15.5, 600);
    const w = ctx.measureText(prompt).width + 36;
    const x = LAYOUT.shipAnchorX - w / 2;
    const y = VIEW.height - 46;
    ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
    ctx.fillRect(x, y, w, 32);
    ctx.strokeStyle = 'rgba(63, 208, 201, 0.4)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 31);
    text(prompt, LAYOUT.shipAnchorX, y + 21, 15.5, PALETTE.text, 'center', 600);
  }

  function drawDiscoveryCard(mission, time) {
    const card = mission.state.card;
    if (!card) return;
    const remaining = card.until - mission.state.time;
    const alpha = Math.max(0, Math.min(1, remaining / 0.4));
    const w = 360;
    const h = card.cacheNote ? 116 : 96;
    // Bottom band, clear of the minimap on the left and the prompt line below.
    const x = 270;
    const y = VIEW.height - h - 18;
    ctx.globalAlpha = alpha;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.96)', PALETTE.amber);
    text(card.samples > 0 ? 'Discovery' : 'Fuel cache', x + 18, y + 26, 13, PALETTE.teal, 'left', 700);
    text(card.planetName, x + 18, y + 54, 25, PALETTE.text, 'left', 700);
    if (card.samples > 0) {
      text(`+${card.samples} samples`, x + w - 18, y + 54, 19, PALETTE.samples, 'right', 700, true);
    }
    text(card.finding, x + 18, y + 78, 14.5, PALETTE.muted, 'left', 400);
    if (card.cacheNote) text(card.cacheNote, x + 18, y + 100, 13.5, PALETTE.amber, 'left', 600);
    ctx.globalAlpha = 1;
    void time;
  }

  function drawButton(id, x, y, w, h, label, primary, mouse) {
    const hover = mouse && mouse.inside && mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    ctx.fillStyle = primary ? (hover ? '#ffc266' : PALETTE.amber) : hover ? PALETTE.panelSoft : PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = primary ? '#8a5f1d' : PALETTE.edge;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    text(label, x + w / 2, y + h / 2 + 7, 19, primary ? '#241703' : PALETTE.text, 'center', 700);
    buttons.push({ id, x, y, w, h });
    return hover;
  }

  function keyChip(label, x, y) {
    setFont(12.5, 700, true);
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = PALETTE.panelSoft;
    ctx.fillRect(x, y - 13, w, 19);
    ctx.strokeStyle = PALETTE.edge;
    ctx.strokeRect(x + 0.5, y - 12.5, w - 1, 18);
    text(label, x + w / 2, y + 1, 12.5, PALETTE.text, 'center', 700, true);
    return w;
  }

  function drawTitle(mission, mouse) {
    ctx.fillStyle = 'rgba(4, 7, 12, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 900;
    const h = 640;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.97)', PALETTE.edge);
    text('Farlight Survey', VIEW.width / 2, y + 66, 52, PALETTE.text, 'center', 700);
    text('Chart the quiet sector', VIEW.width / 2, y + 96, 20, PALETTE.teal, 'center', 600);
    text('You fly a small survey ship in a sector nobody has charted. Scan its planets,', VIEW.width / 2, y + 130, 16, PALETTE.muted, 'center', 400);
    text('load the samples, and get home before your fuel or oxygen runs out.', VIEW.width / 2, y + 153, 16, PALETTE.muted, 'center', 400);

    const colL = x + 44;
    const colR = x + w / 2 + 24;
    let ly = y + 198;
    text('Your mission', colL, ly, 18, PALETTE.amber, 'left', 700);
    ly += 28;
    const missionLines = [
      'Fly to a planet and hold E inside its scan ring.',
      'Each scan banks samples and writes a log entry.',
      'Far planets pay more samples, but cost more fuel.',
      'Scans can reveal fuel caches. Use them or limp home.',
      'Dock at Homeport to end the survey and score.',
      'Asteroid fields slow you down. Hard hits cost hull.',
    ];
    for (const line of missionLines) {
      text('·', colL, ly, 15, PALETTE.teal, 'left', 700);
      text(line, colL + 16, ly, 14.5, PALETTE.text, 'left', 400);
      ly += 25;
    }
    ly += 8;
    text('Score: samples, planets scanned, fuel and hull left.', colL, ly, 13.5, PALETTE.muted, 'left', 400);

    let ry = y + 198;
    text('Controls', colR, ry, 18, PALETTE.amber, 'left', 700);
    ry += 28;
    const controls = [
      [['W', 'A', 'S', 'D'], 'thrust (arrows work too)'],
      [['Shift'], 'boost, burns fuel fast'],
      [['E'], 'hold to scan, hold to dock'],
      [['Mouse'], 'click a planet to set a course'],
      [['P'], 'pause'],
    ];
    for (const [keys, desc] of controls) {
      let kx = colR;
      for (const key of keys) {
        kx += keyChip(key, kx, ry) + 5;
      }
      text(desc, kx + 6, ry + 1, 14.5, PALETTE.text, 'left', 400);
      ry += 27;
    }
    ry += 8;
    text('Your ship drifts. Thrust against your', colR, ry, 13.5, PALETTE.muted, 'left', 400);
    text('own momentum to slow down and turn.', colR, ry + 19, 13.5, PALETTE.muted, 'left', 400);

    // A taste of the chart: five of the ten planets, with what a scan pays.
    const stripY = y + 452;
    text('Ten planets wait out there. A few of them:', VIEW.width / 2, stripY - 34, 14, PALETTE.muted, 'center', 500);
    const shown = ['Vesperine', 'Anhara', 'Mirenna', 'Sefra', 'Dovak'];
    const slotW = 150;
    const startX = VIEW.width / 2 - (slotW * shown.length) / 2 + slotW / 2;
    shown.forEach((name, i) => {
      const planet = mission.sector.planets.find((p) => p.name === name);
      if (!planet) return;
      const cx = startX + i * slotW;
      const mini = { ...planet, radius: 20, moonAngle: 0.7 };
      drawPlanetBody(mini, cx, stripY, 0);
      text(planet.name, cx, stripY + 34, 14, PALETTE.text, 'center', 700);
      text(`${planet.samples} samples`, cx, stripY + 51, 12, PALETTE.samples, 'center', 600, true);
    });

    const ruleY = y + h - 108;
    text('Fuel burns when you thrust. Oxygen drains the whole mission. Empty tanks end the run.', VIEW.width / 2, ruleY, 14.5, PALETTE.text, 'center', 500);
    if (mission.state.best > 0) {
      text(`Best survey so far: ${mission.state.best}`, VIEW.width / 2, ruleY + 24, 13.5, PALETTE.muted, 'center', 500, true);
    }
    drawButton('launch', VIEW.width / 2 - 115, y + h - 74, 230, 52, 'Launch survey', true, mouse);
  }

  function statBox(x, y, w, label, value, color) {
    panel(x, y, w, 74, PALETTE.panelSoft, PALETTE.edgeSoft);
    text(label, x + w / 2, y + 24, 12.5, PALETTE.muted, 'center', 600);
    text(value, x + w / 2, y + 56, 26, color || PALETTE.text, 'center', 700, true);
  }

  function drawEndScreen(mission, mouse, failed) {
    const state = mission.state;
    ctx.fillStyle = 'rgba(4, 7, 12, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 940;
    const h = 606;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.97)', failed ? PALETTE.warn : PALETTE.edge);
    text(failed ? 'Ship adrift' : 'Mission debrief', VIEW.width / 2, y + 58, 40, failed ? PALETTE.warn : PALETTE.text, 'center', 700);
    let grade;
    if (failed) grade = state.failReason;
    else if (state.scannedCount >= 8) grade = 'A chart the whole sector can trust.';
    else if (state.scannedCount >= 5) grade = 'A solid survey, well flown.';
    else if (state.scannedCount >= 2) grade = 'A short survey, safely home.';
    else grade = 'Barely a survey, but home in one piece.';
    text(grade, VIEW.width / 2, y + 88, 16.5, PALETTE.muted, 'center', 400);

    const statsY = y + 112;
    const bw = 158;
    const gap = 14;
    const totalW = bw * 5 + gap * 4;
    let bx = VIEW.width / 2 - totalW / 2;
    statBox(bx, statsY, bw, 'Planets scanned', `${state.scannedCount}/${mission.sector.planets.length}`, PALETTE.teal); bx += bw + gap;
    statBox(bx, statsY, bw, 'Samples', String(state.samples), PALETTE.samples); bx += bw + gap;
    statBox(bx, statsY, bw, 'Fuel left', String(Math.round(state.fuel)), PALETTE.fuel); bx += bw + gap;
    statBox(bx, statsY, bw, 'Hull', String(Math.round(state.hull)), PALETTE.hull); bx += bw + gap;
    statBox(bx, statsY, bw, 'Mission time', mission.clockText(), PALETTE.text);

    text('Survey score', VIEW.width / 2, statsY + 122, 14, PALETTE.muted, 'center', 600);
    text(String(state.score), VIEW.width / 2, statsY + 166, 46, PALETTE.amber, 'center', 700, true);
    if (state.best > 0 && state.score >= state.best && !failed) {
      text('Best survey yet', VIEW.width / 2, statsY + 190, 13.5, PALETTE.good, 'center', 600);
    }

    const logY = statsY + 212;
    text('Discovery log', x + 44, logY, 16, PALETTE.text, 'left', 700);
    const entries = [...state.log].reverse().slice(0, 12);
    const colW = (w - 88 - 24) / 2;
    entries.forEach((entry, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const ex = x + 44 + col * (colW + 24);
      const ey = logY + 24 + row * 30;
      text(entry.time, ex, ey, 12, PALETTE.teal, 'left', 600, true);
      const label = entry.text;
      const lines = wrapLines(label, colW - 62, 12.5, 400).slice(0, 2);
      lines.forEach((line, li) => {
        text(line, ex + 62, ey + li * 15, 12.5, PALETTE.muted, 'left', 400);
      });
      if (entry.samples > 0) {
        text(`+${entry.samples}`, ex + colW, ey, 12.5, PALETTE.samples, 'right', 700, true);
      }
    });

    drawButton('again', VIEW.width / 2 - 115, y + h - 72, 230, 50, 'Fly again', true, mouse);
  }

  function drawPaused(mouse) {
    ctx.fillStyle = 'rgba(4, 7, 12, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 480;
    const h = 240;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    panel(x, y, w, h, 'rgba(13, 21, 36, 0.97)', PALETTE.edge);
    text('Paused', VIEW.width / 2, y + 62, 34, PALETTE.text, 'center', 700);
    text('The sector waits. Your drift is held.', VIEW.width / 2, y + 94, 15, PALETTE.muted, 'center', 400);
    text('W A S D thrust · Shift boost · E scan and dock', VIEW.width / 2, y + 126, 13.5, PALETTE.muted, 'center', 400);
    drawButton('resume', VIEW.width / 2 - 100, y + 152, 200, 48, 'Resume', true, mouse);
  }

  function draw(mission, ui) {
    buttons.length = 0;
    const time = mission.state.time;
    const cam = updateCamera(mission, ui.dt || 0.016, ui.snapCamera);
    lastCam.x = cam.x;
    lastCam.y = cam.y;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04070c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawWorld(mission, cam, time, ui.mouse);
    const screen = mission.state.screen;
    if (screen === SCREEN_TITLE) {
      drawTitle(mission, ui.mouse);
      return;
    }
    drawHud(mission, time);
    drawMissionStrip(mission);
    drawDiscoveryLog(mission);
    drawMinimap(mission, time);
    drawPrompt(mission);
    drawDiscoveryCard(mission, time);
    if (screen === SCREEN_PAUSED) drawPaused(ui.mouse);
    else if (screen === SCREEN_DEBRIEF) drawEndScreen(mission, ui.mouse, false);
    else if (screen === SCREEN_FAILED) drawEndScreen(mission, ui.mouse, true);
    void SCREEN_PLAY;
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    toLogical,
    buttons,
    /** The camera used by the last draw, so clicks land where the player sees. */
    cameraPos() {
      return lastCam;
    },
  };
}
