// input.js — keyboard and mouse state, one clear job.
// Tracks held keys, the mouse position, clicks, and edge-triggered presses
// (a key that went down since the last frame was consumed).

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, moved: false, clicked: null, rightClicked: null };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'pass',
    KeyJ: 'shoot',
    ShiftLeft: 'sprint', ShiftRight: 'sprint',
    KeyK: 'shoot',
    KeyP: 'pause',
    Escape: 'pause',
    KeyR: 'restart',
    Enter: 'confirm',
  };

  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['up', 'down', 'left', 'right', 'pass'].includes(action)) e.preventDefault();
    if (!keys.has(action)) pressed.add(action);
    keys.add(action);
  }
  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (action) keys.delete(action);
  }
  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
    mouse.moved = true;
  }
  function onMouseDown(e) {
    onMouseMove(e);
    if (e.button === 2) mouse.rightClicked = { x: mouse.x, y: mouse.y };
    else mouse.clicked = { x: mouse.x, y: mouse.y };
  }
  function onContextMenu(e) { e.preventDefault(); }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    // Held-state queries.
    isDown(action) { return keys.has(action); },
    // Edge-triggered: true once per physical press.
    wasPressed(action) { return pressed.has(action); },
    // Unit movement vector from held direction keys.
    moveVector() {
      let x = 0, y = 0;
      if (keys.has('left')) x -= 1;
      if (keys.has('right')) x += 1;
      if (keys.has('up')) y -= 1;
      if (keys.has('down')) y += 1;
      if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
      return { x, y };
    },
    mouse,
    // Called at the end of each frame: clears edge triggers.
    endFrame() {
      pressed.clear();
      mouse.clicked = null;
      mouse.rightClicked = null;
    },
  };
}
