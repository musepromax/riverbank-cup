// teams.js — the two squads: who they are, where they stand, how they think.
// One clear job: players, formations and the AI that moves the other nine.

import {
  PITCH, GOAL_LEFT, GOAL_RIGHT, FORMATION, TEAM_SIZE,
  WALK_SPEED, SPRINT_SPEED, SPRINT_DRAIN, STAMINA_REGEN, STAMINA_MAX,
  PLAYER_R, PASS_SPEED, SHOT_SPEED_MIN, SHOT_SPEED_MAX,
} from './config.js';
import { clamp, dist, angleTo } from './physics.js';

export function makePlayer(teamId, def, attackDir, slotIndex, number) {
  const slot = FORMATION[slotIndex];
  return {
    team: teamId, // 'home' | 'away'
    def, // the team's kit + name, for drawing
    number, role: slot.role, slot: slotIndex,
    x: 0, y: 0, vx: 0, vy: 0,
    face: attackDir > 0 ? 0 : Math.PI, // facing the goal they attack
    stamina: STAMINA_MAX,
    sprinting: false,
    aiTarget: null, // {x, y} the AI is running towards, or null
    aiThinkAt: 0, // next time the AI may re-decide
    shootCooldown: 0,
    passCooldown: 0,
  };
}

export function makeTeam(def, attackDir) {
  const players = [];
  for (let i = 0; i < TEAM_SIZE; i++) players.push(makePlayer(def.id, def, attackDir, i, i + 1));
  return { def, attackDir, players, score: 0 };
}

/** Where a formation slot sits on the pitch for this team. */
export function slotPosition(team, slotIndex, ballX, ballY) {
  const slot = FORMATION[slotIndex];
  const homeX = PITCH.x + slot.x * PITCH.w;
  const x = team.attackDir > 0 ? homeX : PITCH.x + PITCH.w - (homeX - PITCH.x);
  // Outfielders shade towards the ball; the keeper hugs the goal line.
  let y = PITCH.y + slot.y * PITCH.h;
  if (slot.role !== 'GK') {
    y = clamp(y + (ballY - (PITCH.y + PITCH.h / 2)) * 0.25, PITCH.y + 30, PITCH.y + PITCH.h - 30);
  }
  const shift = slot.role === 'GK' ? 0 : (ballX - (PITCH.x + PITCH.w / 2)) * 0.12;
  return { x: clamp(x + shift, PITCH.x + 20, PITCH.x + PITCH.w - 20), y };
}

/** Put both teams on their kickoff spots; `kickoffTeam` takes the centre. */
export function resetPositions(home, away, kickoffTeam, ball) {
  for (const team of [home, away]) {
    team.players.forEach((p) => {
      const pos = slotPosition(team, p.slot, PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2);
      p.x = pos.x; p.y = pos.y; p.vx = 0; p.vy = 0;
      p.face = team.attackDir > 0 ? 0 : Math.PI;
      p.stamina = STAMINA_MAX;
      p.aiTarget = null;
    });
  }
  // The kickoff taker stands on the ball at the centre spot.
  const taker = kickoffTeam.players[3];
  taker.x = PITCH.x + PITCH.w / 2 - kickoffTeam.attackDir * 26;
  taker.y = PITCH.y + PITCH.h / 2;
  ball.x = PITCH.x + PITCH.w / 2;
  ball.y = PITCH.y + PITCH.h / 2;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = taker;
  ball.loose = false;
}

/** The goal a team attacks (the far net). */
export function attackGoal(team) {
  return team.attackDir > 0 ? GOAL_RIGHT : GOAL_LEFT;
}
/** The goal a team defends (their own net). */
export function defendGoal(team) {
  return team.attackDir > 0 ? GOAL_LEFT : GOAL_RIGHT;
}

function moveTowards(p, tx, ty, dt, speed) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 4) { p.vx = 0; p.vy = 0; return; }
  const a = angleTo(p.x, p.y, tx, ty);
  p.vx = Math.cos(a) * speed;
  p.vy = Math.sin(a) * speed;
  p.face = a;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/**
 * Run one AI-controlled player for a frame.
 * `world` carries { ball, home, away, now, onPass, onShoot, onTackle }.
 * Returns nothing; moves the player and may fire pass/shoot callbacks.
 */
