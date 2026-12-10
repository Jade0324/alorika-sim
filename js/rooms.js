/**
 * rooms.js
 * Builds the whole office procedurally: 4 walled zones + hallway, furniture,
 * the three repair stations (Cubicle A, Cubicle B, Server Rack), storage,
 * NPCs, cables, LEDs and pulsing hint markers.
 *
 * Static geometry is merged per-material at the end to keep draw calls low
 * (smooth 60 FPS on integrated GPUs).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Z_AXIS = V(0, 0, 1);
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const LED_GEO = new THREE.SphereGeometry(0.5, 8, 6);
const geoCache = new Map();

function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

export const ZONES = {
  hub: {
    key: 'hub', name: 'IT Support Hub', short: 'IT Hub', color: '#1450d8',
    bounds: { minX: -12, maxX: 0, minZ: -12, maxZ: -2 },
    spawn: { x: -6, z: -3.3, yaw: 0 }
  },
  equipment: {
    key: 'equipment', name: 'Equipment & Server Room', short: 'Equipment', color: '#19c2b5',
    bounds: { minX: 0, maxX: 12, minZ: -12, maxZ: -2 },
    spawn: { x: 6, z: -3.3, yaw: 0 }
  },
  cubicleA: {
    key: 'cubicleA', name: 'Employee Cubicle A', short: 'Cubicle A', color: '#ff7a00',
    bounds: { minX: -12, maxX: 0, minZ: 2, maxZ: 10 },
    spawn: { x: -6, z: 3.3, yaw: Math.PI }
  },
  cubicleB: {
    key: 'cubicleB', name: 'Employee Cubicle B', short: 'Cubicle B', color: '#9b5cff',
    bounds: { minX: 0, maxX: 12, minZ: 2, maxZ: 10 },
    spawn: { x: 6, z: 3.3, yaw: Math.PI }
  },
  hallway: {
    key: 'hallway', name: 'Main Hallway', short: 'Hallway', color: '#64748b',
    bounds: { minX: -12, maxX: 12, minZ: -2, maxZ: 2 },
    spawn: { x: 0, z: 0, yaw: 0 }
  }
};

export function zoneAt(x, z) {
  for (const key of ['hub', 'equipment', 'cubicleA', 'cubicleB', 'hallway']) {
    const b = ZONES[key].bounds;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return key;
  }
  return 'hallway';
}

/* ------------------------------------------------------------------ */
/* Tweens                                                              */
/* ------------------------------------------------------------------ */

const tweens = [];

export const ease = {
  inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  out: (k) => 1 - Math.pow(1 - k, 3),
  in: (k) => k * k * k,
  back: (k) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
  }
};

export function tween(duration, onUpdate, onDone = null) {
  tweens.push({ t: 0, duration, onUpdate, onDone });
}

function updateTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.duration);
    tw.onUpdate(k);
    if (k >= 1) {
      tweens.splice(i, 1);
      if (tw.onDone) tw.onDone();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Small builders                                                      */
/* ------------------------------------------------------------------ */

function keep(obj) {
  obj.userData.keep = true;
  return obj;
}

const PROXY_MAT = new THREE.MeshBasicMaterial({ visible: false });

/** Invisible, generously sized click target for tiny parts (ports, plugs, buttons). */
function hitProxy(parent, w, h, d, x = 0, y = 0, z = 0) {
  const m = keep(new THREE.Mesh(UNIT_BOX, PROXY_MAT));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function noRaycast(obj) {
  obj.traverse((o) => {
    o.raycast = () => {};
  });
  return obj;
}

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function cyl(parent, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const g = cachedGeo(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function plane(parent, w, h, mat, x = 0, y = 0, z = 0, rotY = 0) {
  const m = new THREE.Mesh(cachedGeo(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h)), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  parent.add(m);
  return m;
}

const std = (color, roughness = 0.7, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

const texMat = (map, { basic = false, roughness = 0.8, transparent = false } = {}) =>
  basic
    ? new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent })
    : new THREE.MeshStandardMaterial({ map, roughness, metalness: 0, transparent });

function createMaterials() {
  // Ceiling faces down, so the hemisphere light only gives it the warm "ground" tint;
  // a texture-driven emissive term keeps the tiles reading as bright acoustic panels.
  const ceilingTex = TX.makeCeilingTexture([20, 18]);
  return {
    wall: std(0xffffff, 0.9, 0, { map: TX.makeWallTexture('#e6eaf0', [6, 2]) }),
    accent: std(0x1450d8, 0.55, 0.08),
    baseboard: std(0x39404a, 0.65, 0.1),
    doorFrame: std(0xa4adb8, 0.35, 0.65),
    floorHub: std(0xffffff, 0.92, 0, { map: TX.makeCarpetTexture('#34465f', '#47607f', [10, 8], 'floor:hub') }),
    floorCub: std(0xffffff, 0.92, 0, { map: TX.makeCarpetTexture('#4b4f5c', '#5c6170', [10, 7], 'floor:cubicle') }),
    floorEquip: std(0xffffff, 0.68, 0.16, { map: TX.makeRaisedFloorTexture([10, 8]) }),
    floorHall: std(0xffffff, 0.5, 0.04, { map: TX.makeVinylTexture([10, 2.5]) }),
    ceiling: std(0xffffff, 0.95, 0, { map: ceilingTex, emissive: 0xffffff, emissiveMap: ceilingTex, emissiveIntensity: 0.55 }),
    lightPanel: new THREE.MeshBasicMaterial({ color: 0xf7fbff }),
    lightCool: new THREE.MeshBasicMaterial({ color: 0xdcf4ff }),
    ledStrip: new THREE.MeshBasicMaterial({ color: 0x19c2b5, toneMapped: false }),
    deskTop: std(0xffffff, 0.5, 0.03, { map: TX.makeDeskWoodTexture() }),
    deskFrame: std(0x2f343c, 0.38, 0.65),
    partition: std(0xffffff, 0.95, 0, { map: TX.makeFabricTexture('#5a6b82', [2, 1.5]) }),
    partitionTrim: std(0xb8c0cb, 0.32, 0.68),
    plasticDark: std(0x1b1f26, 0.42, 0.12),
    plasticMid: std(0x2c323c, 0.48, 0.14),
    plasticLight: std(0xd7dce3, 0.48, 0.05),
    metal: std(0xb4bcc6, 0.28, 0.85),
    metalDark: std(0x3b424c, 0.38, 0.72),
    rack: std(0x1c2027, 0.42, 0.6),
    serverMesh: std(0xffffff, 0.42, 0.62, { map: TX.makeServerMeshTexture([2, 6]) }),
    portBlack: std(0x050607, 0.8),
    chair: std(0x22272f, 0.8),
    chairMesh: std(0x2f3846, 0.9),
    pot: std(0xe8e2d8, 0.75),
    leaf: std(0x3d8b4f, 0.7, 0, { flatShading: true }),
    leafDark: std(0x2c6b3a, 0.7, 0, { flatShading: true }),
    soil: std(0x4a3626, 1),
    shelf: std(0x949ea8, 0.32, 0.8),
    cardboard: std(0xb88b57, 0.9),
    binYellow: std(0xf2c230, 0.55),
    glassDark: std(0x0f1620, 0.18, 0.5),
    windowGlass: std(0xdff2ff, 0.08, 0.15, { transparent: true, opacity: 0.14 }),
    wood: std(0xffffff, 0.52, 0.05, { map: TX.makeWalnutTexture([2, 1]) }),
    esdMat: std(0xffffff, 0.84, 0.02, { map: TX.makeEsdMatTexture() }),
    whiteboard: std(0xffffff, 0.3),
    mug: std(0xff7a00, 0.35),
    paper: std(0xf5f5f0, 0.9),
    sofa: std(0x2b4a7a, 0.9),
    red: std(0xd62828, 0.45, 0.12),
    blue: std(0x1f6bff, 0.45, 0.12),
    copper: std(0xc77b3b, 0.32, 0.75),
    cableBlack: std(0x16181c, 0.55),
    cableGrey: std(0x9097a3, 0.55),
    cableBlue: std(0x2f6bff, 0.48),
    cableYellow: std(0xf2c230, 0.48),
    plugClear: std(0xdfe9f2, 0.18, 0.12, { transparent: true, opacity: 0.85 }),
    water: std(0x7fc8ff, 0.08, 0.12, { transparent: true, opacity: 0.62 })
  };
}

/* ------------------------------------------------------------------ */
/* LEDs, hints and cables                                              */
/* ------------------------------------------------------------------ */

const LED_HEX = { off: 0x15181d, green: 0x2ef07a, red: 0xff2e2e, amber: 0xffa51f, blue: 0x3b9cff, white: 0xffffff };
const LED_HEX_CB = { off: 0x15181d, green: 0x00f0ff, red: 0xff3b9a, amber: 0xffe600, blue: 0x6ba6ff, white: 0xffffff };
let colorBlindLeds = false;

class Led {
  constructor(parent, pos, { size = 0.006, color = 'off', mode = 'solid', rate = 1.5, normal = Z_AXIS } = {}) {
    this.parent = parent;
    this.localPos = pos.clone();
    this.localGlowPos = pos.clone().addScaledVector(normal, size * 0.7);
    this.size = size;
    this.phase = Math.random() * Math.PI * 2;
    this.color = 'off';
    this.mode = 'solid';
    this.rate = 1.5;
    this.hex = LED_HEX.off;
    this.lastOn = null;
    this.lastHex = -1;
    this.lastVis = null;
    this.lastX = NaN;
    this.lastY = NaN;
    this.lastZ = NaN;
    this.set(color, mode, rate);
  }

  refreshColor() {
    const pal = colorBlindLeds ? LED_HEX_CB : LED_HEX;
    this.hex = pal[this.color] ?? pal.off;
  }

  set(color, mode = 'solid', rate = 1.5) {
    this.color = color;
    this.mode = mode;
    this.rate = rate;
    this.refreshColor();
  }

  isOn(t) {
    if (this.color === 'off') return false;
    if (this.mode === 'blink') return Math.sin(t * this.rate * Math.PI * 2 + this.phase) > 0;
    if (this.mode === 'flicker') return Math.sin(t * 23 + this.phase) + Math.sin(t * 37 + this.phase * 2) > -0.4;
    if (colorBlindLeds && this.color === 'red') return Math.sin(t * 9 + this.phase) > -0.35;
    return true;
  }
}

class Hint {
  constructor(parent, pos, radius, normal, glowTex) {
    this.group = keep(new THREE.Group());
    this.group.position.copy(pos);
    const q = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, normal.clone().normalize());
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    this.waveMat = this.ringMat.clone();
    this.ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.78, radius, 40), this.ringMat);
    this.wave = new THREE.Mesh(new THREE.RingGeometry(radius * 0.94, radius * 1.06, 40), this.waveMat);
    this.ring.quaternion.copy(q);
    this.wave.quaternion.copy(q);
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: 0x35e0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, toneMapped: false })
    );
    this.glow.scale.setScalar(Math.min(radius * 3.2, 0.3));
    this.group.add(this.ring, this.wave, this.glow);
    this.group.renderOrder = 5;
    noRaycast(this.group);
    this.group.visible = false;
    parent.add(this.group);
  }

  update(t) {
    if (!this.group.visible) return;
    this.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
    const w = (t * 1.1) % 1;
    this.wave.scale.setScalar(1 + w * 0.9);
    this.waveMat.opacity = (1 - w) * 0.8;
    this.glow.material.opacity = 0.35 + 0.25 * Math.sin(t * 6);
  }
}

function makePlug({ w, h, len, body, tip }) {
  const g = keep(new THREE.Group());
  box(g, w, h, len * 0.65, body, 0, 0, -len * 0.175);
  box(g, w * 0.82, h * 0.8, len * 0.35, tip, 0, 0, len * 0.325);
  g.userData.len = len;
  return g;
}

function makeFray(colors) {
  const g = keep(new THREE.Group());
  const rand = TX.mulberry32(5);
  colors.forEach((c, i) => {
    const len = 0.018 + rand() * 0.016;
    const geo = new THREE.CylinderGeometry(0.0009, 0.0009, len, 4);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, len / 2);
    const m = new THREE.Mesh(geo, std(c, 0.5, 0.2));
    m.rotation.set((rand() - 0.5) * 1.2, (rand() - 0.5) * 1.2, 0);
    m.position.set((rand() - 0.5) * 0.004, (rand() - 0.5) * 0.004, 0);
    g.add(m);
    if (i === 0) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0045, 0.0013, 4, 8), std(0xb22222, 0.6));
      g.add(ring);
    }
  });
  g.userData.len = 0;
  return g;
}

function orientEnd(obj, at, dir) {
  obj.position.copy(at).addScaledVector(dir, (obj.userData.len || 0) / 2);
  obj.quaternion.setFromUnitVectors(Z_AXIS, dir);
}

class Cable {
  constructor(parent, { color, radius = 0.0035, plugStart = null, plugEnd = null, fray = null, segments = 64 }) {
    this.mat = std(color, 0.5, 0.05);
    this.mesh = keep(new THREE.Mesh(new THREE.BufferGeometry(), this.mat));
    this.radius = radius;
    this.segments = segments;
    parent.add(this.mesh);
    this.plugStart = plugStart ? makePlug({ ...plugStart, body: plugStart.body || this.mat }) : null;
    this.plugEnd = plugEnd ? makePlug({ ...plugEnd, body: plugEnd.body || this.mat }) : null;
    this.fray = fray ? makeFray(fray) : null;
    for (const o of [this.plugStart, this.plugEnd, this.fray]) if (o) parent.add(o);
  }

  setPoints(points) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.35);
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.TubeGeometry(curve, this.segments, this.radius, 6, false);
    const n = points.length;
    const endDir = points[n - 1].clone().sub(points[n - 2]).normalize();
    const startDir = points[0].clone().sub(points[1]).normalize();
    if (this.plugEnd) orientEnd(this.plugEnd, points[n - 1], endDir);
    if (this.plugStart) orientEnd(this.plugStart, points[0], startDir);
    if (this.fray) orientEnd(this.fray, points[0], startDir);
  }

  get objects() {
    return [this.mesh, this.plugStart, this.plugEnd, this.fray].filter(Boolean);
  }

  setVisible(v) {
    for (const o of this.objects) o.visible = v;
  }

  offset(dy) {
    for (const o of this.objects) o.position.y += dy;
  }
}

/** Points for a plug that is seated in a port at P with outward normal n. */
function seat(P, n, len, extra = 0.05) {
  return [P.clone().addScaledVector(n, len + extra), P.clone().addScaledVector(n, len)];
}

/* ------------------------------------------------------------------ */
/* Static-geometry merging                                             */
/* ------------------------------------------------------------------ */

function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const remove = [];
  const visit = (obj) => {
    if (obj.userData.keep) return;
    if (obj.isMesh && obj.visible && obj.children.length === 0 && !Array.isArray(obj.material) && !obj.material.transparent) {
      const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      g.applyMatrix4(obj.matrixWorld);
      if (!buckets.has(obj.material)) buckets.set(obj.material, []);
      buckets.get(obj.material).push(g);
      remove.push(obj);
    }
    for (const c of obj.children) visit(c);
  };
  visit(root);
  for (const o of remove) o.parent.remove(o);
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    root.add(mesh);
  }
}

/* ------------------------------------------------------------------ */
/* Furniture                                                           */
/* ------------------------------------------------------------------ */

function buildChair(parent, M, x, z, rotY) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(g, 0.5, 0.08, 0.48, M.chair, 0, 0.47, 0);
  box(g, 0.46, 0.55, 0.06, M.chairMesh, 0, 0.82, -0.24);
  box(g, 0.05, 0.3, 0.05, M.metalDark, 0, 0.62, -0.22);
  box(g, 0.06, 0.03, 0.3, M.chair, 0.26, 0.62, -0.02);
  box(g, 0.06, 0.03, 0.3, M.chair, -0.26, 0.62, -0.02);
  box(g, 0.03, 0.15, 0.03, M.metalDark, 0.26, 0.54, -0.02);
  box(g, 0.03, 0.15, 0.03, M.metalDark, -0.26, 0.54, -0.02);
  cyl(g, 0.025, 0.025, 0.36, M.metal, 0, 0.26, 0, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(g, 0.04, 0.03, 0.3, M.metalDark, Math.sin(a) * 0.15, 0.07, Math.cos(a) * 0.15);
    leg.rotation.y = a;
    cyl(g, 0.025, 0.025, 0.03, M.plasticDark, Math.sin(a) * 0.29, 0.025, Math.cos(a) * 0.29, 8);
  }
  return g;
}

function buildDesk(parent, M, { width = 1.6, depth = 0.75 } = {}) {
  box(parent, width, 0.04, depth, M.deskTop, 0, 0.73, 0);
  box(parent, 0.04, 0.71, depth - 0.05, M.deskFrame, -width / 2 + 0.04, 0.355, 0);
  box(parent, 0.04, 0.71, depth - 0.05, M.deskFrame, width / 2 - 0.04, 0.355, 0);
  box(parent, width - 0.12, 0.35, 0.02, M.deskFrame, 0, 0.5, -depth / 2 + 0.04);
}

function buildKeyboardMouse(parent, M, kbMat, x = 0, z = 0.17) {
  const kb = box(parent, 0.44, 0.018, 0.14, M.plasticDark, x, 0.759, z);
  kb.rotation.x = -0.04;
  plane(parent, 0.42, 0.13, kbMat, x, 0.7685, z, 0).rotation.x = -Math.PI / 2 - 0.04;
  box(parent, 0.26, 0.003, 0.22, M.plasticMid, x + 0.36, 0.7515, z + 0.02);
  const mouse = box(parent, 0.06, 0.025, 0.1, M.plasticDark, x + 0.36, 0.765, z + 0.02);
  mouse.rotation.y = 0.15;
}

