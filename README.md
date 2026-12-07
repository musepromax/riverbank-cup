[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/musepromax/riverbank-cup/rank.svg)](https://make.fun/c/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/musepromax/riverbank-cup/reward.svg)](https://make.fun/c/best-soccer-game-20261207-1600)

# Riverbank Cup

A complete 5-a-side soccer game that runs offline in a desktop browser from
static files — no libraries, no network, all hand-written canvas JavaScript.
The Riverbank Rovers (teal) host the Hilltop Hornets (amber) for a two-minute
cup tie under the floodlights, with a living crowd in the stands.

Referral code: `jw2g56ft`

## How it plays

- **Move** — WASD or arrow keys. You drive the Rovers outfielder nearest the
  ball; control follows the ball when you pass.
- **Pass** — SPACE passes to the best-placed teammate; a mouse click passes
  towards that spot. Passes travel with a little hop.
- **Shoot** — hold J to charge the shot meter, release to shoot at the far
  post. Shots rise off the turf; harder shots are harder for the keeper.
- **Sprint** — hold SHIFT to run faster. Sprinting drains the stamina bar
  under your player; it refills when you ease off.
- **Pressing** — get close to the ball carrier to tackle the ball loose.
  Teammates make support runs, opponents press, chase loose balls and shoot
  when they are in range; both keepers shuffle the line and smother shots.
- **Match** — a 2:00 clock with a half-time whistle, a full-time whistle,
  goal celebrations with confetti and a roaring crowd, and a full-time score
  screen with a Play Again button. P pauses, R restarts.
- **Sound** — every sound is synthesised with WebAudio: kicks, whistles,
  crowd cheers. No audio files.

## Layout

```
main.ts                 entrypoint: copies game/ + screenshots/ to /output
                        and writes dossier.json (Node 22, stdlib only)
serve.ts                local static server: node serve.ts → localhost:8080
vendor/makefun-game.ts  the kit's dossier library, copied unchanged
game/
  index.html            the page: one canvas, one module script
  src/config.js         pitch geometry, teams, rules, tuning numbers
  src/input.js          keyboard + mouse state
  src/physics.js        vectors, friction, bounces, circle separation
  src/teams.js          squads, formations and the AI (press, support, shoot)
  src/ball.js           possession, passes, shots, walls and goal-line calls
  src/audio.js          WebAudio synth: kicks, whistles, crowd
  src/render.js         pitch, crowd, players, ball, scoreboard, screens
  src/main.js           game loop, state machine, player control
screenshots/            4 real renders of the game (1280×720)
```

## Play it locally

```
node serve.ts
# open http://localhost:8080
```

## Hand it in

```
MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` is deterministic: two runs write byte-identical output.
