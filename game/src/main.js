// main.js — Riverbank Cup: the game loop, state machine and player control.
// One clear job: own the match state and wire every module together.
// URL helpers for testing and screenshots (all go through the real game paths):
//   ?demo=1        attract mode: the AI plays both sides, match starts itself
//   ?t=SECONDS     match length (default 120)
//   ?scene=goal    start a match and score a real goal for the Rovers
//   ?scene=fulltime start a short match with the score preset, to the whistle

import {
  CANVAS_W, CANVAS_H, PITCH, GOAL_RIGHT,
  MATCH_SECONDS, WALK_SPEED, SPRINT_SPEED, SPRINT_DRAIN, STAMINA_REGEN,
  TACKLE_RANGE, TACKLE_COOLDOWN, GOAL_CELEBRATION_SECONDS,
  HOME_TEAM, AWAY_TEAM, PLAYER_R,
} from './config.js';
import { clamp, dist, angleTo, separateCircles } from './physics.js';
import { createInput } from './input.js';
import { makeTeam, resetPositions, runPlayerAI, bestPassTarget, pickShotTarget } from './teams.js';
import { makeBall, release, passBall, shootBall, stepBall } from './ball.js';
import { createAudio } from './audio.js';
import { drawGame } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const input = createInput(canvas);
const audio = createAudio();

const home = makeTeam(HOME_TEAM, 1);
const away = makeTeam(AWAY_TEAM, -1);
const ball = makeBall();

const state = {
  phase: 'menu', // menu | playing | goal | paused | fulltime
  clock: MATCH_SECONDS,
  matchSeconds: MATCH_SECONDS,
  now: 0,
  excitement: 0,
  confetti: [],
  shotPower: 0,
  shotCharging: false,
  controlled: null, // the home player the human drives
  lastScorer: null,
  goalTimer: 0,
  halfTimeShown: false,
  halfTimeTimer: 0,
  tackleAt: 0,
  demo: params.has('demo'),
  scene: params.get('scene') || null,
};

// --- Match setup -----------------------------------------------------------

function startMatch() {
  home.score = 0;
  away.score = 0;
  state.clock = state.matchSeconds;
  state.phase = 'playing';
  state.excitement = 0;
  state.confetti = [];
  state.shotPower = 0;
  state.shotCharging = false;
  state.lastScorer = null;
  state.halfTimeShown = false;
  resetPositions(home, away, home, ball);
  pickControlled();
  audio.unlock();
  audio.whistle(1);
}

function endMatch() {
  state.phase = 'fulltime';
  state.shotPower = 0;
  state.shotCharging = false;
  audio.whistle(2);
}

