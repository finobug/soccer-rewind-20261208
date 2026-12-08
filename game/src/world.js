// Rewind Soccer — the match itself: state, physics, AI, goals, stamina.
// One fixed step (1/60 s) advances everything; the renderer only reads state.
import { AI, BALL, FIELD, MATCH, PLAYER, TEAMS } from './config.js';
import { mulberry32, range } from './random.js';

const STEP = 1 / 60;
const GOAL_PAUSE = 2.2;

function formation(team) {
  const left = team === 'home';
  const gx = left ? 62 : FIELD.width - 62;
  const dx = left ? 245 : FIELD.width - 245;
  const mx = left ? 435 : FIELD.width - 435;
  const fx = left ? 600 : FIELD.width - 600;
  return [
    { role: 'GK', x: gx, y: 300 },
    { role: 'DF', x: dx, y: 175 },
    { role: 'DF', x: dx, y: 425 },
    { role: 'MF', x: mx, y: 300 },
    { role: 'FW', x: fx, y: 300 },
  ];
}

function makePlayer(team, index, spot) {
  return {
    team, index, role: spot.role, number: index + 1,
    x: spot.x, y: spot.y, vx: 0, vy: 0,
    homeX: spot.x, homeY: spot.y,
    stamina: PLAYER.staminaMax, hasBall: false,
    faceX: team === 'home' ? 1 : -1, faceY: 0,
    stealCooldown: 0, pickupCooldown: 0,
  };
}

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const state = {
    rng,
    players: [],
    ball: { x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0, owner: -1 },
    score: { home: 0, away: 0 },
    clock: MATCH.lengthSeconds,
    phase: 'title', // title | play | goal | fulltime
    goalPause: 0,
    goalScorer: null,
    kickoff: 'home',
    controlled: 3,
    events: [],
    crowdExcite: 0,
    shotCharge: 0,
    shotCharging: false,
    rewindFlash: 0,
    time: 0,
    lastPassAt: -10,
  };
  for (const team of ['home', 'away']) {
    formation(team).forEach((spot, i) => state.players.push(makePlayer(team, i, spot)));
  }
  state.players[8].hasBall = true; // home FW kicks off
  state.ball.owner = 8;
  return state;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function nearestOpponent(state, x, y, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.team === team) continue;
    const d = dist(x, y, p.x, p.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { player: best, distance: bestD };
}

function goalCenter(team) {
  // The goal the given team attacks.
  return team === 'home'
    ? { x: FIELD.width, y: FIELD.height / 2 }
    : { x: 0, y: FIELD.height / 2 };
}

function kickoffPositions(state) {
  for (const team of ['home', 'away']) {
    formation(team).forEach((spot, i) => {
      const p = state.players[(team === 'home' ? 0 : 5) + i];
      p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0; p.hasBall = false;
    });
  }
  const taker = state.kickoff === 'home' ? state.players[8] : state.players[3];
  taker.hasBall = true;
  state.ball.owner = state.players.indexOf(taker);
  state.ball.x = FIELD.width / 2;
  state.ball.y = FIELD.height / 2;
  state.ball.vx = 0; state.ball.vy = 0;
}

function movePlayer(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const want = Math.min(speed, (d / dt) * 0.4);
  p.vx += (dx / d) * want * dt * 6;
  p.vy += (dy / d) * want * dt * 6;
  const sp = Math.hypot(p.vx, p.vy);
  const cap = speed;
  if (sp > cap) { p.vx = (p.vx / sp) * cap; p.vy = (p.vy / sp) * cap; }
  if (sp > 20) { p.faceX = p.vx / sp; p.faceY = p.vy / sp; }
}

function clampToField(p) {
  p.x = Math.max(PLAYER.radius, Math.min(FIELD.width - PLAYER.radius, p.x));
  p.y = Math.max(PLAYER.radius, Math.min(FIELD.height - PLAYER.radius, p.y));
}

function passBall(state, passer) {
  // Best teammate: forward progress toward the attacked goal first, then
  // openness, then alignment with the passer's facing. Backward passes only
  // when no teammate is ahead at all.
  const goal = goalCenter(passer.team);
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate === passer) continue;
    const forward = passer.team === 'home' ? mate.x - passer.x : passer.x - mate.x;
    if (forward < -60) continue;
    const opp = nearestOpponent(state, mate.x, mate.y, passer.team);
    const align = ((mate.x - passer.x) * passer.faceX + (mate.y - passer.y) * passer.faceY)
      / Math.max(1, dist(passer.x, passer.y, mate.x, mate.y));
    const score = forward * 3.0 + opp.distance * 0.5 + align * 60;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  if (!best) {
    // No one ahead: the safest backward outlet.
    for (const mate of state.players) {
      if (mate.team !== passer.team || mate === passer) continue;
      const opp = nearestOpponent(state, mate.x, mate.y, passer.team);
      if (opp.distance > bestScore) { bestScore = opp.distance; best = mate; }
    }
  }
  if (!best) return;
  passer.hasBall = false;
  state.ball.owner = -1;
  state.lastPassAt = state.time;
  const lead = 26;
  const tx = best.x + best.vx * 0.25 + best.faceX * lead * 0.4;
  const ty = best.y + best.vy * 0.25 + best.faceY * lead * 0.4;
  const d = Math.max(1, dist(state.ball.x, state.ball.y, tx, ty));
  const speed = Math.min(PLAYER.passSpeed, 240 + d * 1.1);
  state.ball.vx = ((tx - state.ball.x) / d) * speed;
  state.ball.vy = ((ty - state.ball.y) / d) * speed;
  best.pickupCooldown = 0.12;
  state.events.push({ type: 'pass' });
}

