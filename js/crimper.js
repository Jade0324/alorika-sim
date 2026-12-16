/**
 * crimper.js — RJ45 Crimping Station (Equipment Room, Gemini-reserved spot x 9.9 / z -6.8).
 *
 * Make a Cat6 patch cable end to end:
 *   cut → strip → untwist → arrange (T568B / T568A) → trim → insert → crimp → (other end) → test
 * with a live 3D cable end (modelled 3× real size so the wires are readable), Sir Uncle Dags on a
 * video call, three modes (Watch Sir Uncle Dags · Practice · Challenge) and a cable tester that
 * catches opens, reversed ends, miswires and the sneaky split pair.
 */
import * as THREE from 'three';
import {
  V, box, cyl, plane, torus, roundedBox, mats, std, makeCanvas, canvasTex, labelMat, register, addStation,
  addCollider, mergeStatic, hitProxy, Tube, Led, LabPanel, richText, escapeHtml, fmtTime, wireTexture, clamp, keep, ease, badgeSprite
} from './stationKit.js';

const STORE = 'alorika_sim_crimp';
const POS = { x: 9.9, z: -6.8 };
const TOP = 0.92; // bench top height

const WIRE = {
  OW: { name: 'Orange-White', hex: 0xff8a1f, css: '#ff8a1f', striped: true, pair: 'orange' },
  O: { name: 'Orange', hex: 0xff8a1f, css: '#ff8a1f', striped: false, pair: 'orange' },
  GW: { name: 'Green-White', hex: 0x2fbf5a, css: '#2fbf5a', striped: true, pair: 'green' },
  BL: { name: 'Blue', hex: 0x2f6bff, css: '#2f6bff', striped: false, pair: 'blue' },
  BW: { name: 'Blue-White', hex: 0x2f6bff, css: '#2f6bff', striped: true, pair: 'blue' },
  G: { name: 'Green', hex: 0x2fbf5a, css: '#2fbf5a', striped: false, pair: 'green' },
  BRW: { name: 'Brown-White', hex: 0x8b5a2b, css: '#8b5a2b', striped: true, pair: 'brown' },
  BR: { name: 'Brown', hex: 0x8b5a2b, css: '#8b5a2b', striped: false, pair: 'brown' }
};
const KEYS = Object.keys(WIRE);
const STD = { B: ['OW', 'O', 'GW', 'BL', 'BW', 'G', 'BRW', 'BR'], A: ['GW', 'G', 'OW', 'BL', 'BW', 'O', 'BRW', 'BR'] };
const NATURAL = ['OW', 'O', 'GW', 'G', 'BW', 'BL', 'BRW', 'BR']; // how the pairs come out of the jacket
const PAIRS = ['orange', 'green', 'blue', 'brown'];
const SHORT = { OW: 'O/W', O: 'O', GW: 'G/W', BL: 'Bl', BW: 'Bl/W', G: 'G', BRW: 'Br/W', BR: 'Br' };
const PAIR_CSS = { orange: '#ff8a1f', green: '#2fbf5a', blue: '#2f6bff', brown: '#8b5a2b' };
const PIN_PAIRS = [[1, 2], [3, 6], [4, 5], [7, 8]];
const CROSS = { 1: 3, 2: 6, 3: 1, 4: 4, 5: 5, 6: 2, 7: 7, 8: 8 };
const STEPS = ['cut', 'strip', 'untwist', 'arrange', 'trim', 'insert', 'crimp', 'test'];
const STEP_LABEL = { cut: 'Cut', strip: 'Strip', untwist: 'Untwist', arrange: 'Arrange', trim: 'Trim', insert: 'Insert', crimp: 'Crimp', test: 'Test' };

// cable end geometry (metres, already scaled 3×)
const WIRE_R = 0.0015;
const JACKET_R = 0.0085;
const STRIP_SCALE = 0.03; // 1 cm of real strip length = 3 cm in the model
const TRIM_SCALE = 0.003; // 1 mm of real wire = 3 mm in the model
const WORK = { x: 0.02, y: TOP + 0.0095, z: 0.03 }; // where the jacket end sits (cable tip points to -z)
const PLUG = { w: 0.036, h: 0.024, len: 0.066 };

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function wireStyle(key) {
  const w = WIRE[key];
  return `--c:${w.css}`;
}

