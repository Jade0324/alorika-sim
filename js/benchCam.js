/**
 * BenchCam: a free camera for every workbench close-up (Claude's lane, no edits to interactions.js).
 *
 *  - Drag (left mouse / one finger) orbits around what the view looks at; right-drag (or Shift+drag) pans.
 *    W A S D / arrow keys orbit too, Q / E dolly in and out, C snaps back to the preset view.
 *  - While a station's coaching panel (.lab-panel) covers the left of the screen, the projection centre
 *    shifts into the free area on the right (camera.setViewOffset), so the subject sits in the middle of
 *    what you can actually see, at any screen size.
 *  - focus(point) swings the camera onto a world point ("Show me" in the PC Lab coach).
 *
 * It only drives the public Workbench fields (targetPos / targetQuat), so Workbench keeps doing the smoothing.
 * A small hint chip shows the controls while a workbench is open.
 */
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const ORBIT_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE']);
const YAW_LIMIT = 1.9; // rad either side of the preset view
const PHI_MIN = 0.1; // almost straight down
const PHI_MAX = 1.6; // a little below horizontal: peek at side connectors
const PAN_LIMIT = 0.6; // metres

export class BenchCam {
  constructor(ctx) {
    this.ctx = ctx;
    this.base = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    this.yaw = 0;
    this.pitch = 0;
    this.dolly = 1;
    this.pan = new THREE.Vector3();
    this.moved = false; // the user changed the camera away from the preset
    this.keys = new Set();
    this.shift = 0; // current projection shift in px (eased)
    this.mat = new THREE.Matrix4();
    this.sph = new THREE.Spherical();
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.drag = null;
    this.buildChip();
    this.bind();
  }

  get wb() {
    return this.ctx.workbench;
  }

  /* ---------------- input ---------------- */

