// Rewind Soccer — everything the eye sees: pitch, crowd, players, ball, HUD,
// banners and screens. The canvas is FIELD plus a crowd ring on every side.
import { BALL, CROWD, FIELD, MATCH, PLAYER, TEAMS } from './config.js';
import { mulberry32, range } from './random.js';

const OX = FIELD.margin;
const OY = FIELD.margin;
export const VIEW_WIDTH = FIELD.width + FIELD.margin * 2;
export const VIEW_HEIGHT = FIELD.height + FIELD.margin * 2;

// The crowd never moves seats: one seeded layout for every frame.
const crowdDots = (() => {
  const rng = mulberry32(7);
  const dots = [];
  for (let i = 0; i < CROWD; i++) {
    const side = Math.floor(rng() * 4);
    let x; let y;
    if (side === 0) { x = range(rng, 0, VIEW_WIDTH); y = range(rng, 6, OY - 8); }
    else if (side === 1) { x = range(rng, 0, VIEW_WIDTH); y = range(rng, OY + FIELD.height + 8, VIEW_HEIGHT - 6); }
    else if (side === 2) { x = range(rng, 6, OX - 8); y = range(rng, 0, VIEW_HEIGHT); }
    else { x = range(rng, OX + FIELD.width + 8, VIEW_WIDTH - 6); y = range(rng, 0, VIEW_HEIGHT); }
    dots.push({ x, y, hue: Math.floor(range(rng, 0, 360)), phase: range(rng, 0, Math.PI * 2) });
  }
  return dots;
})();

