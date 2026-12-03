/**
 * perf.js — zone culling + a tiny performance overlay (Claude's lane, see COLLAB.md §5).
 *
 * Walls hide whole rooms, but WebGL still draws everything inside the camera frustum. This
 * module skips rooms that cannot be seen from the camera's room (through the four doors):
 *
 *   • every subtree under world.root is classified by its bounding box into ONE zone; groups
 *     that span zones are split into their children (3 levels deep); merged statics that span
 *     the whole office are never touched
 *   • culling works ONLY through render layers (obj.layers): `.visible` is never changed, so all
 *     show/hide logic in rooms.js / tickets.js keeps working
 *   • anything that moves (waypoint, confetti, carried items) is detected and never culled again
 *   • opt out with obj.userData.noCull = true, or localStorage.alorika_sim_cull = '0'
 *
 * Press the backquote key (`) for an FPS / draw-call overlay.
 */
import * as THREE from 'three';
import { ZONES, zoneAt } from './rooms.js';

const CULL_LAYER = 1;
// rooms you can see from each room (doors face each other across the hallway)
const PVS = {
  hub: ['hub', 'hallway', 'cubicleA'],
  equipment: ['equipment', 'hallway', 'cubicleB'],
  cubicleA: ['cubicleA', 'hallway', 'hub'],
  cubicleB: ['cubicleB', 'hallway', 'equipment'],
  hallway: ['hub', 'equipment', 'cubicleA', 'cubicleB', 'hallway']
};
const DOORS = [{ x: -6, z: -2 }, { x: 6, z: -2 }, { x: -6, z: 2 }, { x: 6, z: 2 }];
const RENDERABLE = (o) => o.isMesh || o.isSprite || o.isLine || o.isPoints;
const PREF = 'alorika_sim_cull';

export class ZoneCulling {
  constructor(ctx) {
    this.ctx = ctx;
    this.enabled = localStorage.getItem(PREF) !== '0';
    this.items = new Map(); // object → { zone, pos, culled }
    this.known = new WeakSet();
    this.lastZone = null;
    this.scanAt = 0;
    this.moveAt = 0;
    this.time = 0;
    this.box = new THREE.Box3();
    this.tmp = new THREE.Vector3();
    this.stats = { calls: 0, tris: 0, fps: 0, frames: 0, acc: 0 };
    this.overlay = null;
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
      this.items.set(node, { zone, pos: node.getWorldPosition(new THREE.Vector3()), culled: false });
      return;
    }
    // spans several rooms: try its children one by one (a "cubicles" group, a station with long cables…)
    if (depth < 3 && !RENDERABLE(node)) for (const c of node.children) this.classify(c, depth + 1);
  }

  scan() {
    const root = this.ctx.world && this.ctx.world.root;
    if (!root) return;
    root.updateMatrixWorld(true);
    for (const child of root.children) this.classify(child, 0);
  }

  setLayers(node, culled) {
    node.traverse((o) => {
      if (RENDERABLE(o)) o.layers.set(culled ? CULL_LAYER : 0);
    });
  }

  /**
   * The camera's room. Standing *in* a doorway counts as the hallway (you can look both ways).
   * From anywhere inside a room, the rooms behind its side walls can never be seen: a line of
   * sight that leaves through the door cannot come back through another door on the same wall.
   */
  cameraZone() {
    const c = this.ctx.camera.position;
    for (const d of DOORS) if (Math.abs(c.x - d.x) < 1.15 && Math.abs(c.z - d.z) < 0.45) return 'hallway';
    return zoneAt(c.x, c.z);
  }

  apply(force = false) {
    const zone = this.cameraZone();
    if (!force && zone === this.lastZone) return;
    this.lastZone = zone;
    const vis = new Set(this.enabled ? PVS[zone] || PVS.hallway : PVS.hallway);
    for (const [node, it] of this.items) {
      const culled = !vis.has(it.zone);
      if (it.culled === culled) continue;
      it.culled = culled;
      this.setLayers(node, culled);
    }
    this.updateOverlay();
  }

  /** Anything that moved is dynamic: show it everywhere from now on. */
  checkMotion() {
    for (const [node, it] of this.items) {
      if (!node.parent) {
        this.items.delete(node);
        continue;
      }
      node.getWorldPosition(this.tmp);
      if (this.tmp.distanceToSquared(it.pos) > 0.0004) {
        if (it.culled) this.setLayers(node, false);
        this.items.delete(node);
      }
    }
  }

  update(dt) {
    this.time += dt;
    if (this.time > this.scanAt) {
      this.scanAt = this.time + 1.5; // picks up stations that load later, confetti, etc.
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
    const hidden = Object.keys(PVS).filter((z) => z !== 'hallway' && !(PVS[this.lastZone] || []).includes(z));
    this.overlay.innerHTML = `<b>${s.fps}</b> fps · <b>${s.calls}</b> draw calls · ${(s.tris / 1000).toFixed(0)}k tris<br>` +
      `culling ${this.enabled ? 'ON' : 'OFF'} (Shift+\`) · room: ${this.lastZone || '?'} · skipped: ${this.enabled && hidden.length ? hidden.join(', ') : 'none'} (${culled} groups)`;
  }
}
