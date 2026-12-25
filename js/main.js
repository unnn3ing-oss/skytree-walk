import * as THREE from 'three';
import { loadScene, view } from './load.js';
import { addSky, buildScene } from './scene.js';
import { controls } from './controls.js';
import { step } from './walk.js';

const EYE = 1.6;
const $ = id => document.getElementById(id);
const fail = message => { $('status').textContent = message; $('bar').hidden = true; $('retry').hidden = false; };
$('retry').onclick = () => location.reload();

async function start() {
  const canvas = $('view'), touch = matchMedia('(pointer: coarse)').matches;
  if (!document.createElement('canvas').getContext('webgl2')) return fail('這個瀏覽器不支援 WebGL2，請換新版的 Chrome、Safari 或 Edge。');
  if (!('DecompressionStream' in window)) return fail('瀏覽器版本太舊，請更新後再試。');
  const data = await loadScene(f => { $('bar').value = f; });
  $('status').textContent = '建立場景中…';
  await new Promise(r => setTimeout(r, 30));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !touch;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); $('overlay').hidden = false; fail('顯示記憶體不足，請關掉其他分頁後重試。'); });

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.2, 5000);
  camera.rotation.order = 'YXZ';
  const world = buildScene(data), follow = addSky(renderer, scene, data.manifest.sun, !touch);
  scene.add(world.root);
  const g = data.manifest.grid;
  const grid = { ...g, ground: view(data.buffer, g.ground), deck: view(data.buffer, g.deck), blocked: view(data.buffer, g.blocked) };

  const player = { x: 0, y: 0, z: 0 }, aim = { yaw: 0, pitch: 0 };
  const setView = name => {
    const v = data.manifest.views.find(v => v.name === name);
    Object.assign(player, { x: v.x, y: v.y, z: v.z });
    Object.assign(aim, { yaw: v.yaw, pitch: v.pitch });
  };
  for (const v of data.manifest.views) {
    const b = document.createElement('button');
    b.textContent = v.name;
    b.onclick = () => { setView(v.name); b.blur(); };
    $('views').append(b);
  }
  setView(data.manifest.views[0].name);
  $('help').textContent = touch ? '左半邊拖曳移動（推到底快走）・右半邊拖曳看四周' : '點畫面鎖定滑鼠・WASD 移動・Shift 快走・Esc 放開';

  const move = controls(canvas, aim, touch);
  const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);
  resize();

  let last = performance.now();
  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    const [vx, vz] = move();
    if (vx || vz) Object.assign(player, step(grid, player, vx, vz, dt));
    camera.position.set(player.x, player.y + EYE, player.z);
    camera.rotation.set(aim.pitch, aim.yaw, 0);
    follow(camera.position);
    world.update(camera.position);
    renderer.render(scene, camera);
  });
  $('overlay').hidden = true;

  window.__skytree = {
    ready: true, player, aim, setView,
    look: (x, y, z, yaw, pitch) => { Object.assign(player, { x, y: y - EYE, z }); Object.assign(aim, { yaw, pitch }); },
    colours: () => {                                   // distinct colours on screen, for the browser test
      renderer.render(scene, camera);
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const seen = new Set();
      for (let i = 0; i < px.length; i += 4 * 97) seen.add((px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3);
      return seen.size;
    },
  };
}

start().catch(e => { console.error(e); fail('載入失敗，請檢查網路後重試。'); });
