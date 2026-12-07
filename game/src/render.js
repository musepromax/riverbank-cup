// render.js — everything on screen, drawn on one canvas.
// One clear job: turn game state into pixels. No logic, no input.

import {
  CANVAS_W, CANVAS_H, PITCH, GOAL_LEFT, GOAL_RIGHT, GOAL_DEPTH,
  SCOREBAR_H, STAND_TOP, STAND_BOTTOM, CROWD_COUNT, PLAYER_R, BALL_R,
} from './config.js';
import { clamp } from './physics.js';

// Deterministic crowd: seeded so every frame draws the same faces.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CROWD_COLORS = ['#e8e4d8', '#d95f4b', '#4b8fd9', '#e8c84b', '#7ec850', '#c96ba8', '#8a6fd9', '#f2f2f2'];
const crowd = [];
{
  const rnd = mulberry32(20261207);
  for (let i = 0; i < CROWD_COUNT; i++) {
    const top = i % 2 === 0;
    const stand = top ? STAND_TOP : STAND_BOTTOM;
    crowd.push({
      x: 8 + rnd() * (CANVAS_W - 16),
      y: stand.y + 6 + rnd() * (stand.h - 12),
      color: CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)],
      phase: rnd() * Math.PI * 2,
      energy: 0.4 + rnd() * 0.6,
    });
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawCrowd(ctx, now, excitement) {
  for (const stand of [STAND_TOP, STAND_BOTTOM]) {
    ctx.fillStyle = '#2b3a4a';
    ctx.fillRect(stand.x, stand.y, stand.w, stand.h);
  }
  for (const fan of crowd) {
    const wave = Math.sin(now * 2.2 + fan.phase + fan.x * 0.01) * 1.5;
    const jump = excitement * fan.energy * (6 + 4 * Math.sin(now * 9 + fan.phase));
    ctx.fillStyle = fan.color;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y + wave - jump, 3.4, 0, Math.PI * 2);
    ctx.fill();
    // Arms up when the crowd erupts.
    if (excitement > 0.45) {
      ctx.strokeStyle = fan.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(fan.x - 3, fan.y - jump - 1);
      ctx.lineTo(fan.x - 6, fan.y - jump - 8);
      ctx.moveTo(fan.x + 3, fan.y - jump - 1);
      ctx.lineTo(fan.x + 6, fan.y - jump - 8);
      ctx.stroke();
    }
  }
}

function drawPitch(ctx) {
  // Mown stripes.
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / stripes, PITCH.y, PITCH.w / stripes, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  // Outer boundary.
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const dir of [1, -1]) {
    ctx.strokeRect(dir > 0 ? PITCH.x : PITCH.x + PITCH.w - 150, PITCH.y + PITCH.h / 2 - 130, 150, 260);
    ctx.strokeRect(dir > 0 ? PITCH.x : PITCH.x + PITCH.w - 62, PITCH.y + PITCH.h / 2 - 74, 62, 148);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(dir > 0 ? PITCH.x + 108 : PITCH.x + PITCH.w - 108, PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs: quarter circles inside the pitch.
  const corners = [
    { cx: PITCH.x, cy: PITCH.y, a0: 0, a1: Math.PI / 2 },
    { cx: PITCH.x + PITCH.w, cy: PITCH.y, a0: Math.PI / 2, a1: Math.PI },
    { cx: PITCH.x, cy: PITCH.y + PITCH.h, a0: -Math.PI / 2, a1: 0 },
    { cx: PITCH.x + PITCH.w, cy: PITCH.y + PITCH.h, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  for (const c of corners) {
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, 16, c.a0, c.a1);
    ctx.stroke();
  }
  // Goals: white posts, net mesh behind the line.
  for (const g of [GOAL_LEFT, GOAL_RIGHT]) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(g.x + (g.w * i) / 4, g.y);
      ctx.lineTo(g.x + (g.w * i) / 4, g.y + g.h);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(g.x, g.y + (g.h * i) / 8);
      ctx.lineTo(g.x + g.w, g.y + (g.h * i) / 8);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(g.x + (g === GOAL_LEFT ? g.w - 4 : 0), g.y - 3, 4, g.h + 6);
  }
}

function drawPlayer(ctx, p, isControlled, now) {
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_R * 0.85, PLAYER_R * 0.95, PLAYER_R * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: shirt circle with trim ring, shorts hint, head.
  const def = p.def;
  ctx.fillStyle = def.shirt;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = def.shirtTrim;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_R - 1.5, 0, Math.PI * 2);
  ctx.stroke();
  // Facing tick: the direction the player runs.
  ctx.strokeStyle = def.shirtTrim;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER_R + 5), p.y + Math.sin(p.face) * (PLAYER_R + 5));
  ctx.stroke();
  // Head.
  ctx.fillStyle = '#f1c89b';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 2, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Number.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 1);
  // Controlled-player ring + name tag.
  if (isControlled) {
    const pulse = 2 + Math.sin(now * 5) * 1.2;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R + 6 + pulse * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - PLAYER_R - 16);
    ctx.lineTo(p.x - 6, p.y - PLAYER_R - 24);
    ctx.lineTo(p.x + 6, p.y - PLAYER_R - 24);
    ctx.closePath();
    ctx.fill();
  }
  // Stamina bar under the controlled player.
  if (isControlled) {
    const w = 40;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, p.x - w / 2, p.y + PLAYER_R + 8, w, 6, 3);
    ctx.fill();
    ctx.fillStyle = p.stamina > 30 ? '#7ee787' : '#ffb454';
    roundRect(ctx, p.x - w / 2 + 1, p.y + PLAYER_R + 9, (w - 2) * clamp(p.stamina / 100, 0, 1), 4, 2);
    ctx.fill();
  }
}

