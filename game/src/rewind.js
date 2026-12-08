// Rewind Soccer — the rewind tape. Every step pushes one snapshot of the field
// (players, ball, stamina, kickoff state) into a ring buffer holding the last
// MATCH.rewindSeconds of play. Restoring rewinds positions only: the score and
// the match clock are NOT part of a snapshot, so a goal scored inside the
// rewound window still stands — the rewind is a second chance at the play,
// never an eraser for the scoreboard.
import { MATCH } from './config.js';

const STEPS_PER_SECOND = 60;

export function createTape() {
  const capacity = MATCH.rewindSeconds * STEPS_PER_SECOND;
  const frames = [];
  let used = false;

  function snapshot(state) {
    return {
      players: state.players.map((p) => ({
        x: p.x, y: p.y, vx: p.vx, vy: p.vy,
        stamina: p.stamina, hasBall: p.hasBall,
      })),
      ball: { x: state.ball.x, y: state.ball.y, vx: state.ball.vx, vy: state.ball.vy, owner: state.ball.owner },
      kickoff: state.kickoff,
      goalPause: state.goalPause,
    };
  }

  function record(state) {
    frames.push(snapshot(state));
    if (frames.length > capacity) frames.shift();
  }

  function canRewind() {
    return !used && frames.length >= STEPS_PER_SECOND;
  }

  // Restore the oldest frame the tape still holds (up to 5 seconds back).
  // Returns false when the rewind is spent or the tape is too short.
  function rewind(state) {
    if (!canRewind()) return false;
    const frame = frames[0];
    frames.length = 0;
    used = true;
    state.players.forEach((p, i) => {
      const s = frame.players[i];
      p.x = s.x; p.y = s.y; p.vx = s.vx; p.vy = s.vy;
      p.stamina = s.stamina; p.hasBall = s.hasBall;
    });
    state.ball.x = frame.ball.x; state.ball.y = frame.ball.y;
    state.ball.vx = frame.ball.vx; state.ball.vy = frame.ball.vy;
    state.ball.owner = frame.ball.owner;
    state.kickoff = frame.kickoff;
    state.goalPause = frame.goalPause;
    return true;
  }

  return {
    record, rewind, canRewind,
    get used() { return used; },
    get depthSeconds() { return frames.length / STEPS_PER_SECOND; },
  };
}
