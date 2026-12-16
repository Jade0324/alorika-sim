/**
 * stationKit.js — shared toolkit for the Training Center stations
 * (Alorika TV, RJ45 Crimping Station, PC Parts Lab, Sir Uncle Dags video call).
 *
 * Self-contained on purpose: the stations never reach into rooms.js / textures.js internals.
 * World integration goes through the public `ctx.world` extension API when it exists
 * (register / addStation / addCollider) and otherwise falls back to the same data
 * structures the core game already uses (entries on userData, world.colliders, world.stations).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const Z_AXIS = new THREE.Vector3(0, 0, 1);
const geoCache = new Map();

export function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** **bold** and `code` only — enough for coaching text. */
export function richText(s) {
  return escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
}

export function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Easing + tweens                                                     */
/* ------------------------------------------------------------------ */

export const ease = {
  linear: (k) => k,
  inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  out: (k) => 1 - Math.pow(1 - k, 3),
  in: (k) => k * k * k,
  back: (k) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
  }
};

export class Tweens {
  constructor() {
    this.list = [];
  }

  add(duration, onUpdate, onDone = null) {
    const tw = { t: 0, duration: Math.max(1e-4, duration), onUpdate, onDone, dead: false };
    this.list.push(tw);
    return tw;
  }

  /** Promise version — resolves when the tween ends (or is cancelled). */
  play(duration, onUpdate) {
    return new Promise((resolve) => this.add(duration, onUpdate, resolve));
  }

  wait(seconds) {
    return this.play(seconds, () => {});
  }

  cancel(tw) {
    if (tw) tw.dead = true;
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const tw = this.list[i];
      if (tw.dead) {
        this.list.splice(i, 1);
        if (tw.onDone) tw.onDone();
        continue;
      }
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.duration);
      tw.onUpdate(k);
      if (k >= 1) {
        this.list.splice(i, 1);
        if (tw.onDone) tw.onDone();
      }
    }
  }
}

/** Animate an object to a local transform along an optional arc. Resolves when done. */
export function moveTo(tweens, obj, { pos = null, quat = null, scale = null, duration = 0.5, lift = 0, easing = ease.inOut }) {
  const p0 = obj.position.clone();
  const q0 = obj.quaternion.clone();
  const s0 = obj.scale.clone();
  return tweens.play(duration, (k) => {
    const e = easing(k);
    if (pos) {
      obj.position.lerpVectors(p0, pos, e);
      if (lift) obj.position.y += Math.sin(Math.PI * e) * lift;
    }
    if (quat) obj.quaternion.slerpQuaternions(q0, quat, e);
    if (scale) obj.scale.lerpVectors(s0, scale, e);
  });
}

/* ------------------------------------------------------------------ */
/* Geometry builders                                                   */
/* ------------------------------------------------------------------ */

