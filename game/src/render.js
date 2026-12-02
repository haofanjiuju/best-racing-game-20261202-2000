// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop colour.
// Canvas shapes and text only — every pixel is drawn by this file, no image assets.
import { CAR, FIELD, FONT, LAPS, PALETTE, TRACK_HALF } from './config.js';
import { centrelinePoints, curvatureAt, headingAt, pointAt, TRACK_COUNT } from './track.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Pre-rolled grass patches, so the scenery is the same every visit. */
const PATCHES = (() => {
  const random = createRandom(20261202);
  const list = [];
  for (let i = 0; i < 90; i += 1) {
    list.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      r: 12 + random() * 42,
      light: random() > 0.5,
    });
  }
  return list;
})();

/** Corner ranges where red/white curbs are painted, from the track's own curvature. */
const CURB_RANGES = (() => {
  const ranges = [];
  let start = -1;
  for (let i = 0; i < TRACK_COUNT; i += 1) {
    const sharp = Math.abs(curvatureAt(i)) > 0.016;
    if (sharp && start === -1) start = i;
    if (!sharp && start !== -1) {
      if (i - start > 12) ranges.push([start, i]);
      start = -1;
    }
  }
  if (start !== -1 && TRACK_COUNT - start > 12) ranges.push([start, TRACK_COUNT]);
  return ranges;
})();

