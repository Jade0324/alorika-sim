/**
 * ducks.js — seven rubber ducks hidden around the office (Claude's lane, see COLLAB.md §5).
 *
 * Rubber-duck debugging: explain your bug to a duck and the answer appears. Each duck sits on
 * whatever surface is really there (found by a downward raycast at load time, so the ducks adapt
 * when furniture moves). Click one: it quacks, hops into your pocket and tells you a truth.
 * Find all seven for the "Rubber Duck Debugger" achievement. Progress is saved per browser.
 */
import * as THREE from 'three';
import { V, sphere, cyl, mats, std, register, hitProxy, mergeStatic, keep, ease } from './stationKit.js';

const STORE = 'alorika_sim_ducks';
// x / z in world metres; y is found by raycasting down onto the real surface
const SPOTS = [
  { x: -0.16, z: -4.95, yaw: -1.4, where: 'on top of Alorika TV', quote: 'Quack. Have you tried turning it off and on again?', hint: 'one is watching this very TV… from above' },
  { x: -6.54, z: -11.32, yaw: 0.6, where: 'on the lounge sofa', quote: 'Quack. It is always DNS. Always.', hint: 'one is napping in the IT Hub lounge' },
  { x: -2.05, z: 1.55, yaw: 2.6, where: 'on the hallway bench', quote: 'Quack. Did you check Layer 1? Is it plugged in?', hint: 'one is waiting on a bench in the hallway' },
  { x: 7.08, z: -10.78, yaw: 3.3, where: 'on top of a server cabinet', quote: 'Quack. I have been guarding this rack since 2019.', hint: 'one is guarding the server racks, up high' },
  { x: 3.06, z: -2.42, yaw: 0.2, where: 'on the training PC', quote: 'Quack. Pea-sized dot of thermal paste. Not a smiley face.', hint: 'one likes the warm top of the training PC' },
  { x: -7.72, z: 6.82, yaw: 1.9, where: 'on Rhea’s desk', quote: 'Quack. Orange-white, orange, green-white, blue…', hint: 'one is helping Rhea with her tickets' },
  { x: 8.48, z: 6.8, yaw: -2.2, where: 'on Leo’s desk', quote: 'Quack. The cloud is just someone else’s computer.', hint: 'Leo has a new yellow desk buddy' }
];

function loadFound() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