export function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function cyl(parent, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const g = cachedGeo(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function sphere(parent, r, mat, x = 0, y = 0, z = 0, ws = 12, hs = 8) {
  const g = cachedGeo(`sph:${r}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function plane(parent, w, h, mat, x = 0, y = 0, z = 0, rotY = 0) {
  const m = new THREE.Mesh(cachedGeo(`pl:${w}:${h}`, () => new THREE.PlaneGeometry(w, h)), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  parent.add(m);
  return m;
}

export function torus(parent, r, tube, mat, x = 0, y = 0, z = 0, rs = 8, ts = 24, arc = Math.PI * 2) {
  const g = cachedGeo(`tor:${r}:${tube}:${rs}:${ts}:${arc}`, () => new THREE.TorusGeometry(r, tube, rs, ts, arc));
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** Rounded rectangle prism (extruded), centred, depth along z. */
export function roundedBox(parent, w, h, d, r, mat, x = 0, y = 0, z = 0) {
  const g = cachedGeo(`rbox:${w}:${h}:${d}:${r}`, () => {
    const s = new THREE.Shape();
    const hw = w / 2;
    const hh = h / 2;
    s.moveTo(-hw + r, -hh);
    s.lineTo(hw - r, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + r);
    s.lineTo(hw, hh - r);
    s.quadraticCurveTo(hw, hh, hw - r, hh);
    s.lineTo(-hw + r, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - r);
    s.lineTo(-hw, -hh + r);
    s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 4 });
    geo.translate(0, 0, -d / 2);
    return geo;
  });
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/**
 * Standard material, cached by its parameters: identical calls share one material, so
 * mergeStatic() can fold them into a single draw call. Materials with textures are never shared.
 * (Never mutate a material returned by std(): clone it first.)
 */
const matCache = new Map();
export const std = (color, roughness = 0.6, metalness = 0, extra = {}) => {
  const simple = Object.values(extra).every((v) => v === null || ['number', 'string', 'boolean'].includes(typeof v));
  if (!simple) return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const key = `${color}|${roughness}|${metalness}|${JSON.stringify(extra)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    matCache.set(key, m);
  }
  return m;
};

export const glowMat = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

let MATS = null;
/** Shared materials for every station (one instance each → fewer shader programs + merge buckets). */
export function mats() {
  if (MATS) return MATS;
  MATS = {
    plasticDark: std(0x1b1f26, 0.45, 0.1),
    plasticMid: std(0x2c323c, 0.5, 0.1),
    plasticLight: std(0xd7dce3, 0.5),
    caseBlack: std(0x121519, 0.38, 0.35),
    metal: std(0xaab3bd, 0.35, 0.75),
    metalDark: std(0x3b424c, 0.45, 0.6),
    steel: std(0x8d969f, 0.4, 0.7),
    alu: std(0xc9d0d8, 0.28, 0.85),
    black: std(0x0b0d10, 0.6),
    rubber: std(0x16181c, 0.8),
    pcb: std(0x173a2a, 0.55, 0.1),
    pcbBlack: std(0x14181e, 0.5, 0.15),
    gold: std(0xe6b84c, 0.3, 0.85),
    copper: std(0xc77b3b, 0.35, 0.7),
    white: std(0xf2f4f7, 0.55),
    orange: std(0xff7a00, 0.45),
    blue: std(0x1450d8, 0.45),
    teal: std(0x19c2b5, 0.45),
    red: std(0xd62828, 0.5),
    yellow: std(0xf2c230, 0.55),
    wood: std(0x8b6a4a, 0.6),
    benchTop: std(0xb9c1cb, 0.62, 0.05),
    esd: std(0x2d6e58, 0.92),
    esdGrey: std(0x4a5563, 0.9),
    fabric: std(0x23272e, 0.95),
    cableBlack: std(0x15171b, 0.55),
    cableBlue: std(0x2f6bff, 0.45),
    sataRed: std(0xd2242f, 0.45),
    portBlack: std(0x050607, 0.8),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false }),
    clear: new THREE.MeshStandardMaterial({ color: 0xe8f2ff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.42, depthWrite: false }),
    proxy: new THREE.MeshBasicMaterial({ visible: false })
  };
  return MATS;
}

/* ------------------------------------------------------------------ */
/* Canvas textures                                                     */
/* ------------------------------------------------------------------ */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTex(canvas, { srgb = true, repeat = null, anisotropy = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const MONO = 'Consolas, "Courier New", monospace';

export function labelTex(text, { width = 256, height = 64, bg = '#111827', fg = '#ffffff', size = 30, weight = 700, radius = 0, font = FONT, align = 'center', sub = null, subColor = '#9fb0d0' } = {}) {
  const c = makeCanvas(width, height);
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    if (radius) {
      roundRect(g, 0, 0, width, height, radius);
      g.fill();
    } else {
      g.fillRect(0, 0, width, height);
    }
  }
  g.fillStyle = fg;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.font = `${weight} ${size}px ${font}`;
  const x = align === 'center' ? width / 2 : align === 'left' ? height * 0.3 : width - height * 0.3;
  if (sub) {
    g.fillText(text, x, height * 0.38);
    g.font = `600 ${Math.round(size * 0.55)}px ${font}`;
    g.fillStyle = subColor;
    g.fillText(sub, x, height * 0.74);
  } else {
    g.fillText(text, x, height / 2 + 1);
  }
  return canvasTex(c);
}

export const labelMat = (text, opts) => new THREE.MeshBasicMaterial({ map: labelTex(text, opts), toneMapped: false, transparent: !!opts?.radius });

let GLOW = null;
export function glowTexture() {
  if (GLOW) return GLOW;
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  GLOW = canvasTex(c, { anisotropy: 1 });
  return GLOW;
}

/** Wire insulation: solid colour, or white with coloured stripe bands (T568 "x-white" wires). */
const stripeCache = new Map();
export function wireTexture(hex, striped) {
  const key = `${hex}:${striped}`;
  if (stripeCache.has(key)) return stripeCache.get(key);
  const c = makeCanvas(64, 16);
  const g = c.getContext('2d');
  const col = `#${hex.toString(16).padStart(6, '0')}`;
  g.fillStyle = striped ? '#f4f4ef' : col;
  g.fillRect(0, 0, 64, 16);
  if (striped) {
    g.fillStyle = col;
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 7, 16);
  }
  const t = canvasTex(c, { anisotropy: 2 });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  stripeCache.set(key, t);
  return t;
}

/** Floating "try me" badge (sprite) shown above a station until it has been used once. */
export function badgeSprite(text, { bg = '#ff7a00', fg = '#1b1300', width = 0.62 } = {}) {
  const c = makeCanvas(512, 112);
  const g = c.getContext('2d');
  // Shrink the font until the text fits inside the 500 px pill (long labels used to clip at the edges).
  let size = 46;
  g.font = `800 ${size}px ${FONT}`;
  while (size > 28 && g.measureText(text).width > 500 - 56) {
    size -= 2;
    g.font = `800 ${size}px ${FONT}`;
  }
  const w = Math.min(500, g.measureText(text).width + 70);
  const x = (512 - w) / 2;
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 10;
  g.fillStyle = bg;
  roundRect(g, x, 14, w, 78, 39);
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 55);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.set(width, width * (112 / 512), 1);
  s.raycast = () => {};
  s.renderOrder = 8;
  return s;
}

