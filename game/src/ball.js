// ball.js — the ball: possession, dribbling, passes, shots and bounces.
// One clear job: everything the ball does, from a kick to a goal-line call.

import {
  PITCH, GOAL_LEFT, GOAL_RIGHT, BALL_R, BALL_FRICTION, BALL_STOP,
  DRIBBLE_OFFSET, PASS_SPEED, SHOT_SPEED_MIN, SHOT_SPEED_MAX,
} from './config.js';
import { clamp, dist, angleTo, applyFriction, bounce } from './physics.js';

export function makeBall() {
  return {
    x: 0, y: 0, vx: 0, vy: 0,
    z: 0, vz: 0, // height above the pitch, for rising shots and pass arcs
    owner: null, // the player dribbling it, or null when loose
    loose: true,
    passTarget: null, // player the pass is flying to (for the arc + catch)
    passT: 0, passFrom: null,
    lastTouch: null, // team id of the last player to touch it
    spin: 0,
  };
}

/** Give the ball to a player: it rides just ahead of them. */
export function giveTo(ball, player) {
  ball.owner = player;
  ball.loose = false;
  ball.passTarget = null;
  ball.z = 0; ball.vz = 0;
  ball.lastTouch = player.team;
}

/** Let the ball go loose with a velocity. */
export function release(ball, vx, vy, vz = 0) {
  ball.owner = null;
  ball.loose = true;
  ball.vx = vx; ball.vy = vy; ball.vz = vz;
  ball.passTarget = null;
}

/**
 * Pass from `from` towards a teammate or a point.
 * The ball arcs slightly and the receiver can trap it on arrival.
 */
export function passBall(ball, from, target, targetPoint) {
  const tx = target ? target.x : targetPoint.x;
  const ty = target ? target.y : targetPoint.y;
  const d = Math.max(1, dist(from.x, from.y, tx, ty));
  const speed = clamp(PASS_SPEED * (0.75 + d / 900), 380, 760);
  const a = angleTo(from.x, from.y, tx, ty);
  release(ball, Math.cos(a) * speed, Math.sin(a) * speed, 0);
  ball.passTarget = target || null;
  ball.passFrom = { x: from.x, y: from.y };
  ball.passT = 0;
  ball.lastTouch = from.team;
  // A short hop so a pass visibly travels instead of sliding.
  ball.z = 0; ball.vz = 170;
  return speed;
}

/** Shoot at `target` with `power` 0..1: faster, higher, harder to stop. */
export function shootBall(ball, from, target, power) {
  const p = clamp(power, 0.15, 1);
  const speed = SHOT_SPEED_MIN + (SHOT_SPEED_MAX - SHOT_SPEED_MIN) * p;
  const a = angleTo(from.x, from.y, target.x, target.y);
  release(ball, Math.cos(a) * speed, Math.sin(a) * speed, 0);
  ball.vz = 120 + 420 * p; // the shot rises off the turf
  ball.lastTouch = from.team;
  return speed;
}

/**
 * Step the ball one frame. Returns 'goal-home' | 'goal-away' | 'out' | null.
 * Handles dribbling, flight, friction, walls, goal mouths and catching.
 */
export function stepBall(ball, players, dt, onCatch) {
  // Dribbling: the ball rides ahead of its carrier.
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.face) * DRIBBLE_OFFSET;
    ball.y = o.y + Math.sin(o.face) * DRIBBLE_OFFSET;
    ball.vx = 0; ball.vy = 0; ball.z = 0;
    return null;
  }

  // Flight.
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= 980 * dt; // gravity on the height
  if (ball.z <= 0) { ball.z = 0; if (ball.vz < 0) ball.vz = -ball.vz * 0.35; }
  const f = applyFriction(ball.vx, ball.vy, BALL_FRICTION, dt);
  ball.vx = f.vx; ball.vy = f.vy;
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;
  if (Math.hypot(ball.vx, ball.vy) < BALL_STOP) { ball.vx = 0; ball.vy = 0; }

  // Pass arrival: the target traps a pass that reaches them.
  if (ball.passTarget) {
    ball.passT += dt;
    const t = ball.passTarget;
    if (dist(ball.x, ball.y, t.x, t.y) < 26 || ball.passT > 1.6) {
      const arrived = dist(ball.x, ball.y, t.x, t.y) < 30;
      ball.passTarget = null;
      if (arrived) { giveTo(ball, t); if (onCatch) onCatch(t); return null; }
    }
  }

  // Any player close enough to a slow, low ball traps it.
  if (ball.z < 14 && Math.hypot(ball.vx, ball.vy) < 640) {
    for (const p of players) {
      if (dist(ball.x, ball.y, p.x, p.y) < BALL_R + 13) {
        // A fast shot can only be caught by the keeper, and only head-on.
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > 420 && p.role !== 'GK') continue;
        if (speed > 420 && p.role === 'GK' && Math.random() < 0.45) continue; // beaten!
        giveTo(ball, p);
        if (onCatch) onCatch(p);
        return null;
      }
    }
  }

  // Walls and goal mouths. The ball only crosses the line inside a mouth.
  const top = PITCH.y, bottom = PITCH.y + PITCH.h;
  const left = PITCH.x, right = PITCH.x + PITCH.w;
  const inLeftMouth = ball.y > GOAL_LEFT.y && ball.y < GOAL_LEFT.y + GOAL_LEFT.h;
  const inRightMouth = ball.y > GOAL_RIGHT.y && ball.y < GOAL_RIGHT.y + GOAL_RIGHT.h;

  if (ball.y - BALL_R < top) { ball.y = top + BALL_R; const b = bounce(ball.vx, ball.vy, 0, 1); ball.vx = b.vx; ball.vy = b.vy; }
  if (ball.y + BALL_R > bottom) { ball.y = bottom - BALL_R; const b = bounce(ball.vx, ball.vy, 0, -1); ball.vx = b.vx; ball.vy = b.vy; }
  if (ball.x - BALL_R < left) {
    if (inLeftMouth && ball.x < GOAL_LEFT.x - 2) return 'goal-away'; // into the left net
    if (inLeftMouth && ball.x < left) { /* inside the mouth channel: let it travel in */ }
    else { ball.x = left + BALL_R; const b = bounce(ball.vx, ball.vy, 1, 0); ball.vx = b.vx; ball.vy = b.vy; }
  }
  if (ball.x + BALL_R > right) {
    if (inRightMouth && ball.x > GOAL_RIGHT.x + GOAL_RIGHT.w + 2) return 'goal-home';
    if (inRightMouth && ball.x > right) { /* inside the mouth channel */ }
    else { ball.x = right - BALL_R; const b = bounce(ball.vx, ball.vy, -1, 0); ball.vx = b.vx; ball.vy = b.vy; }
  }
  // Deep inside a net, past the back line: definitely a goal.
  if (ball.x < GOAL_LEFT.x - GOAL_LEFT.w + 4 && inLeftMouth) return 'goal-away';
  if (ball.x > GOAL_RIGHT.x + GOAL_RIGHT.w - 4 && inRightMouth) return 'goal-home';
  return null;
}

/** Restart after a goal or a dead ball: ball back to the centre spot. */
export function placeForKickoff(ball, x, y) {
  ball.x = x; ball.y = y;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = null; ball.loose = true; ball.passTarget = null;
}
