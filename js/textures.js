/**
 * textures.js
 * Textures for the 3D office:
 * - Dynamic screens (monitor displays, switch LCD) are painted live on HTML5 canvas.
 * - Static architectural surfaces and posters load high-res images from assets/textures/
 *   (listed in TEXTURE_ASSETS) and seamlessly fall back to procedural canvas textures
 *   while loading or if any file is missing.
 */
import * as THREE from 'three';

export const BRAND = {
  blue: '#1450d8',
  blueDark: '#0b2a7a',
  navy: '#0b1730',
  orange: '#ff7a00',
  teal: '#19c2b5',
  light: '#eef3ff',
  green: '#2ee87a',
  red: '#ff3b3b',
  amber: '#ffb020'
};

/**
 * Static image overrides on disk in assets/textures/.
 * Only list files that actually exist so the browser never logs 404 warnings.
 * See ASSETS.md for resolution, tiling, and drop-in conventions.
 */
export const TEXTURE_ASSETS = {
  'floor:hub': 'assets/textures/floor-carpet-hub.jpg',
  'floor:cubicle': 'assets/textures/floor-carpet-cubicle.jpg',
  'floor:raised': 'assets/textures/floor-raised-server.jpg',
  'floor:vinyl': 'assets/textures/floor-vinyl-hallway.jpg',
  'surface:desk': 'assets/textures/desk-wood.jpg',
  'surface:fabric': 'assets/textures/partition-fabric.jpg',
  'surface:ceiling': 'assets/textures/ceiling-tile.jpg',
  'surface:wall': 'assets/textures/wall-plaster.jpg',
  'surface:esd': 'assets/textures/esd-mat.jpg',
  'surface:cardboard': 'assets/textures/crate-cardboard.jpg',
  'window:skyline': 'assets/textures/window-skyline.jpg',
  'sign:hub': 'assets/textures/sign-it-hub.jpg',
  'sign:coffee': 'assets/textures/sign-coffee.jpg',
  'poster:safety': 'assets/textures/poster-safety.jpg',
  'poster:osi': 'assets/textures/poster-osi.jpg',
  'poster:values': 'assets/textures/poster-values.jpg',
  'poster:t568b': 'assets/textures/poster-t568b.jpg',
  'poster:pc-anatomy': 'assets/textures/poster-pc-anatomy.jpg',
  'wallpaper:alorika': 'assets/textures/wallpaper-alorika.jpg'
};

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = 'Consolas, "Lucida Console", "Courier New", monospace';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(canvas, { repeat = null, anisotropy = 4, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

const textureLoader = new THREE.TextureLoader();

/**
 * Loads the static image mapped under `assetKey` in TEXTURE_ASSETS using
 * THREE.TextureLoader (avoiding WebGL2 texStorage2D dimension mismatches),
 * or falls back cleanly to `makeFallback()` if no asset is mapped or loading fails.
 * Preserves the returned Texture reference so mergeStatic() in rooms.js stays intact.
 */
export function assetTexture(assetKey, makeFallback, opts = {}) {
  const { repeat = null, anisotropy = 4, srgb = true } = opts;
  const url = assetKey ? TEXTURE_ASSETS[assetKey] : null;
  if (!url) return canvasTexture(makeFallback(), opts);

  const tex = textureLoader.load(
    url,
    undefined,
    undefined,
    () => {
      tex.image = makeFallback();
      tex.needsUpdate = true;
    }
  );
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillRound(ctx, x, y, w, h, r, fill) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function clockString(date = new Date()) {
  let h = date.getHours();
  const m = date.getMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad2(m)} ${ampm}`;
}

function dateString(date = new Date()) {
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}/${date.getFullYear()}`;
}

/** Draws the Alorika emblem + wordmark. (x, y) = left edge, vertical centre. Returns drawn width. */
export function drawLogo(ctx, x, y, h, { light = true, wordmark = true } = {}) {
  const r = h / 2;
  const cx = x + r;
  const grad = ctx.createLinearGradient(x, y - r, x + h, y + r);
  grad.addColorStop(0, BRAND.blue);
  grad.addColorStop(1, BRAND.teal);
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, y, r, 0, Math.PI * 2);
  ctx.fill();
  // headset swoosh
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineWidth = h * 0.1;
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.04, h * 0.25, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  ctx.lineWidth = h * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx + h * 0.25, y + h * 0.06);
  ctx.quadraticCurveTo(cx + h * 0.24, y + h * 0.3, cx + h * 0.02, y + h * 0.3);
  ctx.stroke();
  ctx.fillStyle = BRAND.orange;
  ctx.beginPath();
  ctx.arc(cx - h * 0.02, y + h * 0.3, h * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - h * 0.31, y - h * 0.02, h * 0.1, h * 0.2);
  ctx.fillRect(cx + h * 0.21, y - h * 0.02, h * 0.1, h * 0.2);

  let width = h;
  if (wordmark) {
    const size = h * 0.72;
    const tx = x + h * 1.22;
    const base = y + size * 0.36;
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = light ? '#ffffff' : BRAND.navy;
    const word = 'alorıka';
    ctx.fillText(word, tx, base);
    const before = ctx.measureText('alor').width;
    const iw = ctx.measureText('ı').width;
    ctx.fillStyle = BRAND.orange;
    ctx.beginPath();
    ctx.arc(tx + before + iw / 2, base - size * 0.72, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
    width = tx + ctx.measureText(word).width - x;
  }
  ctx.restore();
  return width;
}

/* ------------------------------------------------------------------ */
/* Shared screen pieces                                                */
/* ------------------------------------------------------------------ */

const wallpaperState = { img: null, ready: false, listeners: [] };
function loadWallpaper() {
  if (wallpaperState.img || !TEXTURE_ASSETS['wallpaper:alorika']) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    wallpaperState.ready = true;
    for (const fn of wallpaperState.listeners) fn();
    wallpaperState.listeners.length = 0;
  };
  img.src = TEXTURE_ASSETS['wallpaper:alorika'];
  wallpaperState.img = img;
}

const cardboardState = { img: null, ready: false, listeners: [] };
function loadCardboard(onReady) {
  if (cardboardState.ready) {
    onReady(cardboardState.img);
    return;
  }
  cardboardState.listeners.push(onReady);
  if (cardboardState.img || !TEXTURE_ASSETS['surface:cardboard']) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    cardboardState.ready = true;
    for (const fn of cardboardState.listeners) fn(img);
    cardboardState.listeners.length = 0;
  };
  img.src = TEXTURE_ASSETS['surface:cardboard'];
  cardboardState.img = img;
}