let ballTrail = [];
function pushTrail(ball) {
  ballTrail.push({ x: ball.x, y: ball.y });
  if (ballTrail.length > 9) ballTrail.shift();
}

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function drawPitch(ctx) {
  // Stripes.
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2b8f3e';
    ctx.fillRect(OX + (FIELD.width / 8) * i, OY, FIELD.width / 8, FIELD.height);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(OX, OY, FIELD.width, FIELD.height);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(OX + FIELD.width / 2, OY);
  ctx.lineTo(OX + FIELD.width / 2, OY + FIELD.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(OX + FIELD.width / 2, OY + FIELD.height / 2, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(OX + FIELD.width / 2, OY + FIELD.height / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const left of [true, false]) {
    const bx = left ? OX : OX + FIELD.width - 132;
    ctx.strokeRect(bx, OY + FIELD.height / 2 - 150, 132, 300);
    const sx = left ? OX : OX + FIELD.width - 52;
    ctx.strokeRect(sx, OY + FIELD.height / 2 - 88, 52, 176);
    const px = left ? OX + 92 : OX + FIELD.width - 92;
    ctx.beginPath();
    ctx.arc(px, OY + FIELD.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs.
  for (const [cx, cy, a0] of [
    [OX, OY, 0], [OX + FIELD.width, OY, Math.PI / 2],
    [OX + FIELD.width, OY + FIELD.height, Math.PI], [OX, OY + FIELD.height, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  for (const left of [true, false]) {
    const gx = left ? OX - FIELD.goalDepth : OX + FIELD.width;
    const gy = OY + FIELD.height / 2 - FIELD.goalWidth / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(gx, gy, FIELD.goalDepth, FIELD.goalWidth);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.strokeRect(gx, gy, FIELD.goalDepth, FIELD.goalWidth);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(gx, gy + (FIELD.goalWidth / 4) * i);
      ctx.lineTo(gx + FIELD.goalDepth, gy + (FIELD.goalWidth / 4) * i);
      ctx.stroke();
    }
  }
}

function drawCrowd(ctx, state, time) {
  for (const dot of crowdDots) {
    const jump = state.crowdExcite > 0.05
      ? -Math.abs(Math.sin(time * 9 + dot.phase)) * 7 * state.crowdExcite
      : 0;
    ctx.fillStyle = `hsl(${dot.hue} 55% ${38 + state.crowdExcite * 22}%)`;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + jump, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayers(ctx, state) {
  for (const p of state.players) {
    const team = TEAMS[p.team];
    const x = OX + p.x;
    const y = OY + p.y;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 5, PLAYER.radius, PLAYER.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player gets a bright ring.
    if (state.players[state.controlled] === p && state.phase === 'play') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = team.color;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), x, y + 0.5);
    // Stamina bar under the controlled player.
    if (state.players[state.controlled] === p && state.phase === 'play') {
      const w = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - w / 2, y + PLAYER.radius + 7, w, 5);
      ctx.fillStyle = p.stamina > 30 ? '#4ade80' : '#f87171';
      ctx.fillRect(x - w / 2, y + PLAYER.radius + 7, (w * p.stamina) / 100, 5);
    }
    // Shot-charge arc over the carrier.
    if (p.hasBall && state.shotCharging) {
      const frac = state.shotCharge / 0.9;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER.radius + 11, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  pushTrail(ball);
  if (speed > 120) {
    for (let i = 0; i < ballTrail.length; i++) {
      const t = ballTrail[i];
      ctx.fillStyle = `rgba(255,255,255,${0.05 + (i / ballTrail.length) * 0.16})`;
      ctx.beginPath();
      ctx.arc(OX + t.x, OY + t.y, BALL.radius * (0.4 + (i / ballTrail.length) * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(OX + ball.x + 3, OY + ball.y + 4, BALL.radius, BALL.radius * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(OX + ball.x, OY + ball.y, BALL.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(OX + ball.x, OY + ball.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawHUD(ctx, state, tape) {
  const cx = VIEW_WIDTH / 2;
  // Scoreboard pill.
  ctx.fillStyle = 'rgba(10,10,16,0.82)';
  const w = 430;
  const h = 34;
  const x = cx - w / 2;
  const y = 5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${TEAMS.home.short}  ${state.score.home} — ${state.score.away}  ${TEAMS.away.short}`, cx - 62, y + h / 2 + 0.5);
  ctx.fillStyle = '#facc15';
  ctx.fillText(fmtClock(state.clock), cx + 158, y + h / 2 + 0.5);
  // Rewind indicator.
  const label = tape.used ? 'REWIND USED' : (tape.canRewind() ? 'REWIND [R] READY' : 'REWIND …');
  ctx.fillStyle = tape.used ? 'rgba(255,255,255,0.45)' : '#4ade80';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, 12, y + h / 2 + 0.5);
  // Match hint, left-aligned at a fixed x so it can never run off the edge.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('R = rewind 5s, once', VIEW_WIDTH - 190, y + h / 2 + 0.5);
}

function banner(ctx, lines, accent) {
  const cx = VIEW_WIDTH / 2;
  const cy = VIEW_HEIGHT / 2 - 40;
  ctx.fillStyle = 'rgba(10,10,16,0.78)';
  const w = 460;
  const h = 30 + lines.length * 30;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 12);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? accent : '#fff';
    ctx.font = i === 0 ? 'bold 30px system-ui, sans-serif' : '15px system-ui, sans-serif';
    ctx.fillText(line, cx, cy - h / 2 + 34 + i * 30);
  });
}

function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(8,10,18,0.72)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('REWIND SOCCER', VIEW_WIDTH / 2, 210);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('One rewind. Five seconds. One second chance.', VIEW_WIDTH / 2, 258);
  ctx.fillStyle = '#e5e7eb';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('Rewind Rovers  vs  Clockwork United', VIEW_WIDTH / 2, 312);
  ctx.fillText('WASD / arrows — move · Space — pass · hold X or click — shoot', VIEW_WIDTH / 2, 356);
  ctx.fillText('Shift — sprint (stamina) · R — rewind 5 seconds, once per match', VIEW_WIDTH / 2, 384);
  ctx.fillText('A goal scored before the rewind still counts. The rewind is a bet, not an eraser.', VIEW_WIDTH / 2, 412);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Press Enter to kick off', VIEW_WIDTH / 2, 470);
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(8,10,18,0.74)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const { home, away } = state.score;
  const result = home > away ? 'Rewind Rovers win!' : away > home ? 'Clockwork United win.' : 'A draw.';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('FULL TIME', VIEW_WIDTH / 2, 220);
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${TEAMS.home.short} ${home} — ${away} ${TEAMS.away.short}`, VIEW_WIDTH / 2, 282);
  ctx.fillStyle = '#facc15';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText(result, VIEW_WIDTH / 2, 330);
  ctx.fillStyle = '#e5e7eb';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('Press Enter to play again', VIEW_WIDTH / 2, 392);
}

export function drawScene(ctx, state, tape, time) {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = '#101828';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawCrowd(ctx, state, time);
  drawPitch(ctx);
  drawGoals(ctx);
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  if (state.phase !== 'title') drawHUD(ctx, state, tape);
  if (state.phase === 'goal') {
    const name = state.goalScorer === 'home' ? TEAMS.home.name : TEAMS.away.name;
    banner(ctx, ['GOAL!', `${name} — ${state.score.home} : ${state.score.away}`], '#4ade80');
  }
  if (state.rewindFlash > 0) {
    banner(ctx, ['REWIND!', 'Positions restored — the score stands.'], '#facc15');
  }
  if (state.phase === 'title') drawTitle(ctx);
  if (state.phase === 'fulltime') drawFulltime(ctx, state);
}
