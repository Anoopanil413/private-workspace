// The mouse cursor in physical screen pixels, and whether a mouse button is held, read
// from Windows (user32 through koffi, as native-guard.js does). Physical pixels follow the
// real display layout, which DIP coordinates only approximate when displays use different
// scaling. read() is null when Windows won't say (the lock screen, a UAC prompt) or when
// user32 can't be loaded.
let api = null;
try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  koffi.struct('PW_CURSOR_POINT', { x: 'long', y: 'long' });
  api = {
    GetCursorPos: user32.func('bool __stdcall GetCursorPos(_Out_ PW_CURSOR_POINT *point)'),
    GetAsyncKeyState: user32.func('short __stdcall GetAsyncKeyState(int key)'),
  };
} catch {
  api = null;
}

// VK_LBUTTON, VK_RBUTTON, VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2
const BUTTONS = [0x01, 0x02, 0x04, 0x05, 0x06];

function read() {
  if (!api) return null;
  try {
    const point = {};
    if (!api.GetCursorPos(point)) return null;
    const buttonDown = BUTTONS.some((vk) => (api.GetAsyncKeyState(vk) & 0x8000) !== 0);
    return { x: point.x, y: point.y, buttonDown };
  } catch {
    return null;
  }
}

module.exports = { read, available: () => !!api };
