// Rewind Soccer — boot and the game loop. A fixed 60 Hz step, a canvas that
// scales to the window, and the ?shot= scenes for screenshots. Keyboard and
// mouse both play: WASD/arrows move, Space passes, hold X or click to shoot,
// Shift sprints, R rewinds five seconds once per match, Enter starts/restarts.
import { FIELD, MATCH } from './config.js';
import { createWorld, stepWorld } from './world.js';
import { createTape } from './rewind.js';
import { createInput } from './input.js';
import { drawScene, VIEW_WIDTH, VIEW_HEIGHT } from './render.js';
import { runShot } from './shots.js';
import { ensureAudio, sfx } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

const inputKit = createInput();
const { input } = inputKit;

let state = createWorld(Date.now() % 2147483647);
let tape = createTape();
let lastTime = 0;
let accumulator = 0;
const STEP = 1 / 60;

// A mouse shot's target arrives in screen pixels; convert it to field
// coordinates once, before the world reads it.
function convertShootTarget() {
  if (!input.shootTarget || input.shootTarget._field) return;
  const rect = canvas.getBoundingClientRect();
  const sx = VIEW_WIDTH / rect.width;
  const sy = VIEW_HEIGHT / rect.height;
  input.shootTarget = {
    x: (input.shootTarget.x - rect.left) * sx - FIELD.margin,
    y: (input.shootTarget.y - rect.top) * sy - FIELD.margin,
    _field: true,
  };
}

function drainEvents() {
  for (const event of state.events) {
    if (event.type === 'goal') sfx.goal();
    else if (event.type === 'kick') sfx.kick(event.power ?? 0.5);
    else if (event.type === 'pass') sfx.pass();
    else if (event.type === 'trap') sfx.trap();
    else if (event.type === 'tackle') sfx.tackle();
    else if (event.type === 'fulltime') sfx.whistle(true);
  }
}

function frame(now) {
  const elapsed = Math.min(0.1, (now - lastTime) / 1000 || 0);
  lastTime = now;
  accumulator += elapsed;

  inputKit.poll();
  if (input.startPressed) {
    ensureAudio();
    if (state.phase === 'title') {
      state.phase = 'play';
      sfx.whistle(false);
    } else if (state.phase === 'fulltime') {
      state = createWorld(Date.now() % 2147483647);
      tape = createTape();
      state.phase = 'play';
      sfx.whistle(false);
    }
  }
  if (input.rewindPressed && state.phase === 'play') {
    ensureAudio();
    if (tape.rewind(state)) {
      state.rewindFlash = 1.2;
      sfx.rewind();
    }
  }

  while (accumulator >= STEP) {
    accumulator -= STEP;
    convertShootTarget();
    stepWorld(state, input);
    tape.record(state);
    drainEvents();
    if (input.shootReleased) input.shootTarget = null;
    inputKit.clearEdges();
  }

  drawScene(ctx, state, tape, now / 1000);
  requestAnimationFrame(frame);
}

if (shot === 'start' || shot === 'play' || shot === 'end') {
  // Screenshot scene: simulate, draw once, stop. The scene is deterministic
  // for a fixed seed, so the same URL always renders the same frame.
  const scene = runShot(shot, seed);
  state = scene.state;
  tape = scene.tape;
  drawScene(ctx, state, tape, scene.time);
  window.__shotDone = true;
  window.__game = { state, tape };
} else {
  inputKit.attach();
  document.getElementById('status').textContent =
    'Rewind Soccer: move with WASD or arrows, Space to pass, hold X or click to shoot, Shift to sprint, R to rewind five seconds once per match.';
  window.__game = { get state() { return state; }, get tape() { return tape; } };
  requestAnimationFrame((now) => {
    lastTime = now;
    frame(now);
  });
}