function shootBall(state, shooter, target, power) {
  shooter.hasBall = false;
  state.ball.owner = -1;
  const speed = PLAYER.shootSpeedMin + (PLAYER.shootSpeedMax - PLAYER.shootSpeedMin) * power;
  const d = Math.max(1, dist(state.ball.x, state.ball.y, target.x, target.y));
  state.ball.vx = ((target.x - state.ball.x) / d) * speed;
  state.ball.vy = ((target.y - state.ball.y) / d) * speed;
  shooter.pickupCooldown = 0.3;
  state.events.push({ type: 'kick', power, team: shooter.team });
}

function clearBall(state, gk) {
  // A goalkeeper's clearance is a punt, not a pinpoint pass: the ball goes
  // loose upfield with a random lateral offset, and both teams chase it.
  gk.hasBall = false;
  state.ball.owner = -1;
  const upfield = gk.team === 'home' ? 1 : -1;
  const tx = state.ball.x + upfield * range(state.rng, 300, 430);
  const ty = FIELD.height / 2 + range(state.rng, -190, 190);
  const d = Math.max(1, dist(state.ball.x, state.ball.y, tx, ty));
  const speed = 520;
  state.ball.vx = ((tx - state.ball.x) / d) * speed;
  state.ball.vy = ((ty - state.ball.y) / d) * speed;
  gk.pickupCooldown = 0.4;
  state.events.push({ type: 'pass' });
}

function scoreGoal(state, team) {
  state.score[team] += 1;
  state.phase = 'goal';
  state.goalPause = GOAL_PAUSE;
  state.goalScorer = team;
  state.crowdExcite = 1;
  state.kickoff = team === 'home' ? 'away' : 'home';
  state.ball.vx = 0; state.ball.vy = 0;
  state.events.push({ type: 'goal', team });
}