function drawBall(ctx, ball) {
  // Shadow on the turf, shrinking as the ball rises.
  const shScale = clamp(1 - ball.z / 260, 0.45, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + BALL_R * 0.8, BALL_R * shScale, BALL_R * 0.4 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = ball.y - ball.z;
  // White ball with black patches so it reads at speed.
  ctx.fillStyle = '#fdfdfd';
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL_R - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(ball.x + Math.cos(ball.spin) * 3, by + Math.sin(ball.spin) * 3, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x - Math.cos(ball.spin + 2) * 4, by - Math.sin(ball.spin + 2) * 4, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, home, away, clockSeconds, phase, shotPower) {
  ctx.fillStyle = '#12222e';
  ctx.fillRect(0, 0, CANVAS_W, SCOREBAR_H);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, SCOREBAR_H - 4, CANVAS_W, 4);
  const cx = CANVAS_W / 2;
  // Phase label (top row).
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const label = phase === 'menu' ? 'RIVERBANK CUP' : phase === 'fulltime' ? 'FULL TIME' : phase === 'paused' ? 'PAUSED' : phase === 'goal' ? 'GOAL!' : clockSeconds > 60 ? 'FIRST HALF' : 'SECOND HALF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, 12);
  // Team names + score (middle row).
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillStyle = home.def.shirt;
  ctx.textAlign = 'right';
  ctx.fillText(home.def.name.toUpperCase(), cx - 90, 38);
  ctx.fillStyle = away.def.shirt;
  ctx.textAlign = 'left';
  ctx.fillText(away.def.name.toUpperCase(), cx + 90, 38);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${home.score} — ${away.score}`, cx, 38);
  // Clock (bottom row).
  const mins = Math.floor(clockSeconds / 60);
  const secs = Math.floor(clockSeconds % 60);
  ctx.font = 'bold 20px system-ui, monospace';
  ctx.fillStyle = clockSeconds <= 10 && phase === 'playing' ? '#ff6b5e' : '#ffd166';
  ctx.fillText(`${mins}:${String(secs).padStart(2, '0')}`, cx, 61);
  // Shot power meter while charging (thin bar on the bar's bottom edge).
  if (shotPower > 0) {
    const w = 220, x = cx - w / 2, y = SCOREBAR_H - 6;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, x, y, w, 5, 2);
    ctx.fill();
    ctx.fillStyle = shotPower > 0.75 ? '#ff6b5e' : shotPower > 0.4 ? '#ffd166' : '#7ee787';
    roundRect(ctx, x + 1, y + 1, (w - 2) * shotPower, 3, 1);
    ctx.fill();
  }
  // Controls hint, right side.
  ctx.textAlign = 'right';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('WASD move · SPACE pass · hold J shoot · SHIFT sprint · P pause', CANVAS_W - 16, 58);
  ctx.textAlign = 'left';
  ctx.fillText('RIVERBANK CUP — make.fun', 16, 58);
}

function drawBanner(ctx, text, sub, color) {
  ctx.fillStyle = 'rgba(10,20,28,0.72)';
  ctx.fillRect(0, CANVAS_H / 2 - 78, CANVAS_W, 156);
  ctx.fillStyle = color;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS_W / 2, CANVAS_H / 2 - 18);
  if (sub) {
    ctx.fillStyle = '#fff';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(sub, CANVAS_W / 2, CANVAS_H / 2 + 42);
  }
}

function drawConfetti(ctx, particles) {
  for (const pt of particles) {
    ctx.fillStyle = pt.color;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 0.6);
    ctx.restore();
  }
}

export function drawMenu(ctx, now) {
  // Dim the pitch behind the menu.
  ctx.fillStyle = 'rgba(8,18,26,0.62)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f2c14e';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.fillText('RIVERBANK CUP', CANVAS_W / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillText('Riverbank Rovers  vs  Hilltop Hornets  ·  5-a-side  ·  2:00 on the clock', CANVAS_W / 2, 252);
  // Start button (pulses gently).
  const pulse = 1 + Math.sin(now * 3) * 0.04;
  const bw = 300 * pulse, bh = 64;
  const bx = CANVAS_W / 2 - bw / 2, by = 330;
  ctx.fillStyle = '#0e8f7a';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 3;
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('▶  KICK OFF', CANVAS_W / 2, by + bh / 2 + 1);
  // Controls card.
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  roundRect(ctx, CANVAS_W / 2 - 330, 440, 660, 150, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '20px system-ui, sans-serif';
  const lines = [
    'WASD / Arrow keys — run with the ball',
    'SPACE — pass to a teammate   ·   Click — pass towards the mouse',
    'Hold J — charge a shot, release to shoot   ·   SHIFT — sprint (uses stamina)',
    'P — pause   ·   R — restart the match',
  ];
  lines.forEach((line, i) => ctx.fillText(line, CANVAS_W / 2, 470 + i * 30));
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('First to the final whistle wins. A draw goes to the team that scored last — no, it stays a draw. Play fair.', CANVAS_W / 2, 622);
}

export function drawFullTime(ctx, home, away) {
  ctx.fillStyle = 'rgba(8,18,26,0.78)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const result = home.score > away.score ? 'RIVERBANK ROVERS WIN!' : away.score > home.score ? 'HILLTOP HORNETS WIN!' : "IT'S A DRAW!";
  ctx.fillStyle = '#f2c14e';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText('FULL TIME', CANVAS_W / 2, 210);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(result, CANVAS_W / 2, 280);
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText(`${home.def.short}  ${home.score} — ${away.score}  ${away.def.short}`, CANVAS_W / 2, 380);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Riverbank Rovers  vs  Hilltop Hornets', CANVAS_W / 2, 448);
  const bw = 300, bh = 60;
  ctx.fillStyle = '#0e8f7a';
  roundRect(ctx, CANVAS_W / 2 - bw / 2, 500, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 3;
  roundRect(ctx, CANVAS_W / 2 - bw / 2, 500, bw, bh, 12);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('↻  PLAY AGAIN', CANVAS_W / 2, 531);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Press R or click Play Again', CANVAS_W / 2, 600);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,18,26,0.6)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  drawBanner(ctx, 'PAUSED', 'Press P to resume · R to restart', '#fff');
}

/** Draw one frame of the whole game. `state` is the object main.js owns. */
export function drawGame(ctx, state) {
  const { home, away, ball, now, excitement, confetti, phase, clock, shotPower, controlled } = state;
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  drawCrowd(ctx, now, excitement);
  drawPitch(ctx);
  drawConfetti(ctx, confetti);
  // Players, away team first so the home side draws on top.
  for (const p of away.players) drawPlayer(ctx, p, false, now);
  for (const p of home.players) drawPlayer(ctx, p, p === controlled, now);
  drawBall(ctx, ball);
  drawScoreboard(ctx, home, away, clock, phase, shotPower);
  if (phase === 'goal') {
    const scorer = state.lastScorer;
    drawBanner(ctx, 'GOAL!', scorer ? `${scorer.def.name} score — ${home.score} : ${away.score}` : '', '#ffd166');
  }
  if (phase === 'menu') drawMenu(ctx, now);
  if (phase === 'fulltime') drawFullTime(ctx, home, away);
  if (phase === 'paused') drawPaused(ctx);
}