/* ------------------------------------------------------------------ */
/* LEDs, hint rings, cables                                            */
/* ------------------------------------------------------------------ */

export const LED_HEX = { off: 0x15181d, green: 0x2ef07a, red: 0xff2e2e, amber: 0xffa51f, blue: 0x3b9cff, white: 0xffffff, cyan: 0x35e0ff };

export class Led {
  constructor(parent, pos, { size = 0.005, color = 'off', normal = Z_AXIS } = {}) {
    this.mat = new THREE.MeshBasicMaterial({ color: LED_HEX.off, toneMapped: false });
    this.mesh = new THREE.Mesh(cachedGeo('ledSph', () => new THREE.SphereGeometry(0.5, 8, 6)), this.mat);
    this.mesh.scale.setScalar(size);
    this.mesh.position.copy(pos);
    this.mesh.userData.keep = true;
    parent.add(this.mesh);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    this.glow.scale.setScalar(size * 6);
    this.glow.position.copy(pos).addScaledVector(normal, size * 0.7);
    this.glow.raycast = () => {};
    parent.add(this.glow);
    this.mode = 'solid';
    this.rate = 2;
    this.set(color);
  }

  set(color, mode = 'solid', rate = 2) {
    this.color = color;
    this.mode = mode;
    this.rate = rate;
    this.hex = LED_HEX[color] ?? (typeof color === 'number' ? color : LED_HEX.off);
    this.glow.material.color.setHex(this.hex);
    this.update(0);
  }

  update(t) {
    let on = this.color !== 'off';
    if (on && this.mode === 'blink') on = Math.sin(t * this.rate * Math.PI * 2) > 0;
    this.mat.color.setHex(on ? this.hex : LED_HEX.off);
    this.glow.visible = on;
  }
}

/** Pulsing cyan target ring (shows where a held part can go). */
export class Ring {
  constructor(parent, pos, radius, normal = new THREE.Vector3(0, 1, 0)) {
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    this.group.quaternion.setFromUnitVectors(Z_AXIS, normal.clone().normalize());
    this.mat = new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.8, radius, 36), this.mat);
    this.ring.renderOrder = 12;
    this.group.add(this.ring);
    this.group.visible = false;
    this.group.traverse((o) => {
      o.raycast = () => {};
    });
    parent.add(this.group);
  }

  setColor(hex) {
    this.mat.color.setHex(hex);
  }

  update(t) {
    if (!this.group.visible) return;
    this.ring.scale.setScalar(1 + 0.15 * Math.sin(t * 6));
    this.mat.opacity = 0.55 + 0.35 * Math.sin(t * 6);
  }
}