export function stepWorld(state, input) {
  state.events.length = 0;
  if (state.phase === 'title' || state.phase === 'fulltime') return;
  state.time += STEP;

  if (state.phase === 'goal') {
    state.goalPause -= STEP;
    state.crowdExcite = Math.max(0, state.crowdExcite - STEP * 0.35);
    if (state.goalPause <= 0) {
      kickoffPositions(state);
      state.phase = 'play';
    }
    return;
  }

  // Match clock.
  state.clock -= STEP;
  if (state.clock <= 0) {
    state.clock = 0;
    state.phase = 'fulltime';
    state.events.push({ type: 'fulltime' });
    return;
  }
  state.crowdExcite = Math.max(0, state.crowdExcite - STEP * 0.12);
  if (state.rewindFlash > 0) state.rewindFlash -= STEP;

  // A goalkeeper with the ball clears it at once, whoever is controlling
  // him: he never dribbles it upfield.
  for (const p of state.players) {
    if (p.role === 'GK' && p.hasBall) clearBall(state, p);
  }

  const ball = state.ball;
  let carrier = ball.owner >= 0 ? state.players[ball.owner] : null;

  // Cooldowns tick for every player, controlled or not.
  for (const p of state.players) {
    p.stealCooldown = Math.max(0, p.stealCooldown - STEP);
    p.pickupCooldown = Math.max(0, p.pickupCooldown - STEP);
  }

  // Controlled player: the home player nearest the ball.
  let controlled = state.players[0];
  let bestD = Infinity;
  for (let i = 0; i < 5; i++) {
    const d = dist(state.players[i].x, state.players[i].y, ball.x, ball.y);
    if (d < bestD) { bestD = d; controlled = state.players[i]; }
  }
  state.controlled = state.players.indexOf(controlled);

  // ---- the controlled player (human or autopilot) ----
  const mx = input.moveX;
  const my = input.moveY;
  const wantSprint = input.sprint && controlled.stamina > PLAYER.staminaMinToSprint;
  const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my);
    controlled.vx += (mx / len) * PLAYER.accel * STEP;
    controlled.vy += (my / len) * PLAYER.accel * STEP;
    const sp = Math.hypot(controlled.vx, controlled.vy);
    if (sp > speed) { controlled.vx = (controlled.vx / sp) * speed; controlled.vy = (controlled.vy / sp) * speed; }
    if (sp > 20) { controlled.faceX = controlled.vx / sp; controlled.faceY = controlled.vy / sp; }
  } else {
    controlled.vx *= 0.82;
    controlled.vy *= 0.82;
  }
  if (wantSprint && (mx !== 0 || my !== 0)) controlled.stamina = Math.max(0, controlled.stamina - PLAYER.staminaDrain * STEP);
  else controlled.stamina = Math.min(PLAYER.staminaMax, controlled.stamina + PLAYER.staminaRegen * STEP);

  if (carrier === controlled) {
    if (input.passPressed) passBall(state, controlled);
    if (input.shootPressed) { state.shotCharging = true; state.shotCharge = 0; }
    if (state.shotCharging) state.shotCharge = Math.min(PLAYER.shootChargeMax, state.shotCharge + STEP);
    if (input.shootReleased && state.shotCharging) {
      const keyboardShot = !input.shootTarget;
      const target = input.shootTarget
        ? { x: input.shootTarget.x, y: input.shootTarget.y }
        : goalCenter('home');
      // A mouse target is in field coordinates; the caller converts screen
      // pixels before stepping. Keyboard shots pick a corner of the goal
      // mouth, so the goalkeeper cannot cover every shot from the centre.
      const spread = keyboardShot ? (state.rng() < 0.5 ? -1 : 1) * range(state.rng, 40, 80) : 0;
      shootBall(state, controlled, { x: target.x, y: target.y + spread }, state.shotCharge / PLAYER.shootChargeMax);
      state.shotCharging = false;
      state.shotCharge = 0;
    }
  } else {
    state.shotCharging = false;
    state.shotCharge = 0;
  }

  // ---- teammates (home AI) ----
  for (let i = 0; i < 5; i++) {
    const p = state.players[i];
    if (p === controlled) continue;
    if (p.role === 'GK') {
      // A goalkeeper who collects the ball clears it upfield at once instead
      // of dribbling it back to his line.
      if (p.hasBall) { clearBall(state, p); continue; }
      const gx = 62;
      const gy = FIELD.height / 2 + (ball.y - FIELD.height / 2) * 0.7;
      const dive = ball.owner === -1 && Math.abs(ball.vx) > 300 && ball.x < 220;
      movePlayer(p, dive ? ball.x + 20 : gx, dive ? ball.y : gy, PLAYER.walkSpeed * 1.15, STEP);
      continue;
    }
    const ballLoose = ball.owner === -1;
    const nearestHome = state.players.slice(0, 5).reduce((a, b) =>
      dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b);
    if (ballLoose && p === nearestHome) {
      movePlayer(p, ball.x, ball.y, PLAYER.walkSpeed * 1.05, STEP);
    } else if (carrier && carrier.team === 'home') {
      // Spread: push upfield of the carrier, holding a passing lane.
      const push = p.role === 'FW' ? 150 : p.role === 'MF' ? 60 : -40;
      const tx = Math.max(60, Math.min(FIELD.width - 60, p.homeX + push));
      const ty = p.homeY + (ball.y - FIELD.height / 2) * 0.25;
      movePlayer(p, tx, ty, PLAYER.walkSpeed * 0.8, STEP);
    } else {
      // Defending shape: fall back between the ball and our goal.
      const tx = p.homeX * 0.7 + ball.x * 0.3;
      const ty = p.homeY * 0.7 + ball.y * 0.3;
      movePlayer(p, tx, ty, PLAYER.walkSpeed * 0.85, STEP);
    }
  }

  // ---- opponents (away AI) ----
  for (let i = 5; i < 10; i++) {
    const p = state.players[i];
    if (p.role === 'GK') {
      // A goalkeeper who collects the ball clears it upfield at once instead
      // of dribbling it back to his line.
      if (p.hasBall) { clearBall(state, p); continue; }
      const gx = FIELD.width - 62;
      const gy = FIELD.height / 2 + (ball.y - FIELD.height / 2) * 0.7;
      const dive = ball.owner === -1 && Math.abs(ball.vx) > 300 && ball.x > FIELD.width - 220;
      movePlayer(p, dive ? ball.x - 20 : gx, dive ? ball.y : gy, PLAYER.walkSpeed * 1.15, STEP);
      continue;
    }
    if (carrier && carrier.team === 'away' && p === carrier) {
      // Dribble at the home goal; shoot in range, pass when pressed.
      const goal = goalCenter('away');
      const dGoal = dist(p.x, p.y, goal.x, goal.y);
      const pressed = state.players.slice(0, 5).some((h) => dist(h.x, h.y, p.x, p.y) < AI.passWhenPressed);
      if (dGoal < AI.shootDistance && state.rng() < 0.02) {
        const corner = (state.rng() < 0.5 ? -1 : 1) * range(state.rng, 40, 78);
        shootBall(state, p, { x: goal.x, y: goal.y + corner }, range(state.rng, 0.55, 1));
      } else if (pressed && state.rng() < 0.05) {
        passBall(state, p);
      } else {
        movePlayer(p, goal.x, goal.y + range(state.rng, -30, 30), PLAYER.walkSpeed * 0.95, STEP);
      }
      continue;
    }
    if (ball.owner === -1) {
      const nearestAway = state.players.slice(5).reduce((a, b) =>
        dist(a.x, a.y, ball.x, ball.y) < dist(b.x, b.y, ball.x, ball.y) ? a : b);
      if (p === nearestAway) movePlayer(p, ball.x, ball.y, PLAYER.walkSpeed * 1.05, STEP);
      else movePlayer(p, p.homeX, p.homeY, PLAYER.walkSpeed * 0.8, STEP);
      continue;
    }
    if (carrier && carrier.team === 'home') {
      // Press: the two nearest opponents close down the carrier.
      const dCarrier = dist(p.x, p.y, carrier.x, carrier.y);
      const others = state.players.slice(5).filter((q) => q !== p && q.role !== 'GK');
      const rank = others.filter((q) => dist(q.x, q.y, carrier.x, carrier.y) < dCarrier).length;
      if (rank < 1) movePlayer(p, carrier.x, carrier.y, PLAYER.sprintSpeed * 0.92, STEP);
      else movePlayer(p, p.homeX * 0.7 + ball.x * 0.3, p.homeY * 0.7 + ball.y * 0.3, PLAYER.walkSpeed * 0.85, STEP);
    } else {
      movePlayer(p, p.homeX, p.homeY, PLAYER.walkSpeed * 0.8, STEP);
    }
  }

  // ---- integrate players, keep them on the pitch ----
  for (const p of state.players) {
    p.x += p.vx * STEP;
    p.y += p.vy * STEP;
    p.vx *= 0.9;
    p.vy *= 0.9;
    clampToField(p);
  }

  // ---- ball ----
  // Re-read the owner: a pass or a shot in this same step leaves the ball
  // loose, and the stale carrier from the top of the step must not snap it
  // back to the shooter's feet.
  carrier = ball.owner >= 0 ? state.players[ball.owner] : null;
  if (carrier) {
    ball.x = carrier.x + carrier.faceX * 20;
    ball.y = carrier.y + carrier.faceY * 20;
    ball.vx = 0; ball.vy = 0;
  } else {
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    ball.vx *= BALL.friction;
    ball.vy *= BALL.friction;
    if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) { ball.vx = 0; ball.vy = 0; }
    // Top and bottom walls bounce.
    if (ball.y < BALL.radius) { ball.y = BALL.radius; ball.vy = Math.abs(ball.vy); }
    if (ball.y > FIELD.height - BALL.radius) { ball.y = FIELD.height - BALL.radius; ball.vy = -Math.abs(ball.vy); }
    // End lines: goal mouth scores, the rest bounces.
    const inMouth = Math.abs(ball.y - FIELD.height / 2) < FIELD.goalWidth / 2;
    if (ball.x < BALL.radius) {
      if (inMouth) { scoreGoal(state, 'away'); return; }
      ball.x = BALL.radius; ball.vx = Math.abs(ball.vx);
    }
    if (ball.x > FIELD.width - BALL.radius) {
      if (inMouth) { scoreGoal(state, 'home'); return; }
      ball.x = FIELD.width - BALL.radius; ball.vx = -Math.abs(ball.vx);
    }
  }

  // ---- pickups and tackles ----
  for (const p of state.players) {
    // A goalkeeper reaches further than an outfield player: his job is to
    // stop the ball, not just to trap it.
    const reach = p.role === 'GK'
      ? PLAYER.radius + BALL.radius + 14
      : PLAYER.radius + BALL.radius + 4;
    if (ball.owner === -1 && p.pickupCooldown <= 0 && dist(p.x, p.y, ball.x, ball.y) < reach) {
      p.hasBall = true;
      ball.owner = state.players.indexOf(p);
      ball.vx = 0; ball.vy = 0;
      state.events.push({ type: 'trap', team: p.team });
      break;
    }
    if (carrier && p.team !== carrier.team && p.stealCooldown <= 0
      && dist(p.x, p.y, carrier.x, carrier.y) < PLAYER.radius * 2 + 2) {
      carrier.hasBall = false;
      p.hasBall = true;
      ball.owner = state.players.indexOf(p);
      p.stealCooldown = 0.6;
      carrier.stealCooldown = 0.6;
      state.events.push({ type: 'tackle' });
      break;
    }
  }
}
