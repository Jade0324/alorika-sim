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
  'poster:safety': 'assets/textures/poster-safety.jpg',
  'poster:osi': 'assets/textures/poster-osi.jpg',
  'poster:values': 'assets/textures/poster-values.jpg'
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

function drawWallpaper(ctx, w, h) {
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
  // horizontal tear
  if (Math.sin(t * 2.3) > 0.7) {
    const y = (t * 140) % h;
    const slice = ctx.getImageData(0, Math.floor(y), w, 12);
    ctx.putImageData(slice, 14, Math.floor(y));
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
  tickets.forEach((tk, i) => {
    const y = 56 + i * 62;
    fillRound(ctx, 10, y, w - 20, 54, 8, '#16223d');
    const colors = { open: '#ffb020', active: '#3b9cff', progress: '#3b9cff', resolved: '#2ee87a' };
    const col = colors[tk.status] || '#ffb020';
    ctx.fillStyle = col;
    ctx.fillRect(10, y, 4, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(`#${tk.id}  ${tk.title}`, 24, y + 18);
    ctx.fillStyle = '#9fb4dd';
    ctx.font = `12px ${FONT}`;
    ctx.fillText(`${tk.employee} · ${tk.location}`, 24, y + 38);
    const label = tk.statusLabel || tk.status.toUpperCase();
    ctx.font = `700 11px ${FONT}`;
    const lw = ctx.measureText(label).width + 16;
    fillRound(ctx, w - 20 - lw, y + 16, lw, 22, 11, col);
    ctx.fillStyle = '#0d1424';
    ctx.fillText(label, w - 12 - lw, y + 28);
  });
  ctx.fillStyle = '#5d7299';
  ctx.font = `11px ${FONT}`;
  const cursor = Math.floor(t * 2) % 2 === 0 ? '_' : ' ';
  ctx.fillText(`Logged in: OJT ${data.user || 'Trainee'}  ·  ${clockString()}${cursor}`, 12, h - 12);
}

const TERMINAL_LINES = [
  'marco@it-hub:~$ ping 10.20.4.1 -t',
  'Reply from 10.20.4.1: bytes=32 time=2ms TTL=64',
  'Reply from 10.20.4.1: bytes=32 time=1ms TTL=64',
  'marco@it-hub:~$ ssh admin@alk-sw01',
  'alk-sw01# show interfaces status',
  'Gi0/1  connected   1000  a-full',
  'Gi0/2  connected   1000  a-full',
  'Gi0/4  notconnect  auto  uplink',
  'alk-sw01# show log | inc LINK',
  '%LINK-3-UPDOWN: Gi0/4 changed state to down',
  'marco@it-hub:~$ ./ticket --assign OJT',
  '[OK] Tickets #101 #102 #103 assigned',
  'marco@it-hub:~$ coffee --refill',
  '[OK] Caffeine level: 87%',
  'marco@it-hub:~$ tail -f /var/log/helpdesk.log',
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

/**
 * A live monitor screen. Owns its canvas + texture and redraws itself
 * at a mode-appropriate frame rate.
 */
export class ScreenTexture {
  constructor({ width = 512, height = 300, mode = 'off', data = {} } = {}) {
    this.canvas = makeCanvas(width, height);
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.texture = canvasTexture(this.canvas);
    this.data = { ...data };
    this.mode = mode;
    this.modeStart = 0;
    this.lastDraw = -1;
    this.dirty = true;
    this.onBootDone = null;
    this.bootDuration = 2.6;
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
      case 'noInternet':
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
      case 'noInternet': drawNoInternet(ctx, w, h, t); break;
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

export function makeWhiteboardTexture() {
  const c = makeCanvas(768, 384);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fbfcfd';
  ctx.fillRect(0, 0, 768, 384);
  ctx.font = `italic 700 34px "Comic Sans MS", "Segoe Print", ${FONT}`;
  ctx.fillStyle = '#1450d8';
  ctx.fillText('OJT Golden Rules', 30, 52);
  ctx.font = `italic 24px "Comic Sans MS", "Segoe Print", ${FONT}`;
  const rules = [
    ['#111827', '1. Unplug cables BEFORE removing hardware'],
    ['#111827', '2. No internet? Check Layer 1 (cables) first'],
    ['#111827', '3. Power cycle = OFF → wait → ON'],
    ['#111827', '4. Defective units go to the RMA bin'],
    ['#d62828', '5. Always update the ticket!']
  ];
  rules.forEach(([col, r], i) => {
    ctx.fillStyle = col;
    ctx.fillText(r, 34, 104 + i * 44);
  });
  ctx.strokeStyle = BRAND.orange;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(640, 300, 90, 50, -0.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = BRAND.orange;
  ctx.font = `italic 700 22px "Comic Sans MS", "Segoe Print", ${FONT}`;
  ctx.fillText('Kaya mo yan!', 575, 307);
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

export function makeWallTexture(base = '#e8ecf1', repeat = [4, 1]) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  noiseFill(ctx, 256, 256, base, 0.07, 21, 2);
  return canvasTexture(c, { repeat });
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
  noiseFill(ctx, 256, 192, '#b88b57', 0.18, text.length * 13);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(0, 86, 256, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(40, 30, 176, 46);
  ctx.fillStyle = '#1f2937';
  ctx.font = `700 22px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 54);
  return canvasTexture(c);
}