  bind() {
    const { ctx } = this;
    const canvas = ctx.canvas;
    ctx.bus.on('workbench:view', ({ station, view }) => {
      const st = ctx.world.stations[station];
      const v = st && st.views[view];
      if (!v) return;
      this.base.pos.copy(v.pos);
      this.base.target.copy(v.target);
      this.resetOffsets();
    });
    ctx.bus.on('workbench:enter', () => this.chip.classList.add('show'));
    ctx.bus.on('workbench:exit', () => {
      this.chip.classList.remove('show');
      this.keys.clear();
      this.drag = null;
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.wb.active || ctx.state.modalOpen || document.pointerLockElement) return;
      if (e.button !== 0 && e.button !== 2) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, live: false, pan: e.button === 2 || e.shiftKey };
    });
    window.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      if (!this.wb.active) {
        this.drag = null;
        return;
      }
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      // same 5 px threshold as main.js: past it, main.js treats the gesture as a drag (no click)
      if (!d.live && Math.hypot(dx, dy) <= 5) return;
      d.live = true;
      d.x = e.clientX;
      d.y = e.clientY;
      if (d.pan) this.panBy(dx, dy);
      else this.orbitBy(-dx * 0.006, dy * 0.006);
    });
    const end = (e) => {
      if (this.drag && e.pointerId === this.drag.id) this.drag = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    window.addEventListener('keydown', (e) => {
      if (!this.wb.active || this.blocked(e)) return;
      if (ORBIT_KEYS.has(e.code)) {
        this.keys.add(e.code);
        if (e.code.startsWith('Arrow')) e.preventDefault();
      } else if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey) {
        this.reset();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  blocked(e) {
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t && t.isContentEditable)) return true;
    if (e.ctrlKey || e.metaKey || e.altKey) return true;
    return !!this.ctx.state.modalOpen || !!document.querySelector('#ud-library.show, #cert-modal.show, #tv-theater.show');
  }

  /* ---------------- camera maths ---------------- */

  resetOffsets() {
    this.yaw = 0;
    this.pitch = 0;
    this.dolly = 1;
    this.pan.set(0, 0, 0);
    this.moved = false;
    this.updateChip();
  }

  /** Back to the preset view. */
  reset() {
    if (!this.wb.active) return;
    const st = this.ctx.world.stations[this.wb.station];
    const v = st && st.views[this.wb.view];
    if (v) {
      this.base.pos.copy(v.pos);
      this.base.target.copy(v.target);
    }
    this.resetOffsets();
    this.apply();
    if (this.ctx.audio && this.ctx.audio.tap) this.ctx.audio.tap();
  }

  orbitBy(dYaw, dPitch) {
    this.yaw = THREE.MathUtils.clamp(this.yaw + dYaw, -YAW_LIMIT, YAW_LIMIT);
    this.pitch += dPitch;
    this.apply(true);
  }

  panBy(dxPx, dyPx) {
    const cam = this.ctx.camera;
    const dist = this.tmp.copy(this.wb.targetPos).sub(this.currentTarget(this.tmp2)).length();
    const perPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / Math.max(1, window.innerHeight);
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    this.pan.addScaledVector(right, -dxPx * perPx).addScaledVector(up, dyPx * perPx);
    if (this.pan.length() > PAN_LIMIT) this.pan.setLength(PAN_LIMIT);
    this.apply(true);
  }

  currentTarget(out) {
    return out.copy(this.base.target).add(this.pan);
  }

  /** Recompute the Workbench camera target from the preset + the user's orbit/pan/dolly. */
  apply(byUser = false) {
    if (!this.wb.active) return;
    const offset = this.tmp.copy(this.base.pos).sub(this.base.target);
    this.sph.setFromVector3(offset);
    this.sph.theta += this.yaw;
    const phi = THREE.MathUtils.clamp(this.sph.phi - this.pitch, PHI_MIN, PHI_MAX);
    this.pitch = this.sph.phi - phi; // keep the stored pitch inside the clamp (no "dead" drag)
    this.sph.phi = phi;
    this.sph.radius *= this.dolly;
    const target = this.currentTarget(this.tmp2);
    this.wb.targetPos.setFromSpherical(this.sph).add(target);
    this.mat.lookAt(this.wb.targetPos, target, UP);
    this.wb.targetQuat.setFromRotationMatrix(this.mat);
    if (byUser && !this.moved) {
      this.moved = true;
      this.updateChip();
      this.ctx.bus.emit('benchcam:moved', { station: this.wb.station });
    }
  }

  /** Swing the camera onto a world point, keeping the current viewing direction. */
  focus(point, dist = 0.34) {
    if (!this.wb.active || !point) return;
    const dir = this.tmp.copy(this.wb.targetPos).sub(this.currentTarget(this.tmp2));
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.6, 1);
    dir.normalize();
    this.base.target.copy(point);
    this.base.pos.copy(point).addScaledVector(dir, dist);
    this.yaw = 0;
    this.pitch = 0;
    this.dolly = 1;
    this.pan.set(0, 0, 0);
    this.apply();
  }

  /* ---------------- per frame ---------------- */

  update(dt) {
    const wb = this.wb;
    if (wb.active && this.keys.size) {
      const k = this.keys;
      const yaw = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
      const pitch = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const dolly = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
      if (dolly) this.dolly = THREE.MathUtils.clamp(this.dolly * Math.exp(-dolly * dt * 1.2), 0.35, 1.8);
      if (yaw || pitch || dolly) this.orbitBy(yaw * dt * 1.5, pitch * dt * 1.1);
    }
    this.updateShift(dt);
  }

  /** Shift the projection centre right of the coaching panel (eased; cleared outside workbenches). */
  updateShift(dt) {
    const cam = this.ctx.camera;
    const W = window.innerWidth;
    const H = window.innerHeight;
    let want = 0;
    if (this.wb.controllingCamera && this.wb.active) {
      const panel = document.querySelector('.lab-panel.show');
      if (panel) {
        const right = panel.offsetLeft + panel.offsetWidth;
        if (right < W * 0.6) want = right / 2;
      }
    }
    const k = 1 - Math.exp(-dt * 6.5);
    this.shift += (want - this.shift) * k;
    if (Math.abs(want - this.shift) < 0.5) this.shift = want;
    const px = Math.round(this.shift * 2) / 2;
    if (px < 0.5) {
      if (cam.view && cam.view.enabled) cam.clearViewOffset();
      this.applied = null;
      return;
    }
    const key = `${W}x${H}:${px}`;
    if (key === this.applied) return;
    this.applied = key;
    cam.setViewOffset(W, H, -px, 0, W, H);
  }

  /* ---------------- hint chip ---------------- */

  buildChip() {
    const el = document.createElement('div');
    el.className = 'bc-chip';
    el.innerHTML = `<span class="bc-ico">🎥</span>
      <span class="bc-txt"><b>Drag</b> rotate · <b>Right-drag</b> pan · <b>Scroll</b> zoom · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> orbit</span>
      <button type="button" class="bc-reset" title="Back to the preset view (C)">⟲ Reset <kbd>C</kbd></button>`;
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.querySelector('.bc-reset').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.reset();
    });
    document.body.appendChild(el);
    this.chip = el;
  }

  updateChip() {
    if (this.chip) this.chip.classList.toggle('moved', this.moved);
  }
}
