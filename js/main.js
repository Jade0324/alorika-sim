/**
 * main.js — entry point.
 * Scene, renderer, lighting, first-person controller, input, start screen,
 * fast travel and the render loop. Wires every module together through a
 * shared `ctx` object and a tiny event bus.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld, ZONES, zoneAt } from './rooms.js';
import { AudioEngine } from './audio.js';
import { Interactions, Workbench } from './interactions.js';
import { TicketManager } from './tickets.js';
import { PhoneUI, Hud } from './phoneUI.js';
import { getLeaderboard } from './api.js';
import { VoiceDirector } from './voice.js';
import { Achievements } from './achievements.js';
import { Settings } from './settings.js';
import { InputExtras } from './touch.js';
import { TrainingCenter } from './training.js';

const NAME_KEY = 'alorika_sim_player';

/* Vercel Web Analytics (plain-HTML version of @vercel/analytics). Counts
   visitors/page views on the deployed site only; local XAMPP / PHP dev
   servers have no /_vercel route, so they are skipped. */
(() => {
  const h = location.hostname;
  const local = !h || h === 'localhost' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith('.local');
  if (local || document.querySelector('script[src*="/_vercel/insights/"]')) return;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  const s = document.createElement('script');
  s.defer = true;
  s.src = '/_vercel/insights/script.js';
  document.head.appendChild(s);
})();

class EventBus {
  constructor() {
    this.handlers = new Map();
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event).push(fn);
  }

  emit(event, data) {
    for (const fn of this.handlers.get(event) || []) fn(data);
  }
}

/* ------------------------------------------------------------------ */
/* First-person controller                                             */
/* ------------------------------------------------------------------ */

