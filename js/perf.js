/**
 * perf.js — keeps the game smooth (Claude's lane, see COLLAB.md §5).
 *
 * 1. Zone + doorway culling. Walls hide whole rooms, but WebGL still draws everything inside the
 *    camera frustum. A room is skipped unless the camera is in it, or can see into it through a
 *    doorway that is actually on screen (hub ↔ hallway ↔ cubicle A, equipment ↔ hallway ↔ cubicle B).
 *      • subtrees under world.root are classified by bounding box into ONE zone; groups spanning
 *        zones are split into their children (3 levels deep); merged statics are never touched
 *      • culling works ONLY through render layers (obj.layers): `.visible` is never changed
 *      • anything that moves is detected and never culled again
 *      • opt out with obj.userData.noCull = true, or localStorage.alorika_sim_cull = '0'
 * 2. Adaptive resolution. The frame time is measured; when the game runs slow the render pixel
 *    ratio steps down (then the frosted-glass HUD blur is switched off), and steps back up when
 *    there is headroom again. The top step is whatever Settings → quality chose.
 *    Opt out with localStorage.alorika_sim_drs = '0'.
 *
 * Press the backquote key (`) for an FPS / draw-call overlay; Shift + ` toggles culling.
 */
import * as THREE from 'three';
import { ZONES, zoneAt } from './rooms.js';

const CULL_LAYER = 1;
const ROOMS = ['hub', 'cubicleA', 'equipment', 'cubicleB'];
// each room's door onto the hallway, and the room straight across from it
const DOOR = { hub: { x: -6, z: -2 }, cubicleA: { x: -6, z: 2 }, equipment: { x: 6, z: -2 }, cubicleB: { x: 6, z: 2 } };
const OPPOSITE = { hub: 'cubicleA', cubicleA: 'hub', equipment: 'cubicleB', cubicleB: 'equipment' };
const RENDERABLE = (o) => o.isMesh || o.isSprite || o.isLine || o.isPoints;
const PREF = 'alorika_sim_cull';
const DRS_PREF = 'alorika_sim_drs';