function buildPlant(parent, M, x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  cyl(g, 0.22, 0.17, 0.45, M.pot, 0, 0.225, 0, 14);
  cyl(g, 0.2, 0.2, 0.02, M.soil, 0, 0.44, 0, 14);
  const rand = TX.mulberry32(Math.floor(x * 100 + z * 7));
  const leafGeo = cachedGeo('leaf', () => new THREE.IcosahedronGeometry(0.16, 0));
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.05 + rand() * 0.15;
    const leaf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leafDark);
    leaf.position.set(Math.cos(a) * r, 0.62 + rand() * 0.55, Math.sin(a) * r);
    leaf.scale.set(0.7 + rand() * 0.6, 1 + rand() * 0.8, 0.7 + rand() * 0.6);
    leaf.rotation.set(rand(), rand() * 3, rand());
    g.add(leaf);
  }
  cyl(g, 0.015, 0.02, 0.6, M.wood, 0, 0.72, 0, 6);
  return g;
}

function buildPC(parent, M, x, y, z, glowTex, leds) {
  const g = keep(new THREE.Group());
  g.position.set(x, y, z);
  parent.add(g);
  box(g, 0.2, 0.44, 0.44, M.plasticDark, 0, 0.22, 0);
  box(g, 0.19, 0.43, 0.006, M.plasticMid, 0, 0.22, 0.2215);
  for (let i = 0; i < 6; i++) box(g, 0.14, 0.006, 0.003, M.plasticDark, 0, 0.08 + i * 0.03, 0.2255);
  const btn = cyl(g, 0.012, 0.012, 0.006, M.metal, 0, 0.39, 0.225, 14);
  btn.rotation.x = Math.PI / 2;
  const powerLed = new Led(g, V(0.04, 0.39, 0.2255), { size: 0.006, color: 'blue', glowTex });
  leds.push(powerLed);
  // back panel
  box(g, 0.19, 0.43, 0.004, M.metalDark, 0, 0.22, -0.2215);
  box(g, 0.11, 0.17, 0.002, M.metal, 0.01, 0.3, -0.2245);
  // USB ports
  for (let k = 0; k < 3; k++) {
    box(g, 0.014, 0.006, 0.004, M.portBlack, 0.03, 0.27 - k * 0.014, -0.2265);
    box(g, 0.01, 0.002, 0.003, M.cableBlue, 0.03, 0.27 - k * 0.014, -0.2275);
  }
  // audio jacks
  [M.leaf, M.blue, M.red].forEach((jm, k) => {
    const j = cyl(g, 0.0035, 0.0035, 0.004, jm, -0.03, 0.25 - k * 0.012, -0.2265, 8);
    j.rotation.x = Math.PI / 2;
  });
  // HDMI port (video out)
  box(g, 0.022, 0.011, 0.004, M.metal, -0.03, 0.3, -0.2255);
  box(g, 0.017, 0.006, 0.003, M.portBlack, -0.03, 0.3, -0.2275);
  // NIC RJ45 port
  const nicPort = box(g, 0.017, 0.014, 0.005, M.portBlack, 0.03, 0.33, -0.2265);
  const nicLink = new Led(g, V(0.022, 0.343, -0.2285), { size: 0.004, color: 'red', normal: V(0, 0, -1), glowTex });
  const nicAct = new Led(g, V(0.038, 0.343, -0.2285), { size: 0.004, color: 'off', normal: V(0, 0, -1), glowTex });
  leds.push(nicLink, nicAct);
  // expansion slot covers
  for (let k = 0; k < 4; k++) box(g, 0.13, 0.009, 0.002, M.metal, 0, 0.19 - k * 0.016, -0.2245);
  // PSU
  box(g, 0.17, 0.09, 0.003, M.plasticDark, 0, 0.065, -0.2245);
  const fan = new THREE.Mesh(cachedGeo('fanRing', () => new THREE.RingGeometry(0.018, 0.03, 16)), M.metal);
  fan.position.set(0.04, 0.065, -0.2265);
  fan.rotation.y = Math.PI;
  g.add(fan);
  box(g, 0.03, 0.022, 0.004, M.portBlack, -0.045, 0.065, -0.2265);
  const local = (px, py, pz) => V(x + px, y + py, z + pz);
  return {
    group: g,
    nicPort,
    nicLink,
    nicAct,
    ports: {
      hdmi: { pos: local(-0.03, 0.3, -0.2265), normal: V(0, 0, -1) },
      nic: { pos: local(0.03, 0.33, -0.229), normal: V(0, 0, -1) },
      psu: { pos: local(-0.045, 0.065, -0.2265), normal: V(0, 0, -1) }
    }
  };
}

function buildMonitorStand(parent, M, x, z) {
  const g = keep(new THREE.Group());
  parent.add(g);
  box(g, 0.24, 0.015, 0.2, M.plasticDark, x, 0.7575, z - 0.04);
  box(g, 0.05, 0.395, 0.025, M.plasticMid, x, 0.9525, z - 0.07);
  return g;
}

/** Monitor panel, origin at panel centre, screen facing +z. */
function buildMonitorPanel(M, screenMat, glowTex, leds, logoMat) {
  const g = keep(new THREE.Group());
  const body = box(g, 0.56, 0.34, 0.03, M.plasticDark, 0, 0, 0);
  const screen = plane(g, 0.53, 0.305, screenMat, 0, 0.008, 0.0155);
  box(g, 0.3, 0.2, 0.04, M.plasticDark, 0, -0.01, -0.035);
  const hdmiPort = box(g, 0.024, 0.013, 0.006, M.metal, 0.08, -0.07, -0.057);
  const hdmiSlot = box(g, 0.018, 0.007, 0.003, M.portBlack, 0.08, -0.07, -0.0605);
  const powerPort = box(g, 0.02, 0.016, 0.006, M.portBlack, -0.09, -0.07, -0.057);
  const btn = cyl(g, 0.0065, 0.0065, 0.006, M.metal, 0.245, -0.161, 0.015, 12);
  btn.rotation.x = Math.PI / 2;
  const powerLed = new Led(g, V(0.226, -0.161, 0.0158), { size: 0.004, color: 'blue', glowTex });
  leds.push(powerLed);
  if (logoMat) plane(g, 0.06, 0.012, logoMat, 0, -0.161, 0.0152);
  return {
    group: g,
    body,
    screen,
    hdmiPort,
    hdmiSlot,
    powerPort,
    powerBtn: btn,
    powerLed,
    ports: {
      hdmi: { local: V(0.08, -0.07, -0.06), normal: V(0, 0, -1) },
      power: { local: V(-0.09, -0.07, -0.06), normal: V(0, 0, -1) }
    }
  };
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

function makePerson({ shirt, pants = 0x2a2f3a, skin = 0xc89270, hair = 0x1c1410, hairStyle = 'short', seated = false, headset = false, lanyard = true, glasses = false }) {
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, flatShading: true });
  const skinM = mat(skin);
  const shirtM = mat(shirt);
  const pantsM = mat(pants);
  const hairM = mat(hair);
  const shoeM = mat(0x1a1a1a);
  const darkM = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const g = keep(new THREE.Group());
  const hipY = seated ? 0.52 : 0.92;

  if (seated) {
    for (const sx of [-0.1, 0.1]) {
      const thigh = cyl(g, 0.075, 0.07, 0.44, pantsM, sx, hipY, 0.2, 8);
      thigh.rotation.x = Math.PI / 2;
      cyl(g, 0.065, 0.06, 0.46, pantsM, sx, hipY - 0.24, 0.41, 8);
      box(g, 0.1, 0.07, 0.2, shoeM, sx, 0.035, 0.46);
    }
  } else {
    for (const sx of [-0.1, 0.1]) {
      cyl(g, 0.075, 0.065, 0.86, pantsM, sx, 0.47, 0, 8);
      box(g, 0.1, 0.07, 0.21, shoeM, sx, 0.035, 0.04);
    }
  }
  cyl(g, 0.165, 0.17, 0.14, pantsM, 0, hipY + 0.02, 0, 10);
  const torso = cyl(g, 0.2, 0.165, 0.58, shirtM, 0, hipY + 0.32, 0, 10);
  const shoulders = new THREE.Mesh(cachedGeo('shoulders', () => new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), shirtM);
  shoulders.position.y = hipY + 0.6;
  shoulders.scale.set(1.05, 0.35, 0.8);
  g.add(shoulders);
  cyl(g, 0.05, 0.056, 0.09, skinM, 0, hipY + 0.68, 0, 8);

  const head = new THREE.Group();
  head.position.y = hipY + 0.82;
  g.add(head);
  const skull = new THREE.Mesh(cachedGeo('skull', () => new THREE.IcosahedronGeometry(0.125, 1)), skinM);
  skull.scale.set(1, 1.12, 1);
  head.add(skull);
  for (const ex of [-0.045, 0.045]) {
    const eye = new THREE.Mesh(cachedGeo('eye', () => new THREE.SphereGeometry(0.015, 6, 4)), darkM);
    eye.position.set(ex, 0.02, 0.112);
    head.add(eye);
  }
  box(head, 0.025, 0.035, 0.03, skinM, 0, -0.01, 0.12);
  const hairMesh = new THREE.Mesh(cachedGeo('hair', () => new THREE.SphereGeometry(0.135, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)), hairM);
  hairMesh.position.set(0, 0.025, -0.012);
  hairMesh.rotation.x = -0.25;
  head.add(hairMesh);
  if (hairStyle === 'long') {
    box(head, 0.25, 0.32, 0.08, hairM, 0, -0.12, -0.085);
  } else if (hairStyle === 'bun') {
    const bun = new THREE.Mesh(cachedGeo('bun', () => new THREE.IcosahedronGeometry(0.06, 1)), hairM);
    bun.position.set(0, 0.1, -0.12);
    head.add(bun);
  }
  if (glasses) {
    box(head, 0.17, 0.008, 0.008, darkM, 0, 0.03, 0.12);
    for (const gx of [-0.045, 0.045]) {
      const lens = new THREE.Mesh(cachedGeo('lens', () => new THREE.TorusGeometry(0.024, 0.004, 4, 12)), darkM);
      lens.position.set(gx, 0.02, 0.122);
      head.add(lens);
    }
  }
  if (headset) {
    const band = new THREE.Mesh(cachedGeo('band', () => new THREE.TorusGeometry(0.138, 0.01, 6, 16, Math.PI)), mat(0x222831));
    band.position.y = 0.02;
    head.add(band);
    for (const hx of [-0.138, 0.138]) {
      const cup = cyl(head, 0.035, 0.035, 0.025, mat(0x222831), hx, 0.0, 0, 10);
      cup.rotation.z = Math.PI / 2;
    }
    const mic = cyl(head, 0.005, 0.005, 0.13, mat(0x222831), -0.1, -0.06, 0.07, 6);
    mic.rotation.x = Math.PI / 2.4;
    mic.rotation.z = 0.6;
  }
  if (lanyard) {
    const strapM = mat(0xff7a00);
    const s1 = box(g, 0.012, 0.3, 0.012, strapM, -0.07, hipY + 0.5, 0.17);
    s1.rotation.z = -0.25;
    const s2 = box(g, 0.012, 0.3, 0.012, strapM, 0.07, hipY + 0.5, 0.17);
    s2.rotation.z = 0.25;
    box(g, 0.06, 0.08, 0.008, mat(0xffffff), 0, hipY + 0.34, 0.185);
  }

  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.235, hipY + 0.55, 0);
    g.add(pivot);
    cyl(pivot, 0.055, 0.05, 0.3, shirtM, 0, -0.15, 0, 8);
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    pivot.add(elbow);
    cyl(elbow, 0.046, 0.04, 0.27, skinM, 0, -0.135, 0, 8);
    const hand = new THREE.Mesh(cachedGeo('hand', () => new THREE.IcosahedronGeometry(0.045, 0)), skinM);
    hand.position.y = -0.29;
    elbow.add(hand);
    return { pivot, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  if (seated) {
    armL.pivot.rotation.x = -0.45;
    armR.pivot.rotation.x = -0.45;
    armL.elbow.rotation.x = -1.05;
    armR.elbow.rotation.x = -1.05;
  } else {
    armL.pivot.rotation.z = -0.08;
    armR.pivot.rotation.z = 0.08;
  }
  return { group: g, head, torso, armL, armR, phase: Math.random() * 6 };
}

/* ------------------------------------------------------------------ */
/* World                                                               */
/* ------------------------------------------------------------------ */