class PlayerController {
  constructor(ctx) {
    this.ctx = ctx;
    const s = ZONES.hub.spawn;
    this.pos = new THREE.Vector3(s.x, 0, s.z);
    this.vel = new THREE.Vector2();
    this.yaw = s.yaw;
    this.pitch = -0.06;
    this.radius = 0.3;
    this.eyeHeight = 1.65;
    this.enabled = false;
    this.keys = new Set();
    this.moveAxis = { x: 0, z: 0, sprint: false };
    this.bobPhase = 0;
    this.bob = 0;
    this.stepAccum = 0;
    this.zone = 'hub';
    this.coffeeLeft = 0;
    this.sensitivity = 1;
    this.invertY = false;
    this.reduceMotion = false;
    this.jitterLeft = 0;
    this.jitterTime = 0;
    this.targetFov = 60;
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  applyCoffeeBoost(seconds) {
    this.coffeeLeft = Math.max(this.coffeeLeft, seconds);
    this.ctx.hud.setCoffee(this.coffeeLeft);
  }

  applyCaffeineJitter(seconds) {
    this.jitterLeft = Math.max(this.jitterLeft, seconds);
  }

  getEyePosition(out) {
    return out.set(this.pos.x, this.eyeHeight + (this.reduceMotion ? 0 : this.bob), this.pos.z);
  }

  getQuaternion(out) {
    let pitch = this.pitch;
    let yaw = this.yaw;
    let roll = 0;
    if (this.jitterLeft > 0 && !this.reduceMotion) {
      const k = Math.min(1, this.jitterLeft / 2);
      const jt = this.jitterTime;
      yaw += Math.sin(jt * 31) * 0.0032 * k;
      pitch += Math.cos(jt * 27) * 0.0026 * k;
      roll = Math.sin(jt * 23) * 0.0055 * k;
    }
    this.euler.set(pitch, yaw, roll, 'YXZ');
    return out.setFromEuler(this.euler);
  }

  applyToCamera(camera, dt = 0) {
    this.getEyePosition(camera.position);
    this.getQuaternion(camera.quaternion);
    const wantFov = this.reduceMotion ? 60 : this.targetFov;
    if (dt > 0 && Math.abs(camera.fov - wantFov) > 0.03) {
      camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-dt * 7));
      camera.updateProjectionMatrix();
    }
  }

  look(dx, dy) {
    const s = 0.0032 * this.sensitivity;
    const ySign = this.invertY ? -1 : 1;
    this.yaw -= dx * s;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * s * ySign, -1.3, 1.3);
  }

  teleport(zoneKey) {
    const s = ZONES[zoneKey].spawn;
    this.pos.set(s.x, 0, s.z);
    this.vel.set(0, 0);
    this.yaw = s.yaw;
    this.pitch = -0.06;
    this.keys.clear();
    if (this.ctx.interactions) {
      this.ctx.interactions.setHover(null);
      this.ctx.interactions.dirty = true;
    }
    this.checkZone();
  }

  checkZone() {
    const z = zoneAt(this.pos.x, this.pos.z);
    if (z !== this.zone) {
      this.zone = z;
      this.ctx.bus.emit('zone:changed', z);
    }
  }

  update(dt) {
    const k = this.keys;
    let ix = 0;
    let iz = 0;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) iz -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) iz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
      if (k.has('KeyQ')) this.yaw += dt * 1.9;
      if (k.has('KeyE')) this.yaw -= dt * 1.9;
      ix += this.moveAxis.x;
      iz += this.moveAxis.z;
    }
    const len = Math.max(1, Math.hypot(ix, iz));
    ix /= len;
    iz /= len;
    if (this.coffeeLeft > 0) {
      this.coffeeLeft = Math.max(0, this.coffeeLeft - dt);
      this.ctx.hud.setCoffee(this.coffeeLeft);
    }
    if (this.jitterLeft > 0) {
      this.jitterLeft = Math.max(0, this.jitterLeft - dt);
      this.jitterTime += dt;
    }
    const boost = this.coffeeLeft > 0 ? 1.35 : 1;
    const sprinting = k.has('ShiftLeft') || k.has('ShiftRight') || this.moveAxis.sprint;
    const speed = (sprinting ? 5.2 : 3.2) * boost;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const tx = (ix * cos + iz * sin) * speed;
    const tz = (-ix * sin + iz * cos) * speed;
    const accel = 1 - Math.exp(-dt * 12);
    this.vel.x += (tx - this.vel.x) * accel;
    this.vel.y += (tz - this.vel.y) * accel;

    this.pos.x += this.vel.x * dt;
    this.collide();
    this.pos.z += this.vel.y * dt;
    this.collide();

    const moving = this.vel.length();
    if (moving > 0.4) {
      this.bobPhase += dt * moving * 2.6;
      this.bob = Math.sin(this.bobPhase) * 0.035;
      this.targetFov = moving > 4.2 ? (this.coffeeLeft > 0 ? 67 : 64) : this.coffeeLeft > 0 ? 62.5 : 60;
      this.stepAccum += dt * moving;
      if (this.stepAccum > 1.6) {
        this.stepAccum = 0;
        this.ctx.audio.step(this.zone);
      }
    } else {
      this.bob *= 1 - Math.min(1, dt * 8);
      this.targetFov = 60;
    }
    this.checkZone();
  }

  collide() {
    const r = this.radius;
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.ctx.world.colliders) {
        const cx = THREE.MathUtils.clamp(this.pos.x, c.minX, c.maxX);
        const cz = THREE.MathUtils.clamp(this.pos.z, c.minZ, c.maxZ);
        const dx = this.pos.x - cx;
        const dz = this.pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          this.pos.x += (dx / d) * (r - d);
          this.pos.z += (dz / d) * (r - d);
        } else {
          // centre is inside the box: push out along the shallowest axis
          const pushes = [
            [c.minX - r - this.pos.x, 0],
            [c.maxX + r - this.pos.x, 0],
            [0, c.minZ - r - this.pos.z],
            [0, c.maxZ + r - this.pos.z]
          ].sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          this.pos.x += pushes[0][0];
          this.pos.z += pushes[0][1];
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.Fog(0xdce6f2, 26, 64);

const pmrem = new THREE.PMREMGenerator(renderer);
const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
scene.environment = envMap;

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.02, 80);

