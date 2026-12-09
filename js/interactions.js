/**
 * interactions.js
 * - Interactions: mouse raycasting, hover highlight (emissive tint + outline box),
 *   tooltips and click dispatch ("action" events consumed by tickets.js).
 * - Workbench: close-up inspection mode. Smoothly lerps the camera
 *   (camera.position.lerp + quaternion.slerp) between per-station view angles.
 */
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const HIGHLIGHT = new THREE.Color(0x1d7fa6);

function findEntry(obj) {
  let o = obj;
  while (o) {
    if (o.userData.entry) return o.userData.entry;
    o = o.parent;
  }
  return null;
}

function visibleDeep(obj) {
  let o = obj;
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

export class Interactions {
  constructor(ctx) {
    this.ctx = ctx;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 40;
    this.raycaster.params.Line.threshold = 0.005;
    this.raycaster.params.Points.threshold = 0.005;
    this.pointer = new THREE.Vector2();
    this.pointerPx = { x: 0, y: 0 };
    this.pointerInside = false;
    this.hovered = null;
    this.dirty = true;
    this.lastPick = 0;
    this.lastCamPos = new THREE.Vector3();
    this.lastCamQuat = new THREE.Quaternion();
    this.swapped = [];
    this.highlightCache = new Map();
    this.targetCacheKey = '';
    this.targetCacheLen = -1;
    this.targetCache = [];
    this.boxDirty = true;
    this.lastBoxTime = 0;
    this.lastHoverInfo = null;
    this.lastHoverTooFar = false;

    this.outlineBox = new THREE.Box3();
    this.outline = new THREE.Box3Helper(this.outlineBox, 0x35e0ff);
    this.outline.material.depthTest = false;
    this.outline.material.transparent = true;
    this.outline.material.opacity = 0.9;
    this.outline.renderOrder = 30;
    this.outline.visible = false;
    this.outline.raycast = () => {};
    ctx.scene.add(this.outline);

    const canvas = ctx.canvas;
    canvas.addEventListener('pointermove', (e) => this.setPointer(e.clientX, e.clientY));
    canvas.addEventListener('pointerenter', (e) => this.setPointer(e.clientX, e.clientY));
    canvas.addEventListener('pointerleave', () => {
      this.pointerInside = false;
      this.dirty = true;
    });
  }

  setPointer(clientX, clientY) {
    const rect = this.ctx.canvas.getBoundingClientRect();
    this.pointerPx.x = clientX;
    this.pointerPx.y = clientY;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerInside = true;
    this.dirty = true;
  }

  isActive(entry) {
    const wb = this.ctx.workbench;
    if (entry.mode === 'explore') return !wb.active && !wb.returning;
    if (entry.mode === 'workbench') return wb.active && wb.station === entry.station;
    return true;
  }

  activeTargets() {
    const wb = this.ctx.workbench;
    const list = this.ctx.world.interactables;
    const key = wb.active ? `wb:${wb.station}` : wb.returning ? 'none' : 'explore';
    if (key === this.targetCacheKey && list.length === this.targetCacheLen) return this.targetCache;
    this.targetCacheKey = key;
    this.targetCacheLen = list.length;
    const objs = [];
    if (key !== 'none') {
      for (const entry of list) {
        if (!this.isActive(entry)) continue;
        for (const o of entry.objects) objs.push(o);
      }
    }
    this.targetCache = objs;
    return objs;
  }

  pick() {
    if (document.pointerLockElement === this.ctx.canvas) {
      this.pointer.set(0, 0);
      this.pointerPx.x = window.innerWidth / 2;
      this.pointerPx.y = window.innerHeight / 2;
      this.pointerInside = true;
    }
    if (!this.pointerInside) return null;
    const targets = this.activeTargets();
    if (!targets.length) return null;

    this.raycaster.far = 40;
    this.raycaster.setFromCamera(this.pointer, this.ctx.camera);

    // Phase 1: raycast only active interactable roots (skips all walls & other rooms when not hovering a target)
    const candHits = this.raycaster.intersectObjects(targets, true);
    let candidate = null;
    for (const hit of candHits) {
      if (!visibleDeep(hit.object)) continue;
      const entry = findEntry(hit.object);
      if (entry && this.isActive(entry)) {
        candidate = { entry, distance: hit.distance, point: hit.point };
        break;
      }
    }
    if (!candidate) return null;

    // Phase 2: verify no solid wall or chassis blocks line-of-sight strictly closer than the candidate
    const wb = this.ctx.workbench;
    const occluderRoot = wb.active && this.ctx.world.stations[wb.station]?.group
      ? this.ctx.world.stations[wb.station].group
      : this.ctx.world.root;
    this.raycaster.far = Math.max(0.01, candidate.distance - 0.002);
    const blockers = this.raycaster.intersectObject(occluderRoot, true);
    this.raycaster.far = 40;
    for (const hit of blockers) {
      if (!hit.object.isMesh) continue;
      if (!visibleDeep(hit.object)) continue;
      if (hit.object.userData.noOcclude) continue;
      if (hit.object.material && hit.object.material.visible === false) continue;
      const entry = findEntry(hit.object);
      if (entry) continue; // same/other interactables do not occlude as solid walls
      return null; // blocked by a wall / furniture / closed chassis
    }
    return candidate;
  }

  canInteract() {
    const { state } = this.ctx;
    return state.started && !state.modalOpen && !this.ctx.workbench.returning;
  }

  update(t) {
    if (!this.canInteract()) {
      this.setHover(null);
      return;
    }
    const cam = this.ctx.camera;
    const camJumped = cam.position.distanceToSquared(this.lastCamPos) > 0.04;
    const camMoved = camJumped || !cam.position.equals(this.lastCamPos) || !cam.quaternion.equals(this.lastCamQuat);
    if (this.dirty || camJumped || (camMoved && t - this.lastPick > 0.05) || t - this.lastPick > 0.3) {
      this.lastPick = t;
      this.dirty = false;
      this.lastCamPos.copy(cam.position);
      this.lastCamQuat.copy(cam.quaternion);
      this.setHover(this.pick());
    }
    this.refreshHoverVisuals(t);
  }

  setHover(hit) {
    const prev = this.hovered ? this.hovered.entry : null;
    const next = hit ? hit.entry : null;
    if (prev !== next) {
      this.clearHighlight();
      if (next) this.applyHighlight(next);
      this.boxDirty = true;
    }
    this.hovered = hit;
    if (!hit) {
      this.outline.visible = false;
      this.lastHoverInfo = null;
      this.ctx.hud.hideTooltip();
      this.ctx.canvas.style.cursor = '';
    }
  }

  refreshHoverVisuals(t = 0) {
    const hit = this.hovered;
    if (!hit) return;
    const { entry } = hit;
    if (this.boxDirty || t - this.lastBoxTime > 0.18) {
      this.boxDirty = false;
      this.lastBoxTime = t;
      this.outlineBox.makeEmpty();
      for (const o of entry.objects) if (visibleDeep(o)) this.outlineBox.expandByObject(o);
      if (this.outlineBox.isEmpty()) {
        this.outline.visible = false;
      } else {
        this.outlineBox.expandByScalar(entry.mode === 'workbench' ? 0.004 : 0.02);
        this.outline.visible = true;
      }
      this.lastHoverTooFar = entry.mode !== 'workbench' && hit.distance > entry.range;
      this.lastHoverInfo = this.ctx.tickets.describe(entry);
      if (this.outline.visible) {
        this.outline.material.color.setHex(this.lastHoverTooFar ? 0x8ea0ba : this.lastHoverInfo.tone === 'warn' ? 0xffb020 : 0x35e0ff);
      }
      this.ctx.canvas.style.cursor = this.lastHoverTooFar ? 'not-allowed' : 'pointer';
    }
    if (this.outline.visible) {
      this.outline.material.opacity = 0.68 + 0.28 * Math.sin(t * 7);
    }
    const info = this.lastHoverInfo;
    if (info) {
      this.ctx.hud.showTooltip(
        this.pointerPx.x,
        this.pointerPx.y,
        info.title,
        this.lastHoverTooFar ? 'Move closer to interact' : info.sub,
        this.lastHoverTooFar ? 'far' : info.tone || 'ok'
      );
    }
  }

  highlightFor(material) {
    if (!material.emissive) return null;
    if (!this.highlightCache.has(material)) {
      const m = material.clone();
      m.emissive = HIGHLIGHT.clone();
      m.emissiveIntensity = 0.32;
      this.highlightCache.set(material, m);
    }
    return this.highlightCache.get(material);
  }

  applyHighlight(entry) {
    for (const obj of entry.objects) {
      obj.traverse((o) => {
        if (!o.isMesh || Array.isArray(o.material) || o.material.visible === false) return;
        const hl = this.highlightFor(o.material);
        if (!hl) return;
        this.swapped.push({ mesh: o, material: o.material });
        o.material = hl;
      });
    }
  }

  clearHighlight() {
    for (const { mesh, material } of this.swapped) mesh.material = material;
    this.swapped.length = 0;
  }

  /** Called by main.js for a click that was not a camera drag. */
  click() {
    if (!this.canInteract()) return;
    const hit = this.pick();
    if (!hit) return;
    const { entry } = hit;
    if (entry.mode !== 'workbench' && hit.distance > entry.range) {
      this.ctx.hud.toast('Move a little closer to interact.', 'info');
      return;
    }
    this.ctx.bus.emit('action', { action: entry.action, entry, point: hit.point });
    this.dirty = true;
  }
}

export class Workbench {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.returning = false;
    this.station = null;
    this.view = null;
    this.targetPos = new THREE.Vector3();
    this.targetQuat = new THREE.Quaternion();
    this.targetFov = 60;
    this.mat = new THREE.Matrix4();
    ctx.canvas.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.targetFov = THREE.MathUtils.clamp(this.targetFov + Math.sign(e.deltaY) * 5, 28, 65);
    }, { passive: false });
  }

  get controllingCamera() {
    return this.active || this.returning;
  }

  enter(stationKey, viewKey = null) {
    const station = this.ctx.world.stations[stationKey];
    if (!station) return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.active = true;
    this.returning = false;
    this.station = stationKey;
    this.targetFov = 60;
    this.ctx.player.enabled = false;
    this.ctx.hud.showWorkbench(station, (v) => this.setView(v), () => this.exit());
    this.ctx.audio.whoosh();
    this.setView(viewKey || station.defaultView, true);
    this.ctx.bus.emit('workbench:enter', { station: stationKey });
  }

  setView(viewKey, silent = false) {
    if (!this.active) return;
    const station = this.ctx.world.stations[this.station];
    const v = station.views[viewKey];
    if (!v || (this.view === viewKey && !silent)) return;
    this.view = viewKey;
    this.targetPos.copy(v.pos);
    this.mat.lookAt(v.pos, v.target, UP);
    this.targetQuat.setFromRotationMatrix(this.mat);
    this.ctx.hud.setWorkbenchView(viewKey);
    if (!silent) this.ctx.audio.tap();
    this.ctx.bus.emit('workbench:view', { station: this.station, view: viewKey });
  }

  cycleView() {
    if (!this.active) return;
    const keys = Object.keys(this.ctx.world.stations[this.station].views);
    const i = keys.indexOf(this.view);
    this.setView(keys[(i + 1) % keys.length]);
  }

  exit() {
    if (!this.active) return;
    const station = this.station;
    this.active = false;
    this.returning = true;
    this.station = null;
    this.view = null;
    this.targetFov = 60;
    this.ctx.player.getEyePosition(this.targetPos);
    this.ctx.player.getQuaternion(this.targetQuat);
    this.ctx.hud.hideWorkbench();
    this.ctx.bus.emit('workbench:exit', { station });
  }

  /** Instant exit (used by fast travel). */
  forceExit() {
    if (this.active) this.exit();
    this.returning = false;
    this.ctx.camera.fov = 60;
    this.ctx.camera.updateProjectionMatrix();
    this.ctx.player.enabled = true;
  }

  update(dt) {
    const cam = this.ctx.camera;
    if (Math.abs(cam.fov - this.targetFov) > 0.05) {
      cam.fov += (this.targetFov - cam.fov) * Math.min(1, dt * 8);
      cam.updateProjectionMatrix();
    }
    if (!this.controllingCamera) return;
    const k = 1 - Math.exp(-dt * 6.5);
    cam.position.lerp(this.targetPos, k);
    cam.quaternion.slerp(this.targetQuat, k);
    if (this.returning && cam.position.distanceTo(this.targetPos) < 0.01 && cam.quaternion.angleTo(this.targetQuat) < 0.01) {
      this.returning = false;
      this.ctx.player.enabled = true;
    }
  }
}