function pickControlled() {
  // The human drives the home outfielder nearest the ball.
  let best = null, bestD = Infinity;
  for (const p of home.players) {
    if (p.role === 'GK') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  state.controlled = best;
}

function spawnConfetti(x, y) {
  const colors = ['#f2c14e', '#0e8f7a', '#e8a13c', '#ff6b5e', '#7ee787', '#fff'];
  for (let i = 0; i < 90; i++) {
    state.confetti.push({
      x: x + (Math.random() - 0.5) * 120,
      y: y + (Math.random() - 0.5) * 40,
      vx: (Math.random() - 0.5) * 320,
      vy: -60 - Math.random() * 260,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 10,
      size: 5 + Math.random() * 7,
      color: colors[i % colors.length],
      life: 1.6 + Math.random() * 0.9,
    });
  }
}

function handleGoal(scoringTeamId) {
  const scoring = scoringTeamId === 'home' ? home : away;
  scoring.score += 1;
  state.lastScorer = scoring;
  state.phase = 'goal';
  state.goalTimer = GOAL_CELEBRATION_SECONDS;
  state.excitement = 1;
  state.shotPower = 0;
  state.shotCharging = false;
  spawnConfetti(ball.x, ball.y - 60);
  audio.goalCheer();
  // Kick off again for the team that conceded, once the celebration ends.
  state.nextKickoff = scoringTeamId === 'home' ? away : home;
}

function resumeAfterGoal() {
  resetPositions(home, away, state.nextKickoff, ball);
  state.phase = 'playing';
  state.excitement = 0.35;
  pickControlled();
}

// --- Player actions --------------------------------------------------------

function aimDirection() {
  // The mouse aims when it has moved; otherwise the controlled player faces
  // where they run.
  const c = state.controlled;
  if (input.mouse.moved && dist(input.mouse.x, input.mouse.y, c.x, c.y) > 30) {
    return angleTo(c.x, c.y, input.mouse.x, input.mouse.y);
  }
  return c.face;
}

function doPass(from, point) {
  const mate = point ? null : bestPassTarget(from, home, away);
  if (mate) {
    passBall(ball, from, mate, null);
    audio.pass();
    state.controlled = mate; // control follows the pass
  } else if (point) {
    passBall(ball, from, null, point);
    audio.pass();
  }
}

function doShoot(from, power) {
  const target = pickShotTarget(from, home, away);
  shootBall(ball, from, target, power);
  audio.kick(power);
  state.excitement = Math.max(state.excitement, 0.45);
}

function stepHuman(dt) {
  const c = state.controlled;
  if (!c) return;
  // Movement always works, with or without the ball.
  const mv = input.moveVector();
  const sprinting = input.isDown('sprint') && c.stamina > 1 && (mv.x !== 0 || mv.y !== 0);
  if (sprinting) c.stamina = Math.max(0, c.stamina - SPRINT_DRAIN * dt);
  else c.stamina = Math.min(100, c.stamina + STAMINA_REGEN * dt);
  c.sprinting = sprinting;
  const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
  if (mv.x !== 0 || mv.y !== 0) {
    c.face = Math.atan2(mv.y, mv.x);
    c.x = clamp(c.x + mv.x * speed * dt, PITCH.x + PLAYER_R, PITCH.x + PITCH.w - PLAYER_R);
    c.y = clamp(c.y + mv.y * speed * dt, PITCH.y + PLAYER_R, PITCH.y + PITCH.h - PLAYER_R);
  }
  if (ball.owner !== c) return; // passing and shooting need the ball
  // Pass: Space passes to the best teammate, a click passes to that spot.
  if (input.wasPressed('pass')) doPass(c, null);
  if (input.mouse.clicked) doPass(c, { x: input.mouse.clicked.x, y: input.mouse.clicked.y });
  // Shoot: hold J to charge, release to shoot.
  if (input.isDown('shoot') && !state.shotCharging) {
    state.shotCharging = true;
    state.shotPower = 0;
  }
  if (state.shotCharging) {
    if (input.isDown('shoot')) {
      state.shotPower = clamp(state.shotPower + dt / 0.9, 0, 1);
    } else {
      c.face = aimDirection();
      doShoot(c, state.shotPower);
      state.shotCharging = false;
      state.shotPower = 0;
    }
  }
}

function stepTackles(dt) {
  if (!ball.owner || state.now < state.tackleAt) return;
  const carrier = ball.owner;
  const foes = carrier.team === 'home' ? away.players : home.players;
  for (const foe of foes) {
    if (dist(foe.x, foe.y, carrier.x, carrier.y) < TACKLE_RANGE) {
      // The ball pops loose towards the tackler; the tackler may collect it.
      const a = angleTo(carrier.x, carrier.y, foe.x, foe.y);
      const bx = ball.x, by = ball.y;
      release(ball, Math.cos(a) * 170, Math.sin(a) * 170, 0);
      ball.x = bx; ball.y = by;
      ball.lastTouch = foe.team;
      state.tackleAt = state.now + TACKLE_COOLDOWN;
      audio.kick(0.25);
      return;
    }
  }
}

function stepAI(dt) {
  const world = {
    ball, home, away, dt, now: state.now,
    onPass: (p, mate) => {
      passBall(ball, p, mate, null);
      audio.pass();
      if (p.team === 'home') state.controlled = mate;
    },
    onShoot: (p, power) => {
      const team = p.team === 'home' ? home : away;
      const other = p.team === 'home' ? away : home;
      const target = pickShotTarget(p, team, other);
      shootBall(ball, p, target, power);
      audio.kick(power);
      state.excitement = Math.max(state.excitement, 0.45);
    },
  };
  for (const p of home.players) {
    if (state.demo || p !== state.controlled) runPlayerAI(p, world);
  }
  for (const p of away.players) runPlayerAI(p, world);
}

function stepPlayers(dt) {
  // Keep bodies apart.
  const all = [...home.players, ...away.players];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      const s = separateCircles(a.x, a.y, PLAYER_R, b.x, b.y, PLAYER_R);
      a.x = s.ax; a.y = s.ay; b.x = s.bx; b.y = s.by;
    }
  }
  for (const p of all) {
    p.x = clamp(p.x, PITCH.x + PLAYER_R, PITCH.x + PITCH.w - PLAYER_R);
    p.y = clamp(p.y, PITCH.y + PLAYER_R, PITCH.y + PITCH.h - PLAYER_R);
  }
}

function stepConfetti(dt) {
  for (const pt of state.confetti) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 420 * dt;
    pt.rot += pt.vr * dt;
    pt.life -= dt;
  }
  state.confetti = state.confetti.filter((pt) => pt.life > 0 && pt.y < CANVAS_H + 20);
}

function stepExcitement(dt) {
  // The crowd stirs when the ball is near either goal.
  const nearGoal = Math.min(ball.x - PITCH.x, PITCH.x + PITCH.w - ball.x) < 260;
  const target = state.phase === 'goal' ? 1 : nearGoal ? 0.55 : 0.12;
  state.excitement += (target - state.excitement) * Math.min(1, dt * 1.5);
}

// --- Frame -----------------------------------------------------------------