// Lighting: IBL reflections (RoomEnvironment) + hemisphere + warm sun key + cool opposite sky fill
const hemi = new THREE.HemisphereLight(0xf2f6ff, 0x6d6458, 1.45);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.35);
sun.position.set(6, 12, 8);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xd4eaff, 0.42);
fill.position.set(-8, 9, -6);
scene.add(fill);

const ctx = {
  canvas,
  renderer,
  scene,
  camera,
  bus: new EventBus(),
  audio: new AudioEngine(),
  state: { started: false, modalOpen: false, playerName: '', mode: 'guided' }
};

ctx.applyQuality = (high) => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.75 : 1));
  scene.environment = high ? envMap : null;
  hemi.intensity = high ? 1.45 : 2.0;
};

ctx.world = buildWorld(scene);
ctx.player = new PlayerController(ctx);
ctx.hud = new Hud(ctx);
ctx.workbench = new Workbench(ctx);
ctx.interactions = new Interactions(ctx);
ctx.tickets = new TicketManager(ctx);
ctx.phone = new PhoneUI(ctx);
ctx.voice = new VoiceDirector(ctx);
ctx.achievements = new Achievements(ctx);
ctx.settings = new Settings(ctx);
ctx.inputExtras = new InputExtras(ctx);
ctx.training = new TrainingCenter(ctx);

ctx.toggleMute = () => {
  const muted = ctx.audio.toggleMute();
  ctx.hud.setMuted(muted);
  ctx.hud.toast(muted ? 'Sound muted' : 'Sound on', 'info', 1400);
};
ctx.hud.setMuted(ctx.audio.muted);

ctx.toggleFps = () => {
  if (!ctx.state.started || ctx.state.modalOpen || ctx.workbench.active || ctx.phone.isOpen) return;
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock();
  } else if (canvas.requestPointerLock) {
    canvas.requestPointerLock();
  }
};

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  ctx.hud.setFps(locked);
  ctx.interactions.dirty = true;
});

ctx.refreshOjtPoster = async () => {
  try {
    const { entries } = await getLeaderboard(1);
    if (entries && entries.length) {
      ctx.world.setOjtLeader(entries[0].name, entries[0].total_score);
    }
  } catch {
    // Keep default "Could be YOU." poster if unavailable
  }
};
ctx.refreshOjtPoster();

ctx.fastTravel = (zoneKey) => {
  if (!ctx.state.started || !ZONES[zoneKey]) return;
  ctx.phone.toggle(false);
  if (ctx.player.zone === zoneKey && !ctx.workbench.active) {
    ctx.hud.toast(`You are already in ${ZONES[zoneKey].name}.`, 'info', 1800);
    return;
  }
  ctx.audio.whoosh();
  ctx.hud.fade(() => {
    ctx.workbench.forceExit();
    ctx.player.teleport(zoneKey);
    ctx.player.applyToCamera(camera);
    ctx.hud.toast(`Arrived: ${ZONES[zoneKey].name}`, 'info', 1800);
  });
};

ctx.bus.on('zone:changed', (zone) => {
  ctx.hud.setLocation(ZONES[zone].short);
  ctx.audio.setZone(zone);
  if (ctx.phone.isOpen && ctx.phone.app === 'map') ctx.phone.renderTravelButtons();
});
ctx.hud.setLocation(ZONES.hub.short);

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

