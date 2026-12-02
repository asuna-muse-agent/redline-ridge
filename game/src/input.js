// Keyboard + mouse input for REDLINE RIDGE. W/Up accelerates, S/Down brakes,
// A/D or arrows steer, Space handbrakes into a drift, Shift or E fires the
// nitro, R restarts instantly, P pauses, M mutes, C changes camera.
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MUTE = 'mute';
export const ACTION_CAMERA = 'camera';

const KEY_MAP = {
  KeyW: 'throttle',
  ArrowUp: 'throttle',
  KeyS: 'brake',
  ArrowDown: 'brake',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'handbrake',
  ShiftLeft: 'nitro',
  ShiftRight: 'nitro',
  KeyE: 'nitro',
};

export function createInput(target) {
  const held = new Set();
  const pressed = new Set();
  const state = {
    throttle: false,
    brake: false,
    steer: 0,
    handbrake: false,
    nitro: false,
  };

  function onKeyDown(event) {
    if (event.repeat) return;
    pressed.add(event.code);
    if (KEY_MAP[event.code]) {
      held.add(event.code);
      event.preventDefault();
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onBlur() {
    held.clear();
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  return {
    /** Read the current driving input (call once per frame). */
    read() {
      state.throttle = held.has('KeyW') || held.has('ArrowUp');
      state.brake = held.has('KeyS') || held.has('ArrowDown');
      const left = held.has('KeyA') || held.has('ArrowLeft');
      const right = held.has('KeyD') || held.has('ArrowRight');
      state.steer = (right ? 1 : 0) - (left ? 1 : 0);
      state.handbrake = held.has('Space');
      state.nitro = held.has('ShiftLeft') || held.has('ShiftRight') || held.has('KeyE');
      return state;
    },
    /** True once for a key pressed since the last call (menus, pause, restart). */
    wasPressed(code) {
      return pressed.has(code);
    },
    consumePressed() {
      pressed.clear();
    },
    actionPressed(action) {
      if (action === ACTION_CONFIRM) {
        return pressed.has('Enter') || pressed.has('NumpadEnter') || pressed.has('Space');
      }
      if (action === ACTION_PAUSE) return pressed.has('KeyP') || pressed.has('Escape');
      if (action === ACTION_RESTART) return pressed.has('KeyR');
      if (action === ACTION_MUTE) return pressed.has('KeyM');
      if (action === ACTION_CAMERA) return pressed.has('KeyC');
      return false;
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}