export class Tube {
  constructor(parent, { mat, radius = 0.003, radial = 6, segments = 32, tension = 0.4 }) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.userData.keep = true;
    this.radius = radius;
    this.radial = radial;
    this.segments = segments;
    this.tension = tension;
    this.points = null;
    parent.add(this.mesh);
  }

  setPoints(points) {
    this.points = points.map((p) => p.clone());
    const curve = new THREE.CatmullRomCurve3(this.points, false, 'catmullrom', this.tension);
    const geo = new THREE.TubeGeometry(curve, this.segments, this.radius, this.radial, false);
    const cur = this.mesh.geometry;
    const pos = cur.attributes.position;
    if (pos && pos.count === geo.attributes.position.count && cur.attributes.normal) {
      // same topology: rewrite the existing GPU buffers in place (no buffer churn while animating)
      pos.array.set(geo.attributes.position.array);
      pos.needsUpdate = true;
      cur.attributes.normal.array.set(geo.attributes.normal.array);
      cur.attributes.normal.needsUpdate = true;
      cur.computeBoundingSphere();
      cur.computeBoundingBox();
      geo.dispose();
    } else {
      cur.dispose();
      this.mesh.geometry = geo;
    }
    this.curve = curve;
  }

  /** Smoothly morph between two point lists of equal length. */
  morph(tweens, to, duration = 0.45) {
    const from = this.points ? this.points.map((p) => p.clone()) : to;
    const tmp = to.map((p) => p.clone());
    return tweens.play(duration, (k) => {
      const e = ease.inOut(k);
      for (let i = 0; i < tmp.length; i++) tmp[i].lerpVectors(from[Math.min(i, from.length - 1)], to[i], e);
      this.setPoints(tmp);
    });
  }
}

/* ------------------------------------------------------------------ */
/* Static merge (scoped to one station group)                          */
/* ------------------------------------------------------------------ */

/**
 * Merges every non-interactive opaque mesh under `group` into one mesh per material,
 * in the group's local space (so the group can still move). Interactive things are
 * protected by `userData.keep` on themselves or any ancestor.
 */
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  const m4 = new THREE.Matrix4();
  const visit = (obj) => {
    if (obj !== group && obj.userData.keep) return;
    if (obj.isMesh && obj.visible && obj.children.length === 0 && !Array.isArray(obj.material) && !obj.material.transparent && obj.material.visible !== false) {
      const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      g.applyMatrix4(m4.multiplyMatrices(inv, obj.matrixWorld));
      if (!buckets.has(obj.material)) buckets.set(obj.material, []);
      buckets.get(obj.material).push(g);
      remove.push(obj);
    }
    for (const c of [...obj.children]) visit(c);
  };
  visit(group);
  for (const o of remove) o.parent.remove(o);
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
}

/* ------------------------------------------------------------------ */
/* World integration (extension API with fallbacks)                    */
/* ------------------------------------------------------------------ */

export function keep(obj) {
  obj.userData.keep = true;
  return obj;
}