const drag = { active: false, moved: false, x: 0, y: 0, id: null };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !ctx.state.started) return;
  if (document.pointerLockElement === canvas) {
    ctx.interactions.click();
    return;
  }
  drag.active = true;
  drag.moved = false;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.id = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === canvas) {
    if (ctx.player.enabled && !ctx.workbench.controllingCamera && !ctx.state.modalOpen) {
      ctx.player.look(e.movementX || 0, e.movementY || 0);
      ctx.interactions.dirty = true;
    }
    return;
  }
  if (!drag.active) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > 5) {
    drag.moved = true;
    canvas.classList.add('dragging');
  }
  if (drag.moved) {
    if (ctx.player.enabled && !ctx.workbench.controllingCamera && !ctx.state.modalOpen) ctx.player.look(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
});

const endDrag = (e) => {
  if (!drag.active) return;
  if (canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
  const wasClick = !drag.moved && e.type === 'pointerup';
  drag.active = false;
  drag.moved = false;
  canvas.classList.remove('dragging');
  if (wasClick) {
    ctx.interactions.setPointer(e.clientX, e.clientY);
    ctx.interactions.click();
  }
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

const isTyping = (e) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

window.addEventListener('keydown', (e) => {
  if (isTyping(e) && e.code !== 'Escape') return;
  const { hud, phone, workbench, state } = ctx;
  if (e.code === 'Tab') e.preventDefault();
  if (!state.started) {
    if (e.code === 'Escape' && hud.isOpen('#leaderboard-modal')) hud.closeModal('#leaderboard-modal');
    else if (e.code === 'Escape' && hud.isOpen('#settings-modal')) hud.closeModal('#settings-modal');
    return;
  }

  if (e.code === 'Escape') {
    // Let add-on modals (Certificate / Alorika TV theater) close only themselves first
    if (document.querySelector('#cert-modal.show, #tv-theater.show')) return;
    if (hud.isOpen('#terminal-modal')) hud.closeTerminal();
    else if (hud.isOpen('#tester-modal')) hud.closeCableTester();
    else if (hud.isOpen('#whiteboard-modal')) hud.closeModal('#whiteboard-modal');
    else if (hud.isOpen('#settings-modal')) hud.closeModal('#settings-modal');
    else if (hud.isOpen('#help-modal')) hud.closeModal('#help-modal');
    else if (hud.isOpen('#leaderboard-modal')) hud.closeModal('#leaderboard-modal');
    else if (hud.isOpen('#final-modal')) hud.closeModal('#final-modal');
    else if (ctx.achievements?.panel?.classList.contains('show')) ctx.achievements.togglePanel();
    else if (phone.isOpen) phone.toggle(false);
    else if (workbench.active) workbench.exit();
    return;
  }
  const blockShortcut = hud.isOpen('#terminal-modal') || !!document.querySelector('#cert-modal.show, #tv-theater.show, #ud-library.show');
  if (e.code === 'KeyH' && (!blockShortcut || hud.isOpen('#help-modal'))) {
    hud.toggleHelp();
    return;
  }
  if (e.code === 'KeyO' && (!blockShortcut || hud.isOpen('#settings-modal'))) {
    ctx.settings.toggle();
    return;
  }
  if (state.modalOpen) return;
  if (e.code === 'Tab' || e.code === 'KeyP') {
    phone.toggle();
    return;
  }
  if (e.code === 'KeyM') {
    ctx.toggleMute();
    return;
  }
  if (e.code === 'KeyF') {
    ctx.toggleFps();
    return;
  }
  if (workbench.active) {
    if (e.code === 'KeyV') workbench.cycleView();
    if (e.code === 'Digit1' || e.code === 'Digit2') {
      const keys = Object.keys(ctx.world.stations[workbench.station].views);
      const key = keys[Number(e.code.slice(-1)) - 1];
      if (key) workbench.setView(key);
    }
    return;
  }
  ctx.player.keys.add(e.code);
});

window.addEventListener('keyup', (e) => ctx.player.keys.delete(e.code));
window.addEventListener('blur', () => ctx.player.keys.clear());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ */
/* Start screen                                                        */
/* ------------------------------------------------------------------ */

const startModal = document.getElementById('start-modal');
const nameInput = document.getElementById('ojt-name');
const nameError = document.getElementById('name-error');
nameInput.value = localStorage.getItem(NAME_KEY) || '';

document.querySelectorAll('#mode-picker .mode-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mode-picker .mode-opt').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    ctx.state.mode = btn.dataset.mode || 'guided';
  });
});

