// Keyboard + pointer lock on desktop; a left-thumb stick and right-thumb look on touch screens.
const LOOK = 0.0024, TOUCH_LOOK = 0.005, STICK = 48;

export function controls(canvas, aim, touch) {
  const keys = new Set();
  let stick = null, look = null, push = [0, 0];
  const pad = document.getElementById('stick'), knob = pad.firstElementChild;
  const turn = (dx, dy, rate) => {
    aim.yaw -= dx * rate;
    aim.pitch = Math.max(-1.5, Math.min(1.5, aim.pitch - dy * rate));
  };
  const release = () => { stick = null; push = [0, 0]; pad.hidden = true; };
  addEventListener('keydown', e => { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); });
  addEventListener('keyup', e => keys.delete(e.code));
  const clear = () => { keys.clear(); release(); look = null; };
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  if (!touch) {
    canvas.addEventListener('click', () => canvas.requestPointerLock?.());
    addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) turn(e.movementX, e.movementY, LOOK); });
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    if (e.clientX < innerWidth / 2 && !stick) {
      stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      Object.assign(pad.style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
      knob.style.transform = '';
      pad.hidden = false;
    } else look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) {
      let dx = (e.clientX - stick.x) / STICK, dy = (e.clientY - stick.y) / STICK;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      push = [dx, -dy];
      knob.style.transform = `translate(${dx * STICK}px, ${dy * STICK}px)`;
    } else if (look?.id === e.pointerId) {
      turn(e.clientX - look.x, e.clientY - look.y, TOUCH_LOOK);
      look.x = e.clientX; look.y = e.clientY;
    }
  });
  const end = e => { if (stick?.id === e.pointerId) release(); if (look?.id === e.pointerId) look = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // velocity on the ground, in web coordinates
  return () => {
    const down = (...c) => c.some(k => keys.has(k));
    let right = push[0] + down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    let ahead = push[1] + down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
    const len = Math.hypot(right, ahead);
    if (len < 0.05) return [0, 0];
    const run = down('ShiftLeft', 'ShiftRight') || Math.hypot(...push) > 0.97;
    const speed = (run ? 6 : 1.6) * Math.min(len, 1) / len;
    const s = Math.sin(aim.yaw), c = Math.cos(aim.yaw);
    return [(right * c - ahead * s) * speed, (-right * s - ahead * c) * speed];
  };
}
