// Rewind Soccer — keyboard + mouse input. One object per frame: move vector,
// pass/shoot/rewind edge triggers, sprint hold, and the mouse position in
// field coordinates (for click-to-shoot). The screenshot autopilot writes into
// the same shape, so scenes play through the real input path.
export function createInput() {
  const keys = new Set();
  const input = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    passPressed: false,
    shootPressed: false,
    shootHeld: false,
    shootReleased: false,
    shootTarget: null, // {x, y} in field coords when the mouse aimed a shot
    rewindPressed: false,
    restartPressed: false,
    startPressed: false,
    mouseX: 0,
    mouseY: 0,
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ShiftLeft: 'sprint', ShiftRight: 'sprint',
    Space: 'pass',
    KeyX: 'shoot', Enter: 'shoot',
    KeyR: 'rewind',
  };

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    const action = KEYMAP[event.code];
    if (!action) return;
    if (event.repeat) return;
    keys.add(action);
    if (action === 'pass') input.passPressed = true;
    if (action === 'shoot') { input.shootPressed = true; input.shootHeld = true; }
    if (action === 'rewind') input.rewindPressed = true;
    if (event.code === 'Enter') input.startPressed = true;
  }

  function onKeyUp(event) {
    const action = KEYMAP[event.code];
    if (!action) return;
    keys.delete(action);
    if (action === 'shoot') { input.shootHeld = false; input.shootReleased = true; }
  }

  function onMouseMove(event) {
    input.mouseX = event.clientX;
    input.mouseY = event.clientY;
  }

  function onMouseDown(event) {
    input.shootPressed = true;
    input.shootHeld = true;
    input.shootTarget = { x: event.clientX, y: event.clientY };
  }

  function onMouseUp() {
    input.shootHeld = false;
    input.shootReleased = true;
  }

  function attach() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
  }

  function detach() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
  }

  // Recompute the held move vector from the keys currently down.
  function poll() {
    input.moveX = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    input.moveY = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
    input.sprint = keys.has('sprint');
  }

  // Edge triggers live for exactly one frame.
  function clearEdges() {
    input.passPressed = false;
    input.shootPressed = false;
    input.shootReleased = false;
    input.rewindPressed = false;
    input.startPressed = false;
    input.restartPressed = false;
  }

  return { input, attach, detach, poll, clearEdges };
}
