// Rewind Soccer — the screenshot scenes behind ?shot=start|play|end. Each one
// plays the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (chase the ball, pass when pressed, shoot in
// range), so every frame is what a short game really looks like and the same
// seed always gives the same frame. No scene is staged: the ball, the score
// and the clock are whatever the simulation produced.
import { FIELD, MATCH } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { createTape } from './rewind.js';

const STEP = 1 / 60;
const START_SECONDS = 2;
const PLAY_SECONDS = 26;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// The autopilot writes into the same input shape a human produces.
export function autopilot(state, charge) {
  const input = {
    moveX: 0, moveY: 0, sprint: false,
    passPressed: false, shootPressed: false, shootHeld: false,
    shootReleased: false, shootTarget: null, rewindPressed: false,
    restartPressed: false, startPressed: false,
  };
  const me = state.players[state.controlled];
  const ball = state.ball;
  const carrier = ball.owner >= 0 ? state.players[ball.owner] : null;
  const goal = { x: FIELD.width, y: FIELD.height / 2 };

  if (carrier === me) {
    const dGoal = dist(me.x, me.y, goal.x, goal.y);
    const closePressers = state.players.slice(5).filter((o) => dist(o.x, o.y, me.x, me.y) < 70).length;
    const canPass = state.time - state.lastPassAt > 1.2;
    if (dGoal < 380) {
      // In range, shoot even under pressure — a shot under pressure beats a
      // pass that never comes. Charge briefly, keep moving, then release.
      if (!charge.on) { input.shootPressed = true; charge.on = true; charge.t = 0; }
      charge.t += STEP;
      input.shootHeld = true;
      const dx = goal.x - me.x;
      const dy = goal.y - me.y;
      const len = Math.hypot(dx, dy) || 1;
      input.moveX = dx / len;
      input.moveY = dy / len;
      if (charge.t > 0.15) { input.shootReleased = true; charge.on = false; }
    } else if (closePressers >= 2 && canPass) {
      // Swarmed: move the ball on. Otherwise dribble through the pressure.
      input.passPressed = true;
    } else {
      // Dribble at the far post when pressed but a pass just went out.
      const dx = goal.x - me.x;
      const dy = (goal.y + (me.index % 2 === 0 ? 55 : -55)) - me.y;
      const len = Math.hypot(dx, dy) || 1;
      input.moveX = dx / len;
      input.moveY = dy / len;
      input.sprint = me.stamina > 25;
    }
  } else if (ball.owner === -1) {
    const dx = ball.x - me.x;
    const dy = ball.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    input.moveX = dx / len;
    input.moveY = dy / len;
    input.sprint = dist(me.x, me.y, ball.x, ball.y) > 220 && me.stamina > 40;
  } else {
    // Chase back toward our own half to defend.
    const tx = me.homeX * 0.6 + ball.x * 0.4;
    const ty = me.homeY * 0.6 + ball.y * 0.4;
    const dx = tx - me.x;
    const dy = ty - me.y;
    const len = Math.hypot(dx, dy) || 1;
    if (len > 12) { input.moveX = dx / len; input.moveY = dy / len; }
  }
  return input;
}

function simulate(seconds, seed) {
  const state = createWorld(seed);
  const tape = createTape();
  state.phase = 'play';
  const charge = { on: false, t: 0 };
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const input = autopilot(state, charge);
    stepWorld(state, input);
    tape.record(state);
    if (state.phase === 'fulltime') break;
  }
  return { state, tape };
}

function simulateMatch(seed) {
  // A whole match: goal pauses eat steps, so run until full time, capped.
  const state = createWorld(seed);
  const tape = createTape();
  state.phase = 'play';
  const charge = { on: false, t: 0 };
  for (let i = 0; i < 12000; i++) {
    const input = autopilot(state, charge);
    stepWorld(state, input);
    tape.record(state);
    if (state.phase === 'fulltime') break;
  }
  return { state, tape };
}

export function runShot(kind, seed = 1) {
  if (kind === 'start') {
    const { state, tape } = simulate(START_SECONDS, seed);
    return { state, tape, time: START_SECONDS };
  }
  if (kind === 'play') {
    const { state, tape } = simulate(PLAY_SECONDS, seed);
    return { state, tape, time: PLAY_SECONDS };
  }
  // end: a whole match, whatever the score.
  const { state, tape } = simulateMatch(seed);
  return { state, tape, time: MATCH.lengthSeconds };
}
