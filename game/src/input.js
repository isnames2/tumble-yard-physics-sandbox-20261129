// Keyboard and mouse input: the canvas reports pointer events in logical-field
// coordinates, and keys select tools. The toolbar (DOM buttons) calls the same
// world methods, so both paths stay in sync.
import { FIELD, TOOL } from './config.js';

export const ACTION_PAUSE = 1;
export const ACTION_CLEAR = 2;
export const ACTION_SOUND = 4;

const KEY_TOOLS = {
  1: TOOL.DRAG,
  2: TOOL.BOX,
  3: TOOL.BALL,
  4: TOOL.PLANK,
  5: TOOL.WHEEL,
  6: TOOL.ROPE,
  7: TOOL.PIN,
  8: TOOL.BOMB,
  9: TOOL.ERASE,
};

export function createInput(canvas, world) {
  let actions = 0;
  let dragging = false;

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const p = toField(event);
    dragging = true;
    world.press(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toField(event);
    world.move(p.x, p.y);
  });

  function endPointer(event) {
    if (!dragging) return;
    dragging = false;
    void event;
    world.release();
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'p') {
      actions |= ACTION_PAUSE;
      event.preventDefault();
    } else if (key === 'c') {
      actions |= ACTION_CLEAR;
    } else if (key === 'm') {
      actions |= ACTION_SOUND;
    } else if (KEY_TOOLS[key]) {
      world.setTool(KEY_TOOLS[key]);
    }
  });

  // Keep the pointer out of the toolbar's way: the toolbar is DOM above the canvas.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