function drawWallpaper(ctx, w, h) {
  loadWallpaper();
  if (wallpaperState.ready && wallpaperState.img) {
    ctx.drawImage(wallpaperState.img, 0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawLogo(ctx, w * 0.3, h * 0.46, h * 0.2, { light: true });
    ctx.restore();
    return;
  }
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0a1d4f');
  g.addColorStop(0.55, '#1450d8');
  g.addColorStop(1, '#17b3b0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rand = mulberry32(42);
  for (let i = 0; i < 14; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 10 + rand() * 60;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,255,255,0.16)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.globalAlpha = 0.18;
  drawLogo(ctx, w * 0.3, h * 0.46, h * 0.2, { light: true });
  ctx.restore();
}

function drawNetIcon(ctx, x, y, s, ok) {
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.2, s * 0.1);
  ctx.strokeRect(x, y, s, s * 0.7);
  ctx.beginPath();
  ctx.moveTo(x + s * 0.5, y + s * 0.7);
  ctx.lineTo(x + s * 0.5, y + s * 0.9);
  ctx.moveTo(x + s * 0.25, y + s * 0.92);
  ctx.lineTo(x + s * 0.75, y + s * 0.92);
  ctx.stroke();
  if (!ok) {
    ctx.fillStyle = BRAND.red;
    ctx.beginPath();
    ctx.arc(x + s * 0.95, y + s * 0.85, s * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.moveTo(x + s * 0.82, y + s * 0.72);
    ctx.lineTo(x + s * 1.08, y + s * 0.98);
    ctx.moveTo(x + s * 1.08, y + s * 0.72);
    ctx.lineTo(x + s * 0.82, y + s * 0.98);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTaskbar(ctx, w, h, { netOk = true } = {}) {
  const th = Math.round(h * 0.085);
  const y = h - th;
  ctx.fillStyle = 'rgba(8, 14, 32, 0.88)';
  ctx.fillRect(0, y, w, th);
  drawLogo(ctx, 8, y + th / 2, th * 0.7, { wordmark: false });
  const icons = ['#1450d8', '#ff7a00', '#19c2b5', '#9b5cff'];
  icons.forEach((c, i) => fillRound(ctx, 40 + i * (th + 4), y + th * 0.18, th * 0.64, th * 0.64, 4, c));
  const now = new Date();
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${th * 0.36}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(clockString(now), w - 8, y + th * 0.33);
  ctx.font = `${th * 0.3}px ${FONT}`;
  ctx.fillText(dateString(now), w - 8, y + th * 0.72);
  drawNetIcon(ctx, w - 96, y + th * 0.24, th * 0.5, netOk);
  ctx.textAlign = 'left';
}

function drawBrowserChrome(ctx, w, h, url, tabTitle) {
  ctx.fillStyle = '#dfe3ea';
  ctx.fillRect(0, 0, w, 46);
  fillRound(ctx, 10, 6, 170, 20, 6, '#ffffff');
  ctx.fillStyle = '#333';
  ctx.font = `12px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(tabTitle, 22, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 26, w, 20);
  fillRound(ctx, 50, 28, w - 70, 16, 8, '#f1f3f6');
  ctx.fillStyle = '#555';
  ctx.font = `11px ${FONT}`;
  ctx.fillText(url, 62, 36);
  ctx.fillStyle = '#888';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText('←  →', 8, 36);
}

/* ------------------------------------------------------------------ */
/* Monitor screen modes                                                */
/* ------------------------------------------------------------------ */

function drawOff(ctx, w, h) {
  ctx.fillStyle = '#040507';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(255,255,255,0.05)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  g.addColorStop(1, 'rgba(255,255,255,0.025)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawDesktop(ctx, w, h, data) {
  drawWallpaper(ctx, w, h);
  const apps = [
    ['Softphone', BRAND.orange, '☎'],
    ['CRM', BRAND.blue, '☰'],
    ['Knowledge', BRAND.teal, '?'],
    ['Recycle', '#6b7a90', '♻']
  ];
  apps.forEach(([label, col, glyph], i) => {
    const y = 16 + i * 62;
    fillRound(ctx, 18, y, 40, 40, 9, col);
    ctx.fillStyle = '#fff';
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 38, y + 21);
    ctx.font = `11px ${FONT}`;
    ctx.fillText(label, 38, y + 50);
  });
  // welcome widget
  fillRound(ctx, w - 190, 14, 176, 70, 10, 'rgba(255,255,255,0.16)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText(`Good day, ${data.user || 'Agent'}!`, w - 178, 34);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(data.subtitle || 'Status: Ready for calls', w - 178, 54);
  ctx.fillStyle = BRAND.green;
  ctx.beginPath();
  ctx.arc(w - 172, 72, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Alorika OS · All systems normal', w - 162, 73);
  drawTaskbar(ctx, w, h, { netOk: data.netOk !== false });
}

const glitchState = { lines: null };

function drawGlitch(ctx, w, h, t, data) {
  drawDesktop(ctx, w, h, data);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, w, h);
  if (!glitchState.lines) {
    const rand = mulberry32(7);
    glitchState.lines = [];
    for (let i = 0; i < 26; i++) {
      glitchState.lines.push({
        x: rand() * w,
        width: 1 + Math.floor(rand() * 4),
        alpha: 0.5 + rand() * 0.5,
        hue: rand() < 0.18 ? 'magenta' : 'green',
        speed: 3 + rand() * 9
      });
    }
  }
  for (const line of glitchState.lines) {
    const flicker = 0.55 + 0.45 * Math.sin(t * line.speed + line.x);
    ctx.globalAlpha = line.alpha * flicker;
    ctx.fillStyle = line.hue === 'green' ? '#29ff6a' : '#ff3df0';
    const jitter = Math.sin(t * 13 + line.x) > 0.93 ? 3 : 0;
    ctx.fillRect(line.x + jitter, 0, line.width, h);
  }
  ctx.globalAlpha = 1;
  // random transient lines
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = Math.random() < 0.8 ? 'rgba(60,255,120,0.85)' : 'rgba(255,255,255,0.8)';
    ctx.fillRect(Math.random() * w, 0, 1 + Math.random() * 2, h);
  }
  // dead column band
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillRect(w * 0.62, 0, 9, h);
  // horizontal tear (GPU-native self-blit — avoids getImageData CPU readback stalls)
  if (Math.sin(t * 2.3) > 0.7) {
    const sy = Math.floor((t * 140) % Math.max(1, h - 12));
    ctx.drawImage(ctx.canvas, 0, sy, w, 12, 14, sy, w, 12);
  }
}

function drawNoInternet(ctx, w, h, t) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  drawBrowserChrome(ctx, w, h, 'https://portal.alorika.local', 'Alorika Agent Portal');
  // unplugged cable icon
  const cx = 70;
  const cy = 108;
  ctx.strokeStyle = '#5f6672';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy + 22);
  ctx.quadraticCurveTo(cx - 20, cy + 22, cx - 12, cy + 6);
  ctx.stroke();
  ctx.fillStyle = '#5f6672';
  ctx.fillRect(cx - 14, cy - 6, 14, 14);
  ctx.fillRect(cx + 10, cy - 10, 18, 22);
  ctx.fillRect(cx + 4, cy - 4, 6, 3);
  ctx.fillRect(cx + 4, cy + 4, 6, 3);
  ctx.strokeStyle = BRAND.red;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 2, cy - 18);
  ctx.lineTo(cx + 6, cy - 10);
  ctx.moveTo(cx - 2, cy + 22);
  ctx.lineTo(cx + 6, cy + 14);
  ctx.stroke();

  ctx.fillStyle = '#202124';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('No Internet Connection', 120, 104);
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = '#5f6368';
  ctx.fillText('Try:', 120, 130);
  ctx.fillText('• Checking the network cables, modem, and router', 128, 150);
  ctx.fillText('• Reconnecting the LAN cable to the wall jack', 128, 169);
  ctx.font = `11px ${MONO}`;
  ctx.fillStyle = '#80868b';
  ctx.fillText('NET_ERR::DISCONNECTED (Ethernet: media disconnected)', 120, 196);
  // blinking reload button
  const blink = Math.floor(t * 2) % 2 === 0;
  fillRound(ctx, 120, 208, 74, 26, 5, blink ? '#1a73e8' : '#3b86f0');
  ctx.fillStyle = '#fff';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText('Reload', 137, 225);
  // windows-like toast
  fillRound(ctx, w - 214, h - 96, 204, 62, 8, 'rgba(30,34,44,0.95)');
  drawNetIcon(ctx, w - 202, h - 84, 16, false);
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText('Network cable unplugged', w - 170, h - 74);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = '#c9ced8';
  ctx.fillText('Ethernet adapter: no link', w - 170, h - 56);
  ctx.fillText('detected on NIC 1', w - 170, h - 42);
  drawTaskbar(ctx, w, h, { netOk: false });
}

function drawPortal(ctx, w, h, t, data) {
  ctx.fillStyle = '#f4f6fb';
  ctx.fillRect(0, 0, w, h);
  drawBrowserChrome(ctx, w, h, 'https://portal.alorika.local/dashboard', 'Alorika Agent Portal');
  ctx.fillStyle = BRAND.navy;
  ctx.fillRect(0, 46, w, 34);
  drawLogo(ctx, 10, 63, 22, { light: true });
  ctx.fillStyle = '#cfe0ff';
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Agent: ${data.user || 'Agent'}`, w - 12, 63);
  ctx.textAlign = 'left';
  // banner
  const pulse = 0.85 + 0.15 * Math.sin(t * 3);
  fillRound(ctx, 12, 88, w - 24, 34, 8, `rgba(29, 185, 84, ${pulse})`);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText('✔  Connected — Alorika Portal Online', 26, 105);
  const cards = [
    ['Calls in Queue', '12', BRAND.blue],
    ['Your AHT', '05:12', BRAND.orange],
    ['CSAT Today', '96%', BRAND.teal]
  ];
  const cw = (w - 24 - 20) / 3;
  cards.forEach(([label, value, col], i) => {
    const x = 12 + i * (cw + 10);
    fillRound(ctx, x, 132, cw, 70, 8, '#ffffff');
    ctx.fillStyle = col;
    ctx.fillRect(x, 132, 4, 70);
    ctx.fillStyle = '#6b7280';
    ctx.font = `11px ${FONT}`;
    ctx.fillText(label, x + 12, 150);
    ctx.fillStyle = '#111827';
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText(value, x + 12, 180);
  });
  fillRound(ctx, 12, 210, w - 24, 40, 8, '#ffffff');
  ctx.fillStyle = '#374151';
  ctx.font = `12px ${FONT}`;
  ctx.fillText('\u{1F4E2}  Announcement: Team huddle at 3:00 PM — great job on CSAT this week!', 22, 230);
  drawTaskbar(ctx, w, h, { netOk: true });
}

function drawBoot(ctx, w, h, k) {
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = Math.min(1, k * 2.2);
  const lw = h * 0.22;
  drawLogo(ctx, w / 2 - lw * 1.9, h * 0.42, lw, { light: true });
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Alorika OS — starting up', w / 2, h * 0.64);
  // spinner dots
  for (let i = 0; i < 6; i++) {
    const a = k * 14 + i * 0.5;
    const r = 13;
    ctx.globalAlpha = 0.25 + (i / 6) * 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(w / 2 + Math.cos(a) * r, h * 0.78 + Math.sin(a) * r, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  fillRound(ctx, w * 0.3, h * 0.9, w * 0.4, 4, 2, 'rgba(255,255,255,0.15)');
  fillRound(ctx, w * 0.3, h * 0.9, w * 0.4 * Math.min(1, k), 4, 2, BRAND.teal);
}

function drawQueue(ctx, w, h, t, data) {
  ctx.fillStyle = '#0d1424';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#111c33';
  ctx.fillRect(0, 0, w, 44);
  drawLogo(ctx, 10, 22, 24, { light: true });
  ctx.fillStyle = '#9fb4dd';
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('IT Service Desk · Ticket Queue', w - 12, 22);
  ctx.textAlign = 'left';
  const tickets = data.tickets || [];
  const count = Math.max(1, tickets.length);
  const avail = h - 72;
  const gap = count > 3 ? 5 : 8;
  const cardH = Math.min(54, Math.floor((avail - gap * (count - 1)) / count));
  const compact = cardH < 46;
  tickets.forEach((tk, i) => {
    const y = 50 + i * (cardH + gap);
    fillRound(ctx, 10, y, w - 20, cardH, 7, '#16223d');
    const colors = { open: '#ffb020', active: '#3b9cff', progress: '#3b9cff', resolved: '#2ee87a' };
    const col = colors[tk.status] || '#ffb020';
    ctx.fillStyle = col;
    ctx.fillRect(10, y, 4, cardH);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${compact ? 12 : 14}px ${FONT}`;
    ctx.fillText(`#${tk.id}  ${tk.title}`, 22, y + cardH * 0.34);
    ctx.fillStyle = '#9fb4dd';
    ctx.font = `${compact ? 10 : 12}px ${FONT}`;
    ctx.fillText(`${tk.employee} · ${tk.location}`, 22, y + cardH * 0.72);
    const label = tk.statusLabel || tk.status.toUpperCase();
    ctx.font = `700 ${compact ? 10 : 11}px ${FONT}`;
    const lw = ctx.measureText(label).width + 14;
    const ph = compact ? 18 : 22;
    fillRound(ctx, w - 18 - lw, y + (cardH - ph) / 2, lw, ph, ph / 2, col);
    ctx.fillStyle = '#0d1424';
    ctx.fillText(label, w - 11 - lw, y + cardH / 2 + 1);
  });
  ctx.fillStyle = '#5d7299';
  ctx.font = `11px ${FONT}`;
  const cursor = Math.floor(t * 2) % 2 === 0 ? '_' : ' ';
  ctx.fillText(`Logged in: OJT ${data.user || 'Trainee'}  ·  ${clockString()}${cursor}`, 12, h - 12);
}

const TERMINAL_LINES = [
  'dags@it-hub:~$ ping 10.20.4.1 -t',
  'Reply from 10.20.4.1: bytes=32 time=2ms TTL=64',
  'Reply from 10.20.4.1: bytes=32 time=1ms TTL=64',
  'dags@it-hub:~$ ssh admin@alk-sw01',
  'alk-sw01# show interfaces status',
  'Gi0/1  connected   1000  a-full',
  'Gi0/2  connected   1000  a-full',
  'Gi0/4  notconnect  auto  uplink',
  'alk-sw01# show log | inc LINK',
  '%LINK-3-UPDOWN: Gi0/4 changed state to down',
  'dags@it-hub:~$ ./ticket --assign OJT',
  '[OK] Tickets #101 #102 #103 assigned',
  'dags@it-hub:~$ coffee --refill',
  '[OK] Caffeine level: 87%',
  'dags@it-hub:~$ tail -f /var/log/helpdesk.log',
  'INFO  CSR floor 3 — status nominal',
  'WARN  Cubicle B — NIC link down',
  'WARN  Cubicle A — display fault reported'
];

function drawTerminal(ctx, w, h, t) {
  ctx.fillStyle = '#060a08';
  ctx.fillRect(0, 0, w, h);
  ctx.font = `13px ${MONO}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const lineH = 17;
  const visible = Math.floor((h - 10) / lineH);
  const offset = Math.floor(t * 1.4);
  for (let i = 0; i < visible; i++) {
    const line = TERMINAL_LINES[(offset + i) % TERMINAL_LINES.length];
    ctx.fillStyle = line.includes('WARN') ? '#ffcc55' : line.includes('$') || line.includes('#') ? '#8cf5b0' : '#d6e8dc';
    ctx.fillText(line, 10, 6 + i * lineH);
  }
  if (Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = '#8cf5b0';
    ctx.fillRect(10, 6 + visible * lineH - 4, 8, 13);
  }
}

function drawNoSignal(ctx, w, h, t) {
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, w, h);
  const bx = w / 2 - 120 + Math.sin(t * 0.7) * 18;
  const by = h / 2 - 44 + Math.cos(t * 0.5) * 10;
  fillRound(ctx, bx, by, 240, 88, 10, '#102447');
  ctx.strokeStyle = '#3b9cff';
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, 240, 88, 10);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText('NO SIGNAL', bx + 120, by + 32);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = `13px ${FONT}`;
  ctx.fillText('HDMI 1 · Check video cable', bx + 120, by + 60);
  ctx.textAlign = 'left';
}

function drawDnsError(ctx, w, h, t) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  drawBrowserChrome(ctx, w, h, 'https://portal.alorika.local/crm', 'Alorika CRM — Error');
  // Globe with warning triangle
  ctx.strokeStyle = '#5f6672';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(68, 108, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(68, 108, 10, 22, 0, 0, Math.PI * 2);
  ctx.moveTo(46, 108);
  ctx.lineTo(90, 108);
  ctx.stroke();
  ctx.fillStyle = BRAND.amber;
  ctx.beginPath();
  ctx.moveTo(82, 104);
  ctx.lineTo(98, 130);
  ctx.lineTo(66, 130);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = `800 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('!', 82, 126);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#202124';
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText("This site can't be reached", 114, 102);
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = '#5f6368';
  ctx.fillText('portal.alorika.local server IP address could not be found.', 114, 126);
  ctx.fillText('Ethernet link is UP — check IP lease & DNS cache.', 114, 146);
  ctx.font = `11px ${MONO}`;
  ctx.fillStyle = '#c5221f';
  ctx.fillText('DNS_PROBE_FINISHED_NXDOMAIN  (IPv4: 169.254.88.14 APIPA)', 114, 174);
  const pulse = Math.floor(t * 2) % 2 === 0;
  fillRound(ctx, 114, 192, 168, 28, 6, pulse ? BRAND.blue : '#2f6bff');
  ctx.fillStyle = '#fff';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText('>_ Click screen: Open CLI', 124, 210);
  // Taskbar shows netOk = true (Layer 1 is connected!)
  drawTaskbar(ctx, w, h, { netOk: true });
}

function drawPostError(ctx, w, h, t) {
  ctx.fillStyle = '#06080f';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#162138';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = '#8fd3ff';
  ctx.font = `700 14px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('ALORIKA UEFI BIOS v4.20 · BENCH DIAGNOSTIC', 12, 17);
  ctx.font = `13px ${MONO}`;
  const lines = [
    ['#d8e4ff', 'CPU : Intel Core i5-12400 @ 2.50GHz ........ OK'],
    ['#d8e4ff', 'PSU : +12V 12.04V  +5V 5.01V ............... OK'],
    ['#ff5e6c', 'DRAM: DIMM_A1 PARITY / INIT FAILURE ....... FAIL'],
    ['#ffb020', 'BEEP: 3 SHORT BEEPS — MEMORY MODULE FAULT'],
    ['#9fb4dd', 'SLOT B1: 8192 MB DDR4-3200 ................. OK'],
    ['#ff5e6c', 'SLOT A1: UNRESPONSIVE / FAULTY STICK']
  ];
  lines.forEach(([col, txt], i) => {
    ctx.fillStyle = col;
    ctx.fillText(txt, 14, 58 + i * 24);
  });
  const blink = Math.floor(t * 2.5) % 2 === 0;
  fillRound(ctx, 14, h - 76, w - 28, 36, 6, blink ? '#7a1220' : '#4a0d16');
  ctx.fillStyle = '#ffd5da';
  ctx.font = `700 14px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('HALTED: GROUND ESD & REPLACE DIMM_A1', w / 2, h - 58);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#687ea8';
  ctx.font = `11px ${MONO}`;
  ctx.fillText('Bench #1 · Ticket #104 (Mika Ramos — Billing CSR)', 14, h - 18);
}

function drawPostOk(ctx, w, h, t) {
  ctx.fillStyle = '#06100c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0f2d20';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = '#5dffa0';
  ctx.font = `700 14px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('ALORIKA UEFI BIOS v4.20 · POST PASSED', 12, 17);
  ctx.font = `13px ${MONO}`;
  const lines = [
    ['#d8ffe9', 'CPU : Intel Core i5-12400 @ 2.50GHz ........ OK'],
    ['#d8ffe9', 'PSU : +12V 12.04V  +5V 5.01V ............... OK'],
    ['#5dffa0', 'DRAM: 16384 MB DDR4-3200 DUAL-CHANNEL ...... OK'],
    ['#5dffa0', 'SLOT A1: 8192 MB DDR4-3200 (NEW) ........... OK'],
    ['#5dffa0', 'SLOT B1: 8192 MB DDR4-3200 ................. OK'],
    ['#8fd3ff', 'BOOT: Alorika OS 24.04 LTS — VERIFIED']
  ];
  lines.forEach(([col, txt], i) => {
    ctx.fillStyle = col;
    ctx.fillText(txt, 14, 58 + i * 24);
  });
  const pulse = 0.8 + 0.2 * Math.sin(t * 3);
  fillRound(ctx, 14, h - 76, w - 28, 36, 6, `rgba(29, 185, 84, ${pulse})`);
  ctx.fillStyle = '#041a0d';
  ctx.font = `800 15px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('✔ POST OK — READY FOR DEPLOYMENT', w / 2, h - 58);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#73b896';
  ctx.font = `11px ${MONO}`;
  ctx.fillText('MemTest Quick Pass: 0 errors · Single POST beep confirmed', 14, h - 18);
}

/**
 * A live monitor screen. Owns its canvas + texture and redraws itself
 * at a mode-appropriate frame rate.
 */
export class ScreenTexture {
  constructor({ width = 512, height = 300, mode = 'off', data = {} } = {}) {
    this.canvas = makeCanvas(width, height);
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.texture = canvasTexture(this.canvas);
    this.data = { ...data };
    this.mode = mode;
    this.modeStart = 0;
    this.lastDraw = -1;
    this.dirty = true;
    this.onBootDone = null;
    this.bootDuration = 2.6;
    if (!wallpaperState.ready) wallpaperState.listeners.push(() => { this.dirty = true; });
  }

  setMode(mode, { onDone = null, duration = 2.6 } = {}) {
    this.mode = mode;
    this.modeStart = -1;
    this.dirty = true;
    this.onBootDone = onDone;
    this.bootDuration = duration;
  }

  setData(data) {
    Object.assign(this.data, data);
    this.dirty = true;
  }

  get fps() {
    switch (this.mode) {
      case 'glitch': return 14;
      case 'boot': return 30;
      case 'terminal': return 4;
      case 'noSignal':
      case 'noInternet':
      case 'dnsError':
      case 'postError':
      case 'postOk':
      case 'portal':
      case 'queue': return 2;
      case 'desktop': return 0.5;
      default: return 0;
    }
  }

  update(t) {
    if (this.modeStart < 0) this.modeStart = t;
    const fps = this.fps;
    const due = fps > 0 && t - this.lastDraw >= 1 / fps;
    if (!this.dirty && !due) return;
    this.lastDraw = t;
    this.dirty = false;
    const { ctx } = this;
    const { width: w, height: h } = this.canvas;
    const local = t - this.modeStart;
    ctx.save();
    switch (this.mode) {
      case 'glitch': drawGlitch(ctx, w, h, t, this.data); break;
      case 'noSignal': drawNoSignal(ctx, w, h, t); break;
      case 'noInternet': drawNoInternet(ctx, w, h, t); break;
      case 'dnsError': drawDnsError(ctx, w, h, t); break;
      case 'postError': drawPostError(ctx, w, h, t); break;
      case 'postOk': drawPostOk(ctx, w, h, t); break;
      case 'portal': drawPortal(ctx, w, h, t, this.data); break;
      case 'desktop': drawDesktop(ctx, w, h, this.data); break;
      case 'queue': drawQueue(ctx, w, h, t, this.data); break;
      case 'terminal': drawTerminal(ctx, w, h, t); break;
      case 'boot': {
        const k = local / this.bootDuration;
        drawBoot(ctx, w, h, k);
        if (k >= 1 && this.onBootDone) {
          const done = this.onBootDone;
          this.onBootDone = null;
          ctx.restore();
          this.texture.needsUpdate = true;
          done();
          return;
        }
        break;
      }
      default: drawOff(ctx, w, h);
    }
    ctx.restore();
    this.texture.needsUpdate = true;
  }
}

/** Small LCD used on the network switch front panel. */
export class LcdTexture {
  constructor() {
    this.canvas = makeCanvas(256, 64);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.lines = ['ALK-SW01', ''];
    this.color = '#8fd3ff';
    this.on = true;
    this.draw();
  }

  set(line1, line2, color = '#8fd3ff', on = true) {
    this.lines = [line1, line2];
    this.color = color;
    this.on = on;
    this.draw();
  }

  draw() {
    const { ctx } = this;
    ctx.fillStyle = this.on ? '#0a2340' : '#04070c';
    ctx.fillRect(0, 0, 256, 64);
    if (this.on) {
      ctx.fillStyle = this.color;
      ctx.font = `bold 22px ${MONO}`;
      ctx.textBaseline = 'top';
      ctx.fillText(this.lines[0], 10, 6);
      ctx.font = `bold 20px ${MONO}`;
      ctx.fillText(this.lines[1], 10, 34);
    }
    this.texture.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* Static decorative textures                                          */
/* ------------------------------------------------------------------ */

export function makeGlowTexture() {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvasTexture(c, { anisotropy: 1 });
}

export function makeHubSignTexture() {
  return assetTexture('sign:hub', () => {
    const c = makeCanvas(1024, 320);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 1024, 320);
    g.addColorStop(0, '#0b1730');
    g.addColorStop(1, '#132b63');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 320);
    ctx.strokeStyle = 'rgba(25,194,181,0.6)';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 300);
    drawLogo(ctx, 70, 120, 150, { light: true });
    ctx.fillStyle = BRAND.orange;
    ctx.fillRect(70, 212, 884, 5);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 52px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('IT SUPPORT HUB', 70, 262);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = `italic 26px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('Powering every customer conversation', 954, 264);
    return c;
  });
}

export function makeRoomSignTexture(title, subtitle, color = BRAND.blue) {
  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 18, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 42px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 40, 50);
  ctx.fillStyle = '#9fb4dd';
  ctx.font = `22px ${FONT}`;
  ctx.fillText(subtitle, 40, 96);
  return canvasTexture(c);
}

export function makePosterTexture(kind) {
  return assetTexture(`poster:${kind}`, () => {
    const c = makeCanvas(384, 512);
    const ctx = c.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    if (kind === 'safety') {
      ctx.fillStyle = '#fff7e6';
      ctx.fillRect(0, 0, 384, 512);
      ctx.fillStyle = BRAND.orange;
      ctx.fillRect(0, 0, 384, 96);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 40px ${FONT}`;
      ctx.fillText('SAFETY FIRST', 28, 62);
      const steps = ['Power DOWN the device', 'UNPLUG every cable', 'SERVICE the hardware', 'RECONNECT & test'];
      steps.forEach((s, i) => {
        const y = 140 + i * 88;
        ctx.fillStyle = BRAND.navy;
        ctx.beginPath();
        ctx.arc(56, y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `800 28px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), 56, y + 10);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#1f2937';
        ctx.font = `600 22px ${FONT}`;
        ctx.fillText(s, 96, y + 8);
      });
      ctx.fillStyle = '#6b7280';
      ctx.font = `16px ${FONT}`;
      ctx.fillText('Alorika IT · Workplace Safety', 28, 488);
    } else if (kind === 'osi') {
      ctx.fillStyle = '#0b1730';
      ctx.fillRect(0, 0, 384, 512);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText('THE OSI MODEL', 28, 52);
      ctx.fillStyle = '#9fd8ff';
      ctx.font = `16px ${FONT}`;
      ctx.fillText('Troubleshoot from the bottom up!', 28, 80);
      const layers = ['7 Application', '6 Presentation', '5 Session', '4 Transport', '3 Network', '2 Data Link', '1 Physical'];
      const cols = ['#9b5cff', '#7a6bff', '#4f7dff', '#1450d8', '#19a2c2', '#19c2b5', BRAND.orange];
      layers.forEach((l, i) => {
        const y = 100 + i * 52;
        fillRound(ctx, 28, y, 328, 42, 8, cols[i]);
        ctx.fillStyle = '#fff';
        ctx.font = `700 20px ${FONT}`;
        ctx.fillText(l, 44, y + 28);
      });
      ctx.fillStyle = BRAND.orange;
      ctx.font = `700 15px ${FONT}`;
      ctx.fillText('← Check cables first!', 200, 492);
    } else if (kind === 'values') {
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, '#1450d8');
      g.addColorStop(1, '#19c2b5');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 384, 512);
      drawLogo(ctx, 40, 70, 60, { light: true });
      ctx.fillStyle = '#fff';
      ctx.font = `800 34px ${FONT}`;
      ['Customer', 'Obsession.', '', 'Integrity.', '', 'One Team.'].forEach((w, i) => {
        ctx.fillText(w, 40, 180 + i * 46);
      });
      ctx.font = `16px ${FONT}`;
      ctx.fillText('Every ticket is a person waiting.', 40, 480);
    } else if (kind === 't568b') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 384, 512);
      ctx.fillStyle = '#111827';
      ctx.font = `800 28px ${FONT}`;
      ctx.fillText('T568B PINOUT', 28, 52);
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = '#4b5563';
      ctx.fillText('Cat6 patch cable wiring standard', 28, 78);
      const wires = [
        ['1', '#ff9a3c', true], ['2', '#ff9a3c', false], ['3', '#3fbf5a', true], ['4', '#2f6bff', false],
        ['5', '#2f6bff', true], ['6', '#3fbf5a', false], ['7', '#8b5a2b', true], ['8', '#8b5a2b', false]
      ];
      wires.forEach(([n, col, striped], i) => {
        const x = 40 + i * 40;
        ctx.fillStyle = striped ? '#ffffff' : col;
        ctx.fillRect(x, 110, 26, 300);
        if (striped) {
          ctx.fillStyle = col;
          for (let y = 110; y < 410; y += 24) ctx.fillRect(x, y, 26, 11);
        }
        ctx.fillStyle = '#111827';
        ctx.font = `700 18px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(n, x + 13, 440);
        ctx.textAlign = 'left';
      });
      ctx.fillStyle = '#6b7280';
      ctx.font = `14px ${FONT}`;
      ctx.fillText('Tip: a frayed jacket = replace, don’t tape!', 28, 488);
    } else if (kind === 'pc-anatomy') {
      ctx.fillStyle = '#0b1730';
      ctx.fillRect(0, 0, 384, 512);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 28px ${FONT}`;
      ctx.fillText('PC HARDWARE ANATOMY', 24, 52);
      ctx.fillStyle = BRAND.teal;
      ctx.font = `15px ${FONT}`;
      ctx.fillText('CPU · DDR4 RAM · GPU · NVMe · PSU', 24, 80);
      fillRound(ctx, 72, 120, 240, 290, 12, '#14332a');
      ctx.strokeStyle = BRAND.teal;
      ctx.lineWidth = 3;
      ctx.strokeRect(142, 170, 90, 90);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 18px ${FONT}`;
      ctx.fillText('CPU', 168, 222);
      ctx.fillStyle = '#9fb4dd';
      ctx.font = `14px ${FONT}`;
      ctx.fillText('Alorika IT · Hardware Training', 24, 484);
    } else {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, 384, 512);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText('OJT OF THE', 28, 70);
      ctx.fillText('MONTH', 28, 108);
      fillRound(ctx, 92, 150, 200, 220, 14, '#1f2937');
      ctx.fillStyle = '#4b5563';
      ctx.beginPath();
      ctx.arc(192, 230, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(122, 290, 140, 70);
      ctx.fillStyle = BRAND.orange;
      ctx.font = `800 72px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('?', 192, 256);
      ctx.fillStyle = '#ffffff';
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText('Could be YOU.', 192, 420);
      ctx.fillStyle = '#9ca3af';
      ctx.font = `16px ${FONT}`;
      ctx.fillText('Close tickets. Make zero mistakes.', 192, 456);
    }
    return c;
  });
}

/** Dynamic hallway "OJT OF THE MONTH" poster updated from the live leaderboard. */
export class OjtPosterTexture {
  constructor() {
    this.canvas = makeCanvas(384, 512);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.setLeader(null, 0);
  }

  setLeader(name, score = 0) {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0c1528');
    g.addColorStop(1, '#15223d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 384, 512);
    ctx.strokeStyle = 'rgba(25,194,181,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 364, 492);
    ctx.fillStyle = BRAND.orange;
    ctx.font = `800 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('ALORIKA IT SUPPORT HUB', 192, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText('OJT OF THE MONTH', 192, 82);

    fillRound(ctx, 72, 114, 240, 240, 18, '#1a2a4a');
    ctx.strokeStyle = name ? '#ffcf3f' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 3;
    roundRect(ctx, 72, 114, 240, 240, 18);
    ctx.stroke();

    if (name) {
      const initials = name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('');
      const cg = ctx.createLinearGradient(132, 150, 252, 270);
      cg.addColorStop(0, '#ffcf3f');
      cg.addColorStop(1, '#ff7a00');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(192, 214, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b0d00';
      ctx.font = `900 46px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(initials || '★', 192, 216);
      fillRound(ctx, 132, 294, 120, 32, 16, '#ffcf3f');
      ctx.fillStyle = '#1b0d00';
      ctx.font = `800 16px ${FONT}`;
      ctx.fillText('#1 LEADER', 192, 310);
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 26px ${FONT}`;
      ctx.fillText(name.slice(0, 20), 192, 404);
      ctx.fillStyle = '#5dffa0';
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(`${score} pts`, 192, 438);
      ctx.fillStyle = '#9fb4dd';
      ctx.font = `14px ${FONT}`;
      ctx.fillText('Beat this score to take the crown!', 192, 474);
    } else {
      ctx.fillStyle = '#3c4c6b';
      ctx.beginPath();
      ctx.arc(192, 204, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(122, 266, 140, 68);
      ctx.fillStyle = BRAND.orange;
      ctx.font = `800 72px ${FONT}`;
      ctx.fillText('?', 192, 230);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText('Could be YOU.', 192, 408);
      ctx.fillStyle = '#9ca3af';
      ctx.font = `15px ${FONT}`;
      ctx.fillText('Close tickets fast. Zero mistakes.', 192, 444);
    }
    ctx.textAlign = 'left';
    this.texture.needsUpdate = true;
  }
}

export function makeMotherboardTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14332a';
  ctx.fillRect(0, 0, 512, 512);
  // copper trace grid
  ctx.strokeStyle = 'rgba(62, 168, 128, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 20; i < 500; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 16);
    ctx.lineTo(i, 496);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(16, i);
    ctx.lineTo(496, i);
    ctx.stroke();
  }
  // solder pads
  ctx.fillStyle = '#c8a552';
  for (let y = 32; y < 480; y += 48) {
    for (let x = 32; x < 480; x += 48) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#d7efe5';
  ctx.font = `700 18px ${MONO}`;
  ctx.fillText('ALK-MB450 PRO', 24, 42);
  ctx.font = `700 14px ${MONO}`;
  ctx.fillStyle = '#ffcf5c';
  ctx.fillText('DIMM_A1', 310, 62);
  ctx.fillText('DIMM_B1', 392, 62);
  ctx.fillStyle = '#8fd3ff';
  ctx.fillText('CPU_FAN1', 120, 466);
  ctx.fillText('BIOS_SPK', 310, 466);
  return canvasTexture(c);
}

export function makeWhiteboardTexture() {
  const c = makeCanvas(768, 384);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fbfcfd';
  ctx.fillRect(0, 0, 768, 384);
  ctx.font = `italic 700 32px "Comic Sans MS", "Segoe Print", ${FONT}`;
  ctx.fillStyle = '#1450d8';
  ctx.fillText('OJT Golden Rules', 28, 46);
  ctx.font = `italic 700 22px "Segoe Print", "Comic Sans MS", ${FONT}`;
  const rules = [
    ['#0b1220', '1. Unplug cables BEFORE removing hardware'],
    ['#0b1220', '2. No internet? Check Layer 1 (cables) first'],
    ['#0b1220', '3. Link UP but no site? Check IP / DNS (Layer 3)'],
    ['#0b1220', '4. Power cycle = OFF → wait 2 s → ON'],
    ['#0b1220', '5. Ground ESD strap BEFORE opening a PC'],
    ['#b91c1c', '6. Defective parts go to RMA — update tickets!']
  ];
  rules.forEach(([col, r], i) => {
    ctx.fillStyle = col;
    ctx.fillText(r, 30, 92 + i * 44);
  });
  ctx.strokeStyle = BRAND.orange;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(655, 326, 86, 40, -0.08, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = BRAND.orange;
  ctx.font = `italic 700 20px "Comic Sans MS", "Segoe Print", ${FONT}`;
  ctx.fillText('Kaya mo yan!', 596, 332);
  return canvasTexture(c);
}

export function makeNameplateTexture(name, role) {
  const c = makeCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2333';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = BRAND.orange;
  ctx.fillRect(0, 0, 6, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 22px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 16, 22);
  ctx.fillStyle = '#9fb4dd';
  ctx.font = `15px ${FONT}`;
  ctx.fillText(role, 16, 46);
  return canvasTexture(c);
}

export function makeLabelTexture(text, { width = 256, height = 64, bg = '#111827', fg = '#ffffff', size = 30, align = 'center', bold = true } = {}) {
  const c = makeCanvas(width, height);
  const ctx = c.getContext('2d');
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = fg;
  ctx.font = `${bold ? '700 ' : ''}${size}px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  const x = align === 'center' ? width / 2 : align === 'right' ? width - 8 : 8;
  ctx.fillText(text, x, height / 2 + 1);
  return canvasTexture(c);
}

/** Label strip for the switch ports: numbers evenly spread. */
export function makePortStripTexture(count) {
  const c = makeCanvas(512, 48);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1a1f27';
  ctx.fillRect(0, 0, 512, 48);
  ctx.fillStyle = '#dfe7f5';
  ctx.font = `700 28px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * (512 / count);
    ctx.fillStyle = i === 3 ? BRAND.orange : '#dfe7f5';
    ctx.fillText(i === 3 ? '4↑' : String(i + 1), x, 25);
  }
  return canvasTexture(c);
}

function noiseFill(ctx, w, h, base, variance, seed, density = 1) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const rand = mulberry32(seed);
  const n = Math.floor(w * h * 0.12 * density);
  for (let i = 0; i < n; i++) {
    const v = (rand() - 0.5) * variance;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
}

export function makeCarpetTexture(base = '#3d4a5f', accent = '#4a5a73', repeat = [6, 6], assetKey = null) {
  return assetTexture(
    assetKey,
    () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 256, 256, base, 0.35, 11, 2);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      for (let i = 0; i < 256; i += 64) {
        ctx.strokeRect(i + 2, 2, 60, 252);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(0, 0, 256, 2);
      ctx.fillRect(0, 0, 2, 256);
      return c;
    },
    { repeat }
  );
}

export function makeRaisedFloorTexture(repeat = [10, 8]) {
  return assetTexture(
    'floor:raised',
    () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 256, 256, '#9aa3ae', 0.18, 5);
      ctx.strokeStyle = '#5b636e';
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(40,46,56,0.45)';
      for (let y = 40; y < 230; y += 22) {
        for (let x = 40; x < 230; x += 22) {
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return c;
    },
    { repeat }
  );
}

export function makeVinylTexture(repeat = [10, 2.5]) {
  return assetTexture(
    'floor:vinyl',
    () => {
      const c = makeCanvas(512, 256);
      const ctx = c.getContext('2d');
      const rand = mulberry32(99);
      for (let row = 0; row < 4; row++) {
        let x = -rand() * 200;
        while (x < 512) {
          const len = 160 + rand() * 180;
          const shade = 150 + Math.floor(rand() * 30);
          ctx.fillStyle = `rgb(${shade + 20}, ${shade}, ${shade - 30})`;
          ctx.fillRect(x, row * 64, len, 64);
          ctx.strokeStyle = 'rgba(60,40,20,0.12)';
          ctx.lineWidth = 1;
          for (let k = 0; k < 6; k++) {
            ctx.beginPath();
            const y = row * 64 + 6 + rand() * 52;
            ctx.moveTo(x, y);
            ctx.bezierCurveTo(x + len * 0.3, y + 3, x + len * 0.6, y - 3, x + len, y);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(x, row * 64, 2, 64);
          x += len;
        }
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(0, row * 64, 512, 2);
      }
      return c;
    },
    { repeat }
  );
}

export function makeDeskWoodTexture(base = '#d9ccb6', repeat = [1, 1]) {
  return assetTexture(
    'surface:desk',
    () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 256, 256, base, 0.06, 33, 1);
      const rand = mulberry32(77);
      ctx.strokeStyle = 'rgba(110, 82, 50, 0.11)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 36; i++) {
        const y = rand() * 256;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(85, y + (rand() - 0.5) * 6, 170, y + (rand() - 0.5) * 6, 256, y);
        ctx.stroke();
      }
      return c;
    },
    { repeat }
  );
}

export function makeCeilingTexture(repeat = [20, 18]) {
  return assetTexture(
    'surface:ceiling',
    () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 128, 128, '#e9ebee', 0.12, 3, 3);
      ctx.strokeStyle = '#b8bec7';
      ctx.lineWidth = 4;
      ctx.strokeRect(0, 0, 128, 128);
      return c;
    },
    { repeat }
  );
}

/** Live real-time analog corporate wall clock texture. */
export class WallClockTexture {
  constructor() {
    this.canvas = makeCanvas(256, 256);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.lastSec = -1;
    this.update();
  }

  update() {
    const now = new Date();
    const sec = now.getSeconds();
    if (sec === this.lastSec) return;
    this.lastSec = sec;
    const { ctx } = this;
    const cx = 128;
    const cy = 128;
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx, cy, 122, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b2333';
    ctx.lineWidth = 10;
    ctx.stroke();
    // hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const major = i % 3 === 0;
      ctx.strokeStyle = major ? '#0b1730' : '#64748b';
      ctx.lineWidth = major ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (major ? 90 : 98), cy + Math.sin(a) * (major ? 90 : 98));
      ctx.lineTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
      ctx.stroke();
    }
    ctx.fillStyle = BRAND.blue;
    ctx.font = `800 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('alorika', cx, 86);

    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    const drawHand = (angle, len, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
      ctx.stroke();
    };
    drawHand((hr / 12) * Math.PI * 2 - Math.PI / 2, 58, 7, '#0b1730');
    drawHand((min / 60) * Math.PI * 2 - Math.PI / 2, 84, 5, '#1e293b');
    drawHand((sec / 60) * Math.PI * 2 - Math.PI / 2, 92, 2.5, BRAND.orange);
    ctx.fillStyle = BRAND.orange;
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
    this.texture.needsUpdate = true;
  }
}

export function makeWallTexture(base = '#e8ecf1', repeat = [6, 2]) {
  return assetTexture(
    'surface:wall',
    () => {
      const c = makeCanvas(256, 256);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 256, 256, base, 0.07, 21, 2);
      return c;
    },
    { repeat }
  );
}

export function makeEsdMatTexture() {
  return assetTexture('surface:esd', () => {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#267355';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(220,255,245,0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(235,255,248,0.85)';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText('ESD SAFE WORKSURFACE', 325, 240);
    return c;
  });
}

export function makeSkylineTexture() {
  return assetTexture('window:skyline', () => {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#6bb8ff');
    g.addColorStop(0.65, '#cfe7ff');
    g.addColorStop(1, '#8fb8d8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    return c;
  });
}

export function makeServerMeshTexture(repeat = [2, 6]) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2028';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#07090d';
  for (let row = 0; row < 24; row++) {
    const y = 6 + row * 10.6;
    const off = (row % 2) * 5.3;
    for (let col = 0; col < 24; col++) {
      const x = 6 + col * 10.6 + off;
      ctx.beginPath();
      ctx.arc(x % 256, y, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  return canvasTexture(c, { repeat });
}

export function makeWalnutTexture(repeat = [2, 1]) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  noiseFill(ctx, 256, 256, '#765438', 0.14, 41, 1.5);
  const rand = mulberry32(43);
  for (let i = 0; i < 64; i++) {
    const y = rand() * 256;
    ctx.strokeStyle = i % 2 ? 'rgba(42,24,10,0.22)' : 'rgba(165,124,84,0.14)';
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + (rand() - 0.5) * 10, 170, y + (rand() - 0.5) * 10, 256, y);
    ctx.stroke();
  }
  return canvasTexture(c, { repeat });
}

export function makeLightPoolTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,240,0.22)');
  g.addColorStop(0.55, 'rgba(220,238,255,0.08)');
  g.addColorStop(1, 'rgba(220,238,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(c, { anisotropy: 1 });
}

export function makeFabricTexture(base = '#56677e', repeat = [2, 1.5]) {
  return assetTexture(
    'surface:fabric',
    () => {
      const c = makeCanvas(128, 128);
      const ctx = c.getContext('2d');
      noiseFill(ctx, 128, 128, base, 0.3, 17, 4);
      ctx.globalAlpha = 0.08;
      ctx.strokeStyle = '#000';
      for (let i = 0; i < 128; i += 3) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 128);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      return c;
    },
    { repeat }
  );
}

export function makeKeyboardTexture() {
  const c = makeCanvas(512, 160);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, 512, 160);
  const rows = [15, 14, 13, 12];
  rows.forEach((count, r) => {
    const kw = 30;
    const start = 8 + r * 7;
    for (let i = 0; i < count; i++) {
      fillRound(ctx, start + i * 33, 10 + r * 34, kw, 28, 4, '#2a2f38');
    }
  });
  fillRound(ctx, 120, 146 - 8, 260, 18, 4, '#2a2f38');
  return canvasTexture(c);
}

export function makeBinLabelTexture() {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d62828';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 40px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RMA', 128, 42);
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText('DEFECTIVE / E-WASTE', 128, 92);
  return canvasTexture(c);
}

export function makeUpsTexture() {
  const c = makeCanvas(256, 96);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#20252d';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#0f3b25';
  ctx.fillRect(12, 18, 120, 56);
  ctx.fillStyle = '#5dffa0';
  ctx.font = `bold 18px ${MONO}`;
  ctx.fillText('ONLINE', 22, 42);
  ctx.fillText('LOAD 38%', 22, 66);
  ctx.fillStyle = '#c9d1dd';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('UPS 3000', 148, 54);
  return canvasTexture(c);
}

export function makeVentTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8ccd2';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#7d848e';
  for (let y = 8; y < 128; y += 12) ctx.fillRect(8, y, 112, 5);
  return canvasTexture(c);
}

export function makeBoxTexture(text) {
  const c = makeCanvas(256, 192);
  const ctx = c.getContext('2d');
  const tex = canvasTexture(c);
  const drawOverlay = () => {
    // Packing tape seam
    ctx.fillStyle = 'rgba(92, 64, 34, 0.28)';
    ctx.fillRect(0, 88, 256, 18);
    ctx.fillStyle = 'rgba(255, 245, 225, 0.25)';
    ctx.fillRect(0, 89, 256, 3);
    // Crisp white shipping label + mini barcode
    fillRound(ctx, 34, 24, 188, 56, 4, '#ffffff');
    ctx.fillStyle = '#1450d8';
    ctx.fillRect(34, 24, 8, 56);
    ctx.fillStyle = '#111827';
    ctx.font = `800 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 132, 46);
    ctx.fillStyle = '#374151';
    for (let bx = 62; bx < 194; bx += 6) {
      ctx.fillRect(bx, 62, (bx * 7) % 3 === 0 ? 3 : 1.5, 11);
    }
    tex.needsUpdate = true;
  };
  noiseFill(ctx, 256, 192, '#b88b57', 0.18, text.length * 13);
  drawOverlay();
  loadCardboard((img) => {
    ctx.drawImage(img, 0, 0, 256, 192);
    drawOverlay();
  });
  return tex;
}

