// Named actions over raw keys (input-systems): gameplay reads actions,
// bindings are data, discrete presses are edge-detected and buffered.
export const ACTIONS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  swing: ['Space'],
  craft: ['KeyC', 'Tab'],
  pause: ['Escape', 'KeyP'],
  mute: ['KeyM'],
  eatBerry: ['Digit1'],
  eatRoast: ['Digit2'],
  eatMeat: ['Digit3'],
  bandage: ['Digit4'],
  salve: ['Digit5'],
  confirm: ['Enter'],
  restart: ['KeyR'],
};

export function createInput() {
  return {
    held: new Set(), // action names currently held
    pressed: new Set(), // action names pressed since last consume
    mouse: { x: 0, y: 0, down: false, clicked: false, rightClicked: false },
    swingBuffer: 0, // seconds left on a buffered swing press
    lastDevice: 'keyboard',
  };
}

function actionOf(code) {
  for (const [name, codes] of Object.entries(ACTIONS)) {
    if (codes.includes(code)) return name;
  }
  return null;
}

export function attachInput(input, element) {
  const down = (e) => {
    const action = actionOf(e.code);
    if (action) {
      if (!input.held.has(action)) input.pressed.add(action);
      input.held.add(action);
      if (action === 'swing') input.swingBuffer = 0.15;
      if (action === 'craft' || action === 'pause') e.preventDefault();
    }
    input.lastDevice = 'keyboard';
  };
  const up = (e) => {
    const action = actionOf(e.code);
    if (action) input.held.delete(action);
  };
  const mouseMove = (e) => {
    const rect = element.getBoundingClientRect();
    const sx = element.width / rect.width;
    const sy = element.height / rect.height;
    input.mouse.x = (e.clientX - rect.left) * sx;
    input.mouse.y = (e.clientY - rect.top) * sy;
    input.lastDevice = 'mouse';
  };
  const mouseDown = (e) => {
    mouseMove(e);
    if (e.button === 0) {
      input.mouse.down = true;
      input.mouse.clicked = true;
      input.swingBuffer = 0.15;
    }
    if (e.button === 2) input.mouse.rightClicked = true;
    input.lastDevice = 'mouse';
  };
  const mouseUp = (e) => {
    if (e.button === 0) input.mouse.down = false;
  };
  const blur = () => {
    input.held.clear();
    input.mouse.down = false;
  };
  const contextMenu = (e) => e.preventDefault();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  element.addEventListener('mousemove', mouseMove);
  element.addEventListener('mousedown', mouseDown);
  window.addEventListener('mouseup', mouseUp);
  element.addEventListener('contextmenu', contextMenu);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
    element.removeEventListener('mousemove', mouseMove);
    element.removeEventListener('mousedown', mouseDown);
    window.removeEventListener('mouseup', mouseUp);
    element.removeEventListener('contextmenu', contextMenu);
  };
}

/** Move vector from held keys, normalized (diagonals are not faster). */
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.held.has('left')) x -= 1;
  if (input.held.has('right')) x += 1;
  if (input.held.has('up')) y -= 1;
  if (input.held.has('down')) y += 1;
  const len = Math.hypot(x, y);
  if (len > 0) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

/** True once for a press since the last call; consumes it. */
export function consumePress(input, action) {
  if (input.pressed.has(action)) {
    input.pressed.delete(action);
    return true;
  }
  return false;
}

/** True while the buffered swing window is open; consuming clears it. */
export function consumeSwing(input) {
  if (input.swingBuffer > 0) {
    input.swingBuffer = 0;
    return true;
  }
  return false;
}

export function tickInput(input, dt) {
  if (input.swingBuffer > 0) input.swingBuffer = Math.max(0, input.swingBuffer - dt);
  input.mouse.clicked = false;
  input.mouse.rightClicked = false;
}