export function buildWorld(scene) {
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);

  const glowTex = TX.makeGlowTexture();
  const M = createMaterials();
  const colliders = [];
  const colliderObjects = [];
  const interactables = [];
  const leds = [];
  const hints = new Map();
  const screens = [];
  const npcs = [];
  const kbMat = texMat(TX.makeKeyboardTexture(), { roughness: 0.6 });
  const logoMat = texMat(TX.makeLabelTexture('alorika', { width: 256, height: 52, bg: '#1b1f26', fg: '#c9d1dd', size: 30 }), { basic: true });

  const addLed = (parent, pos, opts = {}) => {
    const led = new Led(parent, pos, { ...opts, glowTex });
    leds.push(led);
    return led;
  };
  const addHint = (id, parent, pos, radius, normal) => {
    const h = new Hint(parent, pos, radius, normal, glowTex);
    hints.set(id, h);
    return h;
  };
  const register = (objects, action, label, { station = null, mode = 'explore', range = 3.4 } = {}) => {
    const list = Array.isArray(objects) ? objects : [objects];
    const entry = { objects: list, action, label, station, mode, range };
    for (const o of list) {
      keep(o);
      o.userData.entry = entry;
    }
    interactables.push(entry);
    return entry;
  };
  const addScreen = (mode, data = {}, zone = null) => {
    const s = new TX.ScreenTexture({ mode, data });
    s.zone = zone;
    screens.push(s);
    return s;
  };
  const screenMat = (s) => new THREE.MeshBasicMaterial({ map: s.texture, toneMapped: false });
  const hitbox = (parent, w, h, d, x, y, z) => {
    const m = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ visible: false }));
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  /** Marks an object as a movement blocker. `temp` objects exist only to measure their bounds. */
  const solid = (obj, temp = false) => {
    colliderObjects.push(obj);
    if (temp) obj.userData.tempCollider = true;
    return obj;
  };

  /* ---------------- floors, ceiling, walls ---------------- */

  const floorFor = (zoneKey, mat) => {
    const b = ZONES[zoneKey].bounds;
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
    root.add(m);
  };
  floorFor('hub', M.floorHub);
  floorFor('equipment', M.floorEquip);
  floorFor('cubicleA', M.floorCub);
  floorFor('cubicleB', M.floorCub);
  floorFor('hallway', M.floorHall);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(24.4, 22.4), M.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 3.2, -1);
  root.add(ceiling);

  const WALL_H = 3.2;
  const WALL_T = 0.2;
  const addWall = (x1, z1, x2, z2) => {
    const horizontal = z1 === z2;
    const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const w = horizontal ? len : WALL_T;
    const d = horizontal ? WALL_T : len;
    box(root, w, WALL_H, d, M.wall, cx, WALL_H / 2, cz);
    box(root, horizontal ? len : WALL_T + 0.03, 0.1, horizontal ? WALL_T + 0.03 : len, M.baseboard, cx, 0.05, cz);
    box(root, horizontal ? len : WALL_T + 0.02, 0.05, horizontal ? WALL_T + 0.02 : len, M.accent, cx, 1.05, cz);
    colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  };
  // outer shell
  addWall(-12, -12, 12, -12);
  addWall(-12, 10, 12, 10);
  addWall(-12, -12, -12, 10);
  addWall(12, -12, 12, 10);
  // dividers between rooms
  addWall(0, -12, 0, -2);
  addWall(0, 2, 0, 10);
  // hallway walls with door gaps at x = -6 and x = 6 (2 m wide)
  for (const zw of [-2, 2]) {
    addWall(-12, zw, -7, zw);
    addWall(-5, zw, 5, zw);
    addWall(7, zw, 12, zw);
    for (const dx of [-6, 6]) {
      box(root, 2, WALL_H - 2.3, WALL_T, M.wall, dx, 2.3 + (WALL_H - 2.3) / 2, zw);
      box(root, 0.08, 2.3, WALL_T + 0.06, M.doorFrame, dx - 1.0, 1.15, zw);
      box(root, 0.08, 2.3, WALL_T + 0.06, M.doorFrame, dx + 1.0, 1.15, zw);
      box(root, 2.08, 0.08, WALL_T + 0.06, M.doorFrame, dx, 2.3, zw);
    }
  }

  // ceiling light panels + brushed aluminum troffer bezels + soft floor light pools
  const lightSpots = [
    [-9, -9], [-3, -9], [-9, -5], [-3, -5],
    [-9, 4.5], [-3, 4.5], [-9, 8], [-3, 8],
    [3, 4.5], [9, 4.5], [3, 8], [9, 8],
    [-9, 0], [-3, 0], [3, 0], [9, 0]
  ];
  const poolMat = new THREE.MeshBasicMaterial({
    map: TX.makeLightPoolTexture(),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  for (const [x, z] of lightSpots) {
    box(root, 1.26, 0.02, 0.66, M.metal, x, 3.19, z);
    box(root, 1.18, 0.03, 0.58, M.lightPanel, x, 3.178, z);
    const pool = noRaycast(keep(new THREE.Mesh(cachedGeo('lightPool', () => new THREE.PlaneGeometry(3.4, 2.8)), poolMat)));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.004, z);
    root.add(pool);
  }
  for (const x of [2.5, 6, 9.5]) {
    box(root, 0.24, 0.02, 7.58, M.metal, x, 3.19, -7);
    box(root, 0.18, 0.03, 7.5, M.lightCool, x, 3.178, -7);
  }

  // sunlit 3rd-floor corporate skyline windows (Cubicle A/B south wall + Hallway east end)
  const skylineMat = texMat(TX.makeSkylineTexture(), { basic: true });
  const buildWindow = (x, y, z, w, h, rotY, panes = 3) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    root.add(wg);
    plane(wg, w - 0.12, h - 0.12, skylineMat, 0, 0, 0.01);
    const glass = keep(plane(wg, w - 0.12, h - 0.12, M.windowGlass, 0, 0, 0.028));
    noRaycast(glass);
    // aluminum perimeter frame + sill + vertical mullions
    box(wg, w, 0.06, 0.07, M.doorFrame, 0, h / 2, 0.025);
    box(wg, w + 0.08, 0.07, 0.12, M.doorFrame, 0, -h / 2, 0.045);
    box(wg, 0.06, h, 0.07, M.doorFrame, -w / 2, 0, 0.025);
    box(wg, 0.06, h, 0.07, M.doorFrame, w / 2, 0, 0.025);
    for (let i = 1; i < panes; i++) {
      const mx = -w / 2 + (w * i) / panes;
      box(wg, 0.04, h - 0.08, 0.055, M.doorFrame, mx, 0, 0.03);
    }
  };
  buildWindow(-8.6, 2.15, 9.88, 4.6, 1.38, Math.PI, 3);
  buildWindow(-3.4, 2.15, 9.88, 4.6, 1.38, Math.PI, 3);
  buildWindow(3.4, 2.15, 9.88, 4.6, 1.38, Math.PI, 3);
  buildWindow(8.6, 2.15, 9.88, 4.6, 1.38, Math.PI, 3);
  buildWindow(11.88, 1.85, 0, 2.7, 1.55, -Math.PI / 2, 2);

  // Soft warm daylight floor bounce pools in front of panoramic skyline windows
  const sunPoolMat = new THREE.MeshBasicMaterial({
    map: TX.makeSunPoolTexture(),
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const addSunPool = (x, z, w, d, rotY = 0) => {
    const p = keep(new THREE.Mesh(cachedGeo(`sunp:${w}:${d}`, () => new THREE.PlaneGeometry(w, d)), sunPoolMat));
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = rotY;
    p.position.set(x, 0.005, z);
    noRaycast(p);
    root.add(p);
  };
  for (const wx of [-8.6, -3.4, 3.4, 8.6]) addSunPool(wx, 8.55, 4.3, 2.5, Math.PI);
  addSunPool(10.55, 0, 2.6, 2.5, Math.PI / 2);

  // Brushed-stainless doorway floor threshold plates (jambs & lintel are built in the hallway wall pass above)
  const buildDoorTrim = (x, z) => {
    box(root, 1.94, 0.008, 0.24, M.metal, x, 0.004, z);
  };
  buildDoorTrim(-6, -2);
  buildDoorTrim(6, -2);
  buildDoorTrim(-6, 2);
  buildDoorTrim(6, 2);

  // live real-time analog wall clocks (Hallway + IT Support Hub)
  const wallClock = new TX.WallClockTexture();
  const clockMat = new THREE.MeshBasicMaterial({ map: wallClock.texture, toneMapped: false });
  const mountClock = (x, y, z, rotY) => {
    const cg = keep(new THREE.Group());
    cg.position.set(x, y, z);
    cg.rotation.y = rotY;
    root.add(cg);
    const rim = cyl(cg, 0.21, 0.21, 0.035, M.plasticDark, 0, 0, 0.018, 24);
    rim.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(cachedGeo('clockFace', () => new THREE.CircleGeometry(0.195, 24)), clockMat);
    face.position.z = 0.037;
    cg.add(face);
  };
  mountClock(0, 2.45, -1.89, 0);
  mountClock(-11.89, 2.45, -7.6, Math.PI / 2);

  // door signs (hallway side)
  const doorSign = (title, sub, color, x, z, rotY) => {
    const mat = texMat(TX.makeRoomSignTexture(title, sub, color), { basic: true });
    plane(root, 1.1, 0.275, mat, x, 2.68, z, rotY);
  };
  doorSign('IT Support Hub', 'Senior Tech · OJT Desk', ZONES.hub.color, -6, -1.885, 0);
  doorSign('Equipment Room', 'Servers · Spares · RMA', ZONES.equipment.color, 6, -1.885, 0);
  doorSign('Cubicle A', 'Telco Care · Floor 3', ZONES.cubicleA.color, -6, 1.885, Math.PI);
  doorSign('Cubicle B', 'Billing Support · Floor 3', ZONES.cubicleB.color, 6, 1.885, Math.PI);

  const posterMats = new Map();
  const poster = (kind, x, y, z, rotY, w = 0.75, h = 1.0) => {
    if (!posterMats.has(kind)) posterMats.set(kind, texMat(TX.makePosterTexture(kind), { roughness: 0.65 }));
    box(root, w + 0.04, h + 0.04, 0.02, M.plasticDark, x - Math.sin(rotY) * 0.005, y, z - Math.cos(rotY) * 0.005).rotation.y = rotY;
    plane(root, w, h, posterMats.get(kind), x + Math.sin(rotY) * 0.006, y, z + Math.cos(rotY) * 0.006, rotY);
  };

  /* ---------------- hallway ---------------- */
  const ojtPoster = new TX.OjtPosterTexture();
  box(root, 0.79, 1.04, 0.02, M.plasticDark, -2.6, 1.6, -1.89);
  keep(plane(root, 0.75, 1.0, texMat(ojtPoster.texture, { roughness: 0.65 }), -2.6, 1.6, -1.879, 0));
  poster('values', 2.6, 1.6, -1.885, 0);
  poster('osi', 0, 1.6, 1.885, Math.PI);
  // Hallway Floor 3 Architectural Directory Plaque (centered under the live analog clock)
  box(root, 1.29, 0.665, 0.025, M.doorFrame, 0, 1.56, -1.89);
  plane(root, 1.25, 0.625, texMat(TX.makeFloorDirTexture(), { roughness: 0.4 }), 0, 1.56, -1.875, 0);
  // Hallway Floor 3 Shift Notice Corkboard (south wall, balanced opposite Values poster)
  box(root, 1.19, 0.89, 0.03, M.wood, 2.6, 1.6, 1.89);
  const corkboard = plane(root, 1.12, 0.82, texMat(TX.makeCorkboardTexture(), { roughness: 0.88 }), 2.6, 1.6, 1.872, Math.PI);
  register(corkboard, 'deco:corkboard', 'Floor 3 Notice Corkboard', { range: 3.4 });
  buildPlant(root, M, -11.4, 1.4);
  buildPlant(root, M, 11.4, -1.4);
  colliders.push({ minX: -11.7, maxX: -11.1, minZ: 1.1, maxZ: 1.7 }, { minX: 11.1, maxX: 11.7, minZ: -1.7, maxZ: -1.1 });
  // bench
  const bench = new THREE.Group();
  bench.position.set(-2.6, 0, 1.55);
  root.add(bench);
  box(bench, 1.6, 0.06, 0.42, M.wood, 0, 0.45, 0);
  box(bench, 0.06, 0.42, 0.38, M.metalDark, -0.7, 0.21, 0);
  box(bench, 0.06, 0.42, 0.38, M.metalDark, 0.7, 0.21, 0);
  colliders.push({ minX: -3.45, maxX: -1.75, minZ: 1.3, maxZ: 1.9 });
  // shared office multifunction printer (hallway south-east)
  const printer = keep(new THREE.Group());
  printer.position.set(9.4, 0, 1.48);
  printer.rotation.y = Math.PI;
  root.add(printer);
  box(printer, 0.72, 0.68, 0.58, M.plasticLight, 0, 0.34, 0);
  box(printer, 0.66, 0.14, 0.02, M.plasticMid, 0, 0.24, 0.295);
  box(printer, 0.66, 0.14, 0.02, M.plasticMid, 0, 0.44, 0.295);
  box(printer, 0.74, 0.18, 0.6, M.plasticDark, 0, 0.77, 0);
  box(printer, 0.74, 0.04, 0.58, M.plasticLight, 0, 0.88, 0);
  box(printer, 0.22, 0.06, 0.02, M.glassDark, 0.2, 0.78, 0.305).rotation.x = -0.35;
  box(printer, 0.24, 0.02, 0.18, M.paper, -0.14, 0.69, 0.14);
  addLed(printer, V(0.3, 0.8, 0.308), { size: 0.008, color: 'amber', mode: 'blink', rate: 1.2 });
  register(printer, 'deco:printer', 'Floor 3 Shared Printer', { range: 3.0 });
  colliders.push({ minX: 8.98, maxX: 9.82, minZ: 1.12, maxZ: 1.88 });
  // exit sign
  plane(root, 0.6, 0.2, texMat(TX.makeLabelTexture('EXIT →', { bg: '#0d7a3a', size: 34 }), { basic: true }), -11.885, 2.5, 0, Math.PI / 2);

  /* ---------------- IT SUPPORT HUB ---------------- */
  // backlit wall sign
  box(root, 4.5, 1.5, 0.08, M.plasticDark, -6, 2.15, -11.86);
  plane(root, 4.3, 1.344, texMat(TX.makeHubSignTexture(), { basic: true }), -6, 2.15, -11.815);
  box(root, 4.5, 0.03, 0.03, M.ledStrip, -6, 2.92, -11.8);
  box(root, 4.5, 0.03, 0.03, M.ledStrip, -6, 1.38, -11.8);

  // whiteboard
  box(root, 2.3, 1.2, 0.04, M.metal, -1.9, 1.6, -11.88);
  const wbMat = texMat(TX.makeWhiteboardTexture(), { roughness: 0.72 });
  const whiteboard = plane(root, 2.2, 1.1, wbMat, -1.9, 1.6, -11.855);
  box(root, 1.2, 0.03, 0.08, M.metal, -1.9, 1.0, -11.82);
  register(whiteboard, 'deco:whiteboard', 'Read the OJT Golden Rules', { range: 5 });

  poster('safety', -11.885, 1.6, -9.5, Math.PI / 2);
  poster('values', -11.885, 1.6, -5.2, Math.PI / 2);
  // East wall z=-4.3 reserved for Claude's Wall-Mounted TV (COLLAB.md); mount OSI poster north of OJT desk
  poster('osi', -0.115, 1.6, -10.2, -Math.PI / 2);

  // Uncle Dags' desk (monitor against the west wall)
  const marcoDesk = new THREE.Group();
  marcoDesk.position.set(-10.9, 0, -7.6);
  marcoDesk.rotation.y = Math.PI / 2;
  root.add(marcoDesk);
  buildDesk(marcoDesk, M, { width: 1.8 });
  const marcoScreen = addScreen('terminal', {}, 'hub');
  const marcoStand = buildMonitorStand(marcoDesk, M, -0.35, -0.08);
  marcoStand.userData.keep = false;
  const marcoMon = buildMonitorPanel(M, screenMat(marcoScreen), glowTex, leds, logoMat);
  marcoMon.group.position.set(-0.35, 1.11, -0.06);
  marcoMon.group.userData.keep = false;
  marcoDesk.add(marcoMon.group);
  const marcoScreen2 = addScreen('queue', { tickets: [], user: 'Dags' }, 'hub');
  buildMonitorStand(marcoDesk, M, 0.35, -0.08).userData.keep = false;
  const marcoMon2 = buildMonitorPanel(M, screenMat(marcoScreen2), glowTex, leds, logoMat);
  marcoMon2.group.position.set(0.35, 1.11, -0.06);
  marcoMon2.group.rotation.y = -0.25;
  marcoMon2.group.userData.keep = false;
  marcoDesk.add(marcoMon2.group);
  buildKeyboardMouse(marcoDesk, M, kbMat, -0.1, 0.15);
  // Uncle Dags' signature white & Alorika-orange coffee mug
  cyl(marcoDesk, 0.04, 0.035, 0.1, M.paper, 0.62, 0.8, 0.15, 12);
  cyl(marcoDesk, 0.041, 0.039, 0.028, M.mug, 0.62, 0.815, 0.15, 12);
  box(marcoDesk, 0.3, 0.01, 0.22, M.paper, 0.45, 0.755, 0.12).rotation.y = 0.2;
  const marcoPlate = texMat(TX.makeNameplateTexture('Sir Uncle Dags', 'OJT Mentor · Senior Tech'), { basic: true });
  const plateBlock = box(marcoDesk, 0.3, 0.07, 0.04, M.plasticDark, 0.62, 0.785, 0.3);
  plateBlock.rotation.x = -0.3;
  plane(marcoDesk, 0.28, 0.07, marcoPlate, 0.62, 0.79, 0.322).rotation.x = -0.3;
  solid(hitbox(marcoDesk, 1.8, 0.8, 0.75, 0, 0.4, 0), true);

  // Uncle Dags himself (swivels on his chair to face the player; salt-and-pepper hair matches guide.js)
  const marco = makePerson({ shirt: 0x1b2f5e, pants: 0x262a30, skin: 0xc68e65, hair: 0x4b4a50, glasses: true, seated: true });
  for (const sx of [-0.118, 0.118]) {
    const temple = box(marco.head, 0.018, 0.048, 0.042, M.shelf, sx, 0.03, 0.02);
    temple.raycast = () => {};
  }
  buildChair(marco.group, M, 0, -0.02, 0);
  marco.group.position.set(-9.95, 0, -7.6);
  marco.group.rotation.y = -Math.PI / 2;
  root.add(marco.group);
  colliders.push({ minX: -10.35, maxX: -9.55, minZ: -8.0, maxZ: -7.2 });
  npcs.push({ ...marco, name: 'marco', turnBody: true, typing: true, baseYaw: -Math.PI / 2, lookRange: 6.5 });
  register(marco.group, 'npc:marco', 'Talk to Sir Uncle Dags (OJT Mentor)', { range: 3.6 });
  const marcoTag = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: TX.makeLabelTexture('Sir Uncle Dags · OJT Mentor', { width: 512, height: 80, bg: 'rgba(11,23,48,0.85)', size: 32 }), depthWrite: false, transparent: true, toneMapped: false })
  );
  marcoTag.scale.set(0.95, 0.15, 1);
  marcoTag.position.set(-9.95, 2.05, -7.6);
  marcoTag.raycast = () => {};
  root.add(marcoTag);

  // OJT desk (player's own)
  const ojtDesk = new THREE.Group();
  ojtDesk.position.set(-1.0, 0, -7.6);
  ojtDesk.rotation.y = -Math.PI / 2;
  root.add(ojtDesk);
  buildDesk(ojtDesk, M, { width: 1.6 });
  const ojtScreen = addScreen('queue', { tickets: [], user: 'Trainee' }, 'hub');
  buildMonitorStand(ojtDesk, M, 0, -0.08).userData.keep = false;
  const ojtMon = buildMonitorPanel(M, screenMat(ojtScreen), glowTex, leds, logoMat);
  ojtMon.group.position.set(0, 1.11, -0.06);
  ojtDesk.add(ojtMon.group);
  buildKeyboardMouse(ojtDesk, M, kbMat, -0.05, 0.15);
  buildChair(ojtDesk, M, 0, 0.75, Math.PI);
  const ojtPlateMat = texMat(TX.makeNameplateTexture('OJT Trainee', 'IT Support · Day 1'), { basic: true });
  box(ojtDesk, 0.3, 0.07, 0.04, M.plasticDark, -0.6, 0.785, 0.3).rotation.x = -0.3;
  plane(ojtDesk, 0.28, 0.07, ojtPlateMat, -0.6, 0.79, 0.322).rotation.x = -0.3;
  const ojtHit = hitbox(ojtDesk, 1.6, 1.3, 0.75, 0, 0.65, 0);
  register(ojtHit, 'ojt:desk', 'Your OJT desk — open the Ticket Queue', { range: 3.4 });
  solid(ojtHit);

  // coffee corner
  const coffee = new THREE.Group();
  coffee.position.set(-11.5, 0, -3.6);
  root.add(coffee);
  box(coffee, 0.6, 0.9, 1.6, M.wood, 0, 0.45, 0);
  box(coffee, 0.62, 0.04, 1.62, M.plasticLight, 0, 0.92, 0);
  const machine = new THREE.Group();
  coffee.add(machine);
  box(machine, 0.3, 0.42, 0.3, M.plasticDark, 0, 1.15, -0.35);
  box(machine, 0.22, 0.1, 0.02, M.metal, 0.151, 1.25, -0.35).rotation.y = Math.PI / 2;
  cyl(machine, 0.04, 0.035, 0.09, M.mug, 0.05, 0.985, -0.35, 12);
  addLed(machine, V(0.152, 1.32, -0.28), { size: 0.01, color: 'green', normal: V(1, 0, 0) });
  register(machine, 'deco:coffee', 'Coffee machine', { range: 3 });
  // interactive cold water dispenser (with hot/cold taps & paper cup stack)
  const waterCooler = keep(new THREE.Group());
  waterCooler.position.set(0, 0, 0.4);
  coffee.add(waterCooler);
  cyl(waterCooler, 0.14, 0.14, 0.38, M.water, 0, 1.13, 0, 16);
  box(waterCooler, 0.3, 0.14, 0.3, M.plasticLight, 0, 0.99, 0);
  box(waterCooler, 0.025, 0.03, 0.03, M.red, 0.155, 0.99, -0.05);
  box(waterCooler, 0.025, 0.03, 0.03, M.blue, 0.155, 0.99, 0.05);
  cyl(waterCooler, 0.034, 0.028, 0.13, M.paper, 0.04, 1.005, 0.25, 10);
  register(waterCooler, 'deco:water', 'Cold Water Dispenser', { range: 3 });
  // Framed "IT FUEL STATION" pantry sign on west wall above the coffee & hydration counter
  box(root, 0.025, 0.69, 1.19, M.plasticDark, -11.89, 1.72, -3.6);
  plane(root, 1.15, 0.648, texMat(TX.makeCoffeeSignTexture(), { roughness: 0.55 }), -11.874, 1.72, -3.6, Math.PI / 2);
  solid(hitbox(coffee, 0.6, 0.9, 1.6, 0, 0.45, 0), true);

  buildPlant(root, M, -11.3, -11.3);
  buildPlant(root, M, -3.6, -11.3);
  colliders.push({ minX: -11.65, maxX: -10.95, minZ: -11.65, maxZ: -10.95 });
  colliders.push({ minX: -3.95, maxX: -3.25, minZ: -11.65, maxZ: -10.95 });

  // lounge sofa
  const sofa = keep(new THREE.Group());
  sofa.position.set(-7.4, 0, -11.35);
  root.add(sofa);
  box(sofa, 1.8, 0.4, 0.8, M.sofa, 0, 0.2, 0);
  box(sofa, 1.8, 0.5, 0.18, M.sofa, 0, 0.6, -0.31);
  box(sofa, 0.18, 0.55, 0.8, M.sofa, -0.86, 0.35, 0);
  box(sofa, 0.18, 0.55, 0.8, M.sofa, 0.86, 0.35, 0);
  register(sofa, 'deco:sofa', 'IT Hub Lounge Sofa', { range: 3.2 });
  colliders.push({ minX: -8.35, maxX: -6.45, minZ: -11.8, maxZ: -10.9 });

  /* ---------------- EQUIPMENT & SERVER ROOM ---------------- */
  // Center T568B poster right behind the reserved RJ45 Crimping Station (x=9.9, z=-6.8)
  poster('t568b', 11.885, 1.65, -6.8, -Math.PI / 2);
  poster('safety', 11.885, 1.6, -3.8, -Math.PI / 2);
  // PC Hardware Anatomy poster mounted above Claude's reserved South-West PC Disassembly bench
  poster('pc-anatomy', 3.0, 1.85, -2.115, Math.PI);
  // Overhead steel cable ladder trays running across the server racks & vertical cable drops
  box(root, 6.4, 0.08, 0.3, M.metalDark, 6, 2.55, -11.1);
  for (const x of [3.4, 8.6]) box(root, 0.05, 0.65, 0.05, M.metalDark, x, 2.9, -11.1);
  for (const rx of [3.8, 4.92, 6, 7.08, 8.2]) {
    cyl(root, 0.028, 0.028, 0.56, M.cableBlue, rx - 0.06, 2.27, -11.06, 8);
    cyl(root, 0.02, 0.02, 0.56, M.cableYellow, rx + 0.05, 2.27, -11.06, 8);
  }
  box(root, 0.28, 0.06, 6.2, M.metalDark, 6, 2.75, -8.0);
  for (let z = -10.8; z <= -5.2; z += 0.6) box(root, 0.26, 0.02, 0.03, M.metal, 6, 2.74, z);
  // Fire extinguisher mounted beside the Equipment Room doorway
  const ext = new THREE.Group();
  ext.position.set(4.65, 0, -2.28);
  root.add(ext);
  cyl(ext, 0.085, 0.085, 0.46, M.red, 0, 0.26, 0, 14);
  cyl(ext, 0.04, 0.085, 0.08, M.red, 0, 0.53, 0, 14);
  cyl(ext, 0.025, 0.025, 0.08, M.metal, 0, 0.6, 0, 10);
  box(ext, 0.11, 0.025, 0.025, M.plasticDark, 0.05, 0.63, 0);
  colliders.push({ minX: 4.48, maxX: 4.82, minZ: -2.45, maxZ: -2.1 });

  // decorative server cabinets (dark perforated anodized mesh doors)
  const ventMat = texMat(TX.makeVentTexture(), { roughness: 0.5 });
  for (const x of [3.8, 4.92, 7.08, 8.2]) {
    const cab = new THREE.Group();
    cab.position.set(x, 0, -11.0);
    root.add(cab);
    box(cab, 0.6, 2.0, 0.9, M.rack, 0, 1.0, 0);
    plane(cab, 0.52, 1.82, M.serverMesh, 0, 1.0, 0.452);
    for (let i = 0; i < 6; i++) {
      addLed(cab, V(-0.2, 0.4 + i * 0.25, 0.46), { size: 0.008, color: i % 3 === 0 ? 'blue' : 'green', mode: 'blink', rate: 0.6 + Math.random() * 2.5 });
    }
    solid(cab.children[0]);
  }

  // main rack with the access switch (Ticket #103)
  const rackG = new THREE.Group();
  rackG.position.set(6, 0, -11.0);
  root.add(rackG);
  box(rackG, 0.02, 2.0, 0.9, M.rack, -0.29, 1.0, 0);
  box(rackG, 0.02, 2.0, 0.9, M.rack, 0.29, 1.0, 0);
  box(rackG, 0.6, 0.04, 0.9, M.rack, 0, 1.98, 0);
  box(rackG, 0.6, 0.04, 0.9, M.rack, 0, 0.02, 0);
  box(rackG, 0.58, 2.0, 0.02, M.rack, 0, 1.0, -0.44);
  for (const x of [-0.255, 0.255]) {
    box(rackG, 0.03, 1.92, 0.03, M.metal, x, 1.0, 0.42);
    for (let k = 0; k < 40; k++) box(rackG, 0.008, 0.008, 0.002, M.portBlack, x, 0.06 + k * 0.047, 0.4365);
  }
  solid(rackG.children[0]);
  solid(rackG.children[1]);
  // patch panel
  box(rackG, 0.48, 0.044, 0.1, M.metalDark, 0, 1.62, 0.38);
  const ppX = [];
  for (let k = 0; k < 14; k++) {
    const x = -0.19 + k * 0.03;
    ppX.push(x);
    box(rackG, 0.016, 0.013, 0.004, M.portBlack, x, 1.62, 0.432);
  }
  plane(rackG, 0.46, 0.012, texMat(TX.makeLabelTexture('PATCH PANEL  A1–A14', { width: 512, height: 32, bg: '#2a3039', size: 20 }), { basic: true }), 0, 1.6345, 0.4305);
  // cable manager
  box(rackG, 0.48, 0.044, 0.08, M.plasticDark, 0, 1.565, 0.39);
  box(rackG, 0.42, 0.008, 0.002, M.portBlack, 0, 1.565, 0.4305);
  // the switch
  const sw = new THREE.Group();
  rackG.add(sw);
  box(sw, 0.48, 0.07, 0.35, M.plasticLight, 0, 1.44, 0.255);
  box(sw, 0.48, 0.07, 0.004, M.plasticMid, 0, 1.44, 0.431);
  box(sw, 0.03, 0.07, 0.01, M.metal, -0.255, 1.44, 0.428);
  box(sw, 0.03, 0.07, 0.01, M.metal, 0.255, 1.44, 0.428);
  const lcd = new TX.LcdTexture();
  plane(sw, 0.08, 0.026, new THREE.MeshBasicMaterial({ map: lcd.texture, toneMapped: false }), -0.17, 1.447, 0.4335);
  plane(sw, 0.08, 0.012, texMat(TX.makeLabelTexture('ALK-SW01', { width: 256, height: 40, bg: '#2c323c', size: 24 }), { basic: true }), -0.17, 1.42, 0.4335);
  plane(sw, 0.06, 0.01, texMat(TX.makeLabelTexture('PWR  SYS  UPL', { width: 256, height: 40, bg: '#2c323c', size: 24 }), { basic: true }), -0.09, 1.425, 0.4335);
  const swLeds = {
    pwr: addLed(sw, V(-0.108, 1.452, 0.4345), { size: 0.0065 }),
    sys: addLed(sw, V(-0.09, 1.452, 0.4345), { size: 0.0065 }),
    upl: addLed(sw, V(-0.072, 1.452, 0.4345), { size: 0.0065 }),
    ports: []
  };
  const portX = (i) => -0.04 + i * 0.03;
  const PORT_Y = 1.435;
  const switchPorts = [];
  for (let i = 0; i < 8; i++) {
    const p = box(sw, 0.022, 0.018, 0.006, M.portBlack, portX(i), PORT_Y, 0.433);
    switchPorts.push(p);
    swLeds.ports.push(addLed(sw, V(portX(i), 1.461, 0.4345), { size: 0.005 }));
  }
  plane(sw, 0.24, 0.012, texMat(TX.makePortStripTexture(8), { basic: true }), portX(3.5), 1.414, 0.4336);
  // power rocker
  box(sw, 0.026, 0.04, 0.008, M.portBlack, 0.215, 1.44, 0.434);
  const rocker = keep(new THREE.Group());
  rocker.position.set(0.215, 1.44, 0.438);
  sw.add(rocker);
  box(rocker, 0.018, 0.03, 0.01, M.red, 0, 0, 0);
  box(rocker, 0.004, 0.01, 0.0015, std(0xffffff, 0.4), 0, 0.007, 0.0055);
  plane(sw, 0.03, 0.009, texMat(TX.makeLabelTexture('POWER', { width: 128, height: 36, bg: '#2c323c', size: 22 }), { basic: true }), 0.215, 1.468, 0.4336);
  // servers + UPS
  const serverLeds = [];
  for (const [y, h] of [[1.3, 0.088], [1.19, 0.088], [1.0, 0.13]]) {
    box(rackG, 0.48, h, 0.7, M.metalDark, 0, y, 0.08);
    plane(rackG, 0.3, h * 0.8, ventMat, 0.07, y, 0.431);
    for (let k = 0; k < 4; k++) box(rackG, 0.07, 0.022, 0.004, M.plasticMid, -0.19 + (k % 2) * 0.075, y + (k < 2 ? 0.015 : -0.015), 0.432);
    addLed(rackG, V(0.21, y + 0.02, 0.433), { size: 0.006, color: 'green' });
    serverLeds.push(addLed(rackG, V(0.21, y - 0.01, 0.433), { size: 0.006 }));
  }
  for (const y of [0.78, 0.6]) box(rackG, 0.48, 0.13, 0.004, M.plasticDark, 0, y, 0.43);
  box(rackG, 0.48, 0.18, 0.6, M.plasticDark, 0, 0.3, 0.13);
  plane(rackG, 0.46, 0.17, texMat(TX.makeUpsTexture(), { basic: true }), 0, 0.3, 0.431);
  addLed(rackG, V(0.2, 0.36, 0.433), { size: 0.007, color: 'green' });
  // static patch cables: switch port i -> patch panel port above it
  const PP_Y = 1.62;
  const plugRJ = (color) => ({ w: 0.013, h: 0.011, len: 0.022, tip: M.plugClear, body: std(color, 0.5) });
  const patchColors = { 0: 0x2f6bff, 1: 0x2f6bff, 2: 0x3fbf5a, 4: 0x9aa3ae, 5: 0xf0f0f0, 6: 0x2f6bff };
  for (const [iStr, color] of Object.entries(patchColors)) {
    const i = Number(iStr);
    const x = portX(i);
    const c = new Cable(rackG, { color, radius: 0.0028, plugStart: plugRJ(color), plugEnd: plugRJ(color), segments: 32 });
    const n = V(0, 0, 1);
    const pp = seat(V(x, PP_Y, 0.434), n, 0.022);
    const sp = seat(V(x, PORT_Y, 0.436), n, 0.022);
    c.setPoints([pp[1], pp[0], V(x + 0.01, 1.54, 0.5 + (i % 2) * 0.01), sp[0], sp[1]]);
    for (const o of c.objects) o.userData.keep = false;
  }
  // the loose yellow uplink cable
  const uplink = new Cable(rackG, { color: 0xffd21f, radius: 0.0032, plugStart: plugRJ(0xffd21f), plugEnd: plugRJ(0xffd21f), segments: 48 });
  const uplinkStart = seat(V(portX(3), PP_Y, 0.434), V(0, 0, 1), 0.022);
  const P4 = V(portX(3), PORT_Y, 0.436);
  const uplinkPaths = {
    loose: [uplinkStart[1], uplinkStart[0], V(0.065, 1.58, 0.56), V(0.1, 1.46, 0.61), V(0.115, 1.36, 0.59), V(0.1, 1.31, 0.56)],
    held: [uplinkStart[1], uplinkStart[0], V(0.07, 1.58, 0.56), V(0.09, 1.55, 0.61), V(0.095, 1.51, 0.6), V(0.09, 1.495, 0.565)],
    port4: [uplinkStart[1], uplinkStart[0], V(0.07, 1.56, 0.53), V(0.055, 1.49, 0.54), ...seat(P4, V(0, 0, 1), 0.022)]
  };
  uplink.setPoints(uplinkPaths.loose);
  const rackHit = hitbox(rackG, 0.64, 2.0, 1.0, 0, 1.0, 0.02);
  register(rackHit, 'rack:inspect', 'Inspect the access switch (ALK-SW01)', { station: 'rack', mode: 'explore', range: 3.4 });
  hitProxy(rocker, 0.036, 0.05, 0.03);
  register(rocker, 'rack:power', 'Switch power button', { station: 'rack', mode: 'workbench' });
  register([...uplink.objects, hitProxy(uplink.plugEnd, 0.04, 0.04, 0.05)], 'rack:uplink', 'Loose uplink patch cable', { station: 'rack', mode: 'workbench' });
  [3, 7].forEach((i) =>
    register([switchPorts[i], hitProxy(sw, 0.028, 0.026, 0.024, portX(i), PORT_Y, 0.446)], `rack:port:${i + 1}`, `Port ${i + 1}`, { station: 'rack', mode: 'workbench' })
  );
  addHint('rack:power', sw, V(0.215, 1.44, 0.445), 0.028, Z_AXIS);
  addHint('rack:uplink', rackG, V(0.1, 1.31, 0.565), 0.03, Z_AXIS);
  addHint('rack:port:4', sw, V(portX(3), PORT_Y, 0.44), 0.022, Z_AXIS);

  const rack = {
    key: 'rack',
    ticketId: '103',
    zone: 'equipment',
    title: 'Equipment Room — Access Switch ALK-SW01',
    group: rackG,
    lcd,
    poweredOn: true,
    viewDefs: {
      front: { label: 'Rack View', pos: V(0.0, 1.48, 1.7), target: V(0, 1.3, 0.3) },
      switch: { label: 'Switch Close-Up', pos: V(0.05, 1.47, 0.96), target: V(0.05, 1.437, 0.43) }
    },
    defaultView: 'switch',
    setPower(on) {
      this.poweredOn = on;
      const from = rocker.rotation.x;
      const to = on ? -0.3 : 0.3;
      tween(0.15, (k) => {
        rocker.rotation.x = from + (to - from) * k;
      });
    },
    setLeds(state) {
      const occupied = [0, 1, 2, 4, 5, 6];
      const all = [swLeds.pwr, swLeds.sys, swLeds.upl, ...swLeds.ports];
      if (state === 'off') {
        all.forEach((l) => l.set('off'));
        serverLeds.forEach((l) => l.set('amber', 'blink', 4));
        lcd.set('', '', '#000', false);
        return;
      }
      if (state === 'booting') {
        all.forEach((l) => l.set('amber', 'solid'));
        swLeds.pwr.set('green');
        lcd.set('ALK-SW01', 'BOOTING...', '#ffd27a');
        return;
      }
      swLeds.pwr.set('green');
      if (state === 'degraded') {
        swLeds.sys.set('amber', 'blink', 1.2);
        swLeds.upl.set('red');
        swLeds.ports.forEach((l, i) => l.set(occupied.includes(i) ? 'amber' : 'off', 'blink', 1 + Math.random() * 2));
        serverLeds.forEach((l) => l.set('amber', 'blink', 1.5));
        lcd.set('ALK-SW01', 'UPLINK DOWN!', '#ffb020');
      } else if (state === 'noUplink') {
        swLeds.sys.set('green');
        swLeds.upl.set('red', 'blink', 1.5);
        swLeds.ports.forEach((l, i) => l.set(occupied.includes(i) ? 'amber' : 'off', 'blink', 1 + Math.random() * 2));
        serverLeds.forEach((l) => l.set('amber', 'blink', 1.5));
        lcd.set('ALK-SW01', 'P4 UPLINK: DOWN', '#ff6b6b');
      } else if (state === 'allGreen') {
        swLeds.sys.set('green');
        swLeds.upl.set('green', 'flicker');
        swLeds.ports.forEach((l, i) => l.set(occupied.includes(i) || i === 3 ? 'green' : 'off', 'flicker'));
        serverLeds.forEach((l) => l.set('green', 'flicker'));
        lcd.set('ALK-SW01', 'ALL LINKS UP ✓', '#5dffa0');
      }
    },
    setUplink(state) {
      uplink.setPoints(uplinkPaths[state]);
    },
    reset() {
      this.setPower(true);
      this.setLeds('degraded');
      this.setUplink('loose');
    }
  };
  rack.setLeds('degraded');
  rack.setPower(true);

  // spare-parts shelving (west wall of the equipment room)
  const shelfG = new THREE.Group();
  shelfG.position.set(0.45, 0, -7.6);
  shelfG.rotation.y = Math.PI / 2;
  root.add(shelfG);
  const SHELF_LEN = 2.6;
  const levels = [0.12, 0.56, 1.0, 1.44, 1.88];
  for (const sx of [-SHELF_LEN / 2, SHELF_LEN / 2]) {
    for (const sz of [-0.23, 0.23]) box(shelfG, 0.035, 1.95, 0.035, M.shelf, sx, 0.975, sz);
  }
  for (const y of levels) box(shelfG, SHELF_LEN, 0.025, 0.5, M.shelf, 0, y, 0);
  plane(shelfG, 0.9, 0.16, texMat(TX.makeLabelTexture('IT SPARES', { width: 512, height: 90, bg: '#19c2b5', fg: '#062a28', size: 56 }), { basic: true }), 0, 1.79, 0.256);
  solid(hitbox(shelfG, SHELF_LEN + 0.05, 1.9, 0.52, 0, 0.95, 0), true);
  const crate = (label, x, y, w = 0.42, h = 0.3, d = 0.4) => {
    const mat = std(0xffffff, 0.9, 0, { map: TX.makeBoxTexture(label) });
    box(shelfG, w, h, d, mat, x, y + h / 2 + 0.0125, 0);
  };
  crate('KEYBOARDS', -0.95, levels[0], 0.5, 0.36);
  crate('MOUSE x20', -0.35, levels[0]);
  crate('PSU 500W', 0.3, levels[0], 0.46, 0.38);
  crate('HDMI 2m', 0.95, levels[0]);
  crate('SSD 512GB', -1.0, levels[1], 0.36, 0.24);
  crate('RAM DDR4', 1.0, levels[2], 0.36, 0.24);
  crate('HEADSETS', -0.9, levels[3], 0.5, 0.34);
  crate('WEBCAMS', 0.1, levels[3]);
  crate('TONER', 0.85, levels[3], 0.4, 0.34);

  // spare 24" monitor (on its own little stand)
  const spare = keep(new THREE.Group());
  spare.position.set(-0.35, levels[2] + 0.0125, 0.02);
  shelfG.add(spare);
  box(spare, 0.24, 0.015, 0.18, M.plasticDark, 0, 0.0075, 0);
  box(spare, 0.05, 0.22, 0.025, M.plasticMid, 0, 0.11, -0.05);
  const spareScreen = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.15, metalness: 0.3 });
  const spareMon = buildMonitorPanel(M, spareScreen, glowTex, leds, logoMat);
  spareMon.powerLed.set('off');
  spareMon.group.position.set(0, 0.24, -0.02);
  spare.add(spareMon.group);
  plane(spare, 0.18, 0.05, texMat(TX.makeLabelTexture('SPARE 24"  ✔ TESTED', { width: 256, height: 70, bg: '#ffd21f', fg: '#1f2937', size: 26 }), { basic: true }), 0, 0.03, 0.1);
  register(spare, 'store:spare', 'Spare 24" Monitor', { range: 3.2 });
  addHint('store:spare', spare, V(0, 0.24, 0.07), 0.2, Z_AXIS);

  // Cat6 cable coils
  const cat6 = keep(new THREE.Group());
  cat6.position.set(0.45, levels[1] + 0.0125, 0.02);
  shelfG.add(cat6);
  const coilMat = std(0x2f6bff, 0.45);
  const coilGeo = cachedGeo('coil', () => new THREE.TorusGeometry(0.11, 0.016, 8, 28));
  for (let k = 0; k < 3; k++) {
    const coil = new THREE.Mesh(coilGeo, coilMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0, 0.018 + k * 0.03, 0);
    cat6.add(coil);
  }
  box(cat6, 0.03, 0.1, 0.03, std(0x111111, 0.6), 0.11, 0.05, 0);
  plane(cat6, 0.2, 0.05, texMat(TX.makeLabelTexture('CAT6 PATCH 3m', { width: 256, height: 64, bg: '#2f6bff', size: 28 }), { basic: true }), 0, 0.14, 0.12);
  const greyCoil = new THREE.Mesh(coilGeo, M.cableGrey);
  greyCoil.rotation.x = Math.PI / 2;
  greyCoil.position.set(0.95, levels[1] + 0.03, 0.02);
  shelfG.add(greyCoil);
  register(cat6, 'store:cat6', 'Cat6 LAN Cable (blue)', { range: 3.2 });
  addHint('store:cat6', cat6, V(0, 0.1, 0.14), 0.15, Z_AXIS);

  // Spare 8GB DDR4 RAM stick on top of the RAM DDR4 crate (Ticket #104)
  const spareRam = keep(new THREE.Group());
  spareRam.position.set(1.0, levels[2] + 0.255, 0.04);
  shelfG.add(spareRam);
  box(spareRam, 0.22, 0.01, 0.12, M.metal, 0, 0.005, 0);
  box(spareRam, 0.16, 0.008, 0.036, std(0x1450d8, 0.45, 0.15), 0, 0.014, 0);
  for (let k = 0; k < 4; k++) box(spareRam, 0.024, 0.004, 0.022, M.plasticDark, -0.054 + k * 0.036, 0.02, 0);
  box(spareRam, 0.15, 0.002, 0.006, std(0xe6b84c, 0.3, 0.8), 0, 0.011, 0.019);
  plane(spareRam, 0.2, 0.046, texMat(TX.makeLabelTexture('DDR4 8GB  ✔ TESTED', { width: 256, height: 64, bg: '#19c2b5', fg: '#062a28', size: 24 }), { basic: true }), 0, 0.045, 0.062);
  register(spareRam, 'store:ram', 'Spare 8GB DDR4 RAM', { range: 3.2 });
  addHint('store:ram', spareRam, V(0, 0.04, 0.08), 0.14, Z_AXIS);

  // RMA / e-waste bin
  const bin = keep(new THREE.Group());
  bin.position.set(0.75, 0, -4.4);
  root.add(bin);
  box(bin, 0.62, 0.04, 0.62, M.binYellow, 0, 0.02, 0);
  box(bin, 0.04, 0.7, 0.62, M.binYellow, -0.29, 0.35, 0);
  box(bin, 0.04, 0.7, 0.62, M.binYellow, 0.29, 0.35, 0);
  box(bin, 0.62, 0.7, 0.04, M.binYellow, 0, 0.35, -0.29);
  box(bin, 0.62, 0.7, 0.04, M.binYellow, 0, 0.35, 0.29);
  plane(bin, 0.5, 0.25, texMat(TX.makeBinLabelTexture(), { basic: true }), 0.312, 0.45, 0, Math.PI / 2);
  const binMonitor = buildMonitorPanel(M, new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.3 }), glowTex, leds, logoMat);
  binMonitor.powerLed.set('off');
  binMonitor.group.position.set(0, 0.55, 0.02);
  binMonitor.group.rotation.set(-0.5, 0.3, 0.15);
  binMonitor.group.visible = false;
  bin.add(binMonitor.group);
  const redCoil = new THREE.Mesh(coilGeo, std(0xd62828, 0.5));
  redCoil.rotation.x = Math.PI / 2 - 0.3;
  redCoil.position.set(-0.08, 0.6, -0.1);
  redCoil.visible = false;
  bin.add(redCoil);
  const binRam = keep(new THREE.Group());
  box(binRam, 0.16, 0.01, 0.04, std(0x8f1d24, 0.5), 0, 0, 0);
  binRam.position.set(0.12, 0.58, 0.1);
  binRam.rotation.set(0.2, 0.5, -0.3);
  binRam.visible = false;
  bin.add(binRam);
  register(bin, 'store:bin', 'RMA / E-Waste bin', { range: 3.2 });
  addHint('store:bin', bin, V(0, 0.75, 0), 0.32, V(0, 1, 0));
  colliders.push({ minX: 0.44, maxX: 1.06, minZ: -4.71, maxZ: -4.09 });

  // ESD repair table — interactive hardware workbench (Ticket #104: PC POST / RAM Swap)
  const table = new THREE.Group();
  table.position.set(9.8, 0, -4.2);
  root.add(table);
  box(table, 1.6, 0.04, 0.8, M.metalDark, 0, 0.88, 0);
  box(table, 1.5, 0.006, 0.7, M.esdMat, 0, 0.903, 0);
  for (const sx of [-0.75, 0.75]) for (const sz of [-0.35, 0.35]) box(table, 0.04, 0.88, 0.04, M.metal, sx, 0.44, sz);
  // Bench diagnostic monitor (left side of ESD mat)
  const screenBench = addScreen('postError', { user: 'Mika' }, 'equipment');
  const benchStand = buildMonitorStand(table, M, -0.46, -0.14);
  benchStand.position.y = 0.15;
  benchStand.userData.keep = false;
  const benchMon = buildMonitorPanel(M, screenMat(screenBench), glowTex, leds, logoMat);
  benchMon.group.position.set(-0.46, 1.24, -0.14);
  benchMon.group.rotation.y = 0.24;
  benchMon.group.scale.setScalar(0.84);
  benchMon.powerLed.set('amber', 'blink', 1.4);
  table.add(benchMon.group);
  // Screwdrivers on front right
  cyl(table, 0.008, 0.008, 0.18, M.red, 0.62, 0.915, 0.18, 8).rotation.z = Math.PI / 2;
  cyl(table, 0.006, 0.006, 0.16, M.accent, 0.62, 0.915, 0.1, 8).rotation.z = Math.PI / 2;

  // ESD grounding clip & wrist strap (front-left of mat)
  const esdStrap = keep(new THREE.Group());
  esdStrap.position.set(-0.32, 0.912, 0.23);
  table.add(esdStrap);
  box(esdStrap, 0.09, 0.022, 0.06, std(0x1450d8, 0.45), 0, 0.011, 0);
  box(esdStrap, 0.03, 0.016, 0.02, M.metal, 0.055, 0.011, 0);
  const esdBand = new THREE.Mesh(cachedGeo('esdBand', () => new THREE.TorusGeometry(0.036, 0.008, 6, 16)), std(0x19c2b5, 0.55));
  esdBand.rotation.x = Math.PI / 2;
  esdBand.position.set(-0.08, 0.012, 0.01);
  esdStrap.add(esdBand);
  plane(esdStrap, 0.12, 0.028, texMat(TX.makeLabelTexture('ESD STRAP', { width: 160, height: 40, bg: '#0b1730', fg: '#35e0ff', size: 22 }), { basic: true }), 0, 0.024, 0, 0).rotation.x = -Math.PI / 2;
  const esdLed = addLed(esdStrap, V(0.03, 0.026, -0.02), { size: 0.006, color: 'amber', mode: 'blink', rate: 1.5, normal: V(0, 1, 0) });
  hitProxy(esdStrap, 0.22, 0.06, 0.14, -0.02, 0.02, 0);

  // Openable PC tower lying flat on the ESD mat
  const benchPc = keep(new THREE.Group());
  benchPc.position.set(0.18, 0.906, -0.02);
  table.add(benchPc);
  // Chassis base & walls (0.44 x 0.18 x 0.44)
  box(benchPc, 0.44, 0.014, 0.44, M.plasticDark, 0, 0.007, 0);
  box(benchPc, 0.014, 0.18, 0.44, M.plasticDark, -0.213, 0.09, 0);
  box(benchPc, 0.014, 0.18, 0.44, M.plasticDark, 0.213, 0.09, 0);
  box(benchPc, 0.44, 0.18, 0.014, M.metalDark, 0, 0.09, -0.213);
  box(benchPc, 0.44, 0.18, 0.018, M.plasticMid, 0, 0.09, 0.211);
  // Motherboard PCB inside chassis
  const mbMat = texMat(TX.makeMotherboardTexture(), { roughness: 0.65 });
  const mbPlane = plane(benchPc, 0.36, 0.36, mbMat, 0, 0.02, 0, 0);
  mbPlane.rotation.x = -Math.PI / 2;
  // PSU shroud (back-left)
  box(benchPc, 0.14, 0.11, 0.15, M.plasticDark, -0.12, 0.065, -0.12);
  // CPU cooler heatsink + spinning fan
  box(benchPc, 0.11, 0.045, 0.11, M.metal, -0.04, 0.042, 0.03);
  const cpuFan = keep(new THREE.Group());
  cpuFan.position.set(-0.04, 0.072, 0.03);
  benchPc.add(cpuFan);
  cyl(cpuFan, 0.018, 0.018, 0.012, M.plasticDark, 0, 0, 0, 10);
  for (let b = 0; b < 5; b++) {
    const blade = box(cpuFan, 0.042, 0.004, 0.014, M.plasticMid, 0, 0, 0);
    const a = (b / 5) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.026, 0, Math.sin(a) * 0.026);
    blade.rotation.y = -a + 0.3;
  }
  // DIMM Slot B1 (healthy stick installed)
  box(benchPc, 0.014, 0.014, 0.18, M.portBlack, 0.135, 0.027, -0.01);
  box(benchPc, 0.008, 0.044, 0.168, std(0x1d4ed8, 0.45), 0.135, 0.052, -0.01);
  box(benchPc, 0.01, 0.006, 0.168, M.metal, 0.135, 0.075, -0.01);
  // DIMM Slot A1 (target slot for Ticket #104)
  const ramSlot = keep(new THREE.Group());
  ramSlot.position.set(0.085, 0.027, -0.01);
  benchPc.add(ramSlot);
  box(ramSlot, 0.016, 0.014, 0.18, M.portBlack, 0, 0, 0);
  const clipN = box(ramSlot, 0.016, 0.024, 0.01, M.plasticLight, 0, 0.012, -0.095);
  const clipS = box(ramSlot, 0.016, 0.024, 0.01, M.plasticLight, 0, 0.012, 0.095);
  hitProxy(ramSlot, 0.045, 0.06, 0.21, 0, 0.02, 0);
  const dramLed = addLed(benchPc, V(0.085, 0.028, 0.11), { size: 0.0065, color: 'red', mode: 'blink', rate: 2.2, normal: V(0, 1, 0) });
  // Faulty RAM stick in Slot A1
  const badRam = keep(new THREE.Group());
  badRam.position.set(0.085, 0.052, -0.01);
  benchPc.add(badRam);
  box(badRam, 0.008, 0.044, 0.168, std(0xa82026, 0.5), 0, 0, 0);
  box(badRam, 0.011, 0.012, 0.036, std(0x2a1810, 0.9), 0, 0.006, -0.02); // scorch mark
  hitProxy(badRam, 0.04, 0.06, 0.19, 0, 0.01, 0);
  // New good RAM stick (hidden until installed)
  const goodRam = keep(new THREE.Group());
  goodRam.position.set(0.085, 0.052, -0.01);
  benchPc.add(goodRam);
  box(goodRam, 0.008, 0.044, 0.168, std(0x19c2b5, 0.4), 0, 0, 0);
  box(goodRam, 0.01, 0.006, 0.168, M.metal, 0, 0.023, 0);
  goodRam.visible = false;
  // Removable metal side panel + thumbscrews
  const sidePanel = keep(new THREE.Group());
  sidePanel.position.set(0, 0.184, 0);
  benchPc.add(sidePanel);
  box(sidePanel, 0.436, 0.01, 0.436, M.plasticMid, 0, 0, 0);
  plane(sidePanel, 0.28, 0.07, texMat(TX.makeLabelTexture('SIDE PANEL · CLICK TO OPEN', { width: 320, height: 80, bg: '#1b2333', fg: '#9fd8ff', size: 22 }), { basic: true }), 0, 0.006, 0, 0).rotation.x = -Math.PI / 2;
  cyl(sidePanel, 0.012, 0.012, 0.018, M.metal, -0.18, 0.008, -0.18, 10);
  cyl(sidePanel, 0.012, 0.012, 0.018, M.metal, 0.18, 0.008, -0.18, 10);
  // Front power button + LED
  const benchPwrBtn = keep(new THREE.Group());
  benchPwrBtn.position.set(0.14, 0.12, 0.222);
  benchPc.add(benchPwrBtn);
  const pwrDisk = cyl(benchPwrBtn, 0.016, 0.016, 0.008, M.metal, 0, 0, 0, 14);
  pwrDisk.rotation.x = Math.PI / 2;
  hitProxy(benchPwrBtn, 0.055, 0.055, 0.04, 0, 0, 0.01);
  const benchPwrLed = addLed(benchPc, V(0.18, 0.12, 0.224), { size: 0.0065, color: 'amber', mode: 'blink', rate: 1.5, normal: Z_AXIS });
  const benchHit = hitbox(table, 1.65, 1.35, 0.85, 0, 0.7, 0);

  const stationBench = {
    key: 'bench',
    ticketId: '104',
    zone: 'equipment',
    title: 'Equipment Room — ESD Repair Bench',
    group: table,
    screen: screenBench,
    esdGrounded: false,
    panelOpen: false,
    ramState: 'faulty', // 'faulty' | 'empty' | 'installed'
    fanSpinning: false,
    viewDefs: {
      front: { label: 'Bench View', pos: V(0.02, 1.48, 0.98), target: V(-0.04, 1.06, -0.02) },
      board: { label: 'Motherboard View', pos: V(0.18, 1.66, 0.25), target: V(0.18, 0.94, -0.01) }
    },
    defaultView: 'front',
    setEsd(grounded) {
      this.esdGrounded = grounded;
      esdLed.set(grounded ? 'green' : 'amber', grounded ? 'solid' : 'blink', 1.5);
      esdBand.position.set(grounded ? -0.02 : -0.08, grounded ? 0.022 : 0.012, grounded ? -0.01 : 0.01);
    },
    setPanel(open, onDone) {
      this.panelOpen = open;
      const fromX = sidePanel.position.x;
      const fromY = sidePanel.position.y;
      const fromZ = sidePanel.position.z;
      const toX = open ? 0.44 : 0;
      const toY = open ? 0.02 : 0.184;
      const toZ = open ? -0.02 : 0;
      tween(0.45, (k) => {
        const e = ease.inOut(k);
        sidePanel.position.set(
          fromX + (toX - fromX) * e,
          fromY + (toY - fromY) * e + Math.sin(k * Math.PI) * 0.12,
          fromZ + (toZ - fromZ) * e
        );
        sidePanel.rotation.z = open ? -0.18 * e : -0.18 * (1 - e);
      }, () => {
        sidePanel.position.set(toX, toY, toZ);
        sidePanel.rotation.z = open ? -0.18 : 0;
        if (onDone) onDone();
      });
    },
    removeBadRam(onDone) {
      this.ramState = 'empty';
      clipN.rotation.x = -0.5;
      clipS.rotation.x = 0.5;
      const startY = badRam.position.y;
      tween(0.45, (k) => {
        badRam.position.y = startY + 0.16 * ease.out(k);
        badRam.scale.setScalar(1 - 0.85 * ease.in(k));
      }, () => {
        badRam.visible = false;
        badRam.position.y = startY;
        badRam.scale.setScalar(1);
        dramLed.set('off');
        if (onDone) onDone();
      });
    },
    installGoodRam(onDone) {
      this.ramState = 'installed';
      goodRam.visible = true;
      const restY = 0.052;
      tween(0.42, (k) => {
        const e = ease.out(k);
        goodRam.position.y = restY + 0.14 * (1 - e);
      }, () => {
        goodRam.position.y = restY;
        clipN.rotation.x = 0;
        clipS.rotation.x = 0;
        dramLed.set('green', 'solid');
        if (onDone) onDone();
      });
    },
    bootOk(onDone) {
      this.fanSpinning = true;
      benchPwrLed.set('green', 'solid');
      benchMon.powerLed.set('blue', 'solid');
      screenBench.setMode('boot', {
        duration: 1.8,
        onDone: () => {
          screenBench.setMode('postOk');
          if (onDone) onDone();
        }
      });
    },
    reset() {
      this.esdGrounded = false;
      this.panelOpen = false;
      this.ramState = 'faulty';
      this.fanSpinning = false;
      this.setEsd(false);
      sidePanel.position.set(0, 0.184, 0);
      sidePanel.rotation.set(0, 0, 0);
      clipN.rotation.x = 0;
      clipS.rotation.x = 0;
      badRam.visible = true;
      badRam.position.set(0.085, 0.052, -0.01);
      badRam.scale.setScalar(1);
      goodRam.visible = false;
      dramLed.set('red', 'blink', 2.2);
      benchPwrLed.set('amber', 'blink', 1.5);
      benchMon.powerLed.set('amber', 'blink', 1.4);
      screenBench.setMode('postError');
    }
  };
  register(benchHit, 'bench:inspect', 'Inspect ESD Repair Bench (Ticket #104)', { station: 'bench', mode: 'explore', range: 3.4 });
  register(esdStrap, 'bench:esd', 'ESD Grounding Strap', { station: 'bench', mode: 'workbench' });
  register(sidePanel, 'bench:panel', 'PC Side Panel', { station: 'bench', mode: 'workbench' });
  register(badRam, 'bench:badram', 'Faulty 8GB DDR4 RAM (Slot A1)', { station: 'bench', mode: 'workbench' });
  register(ramSlot, 'bench:slot', 'DIMM Slot A1', { station: 'bench', mode: 'workbench' });
  register(benchPwrBtn, 'bench:power', 'PC Power Button', { station: 'bench', mode: 'workbench' });
  register(benchMon.group, 'bench:monitor', 'Bench Diagnostic Monitor', { station: 'bench', mode: 'workbench' });
  addHint('bench:esd', table, V(-0.32, 0.96, 0.23), 0.065, V(0, 1, 0));
  addHint('bench:panel', benchPc, V(0, 0.21, 0), 0.12, V(0, 1, 0));
  addHint('bench:badram', benchPc, V(0.085, 0.1, -0.01), 0.055, V(0, 1, 0));
  addHint('bench:slot', benchPc, V(0.085, 0.075, -0.01), 0.055, V(0, 1, 0));
  addHint('bench:power', benchPc, V(0.14, 0.12, 0.24), 0.028, Z_AXIS);
  colliders.push({ minX: 8.95, maxX: 10.65, minZ: -4.65, maxZ: -3.75 });

  // CRAC cooling unit (interactive — switches to 34°C alarm during Live Shift Overheat chaos event)
  const crac = keep(new THREE.Group());
  crac.position.set(11.45, 0, -9.2);
  root.add(crac);
  box(crac, 0.8, 2.1, 1.6, M.plasticLight, 0, 1.05, 0);
  plane(crac, 1.4, 0.9, ventMat, -0.401, 1.45, 0, -Math.PI / 2);
  const cracTexCool = TX.makeLabelTexture('18°C', { width: 128, height: 52, bg: '#0a2340', fg: '#8fd3ff', size: 34 });
  const cracTexHot = TX.makeLabelTexture('34°C!', { width: 128, height: 52, bg: '#5c0b16', fg: '#ff6b7a', size: 34 });
  const cracDispMat = texMat(cracTexCool, { basic: true });
  plane(crac, 0.3, 0.12, cracDispMat, -0.401, 0.75, 0.4, -Math.PI / 2);
  const cracLed = addLed(crac, V(-0.405, 0.75, 0.6), { size: 0.01, color: 'blue', normal: V(-1, 0, 0) });
  register(crac, 'deco:crac', 'CRAC Cooling Unit (18°C)', { range: 3.4 });
  const setCracHot = (hot) => {
    cracDispMat.map = hot ? cracTexHot : cracTexCool;
    cracDispMat.needsUpdate = true;
    cracLed.set(hot ? 'red' : 'blue', hot ? 'blink' : 'solid', hot ? 2.4 : 1.5);
  };
  colliders.push({ minX: 11.0, maxX: 11.9, minZ: -10.05, maxZ: -8.35 });
  buildPlant(root, M, 11.35, -2.6, 0.9);
  colliders.push({ minX: 11.0, maxX: 11.7, minZ: -2.95, maxZ: -2.25 });

  /* ---------------- CUBICLES ---------------- */
  const decoDesktop = addScreen('desktop', { user: 'Agent', subtitle: 'On call · 00:04:12' });
  const decoPortal = addScreen('portal', { user: 'Agent' });

  function buildCubicle({ x, z, sides, screen, nameplate, interactive = false }) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = Math.PI;
    root.add(g);
    buildDesk(g, M);
    const PH = 1.35;
    box(g, 2.1, PH, 0.06, M.partition, 0, PH / 2, -1.25);
    box(g, 2.16, 0.03, 0.08, M.partitionTrim, 0, PH + 0.015, -1.25);
    solid(g.children[g.children.length - 2]);
    for (const side of sides) {
      const sx = side * 1.05;
      const p = box(g, 0.06, PH, 2.15, M.partition, sx, PH / 2, -0.175);
      box(g, 0.08, 0.03, 2.2, M.partitionTrim, sx, PH + 0.015, -0.175);
      solid(p);
    }
    buildChair(g, M, 0, 0.82, Math.PI);
    buildKeyboardMouse(g, M, kbMat, -0.1, 0.17);
    // desk props
    cyl(g, 0.04, 0.035, 0.1, M.mug, -0.62, 0.8, 0.1, 12);
    box(g, 0.21, 0.004, 0.297, M.paper, -0.55, 0.752, 0.22).rotation.y = 0.3;
    const headsetHook = new THREE.Mesh(cachedGeo('deskHeadset', () => new THREE.TorusGeometry(0.08, 0.012, 6, 14, Math.PI)), M.plasticDark);
    headsetHook.position.set(-0.45, 0.77, -0.1);
    headsetHook.rotation.x = -Math.PI / 2;
    g.add(headsetHook);
    // nameplate + sticky notes on back partition
    plane(g, 0.36, 0.09, texMat(TX.makeNameplateTexture(nameplate[0], nameplate[1]), { basic: true }), -0.6, 1.18, -1.217);
    const noteCols = [0xffe066, 0xff9ecf, 0x9be7ff];
    noteCols.forEach((c, i) => plane(g, 0.08, 0.08, std(c, 0.9), 0.3 + i * 0.1, 1.15 - (i % 2) * 0.05, -1.218));
    // floor power strip
    box(g, 0.32, 0.045, 0.06, M.plasticLight, -0.45, 0.0225, -0.75);
    addLed(g, V(-0.6, 0.046, -0.75), { size: 0.007, color: 'amber', normal: V(0, 1, 0) });
    // PC + monitor
    const pc = buildPC(g, M, 0.55, 0.75, -0.08, glowTex, leds);
    const stand = buildMonitorStand(g, M, -0.1, -0.1);
    const mon = buildMonitorPanel(M, screenMat(screen), glowTex, leds, logoMat);
    mon.group.position.set(-0.1, 1.11, -0.1);
    g.add(mon.group);
    solid(hitbox(g, 1.6, 0.8, 0.75, 0, 0.4, 0), true);
    let exploreHit = null;
    if (interactive) {
      exploreHit = hitbox(g, 1.75, 1.4, 0.9, 0, 0.7, -0.05);
    } else {
      pc.group.userData.keep = false;
      stand.userData.keep = false;
      mon.group.userData.keep = false;
    }
    return { group: g, pc, stand, mon, exploreHit };
  }

  // seated agents in neighbouring cubicles (the cubicle already has their chair)
  const addAgent = (x, opts) => {
    const agent = makePerson({ seated: true, headset: true, ...opts });
    agent.group.position.set(x, 0, 6.15);
    root.add(agent.group);
    npcs.push({ ...agent, name: 'agent', turnBody: false, typing: true, baseYaw: 0, lookRange: 3.5 });
  };

  const monitorWorld = (station, local) => station.group.localToWorld(local.clone());

  /* ----- Cubicle A (Ticket #101: faulty monitor + Ticket #105: Ken's DNS/IP repair) ----- */
  buildCubicle({ x: -8.1, z: 7, sides: [1], screen: decoDesktop, nameplate: ['Rhea Santos', 'CSR · Telco Care'] });
  addAgent(-8.1, { shirt: 0x6c4ab6, skin: 0xd9a27e, hair: 0x2a1a10, hairStyle: 'bun' });

  const screenA = addScreen('glitch', { user: 'Jessa' }, 'cubicleA');
  const cubA = buildCubicle({ x: -6, z: 7, sides: [-1, 1], screen: screenA, nameplate: ['Jessa Villanueva', 'CSR · Telco Care'], interactive: true });
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.22, depthWrite: false });
  const ghost = keep(new THREE.Mesh(UNIT_BOX, ghostMat));
  ghost.scale.set(0.56, 0.34, 0.03);
  ghost.position.set(-0.1, 1.11, -0.1);
  ghost.visible = false;
  cubA.group.add(ghost);
  const ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(UNIT_BOX), new THREE.LineBasicMaterial({ color: 0x35e0ff }));
  ghost.add(ghostEdges);

  const plugHDMI = { w: 0.021, h: 0.01, len: 0.03, body: M.cableBlack, tip: M.metal };
  const plugIEC = { w: 0.022, h: 0.017, len: 0.035, body: M.cableBlack, tip: M.cableBlack };
  const plugWall = { w: 0.03, h: 0.02, len: 0.04, body: M.cableBlack, tip: M.cableBlack };
  const nZ = V(0, 0, -1);
  const monPortA = (name) => cubA.mon.group.position.clone().add(cubA.mon.ports[name].local);
  const hdmiMon = seat(monPortA('hdmi'), nZ, 0.03);
  const hdmiPc = seat(cubA.pc.ports.hdmi.pos, nZ, 0.03);
  const powMon = seat(monPortA('power'), nZ, 0.035);
  const stripTop = seat(V(-0.45, 0.045, -0.75), V(0, 1, 0), 0.04);
  const cablePathsA = {
    hdmi: {
      plugged: [hdmiPc[1], hdmiPc[0], V(0.5, 0.9, -0.37), V(0.32, 0.775, -0.33), V(0.08, 0.775, -0.28), V(0.0, 0.86, -0.25), V(-0.02, 0.99, -0.215), hdmiMon[0], hdmiMon[1]],
      dangling: [hdmiPc[1], hdmiPc[0], V(0.5, 0.9, -0.37), V(0.32, 0.775, -0.33), V(0.12, 0.775, -0.3), V(-0.02, 0.775, -0.29)]
    },
    power: {
      plugged: [stripTop[1], stripTop[0], V(-0.42, 0.3, -0.62), V(-0.32, 0.72, -0.42), V(-0.27, 0.79, -0.37), V(-0.2, 0.86, -0.27), V(-0.19, 0.99, -0.22), powMon[0], powMon[1]],
      dangling: [stripTop[1], stripTop[0], V(-0.42, 0.3, -0.62), V(-0.32, 0.72, -0.42), V(-0.3, 0.79, -0.37), V(-0.27, 0.775, -0.33), V(-0.2, 0.775, -0.3)]
    }
  };
  const hdmiCable = new Cable(cubA.group, { color: 0x16181c, radius: 0.0035, plugStart: plugHDMI, plugEnd: plugHDMI });
  const powerCable = new Cable(cubA.group, { color: 0x16181c, radius: 0.004, plugStart: plugWall, plugEnd: plugIEC });
  hdmiCable.setPoints(cablePathsA.hdmi.plugged);
  powerCable.setPoints(cablePathsA.power.plugged);
  // PC power cable (static)
  const pcPowA = new Cable(cubA.group, { color: 0x16181c, radius: 0.004, plugEnd: plugIEC });
  const pcPsuA = seat(cubA.pc.ports.psu.pos, nZ, 0.035);
  pcPowA.setPoints([V(-0.3, 0.045, -0.75), V(0.1, 0.05, -0.7), V(0.45, 0.4, -0.45), V(0.505, 0.76, -0.37), pcPsuA[0], pcPsuA[1]]);
  pcPowA.objects.forEach((o) => {
    o.userData.keep = false;
  });

  const stationA = {
    key: 'A',
    ticketId: '101',
    zone: 'cubicleA',
    title: 'Cubicle A — Jessa’s Workstation',
    group: cubA.group,
    screen: screenA,
    monitor: cubA.mon,
    ghost,
    cableState: { hdmi: 'plugged', power: 'plugged' },
    monitorMounted: true,
    isNewMonitor: false,
    viewDefs: {
      front: { label: 'Front View', pos: V(-0.08, 1.2, 0.78), target: V(-0.1, 1.08, -0.1) },
      back: { label: 'Back Panel View', pos: V(-0.14, 1.33, -1.02), target: V(-0.06, 1.0, -0.15) }
    },
    defaultView: 'front',
    setCable(name, state) {
      this.cableState[name] = state;
      const cable = name === 'hdmi' ? hdmiCable : powerCable;
      cable.setPoints(cablePathsA[name][state]);
      if (!this.isNewMonitor && this.monitorMounted) {
        if (this.cableState.power === 'dangling') {
          screenA.setMode('off');
          cubA.mon.powerLed.set('off');
        } else if (this.cableState.hdmi === 'dangling') {
          screenA.setMode('noSignal');
          cubA.mon.powerLed.set('amber', 'blink', 0.8);
        } else {
          screenA.setMode('glitch');
          cubA.mon.powerLed.set('amber', 'solid');
        }
      }
    },
    removeMonitor(onDone) {
      const g = cubA.mon.group;
      const start = g.position.clone();
      this.monitorMounted = false;
      tween(0.7, (k) => {
        const e = ease.inOut(k);
        g.position.set(start.x, start.y + 0.28 * e, start.z + 0.35 * e);
        g.rotation.x = -0.3 * e;
        g.scale.setScalar(1 - 0.85 * ease.in(k));
      }, () => {
        g.visible = false;
        g.position.copy(start);
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(1);
        if (onDone) onDone();
      });
    },
    mountMonitor(onDone) {
      const g = cubA.mon.group;
      const rest = g.position.clone();
      this.monitorMounted = true;
      this.isNewMonitor = true;
      g.visible = true;
      ghost.visible = false;
      screenA.setMode('off');
      cubA.mon.powerLed.set('off');
      tween(0.6, (k) => {
        const e = ease.out(k);
        g.position.set(rest.x, rest.y + 0.3 * (1 - e), rest.z);
        g.scale.setScalar(0.3 + 0.7 * e);
      }, () => {
        g.position.copy(rest);
        g.scale.setScalar(1);
        if (onDone) onDone();
      });
    },
    pressPowerButton() {
      const b = cubA.mon.powerBtn;
      const z0 = 0.015;
      tween(0.18, (k) => {
        b.position.z = z0 - 0.003 * Math.sin(k * Math.PI);
      });
    },
    reset() {
      this.monitorMounted = true;
      this.isNewMonitor = false;
      cubA.mon.group.visible = true;
      cubA.mon.group.position.set(-0.1, 1.11, -0.1);
      cubA.mon.group.rotation.set(0, 0, 0);
      cubA.mon.group.scale.setScalar(1);
      ghost.visible = false;
      this.cableState.hdmi = 'plugged';
      this.cableState.power = 'plugged';
      hdmiCable.setPoints(cablePathsA.hdmi.plugged);
      powerCable.setPoints(cablePathsA.power.plugged);
      screenA.setMode('glitch');
      cubA.mon.powerLed.set('amber', 'solid');
    }
  };
  cubA.mon.powerLed.set('amber', 'solid');
  register(cubA.exploreHit, 'A:inspect', 'Inspect Jessa’s workstation', { station: 'A', mode: 'explore', range: 3.6 });
  // The whole panel is the monitor target; ports/button below register more specific entries.
  const monG = cubA.mon.group;
  register(monG, 'A:monitor', 'Faulty monitor', { station: 'A', mode: 'workbench' });
  register(
    [...hdmiCable.objects, cubA.mon.hdmiPort, cubA.mon.hdmiSlot, hitProxy(monG, 0.046, 0.042, 0.05, 0.08, -0.07, -0.078), hitProxy(hdmiCable.plugEnd, 0.04, 0.03, 0.05)],
    'A:hdmi', 'HDMI cable', { station: 'A', mode: 'workbench' }
  );
  register(
    [...powerCable.objects, cubA.mon.powerPort, hitProxy(monG, 0.046, 0.042, 0.05, -0.09, -0.07, -0.078), hitProxy(powerCable.plugEnd, 0.04, 0.035, 0.05)],
    'A:power-cable', 'Monitor power cable', { station: 'A', mode: 'workbench' }
  );
  register([cubA.mon.powerBtn, hitProxy(monG, 0.032, 0.022, 0.02, 0.245, -0.161, 0.022)], 'A:powerbtn', 'Monitor power button', { station: 'A', mode: 'workbench' });
  register([cubA.stand, ghost], 'A:stand', 'Monitor desk stand', { station: 'A', mode: 'workbench' });
  register(cubA.pc.group, 'A:pc', 'Jessa’s PC', { station: 'A', mode: 'workbench' });
  const monA = cubA.mon.group.position;
  addHint('A:hdmi', cubA.group, monPortA('hdmi').add(V(0, 0, -0.035)), 0.022, nZ);
  addHint('A:power-cable', cubA.group, monPortA('power').add(V(0, 0, -0.04)), 0.022, nZ);
  addHint('A:monitor', cubA.group, V(monA.x, monA.y, monA.z - 0.08), 0.12, nZ);
  addHint('A:stand', cubA.group, V(-0.1, 1.11, -0.06), 0.1, Z_AXIS);
  addHint('A:powerbtn', cubA.group, V(monA.x + 0.245, monA.y - 0.161, monA.z + 0.02), 0.016, Z_AXIS);

  // Jessa waits beside her cubicle (and returns to her chair once Ticket #101 is resolved)
  const jessaOpts = { shirt: 0xd64b7a, pants: 0x1f2a44, skin: 0xd9a27e, hair: 0x2b1a12, hairStyle: 'long' };
  const jessa = makePerson({ ...jessaOpts, headset: false });
  jessa.group.position.set(-7.45, 0, 5.4);
  jessa.armL.pivot.rotation.x = -0.6;
  jessa.armL.elbow.rotation.x = -1.2;
  root.add(jessa.group);
  const jessaSeated = makePerson({ ...jessaOpts, seated: true, headset: true });
  jessaSeated.group.position.set(-6, 0, 6.15);
  jessaSeated.group.visible = false;
  root.add(jessaSeated.group);
  colliders.push({ minX: -7.75, maxX: -7.15, minZ: 5.1, maxZ: 5.7 });
  npcs.push({ ...jessa, name: 'jessa', turnBody: true, typing: false, baseYaw: 0.5, lookRange: 6 });
  npcs.push({ ...jessaSeated, name: 'jessa-seated', turnBody: false, typing: true, baseYaw: 0, lookRange: 4 });
  register([jessa.group, jessaSeated.group], 'npc:jessa', 'Jessa Villanueva (CSR)', { range: 3.4 });

  /* ----- Cubicle A East — Ken Bautista (Ticket #105: DNS & IP Network Diagnostics) ----- */
  const screenC = addScreen('dnsError', { user: 'Ken' }, 'cubicleA');
  const cubC = buildCubicle({ x: -3.9, z: 7, sides: [-1], screen: screenC, nameplate: ['Ken Bautista', 'CSR · Telco Care'], interactive: true });
  cubC.stand.userData.keep = false;
  cubC.mon.powerLed.set('blue');
  cubC.pc.nicLink.set('green', 'blink', 1.6);
  cubC.pc.nicAct.set('amber', 'flicker');
  // Healthy blue Cat6 cable routed from Ken's PC NIC to the back partition floor jack
  const nicSeatC = seat(cubC.pc.ports.nic.pos, nZ, 0.022);
  const jackSeatC = seat(V(0.55, 0.78, -1.21), Z_AXIS, 0.022);
  box(cubC.group, 0.07, 0.1, 0.012, M.plasticLight, 0.55, 0.78, -1.214);
  box(cubC.group, 0.018, 0.016, 0.004, M.portBlack, 0.55, 0.78, -1.207);
  const goodCableC = new Cable(cubC.group, { color: 0x2f6bff, radius: 0.0032, plugStart: plugRJ(0x2f6bff), plugEnd: plugRJ(0x2f6bff) });
  goodCableC.setPoints([nicSeatC[1], nicSeatC[0], V(0.58, 0.94, -0.45), V(0.56, 0.82, -0.78), jackSeatC[0], jackSeatC[1]]);
  // Static HDMI + power for C
  const hdmiC = new Cable(cubC.group, { color: 0x16181c, radius: 0.0035, plugStart: plugHDMI, plugEnd: plugHDMI });
  const monPortC = (name) => cubC.mon.group.position.clone().add(cubC.mon.ports[name].local);
  const hdmiMonC = seat(monPortC('hdmi'), nZ, 0.03);
  const hdmiPcC = seat(cubC.pc.ports.hdmi.pos, nZ, 0.03);
  hdmiC.setPoints([hdmiPcC[1], hdmiPcC[0], V(0.5, 0.9, -0.37), V(0.32, 0.775, -0.33), V(0.08, 0.775, -0.28), V(0.0, 0.86, -0.25), V(-0.02, 0.99, -0.215), hdmiMonC[0], hdmiMonC[1]]);
  hdmiC.objects.forEach((o) => { o.userData.keep = false; });

  const stationC = {
    key: 'C',
    ticketId: '105',
    zone: 'cubicleA',
    title: 'Cubicle A — Ken’s Workstation',
    group: cubC.group,
    screen: screenC,
    viewDefs: {
      front: { label: 'Front View', pos: V(-0.08, 1.2, 0.78), target: V(-0.1, 1.08, -0.1) },
      back: { label: 'Back Panel View', pos: V(0.28, 1.33, -1.02), target: V(0.55, 0.98, -0.3) }
    },
    defaultView: 'front',
    reset() {
      screenC.setMode('dnsError');
      cubC.pc.nicLink.set('green', 'blink', 1.6);
      cubC.pc.nicAct.set('amber', 'flicker');
    }
  };
  register(cubC.exploreHit, 'C:inspect', 'Inspect Ken’s workstation (Ticket #105)', { station: 'C', mode: 'explore', range: 3.6 });
  register(cubC.mon.group, 'C:screen', 'Ken’s monitor — open IT Command Prompt', { station: 'C', mode: 'workbench' });
  register([cubC.pc.nicPort, hitProxy(cubC.pc.group, 0.055, 0.05, 0.05, 0.03, 0.33, -0.245)], 'C:nic', 'PC RJ45 port (Layer 1 check)', { station: 'C', mode: 'workbench' });
  register(goodCableC.objects, 'C:cable', 'Blue Cat6 LAN cable (healthy)', { station: 'C', mode: 'workbench' });
  register(cubC.pc.group, 'C:pc', 'Ken’s PC tower', { station: 'C', mode: 'workbench' });
  addHint('C:nic', cubC.group, cubC.pc.ports.nic.pos.clone().add(V(0, 0, -0.008)), 0.025, nZ);
  addHint('C:screen', cubC.group, V(-0.1, 1.11, -0.065), 0.14, Z_AXIS);

  const kenOpts = { shirt: 0x2f8f6b, pants: 0x262b33, skin: 0xb07a52, hair: 0x111111 };
  const ken = makePerson({ ...kenOpts, headset: false });
  ken.group.position.set(-2.35, 0, 5.5);
  ken.armR.pivot.rotation.x = -0.5;
  ken.armR.elbow.rotation.x = -1.1;
  root.add(ken.group);
  const kenSeated = makePerson({ ...kenOpts, seated: true, headset: true });
  kenSeated.group.position.set(-3.9, 0, 6.15);
  kenSeated.group.visible = false;
  root.add(kenSeated.group);
  colliders.push({ minX: -2.65, maxX: -2.05, minZ: 5.2, maxZ: 5.8 });
  npcs.push({ ...ken, name: 'ken', turnBody: true, typing: false, baseYaw: -0.6, lookRange: 6 });
  npcs.push({ ...kenSeated, name: 'ken-seated', turnBody: false, typing: true, baseYaw: 0, lookRange: 4 });
  register([ken.group, kenSeated.group], 'npc:ken', 'Ken Bautista (CSR)', { range: 3.4 });

  buildPlant(root, M, -11.3, 2.7);
  buildPlant(root, M, -0.7, 2.7);
  poster('values', -11.885, 1.6, 6.0, Math.PI / 2);
  colliders.push({ minX: -11.65, maxX: -10.95, minZ: 2.35, maxZ: 3.05 }, { minX: -1.05, maxX: -0.35, minZ: 2.35, maxZ: 3.05 });

  /* ----- Cubicle B (Ticket #102: no internet) ----- */
  buildCubicle({ x: 3.9, z: 7, sides: [1], screen: decoPortal, nameplate: ['Mika Ramos', 'CSR · Billing'] });
  buildCubicle({ x: 8.1, z: 7, sides: [-1], screen: decoDesktop, nameplate: ['Leo Garcia', 'CSR · Billing'] });
  addAgent(3.9, { shirt: 0xe0a526, skin: 0xc68e65, hair: 0x1a1a1a, hairStyle: 'long' });
  addAgent(8.1, { shirt: 0x3a6ea5, skin: 0xd9a27e, hair: 0x3b2618 });

  const screenB = addScreen('noInternet', { user: 'Paolo' }, 'cubicleB');
  const cubB = buildCubicle({ x: 6, z: 7, sides: [-1, 1], screen: screenB, nameplate: ['Paolo Reyes', 'CSR · Billing'], interactive: true });
  cubB.stand.userData.keep = false;
  cubB.mon.powerLed.set('blue');
  // wall data jack on the inner face of the +x partition
  const jack = keep(new THREE.Group());
  cubB.group.add(jack);
  box(jack, 0.012, 0.11, 0.07, M.plasticLight, 1.014, 1.0, -0.45);
  box(jack, 0.004, 0.016, 0.018, M.portBlack, 1.007, 1.0, -0.45);
  plane(jack, 0.05, 0.012, texMat(TX.makeLabelTexture('DATA 3B-14', { width: 256, height: 60, bg: '#e5e7eb', fg: '#1f2937', size: 30 }), { basic: true }), 1.0075, 1.038, -0.45, -Math.PI / 2);
  const JACK_P = V(1.005, 1.0, -0.45);
  const nX = V(-1, 0, 0);
  const jackSeat = seat(JACK_P, nX, 0.022);
  const nicSeat = seat(cubB.pc.ports.nic.pos, nZ, 0.022);
  const plugRJBlue = plugRJ(0x2f6bff);
  const plugRJRed = plugRJ(0xd62828);
  // damaged red cable: seated in the wall jack, frayed end lying behind the PC
  const badCable = new Cable(cubB.group, { color: 0xd62828, radius: 0.0032, plugEnd: plugRJRed, fray: [0xff9a3c, 0x3fbf5a, 0x2f6bff, 0x8b5a2b, 0xf0f0f0, 0xff9a3c] });
  badCable.setPoints([V(0.64, 0.775, -0.33), V(0.72, 0.775, -0.36), V(0.84, 0.82, -0.43), jackSeat[0], jackSeat[1]]);
  // new blue cable (hidden until installed)
  const newCable = new Cable(cubB.group, { color: 0x2f6bff, radius: 0.0032, plugStart: plugRJBlue, plugEnd: plugRJBlue });
  const newCablePaths = {
    both: [nicSeat[1], nicSeat[0], V(0.62, 0.97, -0.43), V(0.8, 0.93, -0.47), jackSeat[0], jackSeat[1]],
    nic: [nicSeat[1], nicSeat[0], V(0.62, 0.9, -0.4), V(0.7, 0.775, -0.34), V(0.8, 0.775, -0.3)],
    jack: [V(0.7, 0.775, -0.3), V(0.78, 0.775, -0.34), V(0.86, 0.85, -0.43), jackSeat[0], jackSeat[1]]
  };
  newCable.setVisible(false);
  // static HDMI + power for B
  const hdmiB = new Cable(cubB.group, { color: 0x16181c, radius: 0.0035, plugStart: plugHDMI, plugEnd: plugHDMI });
  const monPortB = (name) => cubB.mon.group.position.clone().add(cubB.mon.ports[name].local);
  const hdmiMonB = seat(monPortB('hdmi'), nZ, 0.03);
  const hdmiPcB = seat(cubB.pc.ports.hdmi.pos, nZ, 0.03);
  hdmiB.setPoints([hdmiPcB[1], hdmiPcB[0], V(0.5, 0.9, -0.37), V(0.32, 0.775, -0.33), V(0.08, 0.775, -0.28), V(0.0, 0.86, -0.25), V(-0.02, 0.99, -0.215), hdmiMonB[0], hdmiMonB[1]]);
  const powB = new Cable(cubB.group, { color: 0x16181c, radius: 0.004, plugEnd: plugIEC });
  const powMonB = seat(monPortB('power'), nZ, 0.035);
  powB.setPoints([V(-0.45, 0.06, -0.75), V(-0.42, 0.3, -0.62), V(-0.32, 0.72, -0.42), V(-0.27, 0.79, -0.37), V(-0.2, 0.86, -0.27), V(-0.19, 0.99, -0.22), powMonB[0], powMonB[1]]);
  const pcPowB = new Cable(cubB.group, { color: 0x16181c, radius: 0.004, plugEnd: plugIEC });
  const pcPsuB = seat(cubB.pc.ports.psu.pos, nZ, 0.035);
  pcPowB.setPoints([V(-0.3, 0.045, -0.75), V(0.1, 0.05, -0.7), V(0.45, 0.4, -0.45), V(0.505, 0.76, -0.37), pcPsuB[0], pcPsuB[1]]);
  for (const c of [hdmiB, powB, pcPowB]) c.objects.forEach((o) => {
    o.userData.keep = false;
  });

  const stationB = {
    key: 'B',
    ticketId: '102',
    zone: 'cubicleB',
    title: 'Cubicle B — Paolo’s Workstation',
    group: cubB.group,
    screen: screenB,
    newCableState: 'none',
    viewDefs: {
      front: { label: 'Front View', pos: V(-0.08, 1.2, 0.78), target: V(-0.1, 1.08, -0.1) },
      back: { label: 'Back Panel View', pos: V(0.36, 1.33, -1.02), target: V(0.68, 0.98, -0.3) }
    },
    defaultView: 'front',
    removeBadCable(onDone) {
      const objs = badCable.objects;
      const starts = objs.map((o) => o.position.y);
      tween(0.45, (k) => {
        objs.forEach((o, i) => {
          o.position.y = starts[i] + 0.25 * ease.in(k);
        });
      }, () => {
        badCable.setVisible(false);
        objs.forEach((o, i) => {
          o.position.y = starts[i];
        });
        if (onDone) onDone();
      });
    },
    setNewCable(state) {
      this.newCableState = state;
      if (state === 'none') {
        newCable.setVisible(false);
        return;
      }
      newCable.setVisible(true);
      newCable.setPoints(newCablePaths[state]);
    },
    setNic(up) {
      if (up) {
        cubB.pc.nicLink.set('green', 'blink', 1.6);
        cubB.pc.nicAct.set('amber', 'flicker');
      } else {
        cubB.pc.nicLink.set('red', 'solid');
        cubB.pc.nicAct.set('off');
      }
    },
    reset() {
      this.newCableState = 'none';
      badCable.setVisible(true);
      newCable.setVisible(false);
      this.setNic(false);
      screenB.setMode('noInternet');
    }
  };
  stationB.setNic(false);
  register(cubB.exploreHit, 'B:inspect', 'Inspect Paolo’s workstation', { station: 'B', mode: 'explore', range: 3.6 });
  register(cubB.mon.group, 'B:monitor', 'Paolo’s monitor', { station: 'B', mode: 'workbench' });
  register(cubB.pc.group, 'B:pc', 'Paolo’s PC tower', { station: 'B', mode: 'workbench' });
  register([...badCable.objects, hitProxy(badCable.fray, 0.05, 0.04, 0.06, 0, 0, 0.01)], 'B:badcable', 'Damaged red LAN cable', { station: 'B', mode: 'workbench' });
  register([cubB.pc.nicPort, hitProxy(cubB.pc.group, 0.04, 0.036, 0.03, 0.03, 0.33, -0.235)], 'B:nic', 'PC network port (RJ45 / NIC)', { station: 'B', mode: 'workbench' });
  hitProxy(jack, 0.03, 0.07, 0.07, 1.0, 1.0, -0.45);
  register(jack, 'B:jack', 'Wall Ethernet jack', { station: 'B', mode: 'workbench' });
  register(newCable.objects, 'B:newcable', 'New Cat6 cable', { station: 'B', mode: 'workbench' });
  addHint('B:badcable', cubB.group, V(0.66, 0.79, -0.33), 0.035, V(0, 1, 0));
  addHint('B:nic', cubB.group, cubB.pc.ports.nic.pos.clone().add(V(0, 0, -0.004)), 0.02, nZ);
  addHint('B:jack', cubB.group, V(1.0, 1.0, -0.45), 0.03, nX);

  const paoloOpts = { shirt: 0x2f8f6b, pants: 0x2b2b2b, skin: 0xb57a52, hair: 0x141414 };
  const paolo = makePerson({ ...paoloOpts, headset: false });
  paolo.group.position.set(7.45, 0, 5.4);
  paolo.armR.pivot.rotation.x = -0.5;
  paolo.armR.pivot.rotation.z = 0.4;
  paolo.armR.elbow.rotation.x = -1.6;
  root.add(paolo.group);
  const paoloSeated = makePerson({ ...paoloOpts, seated: true, headset: true });
  paoloSeated.group.position.set(6, 0, 6.15);
  paoloSeated.group.visible = false;
  root.add(paoloSeated.group);
  colliders.push({ minX: 7.15, maxX: 7.75, minZ: 5.1, maxZ: 5.7 });
  npcs.push({ ...paolo, name: 'paolo', turnBody: true, typing: false, baseYaw: -0.5, lookRange: 6 });
  npcs.push({ ...paoloSeated, name: 'paolo-seated', turnBody: false, typing: true, baseYaw: 0, lookRange: 4 });
  register([paolo.group, paoloSeated.group], 'npc:paolo', 'Paolo Reyes (CSR)', { range: 3.4 });
  buildPlant(root, M, 11.3, 2.7);
  buildPlant(root, M, 0.7, 2.7);
  poster('t568b', 11.885, 1.6, 6.0, -Math.PI / 2);
  colliders.push({ minX: 10.95, maxX: 11.65, minZ: 2.35, maxZ: 3.05 }, { minX: 0.35, maxX: 1.05, minZ: 2.35, maxZ: 3.05 });

  /* ---------------- waypoint marker ---------------- */
  const waypoint = keep(new THREE.Group());
  const wpMat = new THREE.MeshBasicMaterial({ color: 0xff7a00, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), wpMat);
  cone.rotation.x = Math.PI;
  const wpRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 24), wpMat);
  wpRing.rotation.x = Math.PI / 2;
  wpRing.position.y = 0.2;
  waypoint.add(cone, wpRing);
  waypoint.renderOrder = 20;
  cone.renderOrder = 20;
  wpRing.renderOrder = 20;
  noRaycast(waypoint);
  waypoint.visible = false;
  root.add(waypoint);

  /* ---------------- finalize ---------------- */
  root.updateMatrixWorld(true);
  const tmpBox = new THREE.Box3();
  for (const obj of colliderObjects) {
    tmpBox.setFromObject(obj);
    colliders.push({ minX: tmpBox.min.x, maxX: tmpBox.max.x, minZ: tmpBox.min.z, maxZ: tmpBox.max.z });
    if (obj.userData.tempCollider) obj.parent.remove(obj);
  }

  const toWorldViews = (station) => {
    station.views = {};
    for (const [key, def] of Object.entries(station.viewDefs)) {
      station.views[key] = {
        label: def.label,
        pos: station.group.localToWorld(def.pos.clone()),
        target: station.group.localToWorld(def.target.clone())
      };
    }
  };
  [stationA, stationB, stationC, rack, stationBench].forEach(toWorldViews);

  const poi = {
    A: monitorWorld(stationA, V(-0.1, 1.75, -0.1)),
    B: monitorWorld(stationB, V(-0.1, 1.75, -0.1)),
    C: monitorWorld(stationC, V(-0.1, 1.75, -0.1)),
    rack: rackG.localToWorld(V(0, 2.35, 0.3)),
    bench: table.localToWorld(V(0.1, 1.7, 0)),
    spare: spare.localToWorld(V(0, 0.75, 0)),
    cat6: cat6.localToWorld(V(0, 0.7, 0)),
    ram: spareRam.localToWorld(V(0, 0.45, 0)),
    bin: bin.localToWorld(V(0, 1.35, 0)),
    marco: V(-9.95, 2.3, -7.6)
  };

  mergeStatic(root);

  const storage = {
    spareTaken: false,
    cat6Taken: false,
    ramTaken: false,
    takeSpare(onDone) {
      this.spareTaken = true;
      flyAway(spare, onDone);
    },
    takeCat6(onDone) {
      this.cat6Taken = true;
      flyAway(cat6, onDone);
    },
    takeRam(onDone) {
      this.ramTaken = true;
      flyAway(spareRam, onDone);
    },
    binAdd(kind) {
      const obj = kind === 'monitor' ? binMonitor.group : kind === 'ram' ? binRam : redCoil;
      const restY = obj.position.y;
      obj.visible = true;
      tween(0.45, (k) => {
        obj.position.y = restY + 0.6 * (1 - ease.out(k));
      }, () => {
        obj.position.y = restY;
      });
    },
    reset() {
      this.spareTaken = false;
      this.cat6Taken = false;
      this.ramTaken = false;
      spare.visible = true;
      cat6.visible = true;
      spareRam.visible = true;
      binMonitor.group.visible = false;
      redCoil.visible = false;
      binRam.visible = false;
    }
  };

  const npcPairs = {
    jessa: [jessa, jessaSeated],
    paolo: [paolo, paoloSeated],
    ken: [ken, kenSeated]
  };

  function setNpcResolved(name, resolved) {
    const pair = npcPairs[name];
    if (!pair) return;
    const [stand, sit] = pair;
    if (!resolved) {
      stand.group.visible = true;
      sit.group.visible = false;
      return;
    }
    // Brief celebratory wave, then sit back at their working cubicle!
    const startRot = stand.armR.pivot.rotation.z;
    tween(0.9, (k) => {
      stand.armR.pivot.rotation.z = 2.4 + Math.sin(k * Math.PI * 5) * 0.28;
    }, () => {
      stand.armR.pivot.rotation.z = startRot;
      stand.group.visible = false;
      sit.group.visible = true;
    });
  }

  function flyAway(obj, onDone) {
    const startPos = obj.position.clone();
    const startScale = obj.scale.x;
    tween(0.5, (k) => {
      obj.position.y = startPos.y + 0.35 * ease.out(k);
      obj.scale.setScalar(startScale * (1 - ease.in(k) * 0.95));
    }, () => {
      obj.visible = false;
      obj.position.copy(startPos);
      obj.scale.setScalar(startScale);
      if (onDone) onDone();
    });
  }

  /* ---------------- Batched LEDs (1 InstancedMesh + 1 Points) ---------------- */
  root.updateMatrixWorld(true);
  const ledCount = Math.max(1, leds.length);
  const ledInst = keep(new THREE.InstancedMesh(LED_GEO, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), ledCount));
  ledInst.frustumCulled = false;
  ledInst.userData.noCull = true;
  ledInst.raycast = () => {};
  root.add(ledInst);

  const glowPosArr = new Float32Array(ledCount * 3);
  const glowColArr = new Float32Array(ledCount * 3);
  const glowSizeArr = new Float32Array(ledCount);
  const glowGeo = new THREE.BufferGeometry();
  const glowPosAttr = new THREE.BufferAttribute(glowPosArr, 3);
  const glowColAttr = new THREE.BufferAttribute(glowColArr, 3);
  const glowSizeAttr = new THREE.BufferAttribute(glowSizeArr, 1);
  glowGeo.setAttribute('position', glowPosAttr);
  glowGeo.setAttribute('aColor', glowColAttr);
  glowGeo.setAttribute('aSize', glowSizeAttr);
  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: glowTex },
      uHalfHeight: { value: (typeof window !== 'undefined' ? window.innerHeight : 768) * 0.5 }
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      varying vec3 vColor;
      uniform float uHalfHeight;
      void main() {
        vColor = aColor;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = aSize <= 0.0 ? 0.0 : clamp(aSize * projectionMatrix[1][1] * uHalfHeight / max(0.05, -mvPos.z), 0.0, 96.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.01) discard;
        gl_FragColor = vec4(vColor * tex.rgb, tex.a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  });
  const ledGlows = keep(new THREE.Points(glowGeo, glowMat));
  ledGlows.frustumCulled = false;
  ledGlows.userData.noCull = true;
  ledGlows.raycast = () => {};
  root.add(ledGlows);

  const ledSceneCanvas = typeof document !== 'undefined' ? document.getElementById('scene') : null;
  const ledTmpP = new THREE.Vector3();
  const ledTmpG = new THREE.Vector3();
  const ledTmpM = new THREE.Matrix4();
  const ledTmpCol = new THREE.Color();
  const isParentVisible = (o) => {
    let cur = o;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  };
  function updateLeds(t) {
    if (ledSceneCanvas && ledSceneCanvas.height > 0) {
      glowMat.uniforms.uHalfHeight.value = ledSceneCanvas.height * 0.5;
    }
    const animating = tweens.length > 0;
    if (animating) root.updateMatrixWorld(false);
    let matDirty = false;
    let colDirty = false;
    let glowPosDirty = false;
    let glowColDirty = false;
    let glowSizeDirty = false;
    for (let i = 0; i < leds.length; i++) {
      const led = leds[i];
      const vis = isParentVisible(led.parent);
      const visChanged = vis !== led.lastVis;
      // Fast path: skip matrix math on static LEDs unless a tween is running or visibility toggled
      let moved = visChanged;
      if (animating || visChanged) {
        const mw = led.parent.matrixWorld;
        ledTmpP.copy(led.localPos).applyMatrix4(mw);
        if (
          visChanged ||
          Math.abs(ledTmpP.x - led.lastX) > 1e-4 ||
          Math.abs(ledTmpP.y - led.lastY) > 1e-4 ||
          Math.abs(ledTmpP.z - led.lastZ) > 1e-4
        ) {
          moved = true;
          const pScale = mw.getMaxScaleOnAxis();
          const s = vis ? led.size * pScale : 0;
          ledTmpM.makeScale(s, s, s);
          ledTmpM.setPosition(ledTmpP);
          ledInst.setMatrixAt(i, ledTmpM);
          matDirty = true;

          ledTmpG.copy(led.localGlowPos).applyMatrix4(mw);
          glowPosArr[i * 3] = ledTmpG.x;
          glowPosArr[i * 3 + 1] = ledTmpG.y;
          glowPosArr[i * 3 + 2] = ledTmpG.z;
          glowPosDirty = true;

          led.lastX = ledTmpP.x;
          led.lastY = ledTmpP.y;
          led.lastZ = ledTmpP.z;
          led.lastVis = vis;
          led.parentScale = pScale;
        }
      }
      const on = vis && led.isOn(t);
      const hex = on ? led.hex : LED_HEX.off;
      if (on !== led.lastOn || hex !== led.lastHex || moved) {
        ledTmpCol.setHex(hex);
        ledInst.setColorAt(i, ledTmpCol);
        colDirty = true;

        glowSizeArr[i] = on ? led.size * 6 * (led.parentScale || 1) : 0;
        glowSizeDirty = true;

        glowColArr[i * 3] = ((hex >> 16) & 255) / 255;
        glowColArr[i * 3 + 1] = ((hex >> 8) & 255) / 255;
        glowColArr[i * 3 + 2] = (hex & 255) / 255;
        glowColDirty = true;

        led.lastOn = on;
        led.lastHex = hex;
      }
    }
    if (matDirty) ledInst.instanceMatrix.needsUpdate = true;
    if (colDirty && ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true;
    if (glowPosDirty) glowPosAttr.needsUpdate = true;
    if (glowColDirty) glowColAttr.needsUpdate = true;
    if (glowSizeDirty) glowSizeAttr.needsUpdate = true;
  }
  updateLeds(0);

  /* ---------------- 3D confetti celebration pool (1 InstancedMesh) ---------------- */
  const CONFETTI_N = 36;
  const confettiGeo = new THREE.PlaneGeometry(0.06, 0.032);
  const confettiColors = [0x1450d8, 0x19c2b5, 0xff7a00, 0xffcf3f, 0x2ee87a];
  const confettiMesh = keep(new THREE.InstancedMesh(confettiGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }), CONFETTI_N));
  confettiMesh.visible = false;
  confettiMesh.frustumCulled = false;
  confettiMesh.userData.noCull = true;
  confettiMesh.raycast = () => {};
  const confettiDummy = new THREE.Object3D();
  const confettiPool = [];
  for (let i = 0; i < CONFETTI_N; i++) {
    confettiMesh.setColorAt(i, ledTmpCol.setHex(confettiColors[i % confettiColors.length]));
    confettiPool.push({ pos: new THREE.Vector3(), rot: new THREE.Euler(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
  root.add(confettiMesh);

  let confettiActive = false;
  function spawnConfetti(origin) {
    if (!origin) return;
    confettiActive = true;
    confettiMesh.visible = true;
    for (let i = 0; i < CONFETTI_N; i++) {
      const p = confettiPool[i];
      p.pos.copy(origin);
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const a = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.4;
      p.vel.set(Math.cos(a) * spd, 1.5 + Math.random() * 1.8, Math.sin(a) * spd);
      p.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      p.life = 1.6 + Math.random() * 0.9;
    }
  }

  /* ---------------- per-frame update ---------------- */
  const extraUpdaters = [];
  const tmpV = new THREE.Vector3();
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function setBrownout(brightness = 1) {
    const k = THREE.MathUtils.clamp(brightness, 0.12, 1);
    M.lightPanel.color.setRGB(0.968 * k, 0.984 * k, 1.0 * k);
    M.lightCool.color.setRGB(0.863 * k, 0.957 * k, 1.0 * k);
    M.ceiling.emissiveIntensity = 0.55 * k;
  }

  function update(dt, t, camPos) {
    updateTweens(dt);
    wallClock.update();
    updateLeds(t);
    for (const h of hints.values()) h.update(t);
    const camZone = zoneAt(camPos.x, camPos.z);
    for (const s of screens) {
      if (!s.zone || s.zone === camZone || camZone === 'hallway') s.update(t);
    }
    if (stationBench.fanSpinning) cpuFan.rotation.y += dt * 18;
    if (confettiActive) {
      let alive = 0;
      for (let i = 0; i < CONFETTI_N; i++) {
        const p = confettiPool[i];
        if (p.life <= 0) {
          confettiDummy.scale.setScalar(0);
          confettiDummy.updateMatrix();
          confettiMesh.setMatrixAt(i, confettiDummy.matrix);
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          confettiDummy.scale.setScalar(0);
          confettiDummy.updateMatrix();
          confettiMesh.setMatrixAt(i, confettiDummy.matrix);
          continue;
        }
        alive += 1;
        p.vel.y -= 4.2 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.rot.x += p.spin.x * dt;
        p.rot.y += p.spin.y * dt;
        p.rot.z += p.spin.z * dt;
        confettiDummy.position.copy(p.pos);
        confettiDummy.rotation.copy(p.rot);
        confettiDummy.scale.setScalar(1);
        confettiDummy.updateMatrix();
        confettiMesh.setMatrixAt(i, confettiDummy.matrix);
      }
      confettiMesh.instanceMatrix.needsUpdate = true;
      if (alive === 0) {
        confettiActive = false;
        confettiMesh.visible = false;
      }
    }
    for (const fn of extraUpdaters) fn(dt, t, camPos);

    for (const npc of npcs) {
      if (!npc.group.visible) continue;
      const p = npc.group.position;
      const dx = camPos.x - p.x;
      const dz = camPos.z - p.z;
      const dist = Math.hypot(dx, dz);
      const toPlayer = Math.atan2(dx, dz);
      const near = dist < npc.lookRange;
      if (npc.turnBody) {
        const want = near ? toPlayer : npc.baseYaw;
        npc.group.rotation.y += wrap(want - npc.group.rotation.y) * Math.min(1, dt * 2.5);
      }
      const rel = near ? THREE.MathUtils.clamp(wrap(toPlayer - npc.group.rotation.y), -0.9, 0.9) : 0;
      npc.head.rotation.y += (rel - npc.head.rotation.y) * Math.min(1, dt * 4);
      npc.torso.scale.y = 1 + 0.018 * Math.sin(t * 2.1 + npc.phase);
      if (npc.typing && !(npc.name === 'marco' && near)) {
        npc.armL.elbow.rotation.x = -1.05 + 0.07 * Math.sin(t * 15 + npc.phase);
        npc.armR.elbow.rotation.x = -1.05 + 0.07 * Math.sin(t * 13 + npc.phase + 1.3);
      } else if (npc.typing) {
        npc.armR.elbow.rotation.x += (-1.5 - npc.armR.elbow.rotation.x) * Math.min(1, dt * 3);
      }
    }

    marcoTag.visible = tmpV.set(camPos.x - poi.marco.x, 0, camPos.z - poi.marco.z).length() < 7;

    if (waypoint.visible) {
      waypoint.position.y = waypoint.userData.baseY + Math.sin(t * 3) * 0.06;
      waypoint.rotation.y = t * 1.6;
    }
  }

  const stationsMap = { A: stationA, B: stationB, C: stationC, rack, bench: stationBench };

  return {
    root,
    colliders,
    interactables,
    hints,
    npcs,
    materials: M,
    stations: stationsMap,
    storage,
    poi,
    screens: { ojt: ojtScreen, marco2: marcoScreen2 },
    // Clean extension hooks for parallel/add-on station modules (COLLAB.md)
    register,
    addHint,
    addCollider(c) {
      colliders.push(c);
    },
    addStation(key, stationDef) {
      if (stationDef.group) stationDef.group.updateMatrixWorld(true);
      if (stationDef.viewDefs && !stationDef.views) toWorldViews(stationDef);
      stationsMap[key] = stationDef;
      return stationDef;
    },
    addUpdater(fn) {
      if (typeof fn === 'function') extraUpdaters.push(fn);
    },
    spawnConfetti,
    setBrownout,
    setCracHot,
    setColorBlind(on) {
      colorBlindLeds = !!on;
      for (const led of leds) led.refreshColor();
    },
    setHints(ids) {
      const on = new Set(ids);
      for (const [id, h] of hints) h.group.visible = on.has(id);
    },
    setWaypoint(pos) {
      if (!pos) {
        waypoint.visible = false;
        return;
      }
      waypoint.visible = true;
      waypoint.position.set(pos.x, pos.y, pos.z);
      waypoint.userData.baseY = pos.y;
    },
    setPlayerName(name) {
      ojtPlateMat.map.dispose();
      ojtPlateMat.map = TX.makeNameplateTexture(`OJT ${name}`, 'IT Support · Day 1');
      ojtPlateMat.needsUpdate = true;
      ojtScreen.setData({ user: name });
    },
    setOjtLeader(name, score) {
      ojtPoster.setLeader(name, score);
    },
    setNpcResolved,
    resetAll() {
      stationA.reset();
      stationB.reset();
      stationC.reset();
      rack.reset();
      stationBench.reset();
      storage.reset();
      setNpcResolved('jessa', false);
      setNpcResolved('paolo', false);
      setNpcResolved('ken', false);
    },
    setQueue(tickets) {
      ojtScreen.setData({ tickets });
      marcoScreen2.setData({ tickets });
    },
    update
  };
}