function enterOffice(name, onReady) {
  localStorage.setItem(NAME_KEY, name);
  ctx.state.playerName = name;
  ctx.audio.init();
  ctx.settings.applyAudio();
  ctx.audio.setZone('hub');
  ctx.world.setPlayerName(name);
  startModal.classList.remove('show');
  ctx.state.modalOpen = false;
  ctx.state.started = true;
  ctx.player.teleport('hub');
  ctx.player.enabled = true;
  ctx.hud.show();
  ctx.hud.fade(() => ctx.player.applyToCamera(camera));
  onReady();
  ctx.audio.chime();
  canvas.focus();
}

function clockIn(e) {
  e.preventDefault();
  const name = nameInput.value.trim().replace(/\s+/g, ' ');
  if (!/^[\p{L}\p{N} ._'-]{2,24}$/u.test(name)) {
    nameError.textContent = 'Please enter 2–24 letters or numbers.';
    nameInput.focus();
    return;
  }
  enterOffice(name, () => ctx.tickets.start(ctx.state.mode));
}

document.getElementById('start-form').addEventListener('submit', clockIn);
document.getElementById('start-leaderboard').addEventListener('click', () => ctx.hud.showLeaderboard());
const resumeBtn = document.getElementById('start-resume');
const savedShift = ctx.tickets.getSavedShift();
if (resumeBtn && savedShift) {
  const doneCount = Object.keys(savedShift.resolved || {}).length;
  resumeBtn.textContent = `↺ Resume Shift (${doneCount}/5 done · ${savedShift.playerName})`;
  resumeBtn.classList.remove('hidden');
  resumeBtn.addEventListener('click', () => {
    const mode = savedShift.mode || 'guided';
    ctx.state.mode = mode;
    enterOffice(savedShift.playerName || nameInput.value.trim() || 'OJT', () => ctx.tickets.resumeSavedShift(savedShift));
  });
}
nameInput.addEventListener('input', () => {
  nameError.textContent = '';
});

/* ------------------------------------------------------------------ */
/* Render loop                                                         */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
const attractPos = new THREE.Vector3(-6, 1.7, -2.6);

function frame() {
  requestAnimationFrame(frame);
  const rawDt = clock.getDelta();
  const dt = document.hidden ? 0 : Math.min(rawDt, 0.05);
  const t = clock.elapsedTime;

  if (!ctx.state.started) {
    // slow cinematic pan behind the start screen
    camera.position.copy(attractPos);
    ctx.player.yaw = Math.sin(t * 0.12) * 0.75;
    ctx.player.pitch = -0.08 + Math.sin(t * 0.09) * 0.04;
    ctx.player.getQuaternion(camera.quaternion);
  } else {
    ctx.inputExtras.update(dt);
    if (!ctx.state.modalOpen) ctx.player.update(dt);
    ctx.workbench.update(dt);
    if (!ctx.workbench.controllingCamera) ctx.player.applyToCamera(camera, dt);
    ctx.hud.setCompass(ctx.player, ctx.workbench.active ? null : ctx.tickets.activeWaypoint());
  }

  ctx.world.update(dt, t, camera.position);
  if (dt > 0) ctx.tickets.update(dt);
  ctx.interactions.update(t);
  ctx.phone.update();
  ctx.voice.update();
  ctx.training.update(dt, t);
  renderer.render(scene, camera);
  ctx.training.afterRender();
}

document.getElementById('loading').classList.add('done');
startModal.classList.add('show');
ctx.state.modalOpen = true;
setTimeout(() => nameInput.focus(), 200);
frame();