/** Invisible, generous click target. */
export function hitProxy(parent, w, h, d, x = 0, y = 0, z = 0) {
  const m = keep(new THREE.Mesh(UNIT_BOX, mats().proxy));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/**
 * Makes objects clickable. `describe()` (optional) returns { title, sub, tone } for the tooltip.
 * Uses Gemini's `world.register` when present, otherwise attaches the entry directly.
 */
export function register(ctx, objects, action, label, { station = null, mode = 'explore', range = 3.4, describe = null } = {}) {
  const list = (Array.isArray(objects) ? objects : [objects]).filter(Boolean);
  const world = ctx.world;
  let entry = null;
  if (typeof world.register === 'function') {
    try {
      entry = world.register(list, action, label, { station, mode, range });
    } catch {
      entry = null;
    }
  }
  if (!entry) entry = list[0] && list[0].userData.entry && list[0].userData.entry.action === action ? list[0].userData.entry : null;
  if (!entry) {
    entry = { objects: list, action, label, station, mode, range };
    if (Array.isArray(world.interactables)) world.interactables.push(entry);
  }
  for (const o of list) {
    o.userData.keep = true;
    o.userData.entry = entry;
  }
  if (describe) entry.describe = describe;
  return entry;
}

/** Adds a workbench station (camera views given in the station group's local space). */
export function addStation(ctx, key, def) {
  def.key = key;
  def.group.updateMatrixWorld(true);
  def.views = {};
  for (const [k, v] of Object.entries(def.viewDefs)) {
    const view = { label: v.label, pos: def.group.localToWorld(v.pos.clone()), target: def.group.localToWorld(v.target.clone()) };
    if (def.panelFramed && !v.centered) recenterView(view);
    def.views[k] = view;
  }
  const world = ctx.world;
  if (typeof world.addStation === 'function') {
    try {
      world.addStation(key, def);
    } catch {
      // fall through to the direct assignment below
    }
  }
  if (!world.stations[key]) world.stations[key] = def;
  return world.stations[key];
}

/**
 * The lab views were framed by hand so the subject sat right of the coaching panel: about a third of
 * the way from the centre to the right edge on a 16:9 screen (fov 60). BenchCam now shifts the projection
 * centre past the panel instead (any screen size), so turn those views to look straight at the subject.
 */
const PANEL_YAW = Math.atan((1 / 3) * Math.tan(THREE.MathUtils.degToRad(30)) * (16 / 9));
function recenterView(view) {
  const fwd = view.target.clone().sub(view.pos);
  const dist = fwd.length();
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const camUp = new THREE.Vector3().crossVectors(right, fwd);
  fwd.applyAxisAngle(camUp, -PANEL_YAW);
  view.target.copy(view.pos).addScaledVector(fwd, dist);
}

export function addCollider(ctx, c) {
  const world = ctx.world;
  if (typeof world.addCollider === 'function') {
    try {
      world.addCollider(c);
      return;
    } catch {
      // fall back
    }
  }
  world.colliders.push(c);
}

export function colliderFromObject(ctx, obj, pad = 0) {
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  addCollider(ctx, { minX: b.min.x - pad, maxX: b.max.x + pad, minZ: b.min.z - pad, maxZ: b.max.z + pad });
}

/**
 * Tooltip text for our own action prefixes. Uses `tickets.registerDescriber` when available,
 * otherwise wraps `tickets.describe` once (entries carrying a describe() win).
 */
export function installDescriber(ctx, prefix) {
  const t = ctx.tickets;
  if (!t) return;
  const fn = (arg) => {
    const entry = typeof arg === 'string' ? ctx.world.interactables.find((e) => e.action === arg) : arg;
    if (entry && typeof entry.describe === 'function') return entry.describe();
    return entry ? { title: entry.label, sub: 'Click to interact' } : null;
  };
  if (typeof t.registerDescriber === 'function') {
    try {
      t.registerDescriber(prefix, fn);
      return;
    } catch {
      // fall back to wrapping
    }
  }
  if (!t.__trainingPrefixes) {
    t.__trainingPrefixes = [];
    const original = t.describe.bind(t);
    t.describe = (entry) => {
      if (entry && entry.action && t.__trainingPrefixes.some((p) => entry.action.startsWith(p))) {
        const r = fn(entry);
        if (r) return r;
      }
      return original(entry);
    };
  }
  t.__trainingPrefixes.push(prefix);
}

/* ------------------------------------------------------------------ */
/* Sound effects (synthesized through the game's AudioEngine)          */
/* ------------------------------------------------------------------ */

export class Sfx {
  constructor(ctx) {
    this.ctx = ctx;
  }

  get ready() {
    const a = this.ctx.audio;
    return !!(a && a.ctx);
  }

  tone(o) {
    if (this.ready && typeof this.ctx.audio.tone === 'function') this.ctx.audio.tone(o);
  }

  noise(o) {
    if (this.ready && typeof this.ctx.audio.noise === 'function') this.ctx.audio.noise(o);
  }

  call(name, ...args) {
    const a = this.ctx.audio;
    if (this.ready && typeof a[name] === 'function') a[name](...args);
  }

  snip() {
    this.noise({ dur: 0.05, gain: 0.45, freq: 5200, q: 3 });
    this.tone({ type: 'square', freq: 2600, freqEnd: 1300, dur: 0.035, gain: 0.05, filter: { freq: 4000 } });
    this.noise({ start: 0.045, dur: 0.03, gain: 0.25, freq: 3000, q: 2 });
  }

  strip() {
    this.noise({ dur: 0.32, gain: 0.22, freq: 1500, freqEnd: 4200, q: 1.4 });
    this.tone({ type: 'triangle', freq: 300, freqEnd: 520, dur: 0.3, gain: 0.04 });
  }

  ratchet() {
    this.noise({ dur: 0.022, gain: 0.32, freq: 2800, q: 5 });
    this.tone({ type: 'square', freq: 1100, dur: 0.018, gain: 0.03, filter: { freq: 2500 } });
  }

  crimp() {
    this.tone({ type: 'sine', freq: 140, freqEnd: 55, dur: 0.16, gain: 0.4 });
    this.noise({ dur: 0.09, gain: 0.5, freq: 1700, q: 1.2 });
    this.noise({ start: 0.06, dur: 0.05, gain: 0.35, freq: 4200, q: 3 });
  }

  pop() {
    this.tone({ type: 'sine', freq: 600, freqEnd: 1200, dur: 0.07, gain: 0.16 });
  }

  slide() {
    this.noise({ dur: 0.22, gain: 0.16, freq: 900, freqEnd: 1600, q: 0.8 });
  }

  thunk() {
    this.tone({ type: 'sine', freq: 180, freqEnd: 80, dur: 0.12, gain: 0.3 });
    this.noise({ dur: 0.05, gain: 0.25, freq: 900, q: 1 });
  }

  zap() {
    this.tone({ type: 'sawtooth', freq: 70, dur: 0.25, gain: 0.08, filter: { freq: 600 } });
  }

  beepTone(freq = 1046, dur = 0.12, gain = 0.09) {
    this.tone({ type: 'square', freq, dur, gain, filter: { freq: 3200 } });
  }

  click() {
    this.call('click');
  }

  tap() {
    this.call('tap');
  }

  success() {
    this.call('chime');
  }

  error() {
    this.call('buzz');
  }

  whoosh() {
    this.call('whoosh');
  }

  screw() {
    this.call('screw');
  }

  pickup() {
    this.call('pickup');
  }

  drop() {
    this.call('drop');
  }
}

/* ------------------------------------------------------------------ */
/* Side panel UI                                                       */
/* ------------------------------------------------------------------ */

export function injectCss(href) {
  if (document.querySelector(`link[data-training="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.training = href;
  document.head.appendChild(link);
}

/**
 * Left-column coaching panel used by the stations (the objective card is tucked away while it is open).
 * Buttons use data-act="…" and are delegated to `onAction(act, el, event)`.
 */
export class LabPanel {
  constructor({ key, icon, kicker, title, onAction }) {
    this.el = document.createElement('aside');
    this.el.className = 'lab-panel';
    this.el.dataset.station = key;
    this.el.innerHTML = `
      <header class="lp-head">
        <div class="lp-icon">${icon}</div>
        <div class="lp-titles"><div class="lp-kicker">${escapeHtml(kicker)}</div><div class="lp-title">${escapeHtml(title)}</div></div>
        <div class="lp-stats"></div>
      </header>
      <div class="lp-call"></div>
      <div class="lp-body"></div>`;
    document.body.appendChild(this.el);
    this.stats = this.el.querySelector('.lp-stats');
    this.callSlot = this.el.querySelector('.lp-call');
    this.body = this.el.querySelector('.lp-body');
    this.onAction = onAction;
    const handle = (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.disabled || !this.el.contains(btn)) return;
      if (e.type === 'click') {
        if (typeof btn.blur === 'function') btn.blur(); // Space is a game key here, not "press the focused button"
        this.onAction(btn.dataset.act, btn, e);
      }
    };
    this.el.addEventListener('click', handle);
    // keep clicks inside the panel from reaching the 3D canvas handlers
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get visible() {
    return this.el.classList.contains('show');
  }

  show() {
    this.el.classList.add('show');
    document.body.classList.add('lab-mode');
  }

  hide() {
    this.el.classList.remove('show');
    if (!document.querySelector('.lab-panel.show')) document.body.classList.remove('lab-mode');
  }

  set(html) {
    this.body.innerHTML = html;
    this.body.scrollTop = 0;
  }

  setStats(html) {
    this.stats.innerHTML = html;
  }
}