export function makeCoffeeSignTexture() {
  return assetTexture('sign:coffee', () => {
    const c = makeCanvas(512, 288);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1c1614';
    ctx.fillRect(0, 0, 512, 288);
    ctx.strokeStyle = BRAND.orange;
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 484, 260);
    ctx.strokeStyle = BRAND.teal;
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, 468, 244);
    ctx.fillStyle = '#fff8ec';
    ctx.font = `800 42px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IT FUEL STATION', 256, 118);
    ctx.fillStyle = '#ff9a3c';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText('KAPENG BARAKO · HYDRATION BAR', 256, 168);
    ctx.fillStyle = '#cbbba8';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('ALORIKA FLOOR 3 LOUNGE', 256, 220);
    return c;
  });
}

export function makeFloorDirTexture() {
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 1024, 512);
  g.addColorStop(0, '#0b1730');
  g.addColorStop(1, '#13254a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  // brushed hairline sheen
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 512; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(25, 194, 181, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 988, 476);

  // Header
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 44px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('ALORIKA  ·  FLOOR 3 DIRECTORY', 54, 78);
  ctx.fillStyle = BRAND.teal;
  ctx.fillRect(54, 114, 916, 4);

  // Two-column directory cards
  const card = (x, y, w, h, accent, arrow, title, sub) => {
    fillRound(ctx, x, y, w, h, 14, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = accent;
    ctx.fillRect(x, y + 14, 7, h - 28);
    ctx.fillStyle = accent;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(arrow, x + 24, y + 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText(title, x + 64, y + 44);
    ctx.fillStyle = '#a8bee4';
    ctx.font = `500 19px ${FONT}`;
    ctx.fillText(sub, x + 24, y + 86);
  };
  card(54, 146, 444, 128, BRAND.teal, '◀', 'IT SUPPORT HUB', 'Uncle Dags · OJT Desk · TV · Fuel Bar');
  card(526, 146, 444, 128, BRAND.orange, '▶', 'EQUIPMENT ROOM', 'ALK-SW01 Rack · Spares · ESD & Labs');
  card(54, 296, 444, 128, '#4d94ff', '▼', 'CUBICLE A · TELCO', 'Jessa (#101) · Ken (#105) · Care Floor');
  card(526, 296, 444, 128, '#9b7bff', '▼', 'CUBICLE B · BILLING', 'Paolo (#102) · Billing & Escalations');

  ctx.fillStyle = '#7b95c4';
  ctx.font = `600 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('PRESS TAB FOR FAST-TRAVEL MAP  ·  O FOR SETTINGS  ·  H FOR HELP', 512, 464);
  return canvasTexture(c);
}

