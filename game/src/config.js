// config.js — Riverbank Cup: pitch geometry, teams, rules and tuning.
// One clear job: every number the rest of the game reads lives here.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// Scoreboard bar at the top, crowd stands above and below the pitch.
export const SCOREBAR_H = 72;
export const STAND_TOP = { x: 0, y: SCOREBAR_H, w: CANVAS_W, h: 36 };
export const STAND_BOTTOM = { x: 0, y: 684, w: CANVAS_W, h: 36 };

// The pitch itself (canvas coordinates).
export const PITCH = { x: 60, y: 108, w: 1160, h: 576 };
export const GOAL_MOUTH = 132; // height of the goal opening, in px
export const GOAL_DEPTH = 26;
export const GOAL_LEFT = { x: PITCH.x - GOAL_DEPTH, y: PITCH.y + PITCH.h / 2 - GOAL_MOUTH / 2, w: GOAL_DEPTH, h: GOAL_MOUTH };
export const GOAL_RIGHT = { x: PITCH.x + PITCH.w, y: PITCH.y + PITCH.h / 2 - GOAL_MOUTH / 2, w: GOAL_DEPTH, h: GOAL_MOUTH };

export const PLAYER_R = 13;
export const BALL_R = 8;

// Match rules.
export const MATCH_SECONDS = 120; // 2:00, a snappy cup tie
export const HALF_SECONDS = MATCH_SECONDS / 2;

// Movement (px per second).
export const WALK_SPEED = 215;
export const SPRINT_SPEED = 305;
export const SPRINT_DRAIN = 34; // stamina per second while sprinting
export const STAMINA_REGEN = 20; // stamina per second while not sprinting
export const STAMINA_MAX = 100;

// Ball physics.
export const BALL_FRICTION = 0.92; // velocity kept per second (exponential)
export const BALL_STOP = 6; // below this speed the ball is at rest
export const DRIBBLE_OFFSET = 20; // ball sits this far ahead of its carrier
export const PASS_SPEED = 520;
export const SHOT_SPEED_MIN = 480;
export const SHOT_SPEED_MAX = 980;
export const SHOT_CHARGE_TIME = 0.9; // seconds to reach full power
export const TACKLE_RANGE = 26; // opponent this close to the carrier steals
export const TACKLE_COOLDOWN = 0.55;

// The two original clubs. No real-world names, kits or badges anywhere.
export const HOME_TEAM = {
  id: 'home',
  name: 'Riverbank Rovers',
  short: 'RVR',
  shirt: '#0e8f7a',
  shirtTrim: '#f2c14e',
  shorts: '#123f3a',
  socks: '#0e8f7a',
  attackDir: 1, // attacks the right-hand goal
};
export const AWAY_TEAM = {
  id: 'away',
  name: 'Hilltop Hornets',
  short: 'HLH',
  shirt: '#e8a13c',
  shirtTrim: '#263238',
  shorts: '#263238',
  socks: '#e8a13c',
  attackDir: -1, // attacks the left-hand goal
};

// Formation slots as fractions of the pitch, from each team's own goal.
// [x, y] with x measured from the team's own goal line towards the attack.
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5 },
  { role: 'DF', x: 0.24, y: 0.24 },
  { role: 'DF', x: 0.24, y: 0.76 },
  { role: 'MF', x: 0.48, y: 0.5 },
  { role: 'FW', x: 0.68, y: 0.5 },
];
export const TEAM_SIZE = 5;

// Crowd and celebration.
export const CROWD_COUNT = 340;
export const GOAL_CELEBRATION_SECONDS = 3.0;
export const KICKOFF_PAUSE_SECONDS = 0.8;