export class RubberDucks {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.tweens = center.tweens;
    this.found = loadFound();
    this.ducks = [];
    this.time = 0;
    // place after every station has mounted (ducks may sit on them)
    Promise.resolve(center.ready).then(() => setTimeout(() => this.place(), 250));
    ctx.bus.on('action', ({ action }) => {
      if (action.startsWith('duck:')) this.collect(Number(action.slice(5)));
    });
  }

  buildDuck() {
    const g = keep(new THREE.Group());
    const yellow = std(0xffd21f, 0.32, 0.02);
    const body = sphere(g, 0.032, yellow, 0, 0.026, 0, 14, 10);
    body.scale.set(1.25, 0.82, 1);
    sphere(g, 0.021, yellow, 0.026, 0.06, 0, 12, 10);
    const beak = cyl(g, 0.0, 0.009, 0.02, std(0xff7a00, 0.4), 0.051, 0.057, 0, 8);
    beak.rotation.z = -Math.PI / 2;
    for (const ez of [-0.009, 0.009]) sphere(g, 0.0038, mats().black, 0.042, 0.066, ez, 6, 4);
    const tail = cyl(g, 0.0, 0.012, 0.022, yellow, -0.044, 0.042, 0, 6);
    tail.rotation.z = Math.PI / 2.6;
    mergeStatic(g);
    return g;
  }

  /** Downward raycast onto the first upward-facing, visible surface. */
  surfaceY(x, z) {
    const rc = new THREE.Raycaster(V(x, 2.95, z), V(0, -1, 0), 0, 3.2);
    rc.camera = this.ctx.camera; // sprites need a camera to raycast against
    rc.layers.enableAll(); // zone culling (perf.js) parks far rooms on layer 1: still count their furniture
    const n = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    let hits = [];
    try {
      hits = rc.intersectObject(this.ctx.world.root, true);
    } catch {
      return 0;
    }
    for (const h of hits) {
      const o = h.object;
      if (!o.isMesh || !h.face || (o.material && (o.material.visible === false || o.material.transparent))) continue;
      let vis = true;
      for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
      if (!vis || o.userData.isDuck) continue;
      n.copy(h.face.normal).applyMatrix3(nm.getNormalMatrix(o.matrixWorld)).normalize();
      if (n.y < 0.6) continue;
      return h.point.y;
    }
    return 0;
  }

  place() {
    this.ctx.world.root.updateMatrixWorld(true);
    SPOTS.forEach((spot, i) => {
      const g = this.buildDuck();
      g.traverse((o) => {
        o.userData.isDuck = true;
      });
      const y = this.surfaceY(spot.x, spot.z);
      g.position.set(spot.x, y, spot.z);
      g.rotation.y = spot.yaw;
      this.ctx.world.root.add(g);
      const proxy = hitProxy(g, 0.13, 0.11, 0.13, 0, 0.045, 0);
      register(this.ctx, [g, proxy], `duck:${i}`, 'Rubber duck', {
        range: 3.4,
        describe: () => ({ title: '🦆 A rubber duck?!', sub: 'Click to pick it up' })
      });
      g.visible = !this.found.has(i);
      this.ducks.push({ g, spot, baseY: y, taken: this.found.has(i) });
    });
  }

  /** A riddle about one duck you have not found yet (null once all are found). Used by the TV ticker. */
  hint() {
    const left = this.ducks.filter((d) => !d.taken);
    if (!left.length) return null;
    return left[this.found.size % left.length].spot.hint; // stable until the next duck is found
  }

  quack() {
    const a = this.ctx.audio;
    if (!a || !a.ctx || typeof a.tone !== 'function') return;
    for (const [start, f0] of [[0, 980], [0.17, 900]]) {
      a.tone({ type: 'sawtooth', freq: f0, freqEnd: f0 * 0.62, start, dur: 0.13, gain: 0.07, filter: { type: 'bandpass', freq: 1300, q: 3 } });
    }
  }

  collect(i) {
    const d = this.ducks[i];
    if (!d || d.taken) return;
    d.taken = true;
    this.found.add(i);
    localStorage.setItem(STORE, JSON.stringify([...this.found]));
    this.quack();
    const g = d.g;
    const y0 = g.position.y;
    const r0 = g.rotation.y;
    this.tweens.add(0.55, (k) => {
      g.position.y = y0 + Math.sin(Math.PI * Math.min(1, k * 1.3)) * 0.18;
      g.rotation.y = r0 + ease.out(k) * Math.PI * 2;
      g.scale.setScalar(1 - ease.in(k) * 0.95);
    }, () => {
      g.visible = false;
      g.scale.setScalar(1);
    });
    const n = this.found.size;
    const total = SPOTS.length;
    const hud = this.ctx.hud;
    if (hud && hud.toast) hud.toast(`🦆 Rubber duck ${n}/${total} (${d.spot.where}): “${d.spot.quote}”`, 'success', 4200);
    if (n === total && hud && hud.toast) setTimeout(() => hud.toast('🦆🦆🦆 All seven ducks found! You are officially a Rubber Duck Debugger.', 'success', 5000), 1500);
    this.ctx.bus.emit('training:duck', { found: n, total });
  }

  update(dt) {
    this.time += dt;
    // a tiny idle wobble on the ducks that are still waiting to be found
    if (this.center.reduceMotion) return;
    for (const d of this.ducks) {
      if (d.taken || !d.g.visible) continue;
      d.g.rotation.z = Math.sin(this.time * 1.7 + d.spot.x) * 0.05;
    }
  }
}