export function makeCorkboardTexture() {
  const c = makeCanvas(768, 576);
  const ctx = c.getContext('2d');
  // Warm cork grain
  noiseFill(ctx, 768, 576, '#b88652', 0.2, 41);
  ctx.fillStyle = 'rgba(90, 52, 20, 0.14)';
  for (let i = 0; i < 600; i++) {
    const x = (i * 173) % 768;
    const y = (i * 97) % 576;
    ctx.fillRect(x, y, 4 + (i % 6), 2);
  }
  const pin = (x, y, col) => {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(x - 2, y - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  };
  // Roster sheet (left)
  ctx.save();
  ctx.translate(46, 46);
  ctx.rotate(-0.02);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(6, 8, 286, 360);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 286, 360);
  ctx.fillStyle = BRAND.blue;
  ctx.fillRect(0, 0, 286, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText('FLOOR 3 IT ROSTER', 18, 31);
  ctx.fillStyle = '#1e293b';
  ctx.font = `700 15px ${FONT}`;
  const rows = [
    ['Sir Uncle Dags', 'Senior Tech · Hub'],
    ['OJT Trainee', 'Day 1 · Tickets'],
    ['Jessa V.', 'Cubicle A · Telco'],
    ['Ken B.', 'Cubicle A · Telco'],
    ['Paolo R.', 'Cubicle B · Billing'],
    ['Mika R.', 'Cubicle B · ESD'],
    ['Grace M.', 'NOC · Switch Ops']
  ];
  rows.forEach(([who, role], i) => {
    const ry = 76 + i * 38;
    ctx.fillStyle = i % 2 === 0 ? '#eef3fb' : '#ffffff';
    ctx.fillRect(14, ry - 18, 258, 32);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(who, 22, ry + 2);
    ctx.fillStyle = '#475569';
    ctx.font = `500 13px ${FONT}`;
    ctx.fillText(role, 128, ry + 2);
  });
  pin(143, 12, '#e63946');
  ctx.restore();

  // IT Memo card (top right)
  ctx.save();
  ctx.translate(384, 52);
  ctx.rotate(0.025);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(6, 8, 330, 210);
  ctx.fillStyle = '#eff6ff';
  ctx.fillRect(0, 0, 330, 210);
  ctx.fillStyle = BRAND.teal;
  ctx.fillRect(0, 0, 330, 10);
  ctx.fillStyle = '#0b1730';
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText('LAB BENCH REMINDER', 20, 44);
  ctx.fillStyle = '#334155';
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText('• Check T568B order before crimping', 20, 82);
  ctx.fillText('• Ground ESD strap on RAM swaps', 20, 112);
  ctx.fillText('• Tag all defective gear for RMA', 20, 142);
  ctx.fillText('• Cold water clears espresso jitters!', 20, 172);
  pin(165, 14, '#1450d8');
  ctx.restore();

  // Four pastel sticky notes
  const sticky = (x, y, rot, bg, title, sub, pcol) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(5, 7, 152, 134);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 152, 134);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, 0, 152, 24);
    ctx.fillStyle = '#1f2937';
    ctx.font = `800 18px ${FONT}`;
    ctx.fillText(title, 14, 58);
    ctx.font = `600 14px ${FONT}`;
    ctx.fillStyle = '#374151';
    sub.split('\n').forEach((line, li) => ctx.fillText(line, 14, 86 + li * 19));
    pin(76, 12, pcol);
    ctx.restore();
  };
  sticky(382, 298, -0.04, '#fef08a', 'T568B', 'WO O WG B\nWB G WBr Br', '#ef4444');
  sticky(564, 304, 0.05, '#a7f3d0', 'KPI GOAL', 'Zero mistakes\nS-Rank shift!', '#0ea5e9');
  sticky(82, 424, 0.03, '#fed7aa', 'COFFEE ☕', 'Max 2 cups!\n(or hydrate)', '#f97316');
  sticky(272, 422, -0.05, '#fbcfe8', 'PRINTER', 'Paper jam in\nhallway SE', '#8b5cf6');
  return canvasTexture(c);
}

export function makeSunPoolTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255, 245, 220, 0.85)');
  g.addColorStop(0.55, 'rgba(255, 240, 205, 0.35)');
  g.addColorStop(1, 'rgba(255, 240, 205, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(24, 0, 208, 256);
  // Soften left/right edges
  ctx.globalCompositeOperation = 'destination-in';
  const h = ctx.createLinearGradient(0, 0, 256, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)');
  h.addColorStop(0.18, 'rgba(0,0,0,1)');
  h.addColorStop(0.82, 'rgba(0,0,0,1)');
  h.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 256, 256);
  return canvasTexture(c, { anisotropy: 1 });
}
