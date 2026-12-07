// physics.js — small vector helpers and the ball/player motion model.
// One clear job: pure math, no game state, no drawing.

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
export function length(x, y) { return Math.hypot(x, y); }

/** Move a point by a velocity for dt seconds, returning the new position. */
export function integrate(x, y, vx, vy, dt) {
  return { x: x + vx * dt, y: y + vy * dt };
}

/** Exponential friction: keeps `keep` fraction of speed per second. */
export function applyFriction(vx, vy, keepPerSecond, dt) {
  const f = Math.pow(keepPerSecond, dt);
  return { vx: vx * f, vy: vy * f };
}

/** Reflect a velocity off a vertical (nx) or horizontal (ny) wall. */
export function bounce(vx, vy, nx, ny, restitution = 0.62) {
  const dot = vx * nx + vy * ny;
  if (dot >= 0) return { vx, vy };
  return { vx: vx - (1 + restitution) * dot * nx, vy: vy - (1 + restitution) * dot * ny };
}

/** Push two circles apart so they no longer overlap; returns corrected positions. */
export function separateCircles(ax, ay, ar, bx, by, br) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy);
  const min = ar + br;
  if (d === 0 || d >= min) return { ax, ay, bx, by };
  const push = (min - d) / 2;
  const nx = dx / d, ny = dy / d;
  return { ax: ax - nx * push, ay: ay - ny * push, bx: bx + nx * push, by: by + ny * push };
}

/** A ball's height arc: rises to `peak` mid-flight and lands at t = 1. */
export function arcHeight(t, peak) {
  if (t <= 0 || t >= 1) return 0;
  return 4 * peak * t * (1 - t);
}