export class ZoneCulling {
  constructor(ctx) {
    this.ctx = ctx;
    this.enabled = localStorage.getItem(PREF) !== '0';
    this.items = new Map(); // object → { zone, x, y, z, culled }
    this.known = new WeakSet();
    this.visKey = '';
    this.lastZone = null;
    this.rootCount = -1;
    this.scanAt = 0;
    this.moveAt = 0;
    this.time = 0;
    this.box = new THREE.Box3();
    this.frustum = new THREE.Frustum();
    this.projView = new THREE.Matrix4();
    this.doorBoxes = {};
    for (const [room, d] of Object.entries(DOOR)) {
      // the doorway opening (2 m × 2.3 m), padded so a room appears a moment before its door does
      this.doorBoxes[room] = new THREE.Box3(new THREE.Vector3(d.x - 1.25, 0, d.z - 0.35), new THREE.Vector3(d.x + 1.25, 2.6, d.z + 0.35));
    }
    this.stats = { calls: 0, tris: 0, fps: 0, frames: 0, acc: 0 };
    this.overlay = null;
    this.initDrs();
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Backquote' || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.shiftKey) this.setEnabled(!this.enabled);
      else this.toggleOverlay();
    });
    ctx.bus.on('zone:changed', () => this.apply(true));
  }

  setEnabled(on) {
    this.enabled = on;
    localStorage.setItem(PREF, on ? '1' : '0');
    this.apply(true);
    if (this.ctx.hud && this.ctx.hud.toast) this.ctx.hud.toast(on ? 'Zone culling on' : 'Zone culling off (everything is drawn)', 'info', 1600);
  }

  /* ---------------- classification ---------------- */

  /** One zone if the XZ footprint (shrunk a little) lies inside it, else null. */
  zoneOfBox(b) {
    const p = 0.06;
    if (b.max.x - b.min.x > 14 || b.max.z - b.min.z > 14) return null;
    const corners = [[b.min.x + p, b.min.z + p], [b.max.x - p, b.min.z + p], [b.min.x + p, b.max.z - p], [b.max.x - p, b.max.z - p]];
    let zone = null;
    for (const [x, z] of corners) {
      const inside = Object.values(ZONES).some((Z) => x >= Z.bounds.minX && x <= Z.bounds.maxX && z >= Z.bounds.minZ && z <= Z.bounds.maxZ);
      if (!inside) return null; // outside the building footprint (e.g. sky boxes): leave alone
      const zz = zoneAt(x, z);
      if (zone && zz !== zone) return null;
      zone = zz;
    }
    return zone;
  }

  classify(node, depth) {
    if (this.known.has(node)) return;
    this.known.add(node);
    if (node.userData.noCull) return;
    this.box.setFromObject(node);
    if (this.box.isEmpty()) return;
    const zone = this.zoneOfBox(this.box);
    if (zone) {
      const e = node.matrixWorld.elements;
      this.items.set(node, { zone, x: e[12], y: e[13], z: e[14], culled: false });
      return;
    }
    // spans several rooms: try its children one by one (a "cubicles" group, a station with long cables…)
    if (depth < 3 && !RENDERABLE(node)) for (const c of node.children) this.classify(c, depth + 1);
  }

  /** New subtrees only (stations load late, confetti…). No forced full-scene matrix update. */
  scan() {
    const root = this.ctx.world && this.ctx.world.root;
    if (!root) return;
    for (const child of root.children) if (!this.known.has(child)) this.classify(child, 0);
  }

  setLayers(node, culled) {
    node.traverse((o) => {
      if (RENDERABLE(o)) o.layers.set(culled ? CULL_LAYER : 0);
    });
  }

  /* ---------------- what the camera can see ---------------- */

  /** The camera's room. Standing *in* a doorway counts as the hallway (you can look both ways). */
  cameraZone() {
    const c = this.ctx.camera.position;
    for (const d of Object.values(DOOR)) if (Math.abs(c.x - d.x) < 1.15 && Math.abs(c.z - d.z) < 0.45) return 'hallway';
    return zoneAt(c.x, c.z);
  }

  /** Rooms that can appear on screen: your room, plus rooms seen through doorways that are in view. */
  visibleZones() {
    const zone = this.cameraZone();
    this.lastZone = zone;
    if (!this.enabled) return null; // everything
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    this.projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    const doorIn = (room) => this.frustum.intersectsBox(this.doorBoxes[room]);
    const vis = new Set([zone]);
    if (zone === 'hallway') {
      for (const r of ROOMS) if (doorIn(r)) vis.add(r);
    } else if (DOOR[zone] && doorIn(zone)) {
      vis.add('hallway');
      if (doorIn(OPPOSITE[zone])) vis.add(OPPOSITE[zone]);
    }
    return vis;
  }

  apply(force = false) {
    const vis = this.visibleZones();
    const key = vis ? [...vis].sort().join(',') : 'all';
    if (!force && key === this.visKey) return;
    this.visKey = key;
    for (const [node, it] of this.items) {
      const culled = !!vis && !vis.has(it.zone);
      if (it.culled === culled) continue;
      it.culled = culled;
      this.setLayers(node, culled);
    }
    this.updateOverlay();
  }

  /** Anything that moved is dynamic: show it everywhere from now on. Reads matrixWorld (no updates). */
  checkMotion() {
    for (const [node, it] of this.items) {
      if (!node.parent) {
        this.items.delete(node);
        continue;
      }
      const e = node.matrixWorld.elements;
      const dx = e[12] - it.x;
      const dy = e[13] - it.y;
      const dz = e[14] - it.z;
      if (dx * dx + dy * dy + dz * dz > 0.0004) {
        if (it.culled) this.setLayers(node, false);
        this.items.delete(node);
      }
    }
  }

  /* ---------------- adaptive resolution ---------------- */

  initDrs() {
    this.drsOn = localStorage.getItem(DRS_PREF) !== '0';
    this.lastNow = 0;
    this.frameMs = 16.7;
    this.slowSecs = 0;
    this.fastSecs = 0;
    this.drsTick = 0;
    this.upLockUntil = 0;
    this.lastDownAt = -999;
    this.lastUpAt = -999;
    this.buildLadder();
    // Settings → quality sets the top step (applyQuality runs before settings:changed is emitted)
    this.ctx.bus.on('settings:changed', () => {
      const r = this.ctx.renderer.getPixelRatio();
      if (Math.abs(r - this.ladder[this.level].ratio) > 0.01) this.buildLadder(r);
    });
  }

  /** Steps from the chosen quality down to 0.75×; the HUD blur goes off once at 1× or below. */
  buildLadder(top = this.ctx.renderer.getPixelRatio()) {
    const steps = [];
    for (let r = top; r > 1.01; r -= 0.25) steps.push({ ratio: r, lite: false });
    steps.push({ ratio: Math.min(1, top), lite: false });
    steps.push({ ratio: Math.min(1, top), lite: true });
    for (const r of [0.85, 0.75]) if (r < Math.min(1, top)) steps.push({ ratio: r, lite: true });
    this.ladder = steps;
    this.level = 0;
    this.applyLevel();
  }

  applyLevel() {
    const s = this.ladder[this.level];
    const r = this.ctx.renderer;
    if (Math.abs(r.getPixelRatio() - s.ratio) > 0.001) r.setPixelRatio(s.ratio);
    document.body.classList.toggle('perf-lite', s.lite);
    this.updateOverlay();
  }

  /** Called every frame with the real (unclamped) frame interval. */
  updateDrs() {
    const now = performance.now();
    const ms = this.lastNow ? now - this.lastNow : 16.7;
    this.lastNow = now;
    if (ms > 250 || document.hidden) return; // tab switch / hitch: not a real frame time
    this.frameMs += (ms - this.frameMs) * 0.08;
    this.drsTick += ms;
    if (this.drsTick < 1000) return;
    this.drsTick = 0;
    if (!this.drsOn) return;
    const t = now / 1000;
    if (this.frameMs > 21.5) {
      // below ~46 fps
      this.slowSecs++;
      this.fastSecs = 0;
    } else if (this.frameMs < 17.6) {
      // holding 57+ fps (vsync at 60 Hz shows up as ~16.7 ms)
      this.fastSecs++;
      this.slowSecs = 0;
    } else {
      this.slowSecs = 0;
      this.fastSecs = 0;
    }
    if (this.slowSecs >= 2 && this.level < this.ladder.length - 1) {
      this.level++;
      this.slowSecs = 0;
      // stepped up recently and it was too much: stay down for a minute
      if (t - this.lastUpAt < 6) this.upLockUntil = t + 60;
      this.lastDownAt = t;
      this.applyLevel();
    } else if (this.fastSecs >= 8 && this.level > 0 && t > this.upLockUntil && t - this.lastDownAt > 10) {
      this.level--;
      this.fastSecs = 0;
      this.lastUpAt = t;
      this.applyLevel();
    }
  }

  /* ---------------- per frame ---------------- */

  update(dt) {
    this.time += dt;
    this.updateDrs();
    const root = this.ctx.world && this.ctx.world.root;
    const count = root ? root.children.length : 0;
    if (count !== this.rootCount || this.time > this.scanAt) {
      this.rootCount = count;
      this.scanAt = this.time + 5; // picks up stations that load later, confetti, etc.
      this.scan();
      this.apply(true);
    }
    if (this.time > this.moveAt) {
      this.moveAt = this.time + 0.3;
      this.checkMotion();
    }
    this.apply();
    const s = this.stats;
    s.frames++;
    s.acc += dt;
    if (s.acc >= 0.5) {
      s.fps = Math.round(s.frames / s.acc);
      s.frames = 0;
      s.acc = 0;
      this.updateOverlay();
    }
  }

  /** Called right after the main render (before the video-call pass) to read its stats. */
  captureMainStats() {
    const r = this.ctx.renderer.info.render;
    this.stats.calls = r.calls;
    this.stats.tris = r.triangles;
  }

  toggleOverlay() {
    if (!this.overlay) {
      this.overlay = document.createElement('div');
      this.overlay.className = 'perf-overlay';
      document.body.appendChild(this.overlay);
    }
    this.overlay.classList.toggle('show');
    this.updateOverlay();
  }

  updateOverlay() {
    if (!this.overlay || !this.overlay.classList.contains('show')) return;
    const s = this.stats;
    let culled = 0;
    for (const it of this.items.values()) if (it.culled) culled++;
    const step = this.ladder ? this.ladder[this.level] : null;
    const res = step ? `res ${step.ratio.toFixed(2)}×${step.lite ? ' · lite UI' : ''}${this.drsOn ? ' (auto)' : ''}` : '';
    this.overlay.innerHTML = `<b>${s.fps}</b> fps · <b>${s.calls}</b> draw calls · ${(s.tris / 1000).toFixed(0)}k tris · ${res}<br>` +
      `culling ${this.enabled ? 'ON' : 'OFF'} (Shift+\`) · room: ${this.lastZone || '?'} · drawn: ${this.visKey === 'all' ? 'everything' : this.visKey} (${culled} groups skipped)`;
  }
}