/** Eight pin LEDs + a power LED drawn on one small canvas (one draw call instead of eighteen). */
class LedStrip {
  constructor(parent, pos, w, h) {
    this.canvas = makeCanvas(256, 124);
    this.g = this.canvas.getContext('2d');
    this.tex = canvasTex(this.canvas, { anisotropy: 4 });
    this.mesh = keep(plane(parent, w, h, new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }), pos.x, pos.y, pos.z));
    this.mesh.rotation.x = -Math.PI / 2;
    this.states = Array.from({ length: 9 }, () => ({ color: 'off', mode: 'solid', rate: 2 }));
    this.leds = Array.from({ length: 8 }, (_, i) => ({ set: (c, m = 'solid', r = 2) => this.setState(i, c, m, r) }));
    this.pwr = { set: (c, m = 'solid', r = 2) => this.setState(8, c, m, r) };
    this.dirty = true;
    this.lastDraw = -1;
  }

  setState(i, color, mode, rate) {
    const s = this.states[i];
    if (s.color === color && s.mode === mode && s.rate === rate) return;
    Object.assign(s, { color, mode, rate });
    this.dirty = true;
  }

  update(t) {
    const blinking = this.states.some((s) => s.mode === 'blink' && s.color !== 'off');
    if (!this.dirty && !(blinking && t - this.lastDraw > 0.05)) return;
    this.dirty = false;
    this.lastDraw = t;
    const g = this.g;
    g.fillStyle = '#0b1220';
    g.fillRect(0, 0, 256, 124);
    const hex = { off: '#1a2234', green: '#2ef07a', red: '#ff2e2e', amber: '#ffa51f', blue: '#3b9cff' };
    this.states.forEach((s, i) => {
      const on = s.color !== 'off' && (s.mode !== 'blink' || Math.sin(t * s.rate * Math.PI * 2) > 0);
      const x = i < 8 ? 20 + i * 28 : 236;
      const y = i < 8 ? 44 : 100;
      g.shadowBlur = on ? 18 : 0;
      g.shadowColor = hex[s.color] || '#fff';
      g.fillStyle = on ? hex[s.color] || '#fff' : hex.off;
      g.beginPath();
      g.arc(x, y, i < 8 ? 10 : 8, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      if (i < 8) {
        g.fillStyle = '#6f81a6';
        g.font = '700 18px Segoe UI, Arial';
        g.textAlign = 'center';
        g.fillText(String(i + 1), x, 84);
      }
    });
    g.fillStyle = '#6f81a6';
    g.font = '700 16px Segoe UI, Arial';
    g.textAlign = 'right';
    g.fillText('PWR', 222, 106);
    this.tex.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* 3D cable end                                                        */
/* ------------------------------------------------------------------ */

class CableRig {
  constructor(parent, tweens) {
    this.tweens = tweens;
    this.group = keep(new THREE.Group());
    parent.add(this.group);
    const M = mats();
    this.jacketMat = std(0x2f6bff, 0.45);

    // the run of cable coming off the spool (before the cut) and the cut piece afterwards
    this.feed = new Tube(this.group, { mat: this.jacketMat, radius: JACKET_R, radial: 10, segments: 48 });
    this.loop = new Tube(this.group, { mat: this.jacketMat, radius: JACKET_R, radial: 10, segments: 64 });
    this.loop.mesh.visible = false;

    // the eight conductors of the active end
    this.wires = {};
    for (const k of KEYS) {
      const w = WIRE[k];
      const mat = std(0xffffff, 0.42, 0.05, { map: wireTexture(w.hex, w.striped), side: THREE.DoubleSide });
      const tube = new Tube(this.group, { mat, radius: WIRE_R, radial: 6, segments: 24, tension: 0.5 });
      tube.mesh.visible = false;
      this.wires[k] = { tube, mat, lat: 0, target: 0, lift: 0 };
    }
    // cut face of the jacket (shows the four pairs before stripping)
    const capCanvas = makeCanvas(64, 64);
    const cg = capCanvas.getContext('2d');
    cg.fillStyle = '#1d47b8';
    cg.beginPath();
    cg.arc(32, 32, 31, 0, Math.PI * 2);
    cg.fill();
    [['#ff8a1f', 20, 22], ['#2fbf5a', 42, 22], ['#2f6bff', 20, 42], ['#8b5a2b', 42, 42]].forEach(([c, x, y]) => {
      cg.fillStyle = c;
      cg.beginPath();
      cg.arc(x, y, 7, 0, Math.PI * 2);
      cg.fill();
      cg.fillStyle = '#f4f4ef';
      cg.beginPath();
      cg.arc(x + 5, y + 4, 5, 0, Math.PI * 2);
      cg.fill();
    });
    this.cap = new THREE.Mesh(new THREE.CircleGeometry(JACKET_R * 0.98, 20), new THREE.MeshStandardMaterial({ map: canvasTex(capCanvas), roughness: 0.6 }));
    this.cap.rotation.y = Math.PI; // faces -z (the tip direction)
    keep(this.cap);
    this.group.add(this.cap);

    // the RJ45 plug for the active end
    this.plug = this.makePlug();
    this.plug.visible = false;
    this.group.add(this.plug);
    // finished plug on the parked end
    this.parkedPlug = this.makePlug(true);
    this.parkedPlug.visible = false;
    this.group.add(this.parkedPlug);
    this.parkedCap = this.cap.clone();
    this.parkedCap.visible = false;
    this.group.add(this.parkedCap);

    this.state = {
      jz: WORK.z, // jacket end z
      len: 0, // visible wire length (model metres)
      twist: { orange: 1, green: 1, blue: 1, brown: 1 },
      spread: 0, // 0 bundle, 1 fan, 0.25 flattened
      order: [...NATURAL],
      flipped: false
    };
    this.dirty = true;
    this.cutDone = false;
    this.parked = { pos: V(-0.36, WORK.y, 0.2), dir: V(-1, 0, 0) };
    this.resetFeed();
  }

  makePlug(finished = false) {
    const M = mats();
    const g = keep(new THREE.Group());
    // body (clear) — local frame: tip at -z, open back at +z
    const body = box(g, PLUG.w, PLUG.h, PLUG.len, M.clear, 0, 0, 0);
    body.renderOrder = 4;
    // contacts (one merged mesh; it moves down when crimped)
    const contacts = keep(new THREE.Group());
    g.add(contacts);
    for (let i = 0; i < 8; i++) box(contacts, 0.0022, 0.006, 0.012, M.gold, -PLUG.w / 2 + 0.0045 + i * 0.0039, PLUG.h / 2 - 0.0035, -PLUG.len / 2 + 0.01);
    mergeStatic(contacts);
    g.userData.contacts = contacts;
    // latch clip under the plug + strain relief wedge
    const clearPart = std(0xdfe9f2, 0.2, 0.1, { transparent: true, opacity: 0.72 });
    const clip = box(g, 0.012, 0.0025, 0.03, clearPart, 0, -PLUG.h / 2 - 0.004, -0.004);
    clip.rotation.x = -0.22;
    box(g, PLUG.w * 0.7, 0.003, 0.012, clearPart, 0, PLUG.h / 2 - 0.001, PLUG.len / 2 - 0.012);
    if (finished) {
      // the eight coloured wires inside the finished plug: one box with a T568B stripe texture
      const c = makeCanvas(64, 8);
      const cg = c.getContext('2d');
      STD.B.forEach((k, i) => {
        cg.fillStyle = WIRE[k].striped ? '#f4f4ef' : WIRE[k].css;
        cg.fillRect(i * 8, 0, 8, 8);
        if (WIRE[k].striped) {
          cg.fillStyle = WIRE[k].css;
          cg.fillRect(i * 8 + 2, 0, 3, 8);
        }
      });
      box(g, PLUG.w - 0.006, 0.003, 0.04, std(0xffffff, 0.5, 0, { map: canvasTex(c) }), 0, 0.002, -0.006);
      box(g, PLUG.w * 0.8, JACKET_R * 1.6, 0.02, std(0x2f6bff, 0.45), 0, 0, PLUG.len / 2 - 0.009);
      mergeStatic(g);
    }
    return g;
  }

  /** Before the cut: cable runs from the spool round the front of the bench to the work spot. */
  resetFeed() {
    this.cutDone = false;
    this.feed.mesh.visible = true;
    this.loop.mesh.visible = false;
    this.parkedPlug.visible = false;
    this.parkedCap.visible = false;
    this.resetFeedPoints();
    this.applyState();
  }

  resetFeedPoints() {
    this.feed.setPoints([
      V(0.72, TOP + 0.1, -0.05), V(0.66, TOP + 0.03, 0.04), V(0.5, WORK.y, 0.2), V(0.3, WORK.y, 0.29),
      V(0.08, WORK.y, 0.27), V(WORK.x, WORK.y, 0.16), V(WORK.x, WORK.y, this.state.jz)
    ]);
  }

  loopPoints() {
    const p = this.parked.pos;
    const d = this.parked.dir;
    const a = this.activeEnd;
    const tail = a
      ? [a.pos.clone().addScaledVector(a.dir, -0.07), a.pos.clone()]
      : [V(WORK.x, WORK.y, 0.14), V(WORK.x, WORK.y, this.state.jz)];
    return [
      p.clone(), p.clone().addScaledVector(d, -0.06), V(-0.33, WORK.y, 0.3), V(-0.12, WORK.y, 0.36),
      V(0.16, WORK.y, 0.34), V(0.26, WORK.y, 0.25), V(0.12, WORK.y, 0.2), ...tail
    ];
  }

  /** After the cut: a loose 2 m piece — parked end (left) looping to the active end. */
  showLoop() {
    this.cutDone = true;
    this.feed.setPoints([V(0.72, TOP + 0.1, -0.05), V(0.68, TOP + 0.05, 0.0), V(0.64, WORK.y, 0.07)]);
    this.loop.mesh.visible = true;
    this.loop.setPoints(this.loopPoints());
    this.parkedCap.visible = true;
    this.placeParked();
  }

  /** During the test the active plug travels to the tester: hide the loose wires, drag the cable along. */
  followPlug() {
    const plug = this.plug;
    const tipDir = V(0, 0, -1).applyQuaternion(plug.quaternion);
    const back = plug.position.clone().addScaledVector(tipDir, -(PLUG.len / 2 - 0.012));
    this.activeEnd = { pos: back, dir: tipDir };
    for (const k of KEYS) this.wires[k].tube.mesh.visible = false;
    this.cap.visible = false;
    this.loop.setPoints(this.loopPoints());
  }

  placeParked() {
    const p = this.parked.pos;
    this.parkedCap.position.copy(p).addScaledVector(this.parked.dir, 0.0005);
    this.parkedCap.lookAt(p.clone().add(this.parked.dir));
    this.parkedPlug.position.copy(p).addScaledVector(this.parked.dir, PLUG.len / 2 - 0.018);
    this.parkedPlug.quaternion.setFromUnitVectors(V(0, 0, -1), this.parked.dir);
  }

  /** Lateral position (x) of a wire at slot i: pin 1 on the left. */
  slotX(i, spread) {
    const spacing = THREE.MathUtils.lerp(0.0031, 0.0072, spread);
    return WORK.x + (i - 3.5) * spacing;
  }

  setOrder(order) {
    this.state.order = order;
    this.dirty = true;
  }

  applyState() {
    const s = this.state;
    this.cap.position.set(WORK.x, WORK.y, s.jz - 0.0003);
    this.cap.visible = s.len <= 0.0001;
    s.order.forEach((k, i) => {
      this.wires[k].target = this.slotX(i, s.spread);
    });
    this.dirty = true;
  }

  /** Builds the wire tubes from the current state (called while something animates). */
  rebuildWires() {
    const s = this.state;
    const show = s.len > 0.0001;
    for (const k of KEYS) this.wires[k].tube.mesh.visible = show;
    if (!show) return;
    const N = 10;
    PAIRS.forEach((pair, pi) => {
      const keys = KEYS.filter((k) => WIRE[k].pair === pair);
      const tw = s.twist[pair];
      const pairX = WORK.x + (pi - 1.5) * 0.0042;
      keys.forEach((k, wi) => {
        const w = this.wires[k];
        const pts = [];
        for (let j = 0; j <= N; j++) {
          const u = j / N;
          const z = s.jz + 0.004 - u * (s.len + 0.004);
          const along = (s.jz - z) / 0.022; // turns
          const ang = along * Math.PI * 2 + wi * Math.PI;
          const helixX = Math.cos(ang) * 0.0017 * tw;
          const helixY = Math.sin(ang) * 0.0017 * tw;
          const blend = THREE.MathUtils.smoothstep(u, 0.05, 0.4) * (1 - tw);
          const bundleX = pairX + (wi ? 0.0012 : -0.0012) * (1 - tw);
          const x = THREE.MathUtils.lerp(bundleX, w.lat, blend) + helixX;
          const y = WORK.y + helixY + w.lift * blend;
          pts.push(V(x, y, z));
        }
        w.tube.setPoints(pts);
        w.mat.map.repeat.set(Math.max(1, (s.len + 0.004) / 0.012), 1);
      });
    });
  }

  update(dt) {
    let moving = false;
    for (const k of KEYS) {
      const w = this.wires[k];
      const d = w.target - w.lat;
      if (Math.abs(d) > 1e-5) {
        w.lat += d * Math.min(1, dt * 10);
        moving = true;
      } else {
        w.lat = w.target;
      }
    }
    if (moving || this.dirty) {
      this.dirty = false;
      this.rebuildWires();
    }
  }

  async strip(lenCm) {
    const s = this.state;
    const target = lenCm * STRIP_SCALE;
    // jacket slides back, revealing the twisted pairs
    const jz0 = s.jz;
    await this.tweens.play(0.6, (k) => {
      const e = ease.out(k);
      s.jz = jz0 + target * e;
      s.len = target * e;
      if (this.cutDone) this.loop.setPoints(this.loopPoints());
      else this.resetFeedPoints();
      this.applyState();
    });
  }

  async untwist(pair) {
    const s = this.state;
    const from = s.twist[pair];
    await this.tweens.play(0.45, (k) => {
      s.twist[pair] = from * (1 - ease.inOut(k));
      this.dirty = true;
    });
  }

  async setSpread(v, duration = 0.35) {
    const s = this.state;
    const from = s.spread;
    await this.tweens.play(duration, (k) => {
      s.spread = from + (v - from) * ease.inOut(k);
      this.applyState();
    });
  }

  async trim(mm) {
    const s = this.state;
    const from = s.len;
    const to = mm * TRIM_SCALE;
    await this.tweens.play(0.35, (k) => {
      s.len = from + (to - from) * ease.out(k);
      this.dirty = true;
    });
  }

  /** Plug pose for a push fraction (0 = parked off the tips, 1 = fully seated). */
  plugPose(push) {
    const s = this.state;
    const seatedTipZ = s.jz - Math.max(s.len, 0.03) - 0.002; // front of the plug at the wire tips
    const restZ = seatedTipZ - 0.09;
    const tipZ = THREE.MathUtils.lerp(restZ, Math.min(seatedTipZ, s.jz - 0.026), push);
    return V(WORK.x, WORK.y + 0.002, tipZ + PLUG.len / 2);
  }

  showPlug(flipped) {
    this.state.flipped = flipped;
    this.plug.visible = true;
    this.plug.rotation.set(0, 0, flipped ? Math.PI : 0);
    this.plug.position.copy(this.plugPose(0));
    this.plug.userData.contacts.position.y = 0;
  }

  setPush(p) {
    this.plug.position.copy(this.plugPose(p));
  }

  crimped(quality) {
    this.plug.userData.contacts.position.y = -0.0025 * clamp(quality, 0, 1);
  }

  /** End A is done: it becomes the parked (finished) end, and a fresh jacket end arrives. */
  async swapEnds() {
    const s = this.state;
    this.parkedPlug.visible = true;
    this.parkedCap.visible = false;
    this.placeParked();
    this.plug.visible = false;
    s.len = 0;
    s.jz = WORK.z;
    s.twist = { orange: 1, green: 1, blue: 1, brown: 1 };
    s.spread = 0;
    s.order = [...NATURAL];
    s.flipped = false;
    for (const k of KEYS) this.wires[k].lift = 0;
    this.loop.setPoints(this.loopPoints());
    this.applyState();
  }

  resetAll() {
    const s = this.state;
    s.len = 0;
    s.jz = WORK.z;
    s.twist = { orange: 1, green: 1, blue: 1, brown: 1 };
    s.spread = 0;
    s.order = [...NATURAL];
    s.flipped = false;
    this.activeEnd = null;
    this.parked = { pos: V(-0.36, WORK.y, 0.2), dir: V(-1, 0, 0) };
    for (const k of KEYS) this.wires[k].lift = 0;
    this.plug.visible = false;
    this.plug.userData.contacts.position.y = 0;
    this.resetFeed();
  }
}

/* ------------------------------------------------------------------ */
/* The station                                                         */
/* ------------------------------------------------------------------ */

export class CrimpStation {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.tweens = center.tweens;
    this.sfx = center.sfx;
    this.call = center.call;
    this.stats = this.loadStats();
    this.job = { type: 'straight', mode: 'practice' };
    this.session = null;
    this.meter = null;
    this.hold = null;
    this.busy = false;
    this.demoToken = 0;
    this.selected = null;
    this.drag = null;
    this.time = 0;
    this.active = false;

    this.build3D();
    this.panel = new LabPanel({
      key: 'crimp',
      icon: '🔌',
      kicker: 'Training station · Equipment Room',
      title: 'RJ45 Crimping Station',
      onAction: (act, el) => this.onAction(act, el)
    });
    this.bindEvents();
    this.render();
  }

  /* ---------------- persistence ---------------- */

  loadStats() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || '{}');
      return { made: s.made || 0, best: s.best || 0, bestGrade: s.bestGrade || '', crossover: s.crossover || 0, split: s.split || 0 };
    } catch {
      return { made: 0, best: 0, bestGrade: '', crossover: 0, split: 0 };
    }
  }

  saveStats() {
    localStorage.setItem(STORE, JSON.stringify(this.stats));
  }

  /* ---------------- 3D build ---------------- */

  build3D() {
    const M = mats();
    const g = new THREE.Group();
    g.name = 'crimp-station';
    g.position.set(POS.x, 0, POS.z);
    g.rotation.y = -Math.PI / 2; // front (+z local) faces -x, toward the room
    this.ctx.world.root.add(g);
    this.group = g;

    // bench frame
    box(g, 2.0, 0.05, 0.8, M.benchTop, 0, TOP - 0.025, 0);
    box(g, 2.02, 0.012, 0.82, M.metalDark, 0, TOP - 0.056, 0);
    for (const sx of [-0.96, 0.96]) for (const sz of [-0.36, 0.36]) box(g, 0.045, TOP - 0.05, 0.045, M.metal, sx, (TOP - 0.05) / 2, sz);
    box(g, 1.92, 0.025, 0.7, M.metalDark, 0, 0.24, 0);
    box(g, 1.92, 0.04, 0.03, M.metalDark, 0, 0.11, 0.35);
    // front apron sign
    plane(g, 1.4, 0.07, labelMat('RJ45 CRIMPING STATION  ·  CAT6  ·  T568B / T568A', { width: 1024, height: 52, bg: '#0b1730', fg: '#35e0ff', size: 30 }), 0, TOP - 0.08, 0.411);
    // ESD-grey work mat + green cutting mat with grid
    plane(g, 1.9, 0.7, M.esdGrey, 0, TOP + 0.001, 0).rotation.x = -Math.PI / 2;
    const cm = makeCanvas(512, 256);
    const cg = cm.getContext('2d');
    cg.fillStyle = '#1f6b4a';
    cg.fillRect(0, 0, 512, 256);
    cg.strokeStyle = 'rgba(255,255,255,0.22)';
    cg.lineWidth = 1;
    for (let x = 0; x <= 512; x += 16) {
      cg.beginPath();
      cg.moveTo(x, 0);
      cg.lineTo(x, 256);
      cg.stroke();
    }
    for (let y = 0; y <= 256; y += 16) {
      cg.beginPath();
      cg.moveTo(0, y);
      cg.lineTo(512, y);
      cg.stroke();
    }
    cg.fillStyle = 'rgba(255,255,255,0.6)';
    cg.font = '600 12px Segoe UI, Arial';
    for (let x = 0; x <= 512; x += 64) cg.fillText(String(x / 64), x + 2, 12);
    cg.fillStyle = 'rgba(255,210,31,0.85)';
    cg.font = '800 16px Segoe UI, Arial';
    cg.fillText('STRIP ≈ 2.5 cm  ·  TRIM ≈ 13 mm', 290, 244);
    const cutMat = plane(g, 0.62, 0.31, new THREE.MeshStandardMaterial({ map: canvasTex(cm), roughness: 0.85 }), -0.02, TOP + 0.0025, 0.12);
    cutMat.rotation.x = -Math.PI / 2;

    // cable spool on a stand (right)
    const spool = keep(new THREE.Group());
    spool.position.set(0.74, TOP, -0.14);
    g.add(spool);
    for (const sx of [-0.15, 0.15]) {
      const leg = box(spool, 0.025, 0.2, 0.025, M.metalDark, sx, 0.1, 0);
      leg.rotation.x = 0.0;
      box(spool, 0.03, 0.02, 0.22, M.metalDark, sx, 0.01, 0);
    }
    const axle = cyl(spool, 0.008, 0.008, 0.34, M.steel, 0, 0.19, 0, 10);
    axle.rotation.z = Math.PI / 2;
    const reel = keep(new THREE.Group());
    reel.position.set(0, 0.19, 0);
    spool.add(reel);
    this.reel = reel;
    const flangeMat = std(0x1b2a44, 0.6);
    for (const fx of [-0.11, 0.11]) {
      const fl = cyl(reel, 0.16, 0.16, 0.012, flangeMat, fx, 0, 0, 28);
      fl.rotation.z = Math.PI / 2;
    }
    const drum = cyl(reel, 0.07, 0.07, 0.21, M.cardboard || std(0xb88b57, 0.9), 0, 0, 0, 20);
    drum.rotation.z = Math.PI / 2;
    const coilMat = std(0x2f6bff, 0.45);
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 7; i++) {
        const ring = torus(reel, 0.082 + r * 0.017, 0.0085, coilMat, -0.09 + i * 0.03, 0, 0, 6, 28);
        ring.rotation.y = Math.PI / 2;
      }
    }
    plane(reel, 0.2, 0.06, labelMat('CAT6 · 305 m', { width: 256, height: 72, bg: '#0b1730', fg: '#7dd3fc', size: 34 }), 0.118, 0.06, 0, Math.PI / 2);
    plane(g, 0.24, 0.05, labelMat('CAT6 23AWG · UTP', { width: 256, height: 52, bg: '#1d2129', fg: '#e9efff', size: 24 }), 0.74, TOP + 0.012, 0.05).rotation.x = -Math.PI / 2;

    // magnifier lamp over the work area
    const lamp = new THREE.Group();
    lamp.position.set(0.24, TOP, -0.3);
    g.add(lamp);
    cyl(lamp, 0.06, 0.07, 0.02, M.plasticDark, 0, 0.01, 0, 20);
    const arm1 = cyl(lamp, 0.008, 0.008, 0.3, M.steel, 0, 0.16, 0.02, 8);
    arm1.rotation.x = 0.15;
    const arm2 = cyl(lamp, 0.008, 0.008, 0.32, M.steel, -0.1, 0.3, 0.15, 8);
    arm2.rotation.set(1.05, 0, 0.62);
    const head = keep(new THREE.Group());
    head.position.set(-0.2, 0.3, 0.34);
    head.rotation.x = -1.2;
    lamp.add(head);
    torus(head, 0.065, 0.012, M.plasticDark, 0, 0, 0, 8, 28);
    torus(head, 0.054, 0.004, new THREE.MeshBasicMaterial({ color: 0xeaf6ff, toneMapped: false }), 0, 0, -0.007, 6, 28);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.054, 28), new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.16, roughness: 0.02, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    lens.raycast = () => {};
    head.add(lens);
    this.lampHead = head;

    // tools: crimper, stripper, flush cutter, connector jar
    this.crimper = this.buildCrimper(g);
    this.stripper = keep(new THREE.Group());
    this.stripper.position.set(-0.3, TOP + 0.012, 0.27);
    this.stripper.rotation.y = 0.5;
    g.add(this.stripper);
    roundedBox(this.stripper, 0.07, 0.02, 0.035, 0.008, M.yellow, 0, 0, 0).rotation.x = Math.PI / 2;
    cyl(this.stripper, 0.012, 0.012, 0.022, M.plasticDark, 0.03, 0, 0, 12).rotation.x = Math.PI / 2;
    hitProxy(this.stripper, 0.11, 0.05, 0.07);
    this.cutter = keep(new THREE.Group());
    this.cutter.position.set(0.32, TOP + 0.008, 0.3);
    this.cutter.rotation.y = -0.6;
    g.add(this.cutter);
    for (const sz of [-0.008, 0.008]) {
      const h = box(this.cutter, 0.11, 0.012, 0.014, M.red, -0.05, 0, sz * 1.8);
      h.rotation.y = sz > 0 ? 0.12 : -0.12;
    }
    box(this.cutter, 0.035, 0.01, 0.022, M.steel, 0.025, 0, 0);
    hitProxy(this.cutter, 0.16, 0.05, 0.07);
    const jar = keep(new THREE.Group());
    jar.position.set(-0.6, TOP, -0.22);
    g.add(jar);
    cyl(jar, 0.045, 0.045, 0.1, M.clear, 0, 0.05, 0, 18).renderOrder = 3;
    cyl(jar, 0.047, 0.047, 0.018, M.blue, 0, 0.105, 0, 18);
    const connMat = std(0xdfe9f2, 0.25, 0.05);
    for (let i = 0; i < 9; i++) {
      const p = box(jar, 0.012, 0.008, 0.022, connMat, Math.cos(i * 2.4) * 0.022, 0.012 + (i % 3) * 0.01, Math.sin(i * 2.4) * 0.022);
      p.rotation.y = i;
    }
    plane(jar, 0.07, 0.03, labelMat('RJ45 ×100', { width: 192, height: 72, bg: '#ffffff', fg: '#0b1730', size: 30 }), 0, 0.05, 0.0465);
    this.jar = jar;

    // two-piece cable tester (left)
    this.tester = this.buildTester(g);

    // back shelf with parts bins
    box(g, 0.9, 0.012, 0.16, M.steel, -0.05, TOP + 0.16, -0.32);
    for (const sx of [-0.48, 0.38]) box(g, 0.012, 0.16, 0.16, M.steel, sx, TOP + 0.08, -0.32);
    [['RJ45', '#35e0ff'], ['BOOTS', '#ffb020'], ['KEYSTONE', '#c9a7ff'], ['LABELS', '#2ee87a']].forEach(([t, c], i) => {
      const x = -0.38 + i * 0.2;
      box(g, 0.16, 0.06, 0.13, std(0x1d2a44, 0.7), x, TOP + 0.03, -0.32);
      plane(g, 0.12, 0.03, labelMat(t, { width: 192, height: 48, bg: '#0b1730', fg: c, size: 26 }), x, TOP + 0.035, -0.2545);
      box(g, 0.16, 0.05, 0.12, std(0x1d2a44, 0.7), x, TOP + 0.2, -0.32);
    });

    // handmade spares crate (left end) — coils appear as you make cables
    const crate = new THREE.Group();
    crate.position.set(-0.8, TOP, -0.2);
    g.add(crate);
    box(crate, 0.26, 0.012, 0.22, M.wood, 0, 0.006, 0);
    for (const sx of [-0.125, 0.125]) box(crate, 0.012, 0.11, 0.22, M.wood, sx, 0.055, 0);
    for (const sz of [-0.105, 0.105]) box(crate, 0.26, 0.11, 0.012, M.wood, 0, 0.055, sz);
    plane(crate, 0.22, 0.05, labelMat('HANDMADE SPARES', { width: 512, height: 110, bg: '#ff7a00', fg: '#1b1300', size: 54 }), 0, 0.07, 0.1125);
    this.coils = [];
    const coilGeo = new THREE.TorusGeometry(0.07, 0.008, 8, 32);
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(coilGeo, std([0x2f6bff, 0x19c2b5, 0xffd21f, 0xff7aa8, 0x2ee87a, 0xff7a00][i], 0.45));
      c.rotation.x = Math.PI / 2;
      c.position.set((i % 2 ? 0.02 : -0.02), 0.02 + i * 0.017, (i % 3 - 1) * 0.015);
      c.visible = false;
      keep(c);
      crate.add(c);
      this.coils.push(c);
    }
    this.syncCoils();

    // the cable end rig
    this.rig = new CableRig(g, this.tweens);

    // collider + explore click target
    const hit = hitProxy(g, 2.06, 1.3, 0.86, 0, 0.65, 0);
    register(this.ctx, hit, 'crimp:bench', 'RJ45 Crimping Station', {
      range: 3.6,
      describe: () => ({ title: 'RJ45 Crimping Station 🔌', sub: this.session ? 'Cable in progress · Click to continue' : 'Make your own Cat6 patch cables · Click to start' })
    });
    // workbench-mode clickables
    const wb = { station: 'crimp', mode: 'workbench' };
    register(this.ctx, [spool, hitProxy(spool, 0.36, 0.36, 0.3, 0, 0.19, 0)], 'crimp:spool', 'Cat6 spool', { ...wb, describe: () => this.describe3D('spool') });
    register(this.ctx, this.stripper, 'crimp:stripper', 'Wire stripper', { ...wb, describe: () => this.describe3D('stripper') });
    register(this.ctx, this.cutter, 'crimp:cutter', 'Flush cutter', { ...wb, describe: () => this.describe3D('cutter') });
    register(this.ctx, [this.crimper.group, hitProxy(this.crimper.group, 0.24, 0.06, 0.09, -0.05, 0, 0)], 'crimp:crimper', 'RJ45 crimping tool', { ...wb, describe: () => this.describe3D('crimper') });
    register(this.ctx, [jar, hitProxy(jar, 0.1, 0.14, 0.1, 0, 0.06, 0)], 'crimp:jar', 'RJ45 connectors', { ...wb, describe: () => this.describe3D('jar') });
    register(this.ctx, [this.tester.group, hitProxy(this.tester.group, 0.12, 0.06, 0.34, 0, 0.02, -0.1)], 'crimp:tester', 'Cable tester', { ...wb, describe: () => this.describe3D('tester') });
    register(this.ctx, [crate, hitProxy(crate, 0.28, 0.14, 0.24, 0, 0.07, 0)], 'crimp:crate', 'Handmade spares', { ...wb, describe: () => ({ title: 'Handmade spare cables', sub: `${this.stats.made} cable${this.stats.made === 1 ? '' : 's'} made so far` }) });

    // collapse every rigid sub-assembly into one mesh per material (moving parts stay separate groups)
    for (const sub of [reel, spool, this.stripper, this.cutter, jar, crate, head]) mergeStatic(sub);

    g.updateMatrixWorld(true);
    addCollider(this.ctx, { minX: POS.x - 0.42, maxX: POS.x + 0.42, minZ: POS.z - 1.02, maxZ: POS.z + 1.02 });

    this.station = addStation(this.ctx, 'crimp', {
      title: 'Equipment Room — RJ45 Crimping Station',
      zone: 'equipment',
      group: g,
      // bench/tester were framed to sit right of the coaching panel; BenchCam now shifts the projection
      // past the panel, so addStation turns them to look straight at the subject (panelFramed)
      panelFramed: true,
      viewDefs: {
        bench: { label: 'Bench View', pos: V(-0.33, 1.58, 1.14), target: V(-0.35, 0.96, -0.04) },
        // close and steep over the cable end, so the wires and colour order fill the free area
        work: { label: 'Close-Up', pos: V(WORK.x, TOP + 0.17, 0.15), target: V(WORK.x, TOP + 0.006, 0.0), centered: true },
        tester: { label: 'Tester', pos: V(-0.6, 1.17, 0.36), target: V(-0.8, TOP + 0.02, -0.04) }
      },
      defaultView: 'bench'
    });

    mergeStatic(g);
    this.badge = badgeSprite('🔌 Make your own cable!');
    this.badge.position.set(0, 1.6, 0);
    this.badge.visible = !localStorage.getItem('alorika_sim_crimp_seen');
    g.add(this.badge);
  }

  buildCrimper(g) {
    const M = mats();
    const root = keep(new THREE.Group());
    root.position.set(-0.42, TOP + 0.016, 0.16);
    root.rotation.y = 0.35;
    g.add(root);
    const head = new THREE.Group();
    root.add(head);
    box(head, 0.06, 0.03, 0.05, M.metalDark, 0.03, 0, 0);
    box(head, 0.03, 0.022, 0.03, M.steel, 0.055, 0.004, 0);
    const upper = keep(new THREE.Group());
    const lower = keep(new THREE.Group());
    root.add(upper, lower);
    box(upper, 0.17, 0.016, 0.022, M.metalDark, -0.08, 0.006, 0);
    box(upper, 0.12, 0.02, 0.026, M.red, -0.12, 0.007, 0);
    box(lower, 0.17, 0.016, 0.022, M.metalDark, -0.08, -0.006, 0);
    box(lower, 0.12, 0.02, 0.026, M.red, -0.12, -0.007, 0);
    upper.rotation.z = -0.18;
    lower.rotation.z = 0.12;
    mergeStatic(upper);
    mergeStatic(lower);
    mergeStatic(root);
    return { group: root, upper, lower, home: root.position.clone(), homeRot: root.rotation.clone() };
  }

  buildTester(g) {
    const M = mats();
    const root = keep(new THREE.Group());
    root.position.set(-0.66, TOP, 0.06);
    g.add(root);
    const units = [];
    for (const [i, name] of [[0, 'MAIN'], [1, 'REMOTE']]) {
      const u = new THREE.Group();
      u.position.set(0, 0, -i * 0.2);
      root.add(u);
      roundedBox(u, 0.075, 0.13, 0.03, 0.01, i ? std(0xffb020, 0.5) : std(0x1450d8, 0.5), 0, 0.016, 0).rotation.x = -Math.PI / 2;
      plane(u, 0.05, 0.014, labelMat(name, { width: 128, height: 36, bg: '#0b1730', fg: '#ffffff', size: 22 }), 0, 0.0315, 0.045).rotation.x = -Math.PI / 2;
      box(u, 0.016, 0.014, 0.012, M.portBlack, 0.038, 0.016, -0.03);
      const strip = new LedStrip(u, V(0, 0.0316, -0.004), 0.062, 0.03);
      units.push({ group: u, strip, leds: strip.leds, pwr: strip.pwr });
    }
    mergeStatic(root);
    return { group: root, units };
  }

  syncCoils() {
    this.coils.forEach((c, i) => {
      c.visible = i < Math.min(6, this.stats.made);
    });
  }

  describe3D(what) {
    const step = this.session ? this.session.step : null;
    const map = {
      spool: { title: 'Cat6 spool (305 m)', sub: step === 'cut' ? 'Click to measure & cut 2 m' : 'Cat6 · 23 AWG · UTP' },
      stripper: { title: 'Rotary wire stripper', sub: step === 'strip' ? 'Click to strip at the marker' : 'Removes the outer jacket' },
      cutter: { title: 'Flush cutter', sub: step === 'trim' ? 'Click to trim at the marker' : step === 'cut' ? 'Click to cut 2 m off the spool' : 'Trims wires evenly' },
      crimper: { title: 'RJ45 crimping tool', sub: step === 'crimp' ? 'Use “Squeeze” in the panel (hold!)' : 'Pushes the gold pins into the wires' },
      jar: { title: 'RJ45 Cat6 connectors', sub: step === 'insert' ? 'Choose the orientation in the panel' : 'Clear 8P8C plugs' },
      tester: { title: 'Two-piece cable tester', sub: step === 'test' ? 'Click to run the test' : 'Checks pins 1–8 end to end' }
    };
    return map[what];
  }

  /* ---------------- events ---------------- */

  bindEvents() {
    const { bus } = this.ctx;
    bus.on('action', ({ action }) => {
      if (!action.startsWith('crimp:')) return;
      if (action === 'crimp:bench') {
        this.ctx.workbench.enter('crimp', 'bench');
        return;
      }
      this.on3D(action.slice(6));
    });
    bus.on('workbench:enter', ({ station }) => {
      if (station === 'crimp') this.open();
    });
    bus.on('workbench:exit', ({ station }) => {
      if (station === 'crimp') this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active || e.target instanceof HTMLInputElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.meter && !e.repeat) this.stopMeter();
        else if (this.holdKind() && !e.repeat) this.holdStart();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (this.active && e.code === 'Space' && this.hold && this.hold.active) this.holdEnd();
    });
    // hold buttons (pointer) — delegated
    const body = this.panel.body;
    body.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-hold]');
      if (b && !b.disabled) {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.holdStart();
      }
      this.arrangePointerDown(e);
    });
    body.addEventListener('pointerup', (e) => {
      if (this.hold && this.hold.active && e.target.closest('[data-hold]')) this.holdEnd();
    });
    body.addEventListener('pointercancel', () => {
      if (this.hold && this.hold.active) this.holdEnd();
    });
    // drags can leave the panel, so follow them on the window
    window.addEventListener('pointermove', (e) => this.arrangePointerMove(e));
    window.addEventListener('pointerup', (e) => this.arrangePointerUp(e));
  }

  open() {
    this.active = true;
    localStorage.setItem('alorika_sim_crimp_seen', '1');
    this.badge.visible = false;
    this.panel.show();
    this.call.attach(this.panel.callSlot);
    const first = !this.greeted;
    this.greeted = true;
    this.call.start(first ? 'Welcome to the crimping station! Today we make **cables**, not excuses. 😄' : null);
    if (first) setTimeout(() => this.ctx.bus.emit('voice:play', { id: 'cr_intro', priority: 2 }), 1150);
    this.render();
  }

  close() {
    this.active = false;
    this.demoToken++;
    if (this.session && (this.session.demo || this.session.step === 'result')) {
      this.session = null;
      this.rig.resetAll();
      this.resetTester();
    }
    this.meter = null;
    if (this.hold) this.hold.active = false;
    this.busy = false;
    this.panel.hide();
    this.call.end();
    this.render();
  }

  marco(text, clip = null) {
    if (!this.active) return 0;
    return this.call.say(text, { clip });
  }

  mistake(text, clip = null) {
    if (!this.session) return;
    this.session.mistakes++;
    try {
      this.ctx.hud.flashMistake();
    } catch {
      // HUD without flashMistake
    }
    this.sfx.error();
    this.marco(text, clip);
  }

  /* ---------------- session flow ---------------- */

  startSession(mode) {
    this.demoToken++;
    const crossover = this.job.type === 'crossover';
    this.session = {
      mode,
      demo: mode === 'demo',
      type: this.job.type,
      start: this.time,
      elapsed: 0,
      mistakes: 0,
      hints: 0,
      end: 0,
      endStd: ['B', crossover ? 'A' : 'B'],
      ends: [this.freshEnd(), this.freshEnd()],
      step: 'cut',
      paired: { orange: false, green: false, blue: false, brown: false },
      slots: Array(8).fill(null),
      pool: shuffle(KEYS),
      chart: mode === 'practice',
      notes: []
    };
    this.rig.resetAll();
    this.resetTester();
    this.render();
    if (mode === 'demo') this.runDemo();
    else this.marco(this.coach('cut'));
  }

  freshEnd() {
    return { order: null, strip: 0, trim: 0, flipped: false, push: 0, crimp: 0, cracked: false, done: false };
  }

  get end() {
    return this.session.ends[this.session.end];
  }

  coach(step) {
    const s = this.session;
    const stdName = s ? `T568${s.endStd[s.end]}` : 'T568B';
    return {
      cut: 'First, pull about **2 metres** of Cat6 off the spool and cut it clean.',
      strip: 'Strip about **2.5 cm (1 inch)** of jacket. Hit **Strip** when the blade marker is in the green zone.',
      untwist: 'Untwist all four pairs, then flatten the wires straight. Gently — no kinks!',
      arrange: `Now the important part: put the wires in **${stdName}** order. Pin 1 is on the **left**, clip facing **down**.`,
      trim: 'Trim the wires evenly to about **13 mm (½ inch)** so the jacket ends up inside the plug.',
      insert: 'Slide them into the plug — **clip down, contacts up** — and push until every wire touches the front.',
      crimp: 'Into the crimper and squeeze! Release in the green zone: firm, but not hulk-mode.',
      test: 'Moment of truth! Both ends into the tester, and watch the LEDs.'
    }[step];
  }

  /** Camera follows the work: bench for cutting, close-up for the fiddly steps, tester for the test. */
  followView(step) {
    const view = { cut: 'bench', nextEnd: 'bench', test: 'tester', result: 'tester' }[step] || 'work';
    const wb = this.ctx.workbench;
    if (!this.active || !wb.active || wb.station !== 'crimp') return;
    if (wb.view !== view) wb.setView(view);
    this.followWork(true);
  }

  /**
   * In the close-up the camera keeps the work in the middle of the free area: the jacket edge while
   * stripping, the wire fan while untwisting / arranging / trimming, the plug while inserting / crimping.
   * Runs every frame (smoothed by the Workbench lerp) until the player rotates the camera themselves.
   */
  followWork(force = false) {
    const wb = this.ctx.workbench;
    const cam = this.center.benchCam;
    const s = this.session;
    if (!cam || !s || !this.active || !wb.active || wb.station !== 'crimp' || wb.view !== 'work' || cam.moved) return;
    const st = this.rig.state;
    const len = st.len || 0;
    let z;
    let dist;
    if (s.step === 'strip') {
      z = st.jz - 0.015;
      dist = 0.2;
    } else if (s.step === 'insert' || s.step === 'crimp') {
      z = st.jz - len - 0.012;
      dist = 0.26;
    } else if (s.step === 'untwist' || s.step === 'arrange' || s.step === 'trim') {
      z = st.jz - len / 2;
      dist = clamp(0.15 + len * 1.4, 0.18, 0.26);
    } else return;
    const p = this.station.group.localToWorld(V(WORK.x, WORK.y, z));
    if (!force && p.distanceTo(cam.base.target) < 0.003 && Math.abs(cam.base.pos.distanceTo(cam.base.target) - dist) < 0.005) return;
    cam.focus(p, dist);
  }

  setStep(step) {
    this.session.step = step;
    this.followView(step);
    this.meter = null;
    this.selected = null;
    if (step === 'strip') this.meter = this.makeMeter('strip');
    if (step === 'trim') this.meter = this.makeMeter('trim');
    if (step === 'arrange') {
      this.session.slots = Array(8).fill(null);
      this.session.pool = shuffle(KEYS);
      this.rig.setSpread(1);
    }
    this.render();
    if (!this.session.demo) this.marco(this.coach(step), step === 'arrange' && this.session.end === 0 && this.session.mode === 'practice' ? 'cr_order' : step === 'strip' && this.session.end === 0 ? 'cr_strip' : step === 'crimp' && this.session.end === 0 ? 'cr_crimp' : null);
  }

  makeMeter(kind) {
    const challenge = this.session.mode === 'challenge';
    if (kind === 'strip') return { kind, pos: 0, dir: 1, max: 5, unit: 'cm', zone: challenge ? [2.2, 2.9] : [2.0, 3.0], speed: challenge ? 4.4 : 3.2 };
    return { kind, pos: 0, dir: 1, max: 25, unit: 'mm', zone: challenge ? [12, 14.5] : [11, 15], speed: challenge ? 24 : 17 };
  }

  /* ---- step actions ---- */

  async doCut() {
    if (this.busy || !this.session || this.session.step !== 'cut') return;
    this.busy = true;
    this.sfx.slide();
    await this.tweens.play(0.5, (k) => {
      this.reel.rotation.x = -k * 2.4;
    });
    this.sfx.snip();
    this.rig.showLoop();
    this.busy = false;
    this.setStep('strip');
  }

  stopMeter() {
    const m = this.meter;
    if (!m || this.busy) return;
    this.meter = null;
    if (m.kind === 'strip') this.doStrip(m.pos);
    else this.doTrim(m.pos);
  }

  async doStrip(cm) {
    const s = this.session;
    if (!s || s.step !== 'strip' || this.busy) return;
    const [lo, hi] = this.makeMeter('strip').zone;
    if (cm < 1.2) {
      this.sfx.error();
      this.marco(`Only **${cm.toFixed(1)} cm**: that's not enough to work with. Try again!`);
      this.meter = this.makeMeter('strip');
      this.render();
      return;
    }
    this.busy = true;
    this.end.strip = cm;
    this.sfx.strip();
    await this.rig.strip(cm);
    this.busy = false;
    if (cm > 4.2) {
      this.end.nicked = true;
      this.mistake(`Whoa, **${cm.toFixed(1)} cm**! Too deep and too long: you nicked the copper. We'll trim the extra later, but be gentle next time.`);
    } else if (cm < lo || cm > hi) {
      this.marco(`**${cm.toFixed(1)} cm**: workable, but aim for 2–3 cm next time.`);
    } else {
      this.sfx.pop();
      this.marco(`**${cm.toFixed(1)} cm**: perfect strip! 👌`);
    }
    this.setStepLater('untwist');
  }

  setStepLater(step, delay = 0.7) {
    const s = this.session;
    this.busy = true;
    this.tweens.wait(delay).then(() => {
      this.busy = false;
      if (this.session === s) this.setStep(step);
    });
  }

  async doUntwist(pair) {
    const s = this.session;
    if (!s || s.step !== 'untwist' || this.busy || s.paired[pair]) return;
    s.paired[pair] = true;
    this.sfx.tap();
    this.render();
    await this.rig.untwist(pair);
    if (Object.values(s.paired).every(Boolean) && s.step === 'untwist') {
      this.render();
    }
  }

  async doFlatten() {
    const s = this.session;
    if (!s || s.step !== 'untwist' || this.busy || !Object.values(s.paired).every(Boolean)) return;
    this.busy = true;
    this.sfx.slide();
    await this.rig.setSpread(0.35, 0.5);
    this.busy = false;
    this.setStep('arrange');
  }

  /** Current visible order: placed wires at their slots, unplaced ones fill the gaps. */
  displayOrder() {
    const s = this.session;
    const placed = new Set(s.slots.filter(Boolean));
    const rest = NATURAL.filter((k) => !placed.has(k));
    return s.slots.map((k) => k || rest.shift());
  }

  placeWire(key, slot) {
    const s = this.session;
    if (!s || s.step !== 'arrange') return;
    const from = s.slots.indexOf(key);
    const occupant = s.slots[slot];
    if (from >= 0) s.slots[from] = occupant || null; // swap if moving between slots
    else if (occupant) s.pool.push(occupant);
    s.slots[slot] = key;
    s.pool = s.pool.filter((k) => k !== key);
    this.selected = null;
    this.sfx.tap();
    this.rig.wires[key].lift = 0;
    this.rig.setOrder(this.displayOrder());
    this.rig.applyState();
    this.render();
  }

  unplaceWire(key) {
    const s = this.session;
    const i = s.slots.indexOf(key);
    if (i < 0) return;
    s.slots[i] = null;
    s.pool.push(key);
    this.rig.setOrder(this.displayOrder());
    this.rig.applyState();
    this.render();
  }

  async doneArranging() {
    const s = this.session;
    if (!s || s.step !== 'arrange' || s.slots.some((k) => !k) || this.busy) return;
    const want = STD[s.endStd[s.end]];
    const wrong = s.slots.map((k, i) => (k !== want[i] ? i : -1)).filter((i) => i >= 0);
    if (wrong.length && s.mode === 'practice') {
      s.wrongSlots = wrong;
      this.render();
      this.mistake(`Not quite: ${wrong.length === 1 ? `pin **${wrong[0] + 1}** is` : `pins **${wrong.map((i) => i + 1).join(', ')}** are`} wrong. ${s.endStd[s.end] === 'B' ? 'Orange-white, orange, green-white, blue, blue-white, green, brown-white, brown.' : 'For T568A: green-white, green, orange-white, blue, blue-white, orange, brown-white, brown.'}`, s.endStd[s.end] === 'B' ? 'cr_order' : null);
      return;
    }
    s.wrongSlots = null;
    this.end.order = [...s.slots];
    this.busy = true;
    this.sfx.slide();
    await this.rig.setSpread(0, 0.4);
    this.busy = false;
    this.setStep('trim');
  }

  async doTrim(mm) {
    const s = this.session;
    if (!s || s.step !== 'trim' || this.busy) return;
    const current = this.rig.state.len / TRIM_SCALE;
    if (mm >= current - 0.5) {
      this.marco('The wires are already that short. Trim a bit more!');
      this.meter = this.makeMeter('trim');
      this.render();
      return;
    }
    this.busy = true;
    this.end.trim = mm;
    this.sfx.snip();
    await this.rig.trim(mm);
    this.busy = false;
    const [lo, hi] = this.makeMeter('trim').zone;
    if (mm < 8) {
      this.mistake(`Ay, **${mm.toFixed(0)} mm** is too short: the wires won't reach the gold pins. Cut it off and redo this end.`);
      this.redoEnd();
      return;
    }
    if (mm > 18) this.marco(`**${mm.toFixed(0)} mm** is long: the jacket won't reach the strain relief, so the cable can pull loose.`);
    else if (mm < lo || mm > hi) this.marco(`**${mm.toFixed(0)} mm**: close enough. Aim for 11–15 mm.`);
    else {
      this.sfx.pop();
      this.marco(`**${mm.toFixed(0)} mm**: nice even trim! ✂️`);
    }
    this.setStepLater('insert');
  }

  chooseOrientation(flipped) {
    const s = this.session;
    if (!s || s.step !== 'insert' || this.busy) return;
    this.end.flipped = flipped;
    this.end.oriented = true;
    this.rig.showPlug(flipped);
    this.sfx.pickup();
    if (flipped && s.mode === 'practice') {
      this.mistake('Careful: with the clip **up**, pin 1 ends up on the **right** and your whole order flips. Clip **down**, contacts **up**!');
      this.end.flipped = false;
      this.rig.showPlug(false);
    }
    this.render();
  }

  holdKind() {
    const s = this.session;
    if (!s || this.busy) return null;
    if (s.step === 'insert' && this.end.oriented && !this.end.pushed) return 'push';
    if (s.step === 'crimp' && !this.end.done) return 'crimp';
    return null;
  }

  holdStart() {
    const kind = this.holdKind();
    if (!kind) return;
    this.hold = { kind, value: 0, active: true, ratchet: 0 };
    if (kind === 'crimp') this.moveCrimperToPlug(true);
  }

  holdEnd() {
    const h = this.hold;
    if (!h || !h.active) return;
    h.active = false;
    if (h.kind === 'push') this.finishPush(Math.min(1, h.value));
    else this.finishCrimp(h.value);
  }

  finishPush(v) {
    const s = this.session;
    this.end.push = v;
    if (v < 0.85) {
      if (s.mode === 'practice') {
        this.marco(`Only **${Math.round(v * 100)}%** in: look at the tip, some copper isn't touching the front yet. Push again!`);
        this.hold = null;
        this.render();
        return;
      }
    }
    this.end.pushed = true;
    this.hold = null;
    this.sfx.click();
    this.marco(v >= 0.85 ? 'All eight copper tips at the front. Beautiful.' : 'Hmm… are you sure that is all the way in?');
    this.setStepLater('crimp', 0.6);
  }

  async finishCrimp(v) {
    const s = this.session;
    this.end.crimp = v;
    this.rig.crimped(v);
    this.sfx.crimp();
    this.hold = null;
    await this.moveCrimperToPlug(false);
    if (v > 1.0) {
      this.end.cracked = true;
      this.mistake('**Crack!** Too much force: the plug body split. Snip it off and redo this end.');
      this.redoEnd();
      return;
    }
    if (v < 0.55) {
      this.mistake(`Only **${Math.round(v * 100)}%** pressure: the pins barely touched the wires. Squeeze it again!`);
      this.end.crimp = 0;
      this.render();
      return;
    }
    this.end.done = true;
    this.marco(v >= 0.78 ? 'Ka-chunk! Solid crimp. 💪' : 'A bit soft, but it held. Firmer next time!');
    this.busy = true;
    await this.tweens.wait(0.8);
    this.busy = false;
    if (this.session !== s) return;
    if (s.end === 0) {
      this.showNextEnd();
    } else {
      this.setStep('test');
    }
  }

  showNextEnd() {
    const s = this.session;
    s.step = 'nextEnd';
    this.followView('nextEnd');
    this.render();
    this.marco(s.type === 'crossover' ? 'One end down! For a **crossover**, the other end is **T568A**: green pair and orange pair swap places.' : 'One end down, one to go! Same order on the other end: **T568B**.');
  }

  async nextEnd(byMarco) {
    const s = this.session;
    if (!s || s.step !== 'nextEnd' || this.busy) return;
    this.busy = true;
    this.sfx.whoosh();
    await this.rig.swapEnds();
    s.end = 1;
    s.paired = { orange: false, green: false, blue: false, brown: false };
    s.slots = Array(8).fill(null);
    s.wrongSlots = null;
    this.busy = false;
    if (byMarco) {
      s.marcoHelped = true;
      await this.autoEnd(this.demoToken);
      if (this.session === s) this.setStep('test');
    } else {
      this.setStep('strip');
    }
  }

  /** Uncle Dags finishes the current end perfectly (used by the demo and "let Uncle Dags do it"). */
  async autoEnd(token) {
    const s = this.session;
    const e = this.end;
    const stdName = s.endStd[s.end];
    const live = () => token === this.demoToken && this.session === s;
    s.step = 'strip';
    this.followView('strip');
    this.render();
    this.sfx.strip();
    await this.rig.strip(2.5);
    e.strip = 2.5;
    if (!live()) return;
    for (const p of PAIRS) {
      await this.rig.untwist(p);
      if (!live()) return;
    }
    await this.rig.setSpread(1, 0.3);
    s.step = 'arrange';
    s.slots = Array(8).fill(null);
    this.render();
    for (let i = 0; i < 8; i++) {
      s.slots[i] = STD[stdName][i];
      this.rig.setOrder(this.displayOrder());
      this.rig.applyState();
      this.render();
      this.sfx.tap();
      await this.tweens.wait(0.18);
      if (!live()) return;
    }
    e.order = [...STD[stdName]];
    await this.rig.setSpread(0, 0.3);
    this.sfx.snip();
    await this.rig.trim(13);
    e.trim = 13;
    if (!live()) return;
    this.rig.showPlug(false);
    e.oriented = true;
    for (let k = 0; k <= 10; k++) {
      this.rig.setPush(k / 10);
      await this.tweens.wait(0.04);
    }
    e.push = 1;
    e.pushed = true;
    await this.moveCrimperToPlug(true);
    for (let k = 0; k < 6; k++) {
      this.crimpPose(k / 6);
      this.sfx.ratchet();
      await this.tweens.wait(0.07);
    }
    this.sfx.crimp();
    this.rig.crimped(0.9);
    e.crimp = 0.9;
    await this.moveCrimperToPlug(false);
    e.done = true;
  }

  redoEnd() {
    const s = this.session;
    // cut the bad end off: fresh jacket end, same end number
    s.ends[s.end] = this.freshEnd();
    s.paired = { orange: false, green: false, blue: false, brown: false };
    const st = this.rig.state;
    st.len = 0;
    st.jz = WORK.z;
    st.twist = { orange: 1, green: 1, blue: 1, brown: 1 };
    st.spread = 0;
    st.order = [...NATURAL];
    this.rig.plug.visible = false;
    this.rig.loop.setPoints(this.rig.loopPoints());
    this.rig.applyState();
    this.setStepLater('strip', 1.2);
  }

  /* ---- crimper animation ---- */

  async moveCrimperToPlug(toPlug) {
    const c = this.crimper;
    // rotated a quarter turn the head points to -z, so park the root just behind the plug
    const target = toPlug ? V(WORK.x, WORK.y + 0.004, this.rig.plug.position.z + 0.045) : c.home;
    const rotY = toPlug ? Math.PI / 2 : c.homeRot.y;
    const p0 = c.group.position.clone();
    const r0 = c.group.rotation.y;
    await this.tweens.play(0.35, (k) => {
      const e = ease.inOut(k);
      c.group.position.lerpVectors(p0, target, e);
      c.group.position.y += Math.sin(Math.PI * e) * 0.05;
      c.group.rotation.y = r0 + (rotY - r0) * e;
    });
    if (!toPlug) this.crimpPose(0);
  }

  crimpPose(v) {
    const c = this.crimper;
    c.upper.rotation.z = -0.18 * (1 - clamp(v, 0, 1));
    c.lower.rotation.z = 0.12 * (1 - clamp(v, 0, 1));
  }

  /* ---- test ---- */

  resetTester() {
    for (const u of this.tester.units) {
      u.pwr.set('off');
      u.leds.forEach((l) => l.set('off'));
    }
  }

  /** Wire key seen at pin p (1..8) of an end, or null if that pin is open. */
  pinWire(end, p) {
    if (!end.order) return null;
    const idx = end.flipped ? 8 - p : p - 1;
    const key = end.order[idx];
    // physical faults
    if (end.trim && end.trim < 9.5 && (p === 1 || p === 8)) return null;
    if (end.push < 0.85 && end.push < 0.6 + (p - 1) * 0.04) return null;
    if (end.crimp < 0.55) return null;
    return key;
  }

  evaluate() {
    const s = this.session;
    const [A, B] = s.ends;
    const map = {};
    const open = [];
    const flaky = [];
    for (let p = 1; p <= 8; p++) {
      const w = this.pinWire(A, p);
      let q = null;
      if (w) for (let r = 1; r <= 8; r++) if (this.pinWire(B, r) === w) q = r;
      map[p] = q;
      if (q === null) open.push(p);
      else if ((A.crimp < 0.7 || B.crimp < 0.7) && (p === 3 || p === 6)) flaky.push(p);
    }
    const expected = s.type === 'crossover' ? CROSS : { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 };
    const mapped = (p) => map[p] === expected[p];
    const allMapped = [1, 2, 3, 4, 5, 6, 7, 8].every(mapped);
    // split pair: continuity matches, but the pins of each Ethernet pair are not one twisted pair
    const pairOk = (end) => end.order && PIN_PAIRS.every(([a, b]) => WIRE[end.order[a - 1]].pair === WIRE[end.order[b - 1]].pair);
    const reversed = [1, 2, 3, 4, 5, 6, 7, 8].every((p) => map[p] === 9 - p);
    const straightInstead = s.type === 'crossover' && [1, 2, 3, 4, 5, 6, 7, 8].every((p) => map[p] === p);
    const crossInstead = s.type === 'straight' && [1, 2, 3, 4, 5, 6, 7, 8].every((p) => map[p] === CROSS[p]);
    let verdict;
    if (open.length) verdict = { pass: false, code: 'open', title: `OPEN on pin${open.length > 1 ? 's' : ''} ${open.join(', ')}`, text: 'Some wires never reached the gold pins (trim too short, not pushed in fully, or a weak crimp).' };
    else if (reversed) verdict = { pass: false, code: 'reversed', title: 'REVERSED (1↔8)', text: 'One end was crimped with the clip facing up: the whole order is mirrored.' };
    else if (straightInstead) verdict = { pass: false, code: 'wrongtype', title: 'Straight-through, not crossover', text: 'Both ends are the same standard. A crossover needs T568A on one end.' };
    else if (crossInstead) verdict = { pass: false, code: 'wrongtype', title: 'Crossover, not straight-through', text: 'One end is T568A. A normal patch cable uses T568B on both ends.' };
    else if (!allMapped) {
      const bad = [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => !mapped(p));
      verdict = { pass: false, code: 'miswire', title: `MISWIRED (pins ${bad.join(', ')})`, text: 'The colour order on the two ends does not match the standard.' };
    } else if (!pairOk(A) || !pairOk(B)) {
      verdict = { pass: false, code: 'split', title: 'SPLIT PAIR', text: 'Continuity looks fine, but pins 3 & 6 are not one twisted pair. The link will be slow and full of errors: a classic trap!' };
    } else if (flaky.length) {
      verdict = { pass: true, code: 'flaky', title: 'PASS (intermittent)', text: `Pins ${flaky.join(' & ')} flicker: the crimp was a bit soft. It works… for now.` };
    } else {
      verdict = { pass: true, code: 'pass', title: s.type === 'crossover' ? 'PASS · crossover ✓' : 'PASS · straight-through ✓', text: 'All eight wires map correctly and every pair is twisted together.' };
    }
    return { map, open, flaky, verdict };
  }

  async runTest() {
    const s = this.session;
    if (!s || s.step !== 'test' || this.busy) return;
    this.busy = true;
    const token = this.demoToken;
    const res = this.evaluate();
    s.result = res;
    this.render();
    // both plugs into the tester ports (the cable follows)
    const rig = this.rig;
    const plug = rig.plug;
    const p0 = plug.position.clone();
    const q0 = plug.quaternion.clone();
    const unitPos = (u) => this.group.worldToLocal(this.tester.units[u].group.getWorldPosition(V()));
    const remPos = unitPos(1);
    const mainPos = unitPos(0);
    const dest = V(remPos.x + 0.074, TOP + 0.016, remPos.z - 0.03);
    const q1 = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), V(-1, 0, 0));
    const pk0 = rig.parked.pos.clone();
    const pk1 = V(mainPos.x + 0.089, TOP + 0.016, mainPos.z - 0.03);
    await this.tweens.play(0.6, (k) => {
      const e = ease.inOut(k);
      plug.position.lerpVectors(p0, dest, e);
      plug.position.y += Math.sin(Math.PI * e) * 0.06;
      plug.quaternion.slerpQuaternions(q0, q1, e);
      rig.parked.pos.lerpVectors(pk0, pk1, e);
      rig.placeParked();
      rig.followPlug();
    });
    this.sfx.click();
    const [main, rem] = this.tester.units;
    main.pwr.set('green');
    rem.pwr.set('green');
    const ui = () => this.panel.body.querySelectorAll('.cr-tled');
    for (let p = 1; p <= 8; p++) {
      if (token !== this.demoToken || this.session !== s) return;
      main.leds.forEach((l, i) => l.set(i === p - 1 ? 'green' : 'off'));
      const q = res.map[p];
      rem.leds.forEach((l, i) => l.set(q !== null && i === q - 1 ? (q === (s.type === 'crossover' ? CROSS[p] : p) ? 'green' : 'red') : 'off', res.flaky.includes(p) ? 'blink' : 'solid', 9));
      const leds = ui();
      leds.forEach((el) => el.classList.remove('on', 'bad', 'flaky'));
      const tx = this.panel.body.querySelector(`.cr-tled[data-row="tx"][data-pin="${p}"]`);
      if (tx) tx.classList.add('on');
      if (q !== null) {
        const rx = this.panel.body.querySelector(`.cr-tled[data-row="rx"][data-pin="${q}"]`);
        const ok = q === (s.type === 'crossover' ? CROSS[p] : p);
        if (rx) rx.classList.add(ok ? 'on' : 'bad', ...(res.flaky.includes(p) ? ['flaky'] : []));
      }
      this.sfx.beepTone(q === null ? 330 : 880 + p * 40, 0.08, 0.06);
      await this.tweens.wait(0.38);
    }
    main.leds.forEach((l) => l.set('off'));
    rem.leds.forEach((l) => l.set('off'));
    this.busy = false;
    if (token !== this.demoToken || this.session !== s) return;
    this.finish();
  }

  finish() {
    const s = this.session;
    const res = s.result;
    s.elapsed = this.time - s.start;
    const quality = [];
    let penalty = 0;
    for (const e of s.ends) {
      if (e.strip && (e.strip < 2 || e.strip > 3)) penalty += 4;
      if (e.trim && (e.trim < 11 || e.trim > 15)) penalty += 5;
      if (e.crimp && e.crimp < 0.78) penalty += 6;
      if (e.trim > 18) quality.push('Jacket outside the strain relief');
    }
    if (s.marcoHelped) penalty += 15;
    const timePenalty = Math.max(0, (s.elapsed - (s.mode === 'challenge' ? 150 : 210)) / 6);
    let score = Math.round(100 - s.mistakes * 12 - s.hints * 8 - penalty - timePenalty);
    if (!res.verdict.pass) score = Math.min(score, 40);
    if (res.verdict.code === 'flaky') score = Math.min(score, 74);
    const grade = s.demo ? '–' : score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'F';
    s.score = Math.max(0, score);
    s.grade = grade;
    s.step = 'result';
    if (res.verdict.pass) {
      this.sfx.success();
      if (!s.demo) {
        this.stats.made++;
        if (s.type === 'crossover') this.stats.crossover++;
        if (!this.stats.best || s.elapsed < this.stats.best) this.stats.best = Math.round(s.elapsed);
        if (!this.stats.bestGrade || 'SABCF'.indexOf(grade) < 'SABCF'.indexOf(this.stats.bestGrade)) this.stats.bestGrade = grade;
        this.saveStats();
        this.syncCoils();
      }
      this.marco(s.demo ? 'And that is how it is done. Your turn now! 😎' : res.verdict.code === 'flaky' ? 'It passes… but those flickering LEDs say “re-crimp me”.' : 'All eight pins green! That cable is a work of art. 🎉', s.demo ? null : res.verdict.code === 'flaky' ? null : 'cr_pass');
      if (!s.demo && this.ctx.world.spawnConfetti && res.verdict.code === 'pass') {
        try {
          this.ctx.world.spawnConfetti(this.group.localToWorld(V(-0.6, TOP + 0.2, 0)));
        } catch {
          // confetti is optional
        }
      }
    } else {
      this.sfx.error();
      if (res.verdict.code === 'split') {
        this.stats.split++;
        this.saveStats();
      }
      this.marco(res.verdict.code === 'split' ? 'Split pair! The continuity test passed, but your network will cry. Fix the order.' : 'Hmm, the tester disagrees. Cut it off, we try again. That is how we learn!', res.verdict.code === 'split' ? 'cr_split' : 'cr_fail');
    }
    if (!s.demo) {
      this.ctx.bus.emit('training:cable', { pass: res.verdict.pass, code: res.verdict.code, grade, type: s.type, made: this.stats.made, seconds: Math.round(s.elapsed), mistakes: s.mistakes });
    }
    this.render();
  }

  /* ---------------- demo ---------------- */

  async runDemo() {
    const token = ++this.demoToken;
    const s = this.session;
    const live = () => token === this.demoToken && this.session === s && this.active;
    const say = async (text, clip = null) => {
      const d = this.call.say(text, { clip });
      await this.tweens.wait(Math.min(4.2, d + 0.4));
    };
    await this.tweens.wait(1.2);
    if (!live()) return;
    await say('Watch closely! First I cut 2 metres off the spool.');
    if (!live()) return;
    this.sfx.snip();
    this.rig.showLoop();
    s.step = 'strip';
    this.render();
    await say('Strip about one inch. Do not nick the copper: the copper has feelings.', 'cr_strip');
    if (!live()) return;
    await say('Untwist the pairs, fan them out, then the T568B order: orange-white, orange, green-white, blue, blue-white, green, brown-white, brown.', 'cr_order');
    if (!live()) return;
    await this.autoEnd(token);
    if (!live()) return;
    await say('Trim to half an inch, slide on the plug with the clip down, and squeeze: click, click, ka-chunk!', 'cr_crimp');
    if (!live()) return;
    await this.rig.swapEnds();
    s.end = 1;
    await say('Same thing on the other end…');
    if (!live()) return;
    await this.autoEnd(token);
    if (!live()) return;
    s.step = 'test';
    this.followView('test');
    this.render();
    await this.tweens.wait(0.5);
    if (live()) this.runTest();
  }

  /* ---------------- 3D clicks ---------------- */

  on3D(what) {
    const s = this.session;
    if (!this.active) return;
    if (!s || s.demo) {
      if (what === 'crate') this.sfx.tap();
      return;
    }
    if (what === 'spool' || (what === 'cutter' && s.step === 'cut')) this.doCut();
    else if (what === 'stripper' && s.step === 'strip') this.stopMeter();
    else if (what === 'cutter' && s.step === 'trim') this.stopMeter();
    else if (what === 'tester' && s.step === 'test') this.runTest();
    else if (what === 'jar' && s.step === 'insert' && !this.end.oriented) this.chooseOrientation(false);
    else this.sfx.tap();
  }

  /* ---------------- panel actions ---------------- */

  onAction(act, el) {
    const s = this.session;
    if (this.suppressClick && /^(chip|slot|pool)/.test(act)) return;
    if (act.startsWith('job:')) {
      this.job.type = act.slice(4);
      this.render();
    } else if (act.startsWith('start:')) {
      this.startSession(act.slice(6));
    } else if (act === 'resume') {
      this.render();
    } else if (act === 'quit') {
      this.demoToken++;
      this.session = null;
      this.meter = null;
      this.hold = null;
      this.busy = false;
      this.rig.resetAll();
      this.resetTester();
      this.render();
    } else if (act === 'cut') this.doCut();
    else if (act === 'meter') this.stopMeter();
    else if (act.startsWith('pair:')) this.doUntwist(act.slice(5));
    else if (act === 'flatten') this.doFlatten();
    else if (act.startsWith('chip:')) {
      const k = act.slice(5);
      this.selected = this.selected === k ? null : k;
      this.render();
    } else if (act.startsWith('slot:')) {
      const i = Number(act.slice(5));
      if (this.selected) this.placeWire(this.selected, i);
      else if (s.slots[i]) {
        this.selected = s.slots[i];
        this.render();
      }
    } else if (act === 'pool') {
      if (this.selected) {
        this.unplaceWire(this.selected);
        this.selected = null;
        this.render();
      }
    } else if (act === 'chart') {
      if (!s.chart && s.mode === 'challenge') {
        s.hints++;
        this.marco('Peeking at the poster costs you a little in Challenge mode. No shame. Even I check it! 😉');
      }
      s.chart = !s.chart;
      this.render();
    } else if (act === 'clear') {
      s.slots = Array(8).fill(null);
      s.pool = shuffle(KEYS);
      s.wrongSlots = null;
      this.selected = null;
      this.rig.setOrder(this.displayOrder());
      this.rig.applyState();
      this.render();
    } else if (act === 'arranged') this.doneArranging();
    else if (act === 'orient:down') this.chooseOrientation(false);
    else if (act === 'orient:up') this.chooseOrientation(true);
    else if (act === 'retry-push') {
      this.end.push = 0;
      this.rig.setPush(0);
      this.render();
    } else if (act === 'next:self') this.nextEnd(false);
    else if (act === 'next:marco') this.nextEnd(true);
    else if (act === 'test') this.runTest();
    else if (act === 'again') {
      const mode = s && !s.demo ? s.mode : 'practice';
      this.startSession(mode);
    } else if (act === 'lobby') {
      this.session = null;
      this.rig.resetAll();
      this.resetTester();
      this.render();
    } else if (act === 'exit') {
      this.ctx.workbench.exit();
    }
  }

  /* ---------------- arrange drag & drop ---------------- */

  arrangePointerDown(e) {
    const s = this.session;
    if (!s || s.step !== 'arrange' || s.demo) return;
    const src = e.target.closest('.cr-chip, .cr-slot.filled');
    if (!src) return;
    const key = src.dataset.key;
    if (!key) return;
    this.drag = { key, x: e.clientX, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
  }

  arrangePointerMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.moved = true;
      const ghost = document.createElement('div');
      ghost.className = 'cr-ghost';
      ghost.innerHTML = `<span class="cr-wire" data-striped="${WIRE[d.key].striped ? 1 : 0}" style="${wireStyle(d.key)}"></span>`;
      document.body.appendChild(ghost);
      d.ghost = ghost;
      this.rig.wires[d.key].lift = 0.006;
      this.rig.dirty = true;
    }
    if (d.ghost) d.ghost.style.transform = `translate(${e.clientX - 9}px, ${e.clientY - 30}px)`;
  }

  arrangePointerUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d || !d.moved) return; // a plain click is handled by data-act
    if (d.ghost) d.ghost.remove();
    this.rig.wires[d.key].lift = 0;
    this.rig.dirty = true;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const slot = under && under.closest('.cr-slot');
    if (slot) this.placeWire(d.key, Number(slot.dataset.slot));
    else if (under && under.closest('.cr-pool')) this.unplaceWire(d.key);
    this.suppressClick = true;
    setTimeout(() => {
      this.suppressClick = false;
    }, 0);
  }

  /* ---------------- rendering ---------------- */

  render() {
    const s = this.session;
    const st = this.stats;
    if (s && s.step !== 'result') {
      this.panel.setStats(`⏱ <b class="cr-time">${fmtTime(this.time - s.start)}</b><br>✖ <b class="${s.mistakes ? 'bad' : ''}">${s.mistakes}</b>${s.hints ? ` · 💡${s.hints}` : ''}`);
    } else {
      this.panel.setStats(`🧵 <b>${st.made}</b> made<br>${st.best ? `best <b>${fmtTime(st.best)}</b>` : 'no cables yet'}`);
    }
    if (!s) return this.panel.set(this.lobbyHtml());
    if (s.step === 'result') return this.panel.set(this.resultHtml());
    const idx = s.step === 'nextEnd' ? 6 : STEPS.indexOf(s.step);
    const steps = STEPS.map((k, i) => `<span class="${i < idx ? 'done' : i === idx ? 'now' : ''}" title="${STEP_LABEL[k]}"></span>`).join('');
    const endLabel = s.step === 'test' ? 'Both ends' : `End ${s.end + 1} of 2 · T568${s.endStd[s.end]}`;
    const head = `<div class="lp-steps">${steps}</div><div class="lp-steplabel"><span>${s.step === 'nextEnd' ? 'End 1 done ✓' : STEP_LABEL[s.step] || ''}</span><span>${endLabel}${s.demo ? ' · 👀 demo' : s.mode === 'challenge' ? ' · ⏱ challenge' : ''}</span></div>`;
    let body = '';
    if (s.demo) {
      const dynHtml = head + this.demoSlotsHtml();
      const dyn = this.panel.body.querySelector('.cr-demo-dyn');
      if (dyn) {
        dyn.innerHTML = dynHtml;
        return;
      }
      this.panel.set(`<div class="cr-demo-dyn">${dynHtml}</div>${this.demoHtml()}`);
      return;
    }
    body = this[`${s.step}Html`] ? this[`${s.step}Html`]() : '';
    const foot = `<div class="lp-row cr-foot"><button class="lp-btn ghost small" data-act="quit">✕ Abandon cable</button><button class="lp-btn ghost small" data-act="exit">Exit bench <kbd>Esc</kbd></button></div>`;
    this.panel.set(head + body + foot);
  }

  lobbyHtml() {
    const j = this.job;
    const card = (type, title, sub) => `<button type="button" class="lp-card pick ${j.type === type ? 'active' : ''}" data-act="job:${type}"><b>${title}</b><small>${sub}</small></button>`;
    return `
      <p class="lp-lead">Make a <b>Cat6 patch cable</b> from scratch: cut, strip, sort the eight wires, crimp both ends and prove it works on the tester.</p>
      <div class="lp-h">1 · Pick a job</div>
      ${card('straight', '🔁 Straight-through (T568B ↔ T568B)', 'The everyday patch cable: PC ↔ switch, switch ↔ wall jack.')}
      ${card('crossover', '🔀 Crossover (T568B ↔ T568A)', 'Old-school switch ↔ switch link. Advanced: the ends are different!')}
      <div class="lp-h" style="margin-top:14px">2 · How do you want to learn?</div>
      <div class="cr-modes">
        <button type="button" class="lp-btn accent" data-act="start:demo">👀 Watch Sir Uncle Dags</button>
        <button type="button" class="lp-btn" data-act="start:practice">🛠 Practice</button>
        <button type="button" class="lp-btn danger" data-act="start:challenge">⏱ Challenge</button>
      </div>
      <p class="lp-note"><b>Practice</b>: Uncle Dags checks each step and shows the colour chart. <b>Challenge</b>: no chart, tighter zones, and mistakes only show up on the tester. Just like real life.</p>
      <div class="lp-card cr-ref">
        <div class="lp-h">T568B cheat sheet</div>
        ${this.chartHtml('B')}
      </div>`;
  }

  chartHtml(std) {
    return `<div class="cr-chart">${STD[std].map((k, i) => `<div><span class="cr-wire mini" data-striped="${WIRE[k].striped ? 1 : 0}" style="${wireStyle(k)}"></span><b>${i + 1}</b><small>${WIRE[k].name}</small></div>`).join('')}</div>`;
  }

  demoSlotsHtml() {
    const s = this.session;
    return s.step === 'arrange' || s.slots.some(Boolean) ? `<div class="cr-slots demo">${s.slots.map((k, i) => (k ? `<div class="cr-slot filled"><span class="cr-pin">${i + 1}</span><span class="cr-wire" data-striped="${WIRE[k].striped ? 1 : 0}" style="${wireStyle(k)}"></span></div>` : `<div class="cr-slot"><span class="cr-pin">${i + 1}</span></div>`)).join('')}</div>` : '';
  }

  demoHtml() {
    return `<p class="lp-lead">👀 <b>Sir Uncle Dags is crimping a cable for you.</b> Watch the close-up on the bench and the colour order. Then try it yourself!</p>
      <div class="lp-row stretch"><button class="lp-btn ghost" data-act="start:practice">🛠 Skip: let me try</button></div>
      <div class="lp-row cr-foot"><button class="lp-btn ghost small" data-act="quit">✕ Stop the demo</button><button class="lp-btn ghost small" data-act="exit">Exit bench <kbd>Esc</kbd></button></div>`;
  }

  cutHtml() {
    return `<p class="lp-lead">${richText(this.coach('cut'))}</p>
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="cut">✂ Measure 2 m &amp; cut</button></div>
      <p class="lp-note">Tip: you can also click the <b>spool</b> on the bench.</p>`;
  }

  meterHtml(label, btn) {
    const m = this.meter || this.makeMeter(this.session.step);
    const z0 = (m.zone[0] / m.max) * 100;
    const z1 = (m.zone[1] / m.max) * 100;
    const ticks = Array.from({ length: m.max / (m.unit === 'cm' ? 1 : 5) + 1 }, (_, i) => `<span style="left:${(i * (m.unit === 'cm' ? 1 : 5) / m.max) * 100}%">${i * (m.unit === 'cm' ? 1 : 5)}</span>`).join('');
    return `<div class="cr-meter"><div class="cr-zone" style="left:${z0}%;width:${z1 - z0}%"></div><div class="cr-needle" style="left:${(m.pos / m.max) * 100}%"><b class="cr-needle-val">${m.pos.toFixed(m.unit === 'cm' ? 1 : 0)}</b></div><div class="cr-ticks">${ticks}</div></div>
      <div class="cr-meter-label">${label} <small>(${m.unit})</small></div>
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="meter">${btn} <kbd>Space</kbd></button></div>`;
  }

  stripHtml() {
    return `<p class="lp-lead">${richText(this.coach('strip'))}</p>${this.meterHtml('Strip length', '✂ Strip here')}`;
  }

  untwistHtml() {
    const s = this.session;
    const all = Object.values(s.paired).every(Boolean);
    const btns = PAIRS.map((p) => `<button type="button" class="cr-pair ${s.paired[p] ? 'done' : ''}" data-act="pair:${p}" style="--c:${PAIR_CSS[p]}" ${s.paired[p] ? 'disabled' : ''}><span class="cr-twist"></span>${p[0].toUpperCase() + p.slice(1)} pair${s.paired[p] ? ' ✓' : ''}</button>`).join('');
    return `<p class="lp-lead">${richText(this.coach('untwist'))}</p><div class="cr-pairs">${btns}</div>
      <div class="lp-row stretch"><button class="lp-btn ${all ? 'accent' : 'ghost'}" data-act="flatten" ${all ? '' : 'disabled'}>📏 Flatten &amp; fan out</button></div>`;
  }

  arrangeHtml() {
    const s = this.session;
    const stdName = s.endStd[s.end];
    const slots = s.slots.map((k, i) => {
      const wrong = s.wrongSlots && s.wrongSlots.includes(i);
      if (!k) return `<button type="button" class="cr-slot ${this.selected ? 'target' : ''}" data-act="slot:${i}" data-slot="${i}"><span class="cr-pin">${i + 1}</span><span class="cr-empty"></span></button>`;
      return `<button type="button" class="cr-slot filled ${wrong ? 'wrong' : ''} ${this.selected === k ? 'sel' : ''}" data-act="slot:${i}" data-slot="${i}" data-key="${k}" title="${WIRE[k].name}"><span class="cr-pin">${i + 1}</span><span class="cr-wire" data-striped="${WIRE[k].striped ? 1 : 0}" style="${wireStyle(k)}"></span></button>`;
    }).join('');
    const pool = s.pool.map((k) => `<button type="button" class="cr-chip ${this.selected === k ? 'sel' : ''}" data-act="chip:${k}" data-key="${k}" title="${WIRE[k].name}"><span class="cr-wire" data-striped="${WIRE[k].striped ? 1 : 0}" style="${wireStyle(k)}"></span><small>${SHORT[k]}</small></button>`).join('');
    const full = s.slots.every(Boolean);
    return `<p class="lp-lead">${richText(this.coach('arrange'))}</p>
      <div class="cr-plug"><div class="cr-plug-top">RJ45 plug · contacts up · clip down<span>pin 1 ←</span></div><div class="cr-slots">${slots}</div></div>
      <div class="cr-pool" data-act="pool">${pool || '<span class="cr-pool-empty">All 8 wires placed. Tap a wire to move it.</span>'}</div>
      ${s.chart ? `<div class="lp-card cr-ref"><div class="lp-h">T568${stdName} chart</div>${this.chartHtml(stdName)}</div>` : ''}
      <div class="lp-row">
        <button class="lp-btn ghost small" data-act="chart">${s.chart ? '🙈 Hide chart' : s.mode === 'challenge' ? '👀 Peek at poster (−8)' : '📋 Show chart'}</button>
        <button class="lp-btn ghost small" data-act="clear">↺ Reset</button>
        <button class="lp-btn ${full ? 'good' : 'ghost'}" data-act="arranged" ${full ? '' : 'disabled'} style="margin-left:auto">✓ Order is ready</button>
      </div>
      <p class="lp-note">Drag a wire onto a pin, or tap a wire, then tap a pin. Tap a placed wire to move it.</p>`;
  }

  trimHtml() {
    return `<p class="lp-lead">${richText(this.coach('trim'))}</p>${this.meterHtml('Wire length after trim', '✂ Trim here')}`;
  }

  insertHtml() {
    const e = this.end;
    const plugSvg = (up) => `<svg viewBox="0 0 120 64" class="cr-orient-svg"><rect x="16" y="14" width="88" height="36" rx="5" fill="rgba(220,235,255,.25)" stroke="#cfe8ff" stroke-width="2"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${24 + i * 9.5}" y="${up ? 44 : 14}" width="5" height="7" fill="#e6b84c"/>`).join('')}<path d="${up ? 'M40 14 L52 4 L80 4 L74 14' : 'M40 50 L52 60 L80 60 L74 50'}" fill="rgba(220,235,255,.35)" stroke="#cfe8ff" stroke-width="2"/><text x="20" y="${up ? 36 : 40}" font-size="11" fill="#ffd27a" font-weight="800">1</text></svg>`;
    if (!e.oriented) {
      return `<p class="lp-lead">${richText(this.coach('insert'))}</p>
        <div class="lp-h">Which way up?</div>
        <div class="cr-orient">
          <button type="button" class="lp-card pick" data-act="orient:down">${plugSvg(false)}<b>Contacts up, clip down</b><small>Pin 1 on the left</small></button>
          <button type="button" class="lp-card pick" data-act="orient:up">${plugSvg(true)}<b>Clip up</b><small>Looks fine, right…?</small></button>
        </div>`;
    }
    const v = this.hold && this.hold.kind === 'push' ? this.hold.value : e.push;
    const retry = e.push > 0 && e.push < 0.85 && !e.pushed;
    return `<p class="lp-lead">Now <b>push</b> the wires into the plug. Hold the button and let go when all the copper tips touch the front (90–100%).</p>
      <div class="cr-hold-bar"><div class="cr-hold-fill" style="width:${Math.min(100, v * 100)}%"></div><div class="cr-hold-zone" style="left:85%;width:15%"></div></div>
      <div class="lp-row stretch">${retry ? '<button class="lp-btn ghost" data-act="retry-push">↺ Pull back</button>' : ''}<button type="button" class="lp-btn accent" data-hold="push">👉 Hold to push <kbd>Space</kbd></button></div>`;
  }

  crimpHtml() {
    const v = this.hold && this.hold.kind === 'crimp' ? this.hold.value : this.end.crimp;
    return `<p class="lp-lead">${richText(this.coach('crimp'))}</p>
      <div class="cr-gauge"><div class="cr-gauge-fill" style="width:${Math.min(100, (v / 1.05) * 100)}%"></div><div class="cr-gauge-zone" style="left:${(0.78 / 1.05) * 100}%;width:${((0.97 - 0.78) / 1.05) * 100}%"></div><span class="cr-gauge-lbl">${Math.round(v * 100)}%</span></div>
      <div class="cr-meter-label">Crimp pressure <small>(green = perfect · past 100% the plug cracks!)</small></div>
      <div class="lp-row stretch"><button type="button" class="lp-btn accent" data-hold="crimp">🗜 Hold to squeeze <kbd>Space</kbd></button></div>`;
  }

  nextEndHtml() {
    const s = this.session;
    return `<p class="lp-lead">✅ <b>End 1 is crimped!</b> ${s.type === 'crossover' ? 'For a crossover cable the other end uses <b>T568A</b>.' : 'The other end uses the same <b>T568B</b> order.'}</p>
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="next:self">🛠 I'll do the other end</button></div>
      ${s.mode === 'practice' ? '<div class="lp-row stretch"><button class="lp-btn ghost" data-act="next:marco">🤝 Let Sir Uncle Dags crimp it (−15)</button></div>' : ''}`;
  }

  testHtml() {
    const s = this.session;
    const leds = (row) => Array.from({ length: 8 }, (_, i) => `<span class="cr-tled" data-row="${row}" data-pin="${i + 1}">${i + 1}</span>`).join('');
    const verdict = s.result && !this.busy ? `<div class="cr-verdict ${s.result.verdict.pass ? 'ok' : 'bad'}">${escapeHtml(s.result.verdict.title)}</div>` : '';
    return `<p class="lp-lead">${richText(this.coach('test'))}</p>
      <div class="cr-tester"><div class="cr-trow"><small>MAIN</small>${leds('tx')}</div><div class="cr-trow"><small>REMOTE</small>${leds('rx')}</div></div>${verdict}
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="test" ${this.busy ? 'disabled' : ''}>🔦 Run the cable test</button></div>`;
  }

  resultHtml() {
    const s = this.session;
    const v = s.result.verdict;
    const map = Object.entries(s.result.map).map(([p, q]) => `<span class="${q === null ? 'open' : q === (s.type === 'crossover' ? CROSS[p] : Number(p)) ? 'ok' : 'bad'}">${p}→${q === null ? '✕' : q}</span>`).join('');
    const tip = {
      open: 'Check the trim length (≈13 mm), push every wire all the way to the front, and squeeze the crimper firmly.',
      reversed: 'Hold the plug with the clip facing DOWN and the gold contacts UP. Pin 1 is then on the left.',
      wrongtype: 'Straight-through = T568B on both ends. Crossover = T568B on one end, T568A on the other.',
      miswire: 'Compare each end with the T568B poster on the wall before you trim.',
      split: 'Pins 3 and 6 must be the green pair (T568B). Swapping colours “consistently” still breaks the twist.',
      flaky: 'Re-crimp with more pressure: aim for the green zone.',
      pass: 'Hang it on the spares rack: Paolo will thank you next time his cable gets chewed.'
    }[v.code];
    return `<div class="lp-result"><div class="lp-grade" data-g="${s.grade === '–' ? 'B' : s.grade}">${s.grade === '–' ? '👀' : s.grade}</div><div><h3>${escapeHtml(v.title)}</h3><p>${escapeHtml(v.text)}</p></div></div>
      <div class="cr-map">${map}</div>
      <div class="lp-card"><div class="lp-kv"><span>Cable</span><b>${s.type === 'crossover' ? 'Crossover (B↔A)' : 'Straight-through (B↔B)'}</b><span>Time</span><b>${fmtTime(s.elapsed)}</b><span>Mistakes</span><b>${s.mistakes}</b>${s.hints ? `<span>Chart peeks</span><b>${s.hints}</b>` : ''}<span>Score</span><b>${s.demo ? 'demo' : s.score}</b></div></div>
      <p class="lp-note ${v.pass ? 'good' : 'warn'}">💡 ${escapeHtml(tip)}</p>
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="again">🔁 Make another</button><button class="lp-btn ghost" data-act="lobby">☰ Menu</button></div>
      <div class="lp-row stretch"><button class="lp-btn ghost small" data-act="exit">Exit bench <kbd>Esc</kbd></button></div>`;
  }

  /* ---------------- per frame ---------------- */

  update(dt) {
    this.time += dt;
    const zone = this.ctx.player ? this.ctx.player.zone : 'equipment';
    this.group.visible = !this.ctx.state.started || zone === 'equipment' || zone === 'hallway' || this.active;
    if (!this.group.visible) return;
    this.rig.update(dt);
    if (this.badge.visible) this.badge.position.y = 1.6 + (this.center.reduceMotion ? 0 : Math.sin(this.time * 2.2) * 0.03);
    for (const u of this.tester.units) u.strip.update(this.time);
    if (!this.active || !this.session) return;
    const s = this.session;
    this.followWork();

    // live timer in the header
    if (s.step !== 'result') {
      const t = this.panel.stats.querySelector('.cr-time');
      const shown = fmtTime(this.time - s.start);
      if (t && t.textContent !== shown) t.textContent = shown;
    }

    // sweeping meter (strip / trim)
    const m = this.meter;
    if (m) {
      m.pos += m.dir * m.speed * dt;
      if (m.pos >= m.max) {
        m.pos = m.max;
        m.dir = -1;
      } else if (m.pos <= 0) {
        m.pos = 0;
        m.dir = 1;
      }
      const needle = this.panel.body.querySelector('.cr-needle');
      if (needle) {
        needle.style.left = `${(m.pos / m.max) * 100}%`;
        const val = needle.querySelector('.cr-needle-val');
        if (val) val.textContent = m.pos.toFixed(m.unit === 'cm' ? 1 : 0);
        needle.classList.toggle('in', m.pos >= m.zone[0] && m.pos <= m.zone[1]);
      }
    }

    // hold-to-push / hold-to-squeeze
    const h = this.hold;
    if (h && h.active) {
      if (h.kind === 'push') {
        h.value = Math.min(1.0, h.value + dt / 1.6);
        this.rig.setPush(h.value);
        const f = this.panel.body.querySelector('.cr-hold-fill');
        if (f) f.style.width = `${h.value * 100}%`;
      } else {
        h.value = Math.min(1.12, h.value + dt / 1.5);
        this.crimpPose(h.value);
        h.ratchet += dt;
        if (h.ratchet > 0.11) {
          h.ratchet = 0;
          this.sfx.ratchet();
        }
        const f = this.panel.body.querySelector('.cr-gauge-fill');
        const l = this.panel.body.querySelector('.cr-gauge-lbl');
        if (f) f.style.width = `${Math.min(100, (h.value / 1.05) * 100)}%`;
        if (l) l.textContent = `${Math.round(h.value * 100)}%`;
        if (h.value >= 1.12) this.holdEnd(); // you squeezed way too long
      }
    }
  }
}