export function runPlayerAI(p, world) {
  const { ball, now } = world;
  const myTeam = p.team === 'home' ? world.home : world.away;
  const otherTeam = p.team === 'home' ? world.away : world.home;
  const goal = attackGoal(myTeam);
  const goalCx = goal.x + (goal.w / 2) * (myTeam.attackDir > 0 ? 1 : -1) + (myTeam.attackDir > 0 ? 0 : 0);
  const goalCy = goal.y + goal.h / 2;

  p.shootCooldown = Math.max(0, p.shootCooldown - world.dt);
  p.passCooldown = Math.max(0, p.passCooldown - world.dt);

  const hasBall = ball.owner === p;
  const teamHasBall = ball.owner && ball.owner.team === p.team;

  // --- Goalkeeper: stay on the line, shuffle with the ball, smother close shots.
  if (p.role === 'GK' && !hasBall) {
    const g = defendGoal(myTeam);
    const lineX = myTeam.attackDir > 0 ? PITCH.x + 18 : PITCH.x + PITCH.w - 18;
    const targetY = clamp(ball.y, g.y + 12, g.y + g.h - 12);
    const rush = ball.loose && dist(ball.x, ball.y, p.x, p.y) < 120 && Math.abs(ball.vx) < 260;
    if (rush) moveTowards(p, ball.x, ball.y, world.dt, SPRINT_SPEED);
    else moveTowards(p, lineX, targetY, world.dt, WALK_SPEED * 0.85);
    return;
  }

  // --- With the ball: dribble upfield, pass if pressed, shoot in range.
  if (hasBall) {
    const dGoal = dist(p.x, p.y, goalCx, goalCy);
    const nearestFoe = nearestOpponent(p, otherTeam);
    const pressed = nearestFoe && dist(p.x, p.y, nearestFoe.x, nearestFoe.y) < 90;
    if (dGoal < 300 && p.shootCooldown <= 0 && Math.abs(p.y - goalCy) < 170) {
      world.onShoot(p, clamp(0.55 + (1 - dGoal / 300) * 0.45, 0, 1));
      p.shootCooldown = 1.4;
      return;
    }
    if (pressed && p.passCooldown <= 0) {
      const mate = bestPassTarget(p, myTeam, otherTeam);
      if (mate) { world.onPass(p, mate); p.passCooldown = 1.2; return; }
    }
    // Dribble towards goal, veering away from the nearest defender.
    let tx = p.x + myTeam.attackDir * 260;
    let ty = goalCy + (p.y - goalCy) * 0.55;
    if (nearestFoe) {
      const away = angleTo(nearestFoe.x, nearestFoe.y, p.x, p.y);
      tx += Math.cos(away) * 60; ty += Math.sin(away) * 60;
    }
    moveTowards(p, clamp(tx, PITCH.x + 16, PITCH.x + PITCH.w - 16), clamp(ty, PITCH.y + 16, PITCH.y + PITCH.h - 16), world.dt, WALK_SPEED * 0.95);
    return;
  }

  // --- Chasing a loose ball: nearest two outfielders go for it.
  if (ball.loose) {
    const rank = outfieldRankToBall(p, myTeam, ball);
    if (rank < 2) { moveTowards(p, ball.x, ball.y, world.dt, SPRINT_SPEED * 0.92); return; }
  }

  // --- Our team has the ball: support runs, spread out ahead of the carrier.
  if (teamHasBall) {
    if (now >= p.aiThinkAt) {
      const carrier = ball.owner;
      const ahead = carrier.x + myTeam.attackDir * 150;
      const lane = p.slot % 2 === 0 ? 0.28 : 0.72;
      p.aiTarget = {
        x: clamp(ahead + (p.slot - 2) * 55, PITCH.x + 24, PITCH.x + PITCH.w - 24),
        y: clamp(PITCH.y + PITCH.h * lane + (carrier.y - (PITCH.y + PITCH.h / 2)) * 0.2, PITCH.y + 24, PITCH.y + PITCH.h - 24),
      };
      p.aiThinkAt = now + 0.9 + Math.random() * 0.7;
    }
    if (p.aiTarget) moveTowards(p, p.aiTarget.x, p.aiTarget.y, world.dt, WALK_SPEED * 0.8);
    return;
  }

  // --- Defending: nearest presses the carrier, the rest drop to formation.
  const carrier = ball.owner;
  if (carrier) {
    const rank = outfieldRankToBall(p, myTeam, ball);
    if (rank === 0) {
      // Press: run at the carrier.
      moveTowards(p, carrier.x, carrier.y, world.dt, SPRINT_SPEED * 0.95);
      return;
    }
    if (rank === 1) {
      // Second defender cuts the passing lane to the most advanced attacker.
      const foeFw = otherTeam.players[4];
      moveTowards(p, (carrier.x + foeFw.x) / 2, (carrier.y + foeFw.y) / 2, world.dt, WALK_SPEED * 0.9);
      return;
    }
  }
  const home = slotPosition(myTeam, p.slot, ball.x, ball.y);
  moveTowards(p, home.x, home.y, world.dt, WALK_SPEED * 0.75);
}

function nearestOpponent(p, otherTeam) {
  let best = null, bestD = Infinity;
  for (const o of otherTeam.players) {
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

/** Rank of this player among its team's outfielders by distance to the ball (0 = closest). */
export function outfieldRankToBall(p, team, ball) {
  const list = team.players
    .filter((q) => q.role !== 'GK')
    .map((q) => ({ q, d: dist(q.x, q.y, ball.x, ball.y) }))
    .sort((a, b) => a.d - b.d);
  return list.findIndex((e) => e.q === p);
}

/** Best teammate to pass to: ahead of the carrier, in space, towards goal. */
export function bestPassTarget(carrier, myTeam, otherTeam) {
  let best = null, bestScore = -Infinity;
  for (const mate of myTeam.players) {
    if (mate === carrier || mate.role === 'GK') continue;
    const forward = (mate.x - carrier.x) * myTeam.attackDir;
    const d = dist(carrier.x, carrier.y, mate.x, mate.y);
    if (d < 40 || d > 620) continue;
    // Space around the mate: further from the nearest opponent is better.
    const foe = nearestOpponent(mate, otherTeam);
    const space = foe ? dist(mate.x, mate.y, foe.x, foe.y) : 300;
    const score = forward * 0.9 + space * 1.1 - Math.abs(d - 260) * 0.2;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

/** Pick a shot's target point inside the goal mouth, away from the keeper. */
export function pickShotTarget(shooter, myTeam, otherTeam) {
  const goal = attackGoal(myTeam);
  const keeper = otherTeam.players[0];
  const top = goal.y + 14, bottom = goal.y + goal.h - 14;
  // Aim at the far post from the keeper.
  const aimY = keeper.y > goal.y + goal.h / 2 ? top + 18 : bottom - 18;
  const gx = myTeam.attackDir > 0 ? goal.x + goal.w + 6 : goal.x - 6;
  return { x: gx, y: aimY };
}
