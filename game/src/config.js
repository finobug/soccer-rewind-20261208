// Rewind Soccer — configuration: one place for every number the game runs on.
// Field is 960x600 logical pixels; the canvas scales to the window.
export const FIELD = {
  width: 960,
  height: 600,
  margin: 46, // crowd ring outside the touchlines
  goalWidth: 150,
  goalDepth: 26,
};

export const MATCH = {
  lengthSeconds: 90,
  playersPerTeam: 5,
  rewindSeconds: 5,
  rewindUses: 1,
};

export const TEAMS = {
  home: { name: 'Rewind Rovers', short: 'RWR', color: '#2563eb', dark: '#1e40af', kit: '#dbeafe' },
  away: { name: 'Clockwork United', short: 'CLK', color: '#dc2626', dark: '#991b1b', kit: '#fee2e2' },
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintSpeed: 285,
  accel: 1400,
  friction: 0.86,
  staminaMax: 100,
  staminaDrain: 34, // per second while sprinting
  staminaRegen: 16, // per second while not sprinting
  staminaMinToSprint: 12,
  kickPower: 620,
  passSpeed: 460,
  shootChargeMax: 0.9, // seconds of hold for a full-power shot
  shootSpeedMin: 640,
  shootSpeedMax: 940,
};

export const BALL = {
  radius: 8,
  friction: 0.985, // per step at 60fps
  stopSpeed: 6,
  maxSpeed: 950,
};

export const AI = {
  pressDistance: 170, // how close an opponent gets before pressing the carrier
  shootDistance: 300, // inside this, the AI shoots instead of dribbling
  passWhenPressed: 90, // an opponent this close makes the AI pass
  goalieLine: 74, // how far off his line the goalie stands
};

export const CROWD = 240; // dots ringing the pitch