function formatMs(ms) {
  if (!ms) return '--:--.---';
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const speedLabel = cachedLabel('');
  const lapLabel = cachedLabel('LAP ');
  const posLabel = cachedLabel('P');
  const timeLabel = cachedLabel('');
  const lastLabel = cachedLabel('LAST ');
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function strokePath(points, width, color, dash) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i][0], points[i][1]);
    context.closePath();
    context.lineWidth = width;
    context.strokeStyle = color;
    context.setLineDash(dash ?? []);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
    context.setLineDash([]);
  }

  function drawGrass() {
    context.fillStyle = PALETTE.grassA;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mowed stripes.
    context.fillStyle = PALETTE.grassB;
    for (let x = 0; x < FIELD.width; x += 160) context.fillRect(x, 0, 80, FIELD.height);
    for (const p of PATCHES) {
      context.fillStyle = p.light ? PALETTE.grassB : PALETTE.grassPatch;
      context.beginPath();
      context.ellipse(p.x, p.y, p.r, p.r * 0.6, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTrack() {
    const pts = centrelinePoints();
    // Outer border, then asphalt, then a white ring left at the edges.
    strokePath(pts, TRACK_HALF * 2 + 14, '#20242c');
    strokePath(pts, TRACK_HALF * 2, PALETTE.asphaltEdge);
    strokePath(pts, TRACK_HALF * 2 - 6, PALETTE.asphalt);
    // Centre dashed line.
    strokePath(pts, 3, PALETTE.centreLine, [20, 26]);
    // Red/white curbs on the outside of the sharp corners.
    for (const [from, to] of CURB_RANGES) {
      let toggle = 0;
      for (let i = from; i < to; i += 3) {
        const curv = curvatureAt(i);
        const h = headingAt(i);
        const [cx, cy] = pointAt(i);
        // Outside of the turn: right side for a left turn, left side for a right turn.
        const side = curv > 0 ? 1 : -1;
        const ox = Math.sin(h) * side;
        const oy = -Math.cos(h) * side;
        context.save();
        context.translate(cx + ox * (TRACK_HALF + 4), cy + oy * (TRACK_HALF + 4));
        context.rotate(h);
        context.fillStyle = toggle % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
        context.fillRect(-7, -5, 14, 10);
        context.restore();
        toggle += 1;
      }
    }
    // Start/finish: a checkered band across the track at sample 0.
    const [sx, sy] = pointAt(0);
    const sh = headingAt(0);
    context.save();
    context.translate(sx, sy);
    context.rotate(sh);
    const cell = 7;
    for (let row = -4; row < 4; row += 1) {
      for (let col = -8; col < 8; col += 1) {
        context.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f2ea';
        context.fillRect(col * cell, row * cell, cell, cell);
      }
    }
    context.restore();
  }

  function drawDust(state) {
    for (const p of state.dust) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, (p.life / 0.55)) * 0.55;
      context.fillStyle = PALETTE.dust;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (1.6 - p.life), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car, isPlayer) {
    context.save();
    context.translate(car.x, car.y);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(3, 4, 20, 12, car.angle, 0, Math.PI * 2);
    context.fill();
    context.rotate(car.angle);
    // Wheels.
    context.fillStyle = '#101216';
    context.fillRect(-13, -11, 9, 5);
    context.fillRect(-13, 6, 9, 5);
    context.fillRect(6, -11, 9, 5);
    context.fillRect(6, 6, 9, 5);
    // Body.
    context.fillStyle = car.driver.color;
    context.beginPath();
    context.roundRect(-17, -9, 34, 18, 6);
    context.fill();
    // Nose stripe and rear wing.
    context.fillStyle = car.driver.dark;
    context.fillRect(-17, -9, 6, 18);
    context.fillStyle = '#101216';
    context.fillRect(-19, -11, 3, 22);
    // Windshield and roof number.
    context.fillStyle = 'rgba(16,20,28,0.85)';
    context.beginPath();
    context.roundRect(2, -7, 9, 14, 3);
    context.fill();
    context.fillStyle = '#f5f2ea';
    context.beginPath();
    context.arc(-4, 0, 6.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#14161c';
    context.font = `bold 9px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(car.driver.number, -4, 0.5);
    context.textBaseline = 'alphabetic';
    context.restore();
    // Marker above the player's car so it is never lost in the pack.
    if (isPlayer) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(car.x, car.y - 26);
      context.lineTo(car.x - 7, car.y - 36);
      context.lineTo(car.x + 7, car.y - 36);
      context.closePath();
      context.fill();
    }
  }

  function drawMinimap(state) {
    const pts = centrelinePoints();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const box = { x: FIELD.width - 216, y: FIELD.height - 132, w: 196, h: 112 };
    const scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY)) * 0.9;
    const ox = box.x + (box.w - (maxX - minX) * scale) / 2 - minX * scale;
    const oy = box.y + (box.h - (maxY - minY) * scale) / 2 - minY * scale;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(box.x - 8, box.y - 8, box.w + 16, box.h + 16, 10);
    context.fill();
    context.beginPath();
    for (let i = 0; i < pts.length; i += 1) {
      const px = ox + pts[i][0] * scale;
      const py = oy + pts[i][1] * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.lineWidth = 5;
    context.strokeStyle = PALETTE.asphaltEdge;
    context.stroke();
    context.lineWidth = 3;
    context.strokeStyle = PALETTE.asphalt;
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.driver.human ? '#ffffff' : car.driver.color;
      context.beginPath();
      context.arc(ox + car.x * scale, oy + car.y * scale, car.driver.human ? 5 : 4, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#14161c';
      context.lineWidth = 1.5;
      context.stroke();
    }
  }

  function drawHud(state, raceTimeMs) {
    const player = state.player;
    context.textBaseline = 'top';
    // Top-left: lap and position.
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(16, 14, 320, 92, 12);
    context.fill();
    text(lapLabel(`${Math.min(player.lap, LAPS)}/${LAPS}`), 32, 26, 28, PALETTE.text, 'left', '700');
    text(`P${player.position} / 4`, 32, 62, 22, player.position === 1 ? PALETTE.accent : PALETTE.text, 'left', '700');
    text(timeLabel(formatMs(raceTimeMs)), 320, 28, 22, PALETTE.text, 'right');
    text(lastLabel(formatMs(player.lastLapMs)), 320, 58, 15, PALETTE.muted, 'right');
    text(bestLabel(formatMs(player.bestLapMs)), 320, 78, 15, PALETTE.muted, 'right');
    // Top-right: speed.
    const kmh = Math.round(Math.abs(player.speed) * 0.5);
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(FIELD.width - 196, 14, 180, 92, 12);
    context.fill();
    text(speedLabel(String(kmh)), FIELD.width - 44, 22, 52, PALETTE.text, 'right', '800');
    text('km/h', FIELD.width - 44, 78, 16, PALETTE.muted, 'right');
    // Speed bar.
    const barW = 148;
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.fillRect(FIELD.width - 180, 96, barW, 6);
    context.fillStyle = player.offTrack ? '#d98a2b' : PALETTE.accent;
    context.fillRect(FIELD.width - 180, 96, barW * Math.min(1, Math.abs(player.speed) / CAR.topSpeed), 6);
    if (player.offTrack) text('OFF TRACK', FIELD.width - 180, 108, 13, '#f2b705', 'left', '700');
    if (player.wrongWay) {
      text('WRONG WAY!', FIELD.width / 2, 120, 30, '#ff5347', 'center', '800');
    }
    drawMinimap(state);
    // Bottom-left: controls, small.
    text('↑/W throttle · ↓/S brake · ← → steer · P pause · R restart', 20, FIELD.height - 26, 14, 'rgba(242,244,246,0.6)', 'left');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 720;
    const height = 168 + lines.length * 36;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 76, 46, accent ?? PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 130 + index * 36, 21, PALETTE.muted, 'center');
    }
    if (prompt) text(prompt, FIELD.width / 2, y + height - 36, 22, PALETTE.accent, 'center', '700');
  }

  function drawResults(state) {
    const results = state.results ?? [];
    const width = 780;
    const height = 190 + results.length * 44;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.textBaseline = 'alphabetic';
    text('RACE COMPLETE', FIELD.width / 2, y + 66, 42, PALETTE.accent, 'center', '800');
    text(`Sunset GP · ${LAPS} laps · ${formatMs(Math.round(state.player.finishTime * 1000))} total`, FIELD.width / 2, y + 100, 19, PALETTE.muted, 'center');
    for (let i = 0; i < results.length; i += 1) {
      const r = results[i];
      const rowY = y + 140 + i * 44;
      context.fillStyle = r.human ? 'rgba(242,183,5,0.16)' : 'transparent';
      context.fillRect(x + 16, rowY - 26, width - 32, 38);
      text(`P${r.position}`, x + 40, rowY, 22, r.human ? PALETTE.accent : PALETTE.text, 'left', '800');
      context.fillStyle = r.color;
      context.beginPath();
      context.arc(x + 130, rowY - 7, 9, 0, Math.PI * 2);
      context.fill();
      text(`#${r.number} ${r.name}`, x + 150, rowY, 22, PALETTE.text, 'left', '700');
      text(r.finished ? formatMs(r.totalMs) : 'DNF', x + width - 190, rowY, 20, PALETTE.muted, 'right');
      text(`BEST ${formatMs(r.bestLapMs)}`, x + width - 40, rowY, 16, PALETTE.muted, 'right');
    }
    text('Press Space or click to race again', FIELD.width / 2, y + height - 28, 21, PALETTE.accent, 'center', '700');
  }

  const TITLE_LINES = [
    '3 laps. Beat NOVA, PIKA and VIOLET to the line.',
    'Throttle ↑/W · Brake ↓/S · Steer ← → or A/D · Pause P · Restart R',
    'Stay on the tarmac — the grass is slow.',
  ];

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, countdown, bestMs) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass();
    drawTrack();
    drawDust(state);
    for (const car of state.cars) drawCar(car, car.driver.human);
    const raceTimeMs = Math.round(state.raceTime * 1000);
    if (screen === SCREEN_TITLE) {
      const lines = [...TITLE_LINES];
      if (bestMs) lines.push(`Your best total: ${formatMs(bestMs)}`);
      drawPanel('SUNSET GP', lines, 'Press Space or click to start');
      return;
    }
    if (screen === SCREEN_COUNTDOWN) {
      drawHud(state, 0);
      const label = countdown > 0 ? String(countdown) : 'GO!';
      context.textBaseline = 'alphabetic';
      text(label, FIELD.width / 2, FIELD.height / 2 - 40, 120, countdown > 0 ? '#ff5347' : '#7ee787', 'center', '800');
      return;
    }
    drawHud(state, raceTimeMs);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The race waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawResults(state);
    } else if (screen === SCREEN_PLAY && state.player.lap === LAPS && !state.player.finished) {
      text('FINAL LAP', FIELD.width / 2, 150, 34, PALETTE.accent, 'center', '800');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatMs };
}
