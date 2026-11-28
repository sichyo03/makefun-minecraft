// Keyboard, mouse and pointer lock: WASD movement, mouse look, left-click mining, right-click or
// F placing, the number keys and wheel for the hotbar, and a pause when the pointer unlocks.
import { HOTBAR } from './config.js';

const KEY_CODES = {
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export function createInput(canvas) {
  const keys = new Set();
  let lookX = 0;
  let lookY = 0;
  let mineHeld = false;
  let placePressed = false;
  let slotRequest = -1;
  let wheelAccum = 0;
  let requestedLock = false;

  function isLocked() {
    return document.pointerLockElement === canvas;
  }

  function requestLock() {
    if (isLocked()) return;
    requestedLock = true;
    if (canvas.requestPointerLock) canvas.requestPointerLock();
  }

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    if (KEY_CODES[event.code] || event.code === 'Space') event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyF') placePressed = true;
    if (event.code.startsWith('Digit')) {
      const n = Number(event.code.slice(5)) - 1;
      if (n >= 0 && n < HOTBAR.length) slotRequest = n;
    }
    if (event.code === 'Space') event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mineHeld = false;
  });

  window.addEventListener('mousemove', (event) => {
    if (!isLocked()) return;
    lookX += event.movementX || 0;
    lookY += event.movementY || 0;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (!isLocked()) return;
    if (event.button === 0) mineHeld = true;
    if (event.button === 2) placePressed = true;
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) mineHeld = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('wheel', (event) => {
    if (!isLocked()) return;
    event.preventDefault();
    wheelAccum += event.deltaY;
    if (Math.abs(wheelAccum) > 28) {
      const dir = wheelAccum > 0 ? 1 : -1;
      wheelAccum = 0;
      const current = slotRequest >= 0 ? slotRequest : 0;
      slotRequest = (current + dir + HOTBAR.length) % HOTBAR.length;
    }
  }, { passive: false });

  document.addEventListener('pointerlockchange', () => {
    if (isLocked()) requestedLock = false;
    else mineHeld = false;
  });

  /** What one simulation step reads, with the look delta and clicks consumed. */
  function consume() {
    const set = keys;
    const forward = (set.has('KeyW') || set.has('ArrowUp') ? 1 : 0) - (set.has('KeyS') || set.has('ArrowDown') ? 1 : 0);
    const right = (set.has('KeyD') || set.has('ArrowRight') ? 1 : 0) - (set.has('KeyA') || set.has('ArrowLeft') ? 1 : 0);
    const out = {
      forward,
      right,
      jump: set.has('Space'),
      sprint: set.has('ShiftLeft') || set.has('ShiftRight'),
      mine: mineHeld,
      place: placePressed,
      slot: slotRequest,
      lookX,
      lookY,
    };
    lookX = 0;
    lookY = 0;
    placePressed = false;
    slotRequest = -1;
    return out;
  }

  function reset() {
    keys.clear();
    lookX = 0;
    lookY = 0;
    mineHeld = false;
    placePressed = false;
    slotRequest = -1;
    wheelAccum = 0;
  }

  return { consume, reset, isLocked, requestLock, get lockRequested() { return requestedLock; } };
}