function frame(tms) {
  const dt = Math.min(0.05, (tms - (frame.last || tms)) / 1000 || 0.016);
  frame.last = tms;
  state.now += dt;

  // Menu / full-time clicks and keys.
  if (state.phase === 'menu') {
    if (input.wasPressed('confirm') || input.wasPressed('pass')) startMatch();
    if (input.mouse.clicked) {
      const { x, y } = input.mouse.clicked;
      if (x > CANVAS_W / 2 - 160 && x < CANVAS_W / 2 + 160 && y > 330 && y < 394) {
        audio.unlock();
        startMatch();
      }
    }
  } else if (state.phase === 'fulltime') {
    if (input.wasPressed('restart') || input.wasPressed('confirm')) startMatch();
    if (input.mouse.clicked) {
      const { x, y } = input.mouse.clicked;
      if (x > CANVAS_W / 2 - 160 && x < CANVAS_W / 2 + 160 && y > 500 && y < 560) startMatch();
    }
  } else if (state.phase === 'paused') {
    if (input.wasPressed('pause') || input.wasPressed('confirm')) state.phase = 'playing';
    if (input.wasPressed('restart')) startMatch();
  } else if (state.phase === 'playing') {
    if (input.wasPressed('pause')) { state.phase = 'paused'; }
    else {
      // Clock.
      state.clock -= dt;
      if (!state.halfTimeShown && state.clock <= state.matchSeconds / 2) {
        state.halfTimeShown = true;
        state.halfTimeTimer = 2.0;
        audio.whistle(1);
      }
      if (state.halfTimeTimer > 0) state.halfTimeTimer -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        endMatch();
      } else {
        // Human + AI.
        if (!state.demo) stepHuman(dt);
        // When the other team has the ball and our controlled player is far
        // from the play, switch control to the nearest home outfielder.
        if (ball.owner && ball.owner.team === 'away' && state.controlled &&
            dist(state.controlled.x, state.controlled.y, ball.x, ball.y) > 320) {
          pickControlled();
        }
        stepAI(dt);
        stepTackles(dt);
        stepPlayers(dt);
        const result = stepBall(ball, [...home.players, ...away.players], dt, (p) => {
          // A new owner on the home team becomes the controlled player.
          if (p.team === 'home' && !state.demo) state.controlled = p;
        });
        if (result === 'goal-home') handleGoal('home');
        else if (result === 'goal-away') handleGoal('away');
        else if (result === 'out') { /* reserved: throw-ins come later */ }
      }
    }
  } else if (state.phase === 'goal') {
    state.goalTimer -= dt;
    stepConfetti(dt);
    if (state.goalTimer <= 0) resumeAfterGoal();
  }

  if (state.phase === 'playing') stepConfetti(dt);
  stepExcitement(dt);
  if (state.phase !== 'playing') stepPlayers(dt);

  drawGame(ctx, { ...state, home, away, ball, clock: Math.max(0, state.clock) });
  if (state.halfTimeTimer > 0 && state.phase === 'playing') {
    ctx.fillStyle = 'rgba(10,20,28,0.72)';
    ctx.fillRect(0, CANVAS_H / 2 - 60, CANVAS_W, 120);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HALF TIME', CANVAS_W / 2, CANVAS_H / 2);
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

// --- Scenes for screenshots (real game paths, staged states) ---------------

function applyScene() {
  const tParam = parseInt(params.get('t') || '', 10);
  if (Number.isFinite(tParam) && tParam > 0) state.matchSeconds = tParam;
  if (state.scene === 'goal') {
    startMatch();
    // Stage a real goal through the normal detection path: the Rovers'
    // forward drives in and the ball is placed in the net's mouth, moving
    // in, so stepBall itself calls it a goal.
    const shooter = home.players[4];
    shooter.x = PITCH.x + PITCH.w - 150;
    shooter.y = PITCH.y + PITCH.h / 2;
    shooter.face = 0;
    ball.owner = shooter;
    ball.x = shooter.x + 20;
    ball.y = shooter.y;
    setTimeout(() => {
      if (state.phase !== 'playing') return;
      ball.owner = null;
      ball.loose = true;
      ball.x = GOAL_RIGHT.x + GOAL_RIGHT.w - 10;
      ball.y = GOAL_RIGHT.y + GOAL_RIGHT.h / 2;
      ball.vx = 320; ball.vy = 0; ball.vz = 0;
      audio.kick(1);
    }, 600);
  } else if (state.scene === 'fulltime') {
    state.matchSeconds = 6;
    startMatch();
    home.score = 2;
    away.score = 1;
  } else if (state.demo) {
    startMatch();
  }
}

// Kickoff spots for the menu backdrop, so the menu shows a live pitch.
resetPositions(home, away, home, ball);
applyScene();

// Debug handle for the headless play-test driver (read-only inspection).
window.__riverbank = {
  state, home, away, ball,
  startMatch, endMatch,
  phase: () => state.phase,
  score: () => [home.score, away.score],
  clock: () => state.clock,
};

requestAnimationFrame(frame);
