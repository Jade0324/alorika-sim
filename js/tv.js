/**
 * tv.js — Alorika TV: a wall-mounted 77" TV on the IT Hub east wall.
 *
 *  - Plays your own video tutorials listed in assets/videos/playlist.json (see VIDEO.md):
 *    VideoTexture on the screen + spatial sound from the TV.
 *  - Until videos are added (or between them) it runs an animated company showreel drawn on a
 *    canvas: brand intro, live IT-Hub stats, team cards, tech tips, a news ticker…
 *  - Click the TV → Theater mode (big player with native controls, playlist, sound toggle).
 *  - "Ambilight": a soft glow on the wall tinted with the picture's average colour.
 */
import * as THREE from 'three';
import { getLeaderboard } from './api.js';
import { TechTrivia } from './trivia.js';
import {
  V, box, cyl, plane, roundedBox, mats, std, makeCanvas, canvasTex, roundRect, labelMat, register, mergeStatic,
  escapeHtml, Led, glowTexture
} from './stationKit.js';

const SOUND_KEY = 'alorika_sim_tv_sound';
const W = 1280;
const H = 720;
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

// Reserved by Gemini for the TV (COLLAB.md): IT Hub east wall, facing -x.
const TV_POS = { x: -0.1, z: -4.3, y: 1.95 };
const SCREEN_W = 1.86;
const SCREEN_H = SCREEN_W * 9 / 16;

const WIRES_568B = [
  { c: '#ff8a1f', s: true, n: 'Orange-White' },
  { c: '#ff8a1f', s: false, n: 'Orange' },
  { c: '#2fbf5a', s: true, n: 'Green-White' },
  { c: '#2f6bff', s: false, n: 'Blue' },
  { c: '#2f6bff', s: true, n: 'Blue-White' },
  { c: '#2fbf5a', s: false, n: 'Green' },
  { c: '#8b5a2b', s: true, n: 'Brown-White' },
  { c: '#8b5a2b', s: false, n: 'Brown' }
];

const TEAM = [
  { n: 'Sir Uncle Dags', r: 'Senior Tech', q: '“Has never lost a cable. Allegedly.”', c: '#35e0ff', i: 'UD' },
  { n: 'Grace', r: 'NOC Engineer', q: '“Sees all. Pings all.”', c: '#ffcf8f', i: 'GT' },
  { n: 'Jessa', r: 'Telco Care', q: '“Monitor whisperer.”', c: '#ff7aa8', i: 'JV' },
  { n: 'Paolo', r: 'Billing Support', q: '“Allergic to red LEDs.”', c: '#4ff59a', i: 'PR' },
  { n: 'Ken', r: 'Telco Care', q: '“Flushes DNS for fun.”', c: '#9fd8ff', i: 'KB' },
  { n: 'Mika', r: 'Billing Support', q: '“Hears POST beeps in her sleep.”', c: '#c9a7ff', i: 'MR' }
];

const HEADLINES = [
  'Welcome to the team, OJT {name}! 🎉',
  'REMINDER: T568B = Orange-White · Orange · Green-White · Blue · Blue-White · Green · Brown-White · Brown',
  'FACILITIES: The coffee machine is fixed. Please stop thanking it.',
  'NOC: All links green. Mostly.',
  'NEW: RJ45 Crimping Station & PC Parts Lab now open in the Equipment Room',
  'HR: Please stop labelling cables "DO NOT TOUCH — UNCLE DAGS".',
  'IT TIP: Lock your PC with Win + L. Yes, even for a coffee run.',
  'CAFETERIA: Pancit Friday is back by popular demand',
  'SECURITY: Nobody from IT will ever ask for your password. Not even Sir Uncle Dags.',
  'TRIVIA: The first computer "bug" was a real moth, found in 1947',
  'RUMOUR: seven rubber ducks are hiding somewhere on Floor 3. Quack.',
  'NEW: Tech Trivia on Alorika TV: click the TV and beat Sir Uncle Dags’ quiz'
];

const TIPS = ['t568b', 'esd', 'power', 'dns', 'layer1', 'paste'];

/* ------------------------------------------------------------------ */
/* Showreel (resolution-independent canvas drawing, 1280×720 design)   */
/* ------------------------------------------------------------------ */

class Showreel {
  constructor(ctx, tv) {
    this.ctx = ctx;
    this.tv = tv;
    this.bg = new Image();
    this.bgReady = false;
    this.bg.onload = () => {
      this.bgReady = true;
    };
    this.bg.src = 'assets/textures/wallpaper-alorika.jpg';
    this.segments = [
      { key: 'brand', dur: 6.5 },
      { key: 'stats', dur: 7.5 },
      { key: 'team', dur: 8.5 },
      { key: 'tip', dur: 8 },
      { key: 'live', dur: 7 },
      { key: 'labs', dur: 7.5 },
      { key: 'tutorials', dur: 6.5 }
    ];
    this.total = this.segments.reduce((s, x) => s + x.dur, 0);
    this.leaders = [];
    this.refreshLeaders();
  }

  async refreshLeaders() {
    try {
      const { entries } = await getLeaderboard(3);
      this.leaders = Array.isArray(entries) ? entries.slice(0, 3) : [];
    } catch {
      this.leaders = [];
    }
  }

  playerName() {
    return this.ctx.state.playerName || 'Trainee';
  }

  /** The ticker is rebuilt only when one of these changes. */
  tickerKey() {
    const d = this.tv.center && this.tv.center.ducks;
    const a = this.ctx.achievements;
    return `${this.playerName()}|${d && d.found ? d.found.size : -1}|${a && a.unlocked ? a.unlocked.size : -1}`;
  }

  /** Live headlines: a duck-hunt riddle and the Wall of Fame count. */
  extraHeadlines() {
    const out = [];
    const d = this.tv.center && this.tv.center.ducks;
    if (d && typeof d.hint === 'function' && d.ducks.length) {
      const h = d.hint();
      out.push(h ? `DUCK WATCH: ${h}. Quack. (${d.found.size}/${d.ducks.length} found)` : `DUCK WATCH: all ${d.ducks.length} ducks found by ${this.playerName()}. Certified Rubber Duck Debugger! 🦆`);
    }
    const a = this.ctx.achievements;
    if (a && a.unlocked && a.all && a.unlocked.size) out.push(`WALL OF FAME: ${this.playerName()} has ${a.unlocked.size}/${a.all.length} achievements. See the plaques in the IT Hub!`);
    return out;
  }

  ticketStats() {
    const tm = this.ctx.tickets;
    const list = tm && tm.tickets ? [...tm.tickets.values()] : [];
    const resolved = list.filter((t) => t.status === 'resolved');
    const tracked = tm && tm.tracked && tm.tracked.status !== 'resolved' ? tm.tracked : null;
    let step = '';
    if (tracked && typeof tm.stepOf === 'function') {
      const s = tm.stepOf(tracked);
      step = (s && (s.label || s.objective || s.title)) || '';
    }
    return { open: list.length - resolved.length, resolved: resolved.length, tracked, step };
  }

  /** Draws one frame into a 2D context of any size (design space 1280×720). */
  draw(g, cw, ch, t) {
    g.save();
    g.scale(cw / W, ch / H);
    this.drawBackground(g, t);
    const lt = t % this.total;
    const loop = Math.floor(t / this.total);
    let acc = 0;
    for (const seg of this.segments) {
      if (lt < acc + seg.dur) {
        const local = lt - acc;
        const fade = Math.min(1, local / 0.55, (seg.dur - local) / 0.55);
        g.save();
        g.globalAlpha = Math.max(0, fade);
        this[`seg_${seg.key}`](g, local, seg.dur, loop);
        g.restore();
        break;
      }
      acc += seg.dur;
    }
    this.drawChrome(g, t);
    g.restore();
  }

  drawBackground(g, t) {
    if (this.bgReady) {
      const z = 1.08 + 0.05 * Math.sin(t * 0.045);
      const w = W * z;
      const h = H * z;
      g.drawImage(this.bg, (W - w) / 2 + Math.sin(t * 0.03) * 24, (H - h) / 2 + Math.cos(t * 0.025) * 14, w, h);
    } else {
      const grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#061433');
      grd.addColorStop(1, '#0f3fa8');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 4; i++) {
        const x = W * (0.55 + 0.35 * Math.sin(t * 0.11 + i * 1.7));
        const y = H * (0.5 + 0.35 * Math.cos(t * 0.09 + i * 2.1));
        const r = 260 + 80 * Math.sin(t * 0.2 + i);
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, i % 2 ? 'rgba(25,194,181,0.35)' : 'rgba(47,107,255,0.35)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
      }
    }
    // left-side shade so text always reads well
    const shade = g.createLinearGradient(0, 0, W * 0.75, 0);
    shade.addColorStop(0, 'rgba(3,10,28,0.78)');
    shade.addColorStop(1, 'rgba(3,10,28,0.05)');
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
  }

  drawChrome(g, t) {
    // channel bug
    g.fillStyle = 'rgba(5,12,30,0.72)';
    roundRect(g, 36, 30, 250, 46, 12);
    g.fill();
    g.fillStyle = `rgba(255,59,78,${0.55 + 0.45 * Math.sin(t * 4)})`;
    g.beginPath();
    g.arc(60, 53, 8, 0, Math.PI * 2);
    g.fill();
    g.font = `800 22px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('ALORIKA TV', 78, 54);
    g.font = `700 14px ${FONT}`;
    g.fillStyle = '#ff8e99';
    g.fillText('LIVE', 228, 54);

    // clock
    const d = new Date();
    const hh = d.getHours();
    const time = `${((hh + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
    g.textAlign = 'right';
    g.font = `700 30px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.fillText(time, W - 40, 50);
    g.font = `600 15px ${FONT}`;
    g.fillStyle = '#9fd8ff';
    g.fillText(d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase(), W - 40, 78);

    // news ticker
    const y = H - 62;
    g.fillStyle = 'rgba(4,10,26,0.88)';
    g.fillRect(0, y, W, 62);
    g.fillStyle = '#ff7a00';
    g.fillRect(0, y, 210, 62);
    g.fillStyle = '#ffffff';
    g.font = `800 20px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('ALORIKA NEWS', 105, y + 32);
    const key = this.tickerKey();
    if (!this.tickerText || this.tickerKeyNow !== key) {
      this.tickerKeyNow = key;
      this.tickerName = this.playerName();
      const lines = HEADLINES.map((h) => h.replace('{name}', this.tickerName));
      lines.splice(1, 0, ...this.extraHeadlines());
      this.tickerText = lines.join('     •     ');
      g.font = `600 24px ${FONT}`;
      this.tickerWidth = g.measureText(this.tickerText).width + 120;
    }
    g.save();
    g.beginPath();
    g.rect(222, y, W - 222, 62);
    g.clip();
    g.font = `600 24px ${FONT}`;
    g.fillStyle = '#e9efff';
    g.textAlign = 'left';
    const off = (t * 95) % this.tickerWidth;
    for (let x = 240 - off; x < W; x += this.tickerWidth) g.fillText(this.tickerText, x, y + 32);
    g.restore();
  }

  title(g, kicker, text, y = 150) {
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `800 20px ${FONT}`;
    g.fillStyle = '#ff9a3d';
    g.fillText(kicker.toUpperCase(), 120, y - 52);
    g.font = `800 56px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.fillText(text, 120, y);
  }

  card(g, x, y, w, h, r = 22) {
    g.fillStyle = 'rgba(8,18,42,0.72)';
    roundRect(g, x, y, w, h, r);
    g.fill();
    g.strokeStyle = 'rgba(140,200,255,0.28)';
    g.lineWidth = 2;
    g.stroke();
  }

  /* ---- segments ---- */

  seg_brand(g, lt) {
    const k = Math.min(1, lt / 0.9);
    const x = 120 - (1 - k) * 60;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = `800 170px ${FONT}`;
    g.fillStyle = '#ffffff';
    const a = 'alor';
    const iChar = 'ı';
    const b = 'ka';
    const wa = g.measureText(a).width;
    const wi = g.measureText(iChar).width;
    g.fillText(a + iChar + b, x, 360);
    // the orange dot drops onto the dotless i
    const dk = Math.min(1, Math.max(0, (lt - 0.6) / 0.7));
    const bounce = dk < 1 ? Math.abs(Math.cos(dk * Math.PI * 2.2)) * (1 - dk) : 0;
    const dotY = 360 - 150 - bounce * 120 - (1 - Math.min(1, dk * 3)) * 160;
    g.fillStyle = '#ff7a00';
    g.beginPath();
    g.arc(x + wa + wi / 2, dotY, 22, 0, Math.PI * 2);
    g.fill();
    // tagline typing
    const tag = 'Customer experience, delivered with heart.';
    const n = Math.floor(Math.max(0, lt - 1.4) * 22);
    g.font = `600 38px ${FONT}`;
    g.fillStyle = '#bfe9ff';
    g.fillText(tag.slice(0, n) + (n < tag.length && Math.sin(lt * 10) > 0 ? '▍' : ''), 126, 440);
    g.font = `700 22px ${FONT}`;
    g.fillStyle = '#19c2b5';
    g.fillText('I T   S U P P O R T   H U B   ·   F L O O R   3', 128, 500);
  }

  seg_stats(g, lt) {
    this.title(g, 'By the numbers', 'Alorika IT, this month');
    const s = this.ticketStats();
    const tiles = [
      { v: null, txt: '24/7', l: 'Support coverage' },
      { v: 99.97, dec: 2, suf: '%', l: 'Network uptime' },
      { v: 1284 + s.resolved, dec: 0, l: 'Tickets resolved' },
      { v: 4, dec: 0, suf: ' min', l: 'Avg. first response' }
    ];
    tiles.forEach((tile, i) => {
      const appear = Math.min(1, Math.max(0, (lt - 0.3 - i * 0.18) / 0.5));
      const x = 120 + i * 262;
      const y = 230 + (1 - appear) * 40;
      g.save();
      g.globalAlpha *= appear;
      this.card(g, x, y, 240, 250);
      const p = Math.min(1, Math.max(0, (lt - 0.5 - i * 0.18) / 1.3));
      const e = 1 - Math.pow(1 - p, 3);
      let txt = tile.txt;
      if (tile.v !== null) {
        const val = tile.v * e;
        txt = (tile.dec ? val.toFixed(tile.dec) : Math.round(val).toLocaleString()) + (tile.suf || '');
      }
      g.textAlign = 'center';
      g.fillStyle = i % 2 ? '#35e0ff' : '#ffffff';
      g.font = `800 ${txt.length > 6 ? 54 : 64}px ${FONT}`;
      g.fillText(txt, x + 120, y + 130);
      g.font = `600 22px ${FONT}`;
      g.fillStyle = '#9fb0d0';
      g.fillText(tile.l, x + 120, y + 190);
      g.restore();
    });
  }

  seg_team(g, lt) {
    this.title(g, 'The people of Floor 3', 'Meet the team');
    const name = this.playerName();
    const people = [...TEAM, { n: name, r: 'OJT · Day 1', q: '“New this week. Already a legend.”', c: '#ff7a00', i: initials(name), you: true }];
    people.forEach((p, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const appear = Math.min(1, Math.max(0, (lt - 0.25 - i * 0.12) / 0.45));
      const x = 120 + col * 262;
      const y = 196 + row * 214 + (1 - appear) * 30;
      g.save();
      g.globalAlpha *= appear;
      this.card(g, x, y, 244, 196, 20);
      if (p.you) {
        g.strokeStyle = 'rgba(255,122,0,0.9)';
        g.lineWidth = 3;
        roundRect(g, x, y, 244, 196, 20);
        g.stroke();
      }
      const cx = x + 56;
      const cy = y + 62;
      const grd = g.createLinearGradient(cx - 38, cy - 38, cx + 38, cy + 38);
      grd.addColorStop(0, p.c);
      grd.addColorStop(1, '#1450d8');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(cx, cy, 38, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#071226';
      g.font = `800 26px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(p.i, cx, cy + 1);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#ffffff';
      g.font = `800 24px ${FONT}`;
      g.fillText(clip(g, p.n, 130), x + 106, y + 56);
      g.fillStyle = p.c;
      g.font = `700 16px ${FONT}`;
      g.fillText(p.r, x + 106, y + 80);
      g.fillStyle = '#c3d0ee';
      g.font = `italic 600 17px ${FONT}`;
      wrap(g, p.q, x + 20, y + 132, 210, 22);
      if (p.you) {
        g.fillStyle = '#ff7a00';
        roundRect(g, x + 160, y + 14, 70, 26, 13);
        g.fill();
        g.fillStyle = '#fff';
        g.font = `800 14px ${FONT}`;
        g.textAlign = 'center';
        g.fillText('NEW', x + 195, y + 32);
      }
      g.restore();
    });
  }

  seg_tip(g, lt, dur, loop) {
    const tip = TIPS[loop % TIPS.length];
    const titles = {
      t568b: 'T568B: the wire order',
      esd: 'Ground yourself first',
      power: 'Switch reset done right',
      dns: 'Website not loading?',
      layer1: 'Check Layer 1 first',
      paste: 'Thermal paste: pea-sized'
    };
    this.title(g, '💡 Tech tip of the day', titles[tip]);
    if (tip === 't568b') {
      WIRES_568B.forEach((w, i) => {
        const appear = Math.min(1, Math.max(0, (lt - 0.4 - i * 0.15) / 0.35));
        const x = 130 + i * 128;
        const h = 300 * appear;
        g.fillStyle = w.s ? '#f4f4ef' : w.c;
        g.fillRect(x, 520 - h, 64, h);
        if (w.s) {
          g.fillStyle = w.c;
          for (let yy = 520 - h; yy < 520; yy += 36) g.fillRect(x, yy, 64, Math.min(16, 520 - yy));
        }
        g.globalAlpha *= 1;
        g.fillStyle = '#ffffff';
        g.font = `800 28px ${FONT}`;
        g.textAlign = 'center';
        g.fillText(String(i + 1), x + 32, 560);
        g.font = `600 15px ${FONT}`;
        g.fillStyle = '#c3d0ee';
        g.fillText(w.n, x + 32, 584);
      });
      g.font = `600 22px ${FONT}`;
      g.fillStyle = '#9fd8ff';
      g.textAlign = 'left';
      g.fillText('Clip facing down, contacts up: pin 1 is on the left. Practise at the Crimping Station!', 130, 200);
      return;
    }
    const lines = {
      esd: ['Clip on the ESD wrist strap BEFORE opening a PC.', 'Static you cannot even feel can kill RAM and CPUs.', 'Strap → mat → then touch parts by the edges.'],
      power: ['Switch frozen? Power-cycle it properly:', 'OFF  →  wait 2 seconds  →  ON', 'The pause lets the capacitors fully drain.'],
      dns: ['Try these in the IT Command Prompt:', 'ipconfig /flushdns     ipconfig /renew', 'Then: ping portal.alorika.local'],
      layer1: ['Before blaming software, look at the cable.', 'Link LED off or red? It is a physical (Layer 1) problem.', 'Re-seat or replace the cable, then test again.'],
      paste: ['One pea-sized dot in the middle of the CPU.', 'The cooler spreads it. More is NOT better.', 'Try it yourself in the PC Parts Lab.']
    }[tip];
    this.card(g, 120, 210, 860, 300);
    lines.forEach((l, i) => {
      const appear = Math.min(1, Math.max(0, (lt - 0.4 - i * 0.5) / 0.4));
      g.save();
      g.globalAlpha *= appear;
      g.textAlign = 'left';
      const code = tip === 'dns' && i > 0;
      g.font = code ? `700 34px Consolas, "Courier New", monospace` : `${i === 1 ? 800 : 600} ${i === 1 ? 36 : 28}px ${FONT}`;
      g.fillStyle = code ? '#5dffa0' : i === 1 ? '#ffffff' : '#c3d0ee';
      g.fillText(l, 160, 290 + i * 80);
      g.restore();
    });
    if (tip === 'power') {
      const c = Math.max(0, 2 - ((lt * 1.2) % 3));
      g.strokeStyle = '#ff7a00';
      g.lineWidth = 10;
      g.beginPath();
      g.arc(1110, 360, 70, -Math.PI / 2, -Math.PI / 2 + (c / 2) * Math.PI * 2);
      g.stroke();
      g.fillStyle = '#fff';
      g.font = `800 44px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(c.toFixed(1), 1110, 376);
    }
  }

  seg_live(g, lt) {
    g.save();
    this.title(g, '● Live', 'IT Hub dashboard');
    g.restore();
    const s = this.ticketStats();
    const cards = [
      { big: String(s.open), l: 'Open tickets', c: s.open ? '#ffb020' : '#2ee87a' },
      { big: String(s.resolved), l: 'Resolved this shift', c: '#2ee87a' }
    ];
    cards.forEach((c, i) => {
      const x = 120 + i * 262;
      this.card(g, x, 220, 240, 200);
      g.textAlign = 'center';
      g.fillStyle = c.c;
      g.font = `800 84px ${FONT}`;
      g.fillText(c.big, x + 120, 335);
      g.fillStyle = '#9fb0d0';
      g.font = `600 22px ${FONT}`;
      g.fillText(c.l, x + 120, 390);
    });
    this.card(g, 644, 220, 500, 200);
    g.textAlign = 'left';
    g.font = `700 18px ${FONT}`;
    g.fillStyle = '#ff9a3d';
    g.fillText('NOW WORKING ON', 674, 262);
    g.font = `800 30px ${FONT}`;
    g.fillStyle = '#ffffff';
    if (s.tracked) {
      g.fillText(clip(g, `#${s.tracked.def.id} · ${s.tracked.def.title}`, 440), 674, 306);
      g.font = `600 22px ${FONT}`;
      g.fillStyle = '#c3d0ee';
      wrap(g, s.step || 'In progress…', 674, 346, 440, 28);
    } else {
      g.fillText(s.open ? 'Picking the next ticket…' : 'Queue clear! ☕', 674, 306);
    }
    this.card(g, 120, 440, 640, 130);
    g.font = `700 18px ${FONT}`;
    g.fillStyle = '#ff9a3d';
    g.fillText('🏆 TOP OJTs', 150, 480);
    if (!this.leaders.length) {
      g.font = `600 24px ${FONT}`;
      g.fillStyle = '#c3d0ee';
      g.fillText('Wide open. Could be YOU.', 150, 530);
    } else {
      this.leaders.forEach((e, i) => {
        g.font = `800 24px ${FONT}`;
        g.fillStyle = ['#ffcf3f', '#d7dce3', '#e3a06b'][i] || '#fff';
        g.fillText(`${i + 1}. ${clip(g, e.name, 160)}`, 150 + i * 205, 532);
        g.font = `600 18px ${FONT}`;
        g.fillStyle = '#9fb0d0';
        g.fillText(`${Number(e.total_score || 0).toLocaleString()} pts`, 150 + i * 205, 558);
      });
    }
    // your Training Center record (straight from the stations)
    const tc = this.ctx.training;
    const cables = tc && tc.crimper ? tc.crimper.stats.made : 0;
    const pcs = tc && tc.pc ? tc.pc.stats : null;
    this.card(g, 784, 440, 360, 130);
    g.font = `700 18px ${FONT}`;
    g.fillStyle = '#35e0ff';
    g.fillText('🧪 YOUR LAB RECORD', 812, 480);
    g.font = `700 22px ${FONT}`;
    g.fillStyle = '#ffffff';
    g.fillText(`🔌 ${cables} cable${cables === 1 ? '' : 's'}   🧩 ${pcs ? pcs.builds : 0} builds`, 812, 522);
    g.fillText(`🕵️ ${pcs ? pcs.faults : 0} faults fixed`, 812, 554);
  }

  seg_labs(g, lt) {
    this.title(g, 'New in the Equipment Room', 'Hands-on training labs');
    // card 1: RJ45
    this.card(g, 120, 210, 500, 380);
    g.save();
    const wob = Math.sin(lt * 2) * 4;
    g.translate(370, 330);
    for (let i = 0; i < 8; i++) {
      const w = WIRES_568B[i];
      g.fillStyle = w.s ? '#f4f4ef' : w.c;
      g.fillRect(-150 + i * 10, -6 + wob * (i % 2 ? 1 : -1) * 0.3, 140, 7);
      if (w.s) {
        g.fillStyle = w.c;
        for (let x = -150; x < -10; x += 18) g.fillRect(x + i * 10, -6, 8, 7);
      }
    }
    g.restore();
    g.fillStyle = 'rgba(220,235,255,0.35)';
    roundRect(g, 330, 290, 150, 80, 10);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 3;
    g.stroke();
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#e6b84c';
      g.fillRect(440, 298 + i * 8.5, 30, 4);
    }
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    g.font = `800 34px ${FONT}`;
    g.fillText('RJ45 Crimping Station', 150, 450);
    g.fillStyle = '#c3d0ee';
    g.font = `600 22px ${FONT}`;
    wrap(g, 'Strip, sort, crimp and test your own Cat6 patch cables, with Sir Uncle Dags on video call.', 150, 494, 440, 30);
    // card 2: PC
    this.card(g, 644, 210, 500, 380);
    const f = Math.sin(lt * 1.6) * 8;
    g.fillStyle = '#1b2333';
    roundRect(g, 700, 250, 150, 170, 10);
    g.fill();
    g.strokeStyle = '#35e0ff';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#19c2b5';
    g.fillRect(880, 262 - f, 120, 26);
    g.fillStyle = '#1450d8';
    g.fillRect(880, 300 + f * 0.6, 26, 90);
    g.fillRect(914, 300 + f * 0.6, 26, 90);
    g.fillStyle = '#c9d0d8';
    g.fillRect(960, 310 - f * 0.4, 60, 60);
    g.fillStyle = '#e6b84c';
    g.fillRect(975, 325 - f * 0.4, 30, 30);
    g.fillStyle = '#2f6bff';
    g.fillRect(1030, 270 + f, 70, 140);
    g.fillStyle = '#ffffff';
    g.font = `800 34px ${FONT}`;
    g.textAlign = 'left';
    g.fillText('PC Parts Lab', 674, 450);
    g.fillStyle = '#c3d0ee';
    g.font = `600 22px ${FONT}`;
    wrap(g, 'Tear down a real PC (RAM, GPU, CPU, SSD, PSU), learn every part, then rebuild it so it POSTs.', 674, 494, 440, 30);
  }

  seg_tutorials(g, lt) {
    const vids = this.tv.videos;
    this.title(g, 'Alorika TV', vids.length ? 'Video tutorials' : 'Video tutorials · coming soon');
    const pulse = 1 + 0.06 * Math.sin(lt * 4);
    g.save();
    g.translate(980, 380);
    g.scale(pulse, pulse);
    g.fillStyle = 'rgba(255,122,0,0.9)';
    g.beginPath();
    g.arc(0, 0, 110, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(-34, -52);
    g.lineTo(58, 0);
    g.lineTo(-34, 52);
    g.closePath();
    g.fill();
    g.restore();
    g.textAlign = 'left';
    if (vids.length) {
      g.font = `600 28px ${FONT}`;
      g.fillStyle = '#c3d0ee';
      g.fillText(`${vids.length} tutorial${vids.length > 1 ? 's' : ''} recorded by your trainers:`, 120, 250);
      vids.slice(0, 5).forEach((v, i) => {
        g.font = `700 30px ${FONT}`;
        g.fillStyle = '#ffffff';
        g.fillText(`▶  ${clip(g, v.title || v.file, 620)}`, 140, 310 + i * 52);
      });
      g.font = `700 24px ${FONT}`;
      g.fillStyle = '#35e0ff';
      g.fillText('Click the TV to watch with sound.', 120, 600);
    } else {
      g.font = `600 32px ${FONT}`;
      g.fillStyle = '#c3d0ee';
      wrap(g, 'Step-by-step videos recorded by your own trainers are on the way. Stay tuned!', 120, 270, 640, 44);
      g.font = `700 24px ${FONT}`;
      g.fillStyle = '#35e0ff';
      g.fillText('Meanwhile: try the labs in the Equipment Room →', 120, 440);
    }
  }
}

function initials(name) {
  const parts = String(name).trim().split(/\s+/);
  return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function clip(g, text, maxW) {
  let s = String(text);
  if (g.measureText(s).width <= maxW) return s;
  while (s.length > 1 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function wrap(g, text, x, y, maxW, lh) {
  const words = String(text).split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, yy);
      line = w;
      yy += lh;
    } else {
      line = test;
    }
  }
  if (line) g.fillText(line, x, yy);
}

/* ------------------------------------------------------------------ */
/* Background jingle (soft, spatial, ducked under voices)              */
/* ------------------------------------------------------------------ */

class TvMusic {
  constructor(audio) {
    this.audio = audio;
    this.out = null;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
  }

  get ac() {
    return this.audio && this.audio.ctx;
  }

  ensure(dest) {
    if (this.out || !this.ac) return !!this.out;
    this.out = this.ac.createGain();
    this.out.gain.value = 0.9;
    const lp = this.ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    this.out.connect(lp).connect(dest);
    return true;
  }

  start(dest) {
    if (!this.ensure(dest) || this.timer) return;
    this.nextTime = this.ac.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  note(midi, t, dur, { type = 'triangle', gain = 0.04, attack = 0.02 } = {}) {
    const ac = this.ac;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  schedule() {
    const ac = this.ac;
    if (!ac) return;
    const eighth = 60 / 96 / 2;
    // Cmaj7 – Am7 – Fmaj7 – G6, one bar each
    const chords = [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59]];
    const arp = [0, 2, 1, 3, 2, 1, 3, 2];
    while (this.nextTime < ac.currentTime + 0.25) {
      const t = this.nextTime;
      const s = this.step % 32;
      const chord = chords[Math.floor(s / 8)];
      if (s % 8 === 0) {
        chord.forEach((m) => this.note(m, t, eighth * 8.6, { gain: 0.018, attack: 0.35 }));
        this.note(chord[0] - 12, t, eighth * 3, { type: 'sine', gain: 0.07, attack: 0.01 });
      }
      if (s % 8 === 4) this.note(chord[0] - 12, t, eighth * 2.5, { type: 'sine', gain: 0.05, attack: 0.01 });
      if (s % 8 !== 7 || Math.random() < 0.5) this.note(chord[arp[s % 8]] + 12, t, eighth * 1.6, { type: 'sine', gain: 0.03, attack: 0.005 });
      this.step++;
      this.nextTime += eighth;
    }
  }
}

/* ------------------------------------------------------------------ */
/* The TV                                                              */
/* ------------------------------------------------------------------ */

export class AlorikaTV {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.videos = [];
    this.program = { kind: 'showreel', index: -1 };
    this.soundOn = localStorage.getItem(SOUND_KEY) !== '0';
    this.time = 0;
    this.drawAccum = 1;
    this.visible = false;
    this.greeted = false;
    this.theaterOpen = false;
    this.ambiAccum = 0;
    this.frustum = new THREE.Frustum();
    this.projScreen = new THREE.Matrix4();

    this.canvas = makeCanvas(800, 450);
    this.g = this.canvas.getContext('2d');
    this.canvasTex = canvasTex(this.canvas, { anisotropy: 8 });
    this.reel = new Showreel(ctx, this);
    this.music = new TvMusic(ctx.audio);

    this.trivia = new TechTrivia(ctx);
    this.theaterTab = 'watch';
    this.build();
    this.buildTheater();
    this.loadPlaylist();
  }

  /* ---------------- 3D ---------------- */

  build() {
    const M = mats();
    const g = new THREE.Group();
    g.name = 'alorika-tv';
    g.position.set(TV_POS.x, 0, TV_POS.z);
    g.rotation.y = -Math.PI / 2; // face -x, into the IT Hub
    this.group = g;
    this.ctx.world.root.add(g);
    const y = TV_POS.y;

    // ambilight halo on the wall (additive, tinted by the picture)
    this.ambiMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x2f6bff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const halo = plane(g, SCREEN_W * 1.55, SCREEN_H * 1.9, this.ambiMat, 0, y, 0.004);
    halo.raycast = () => {};
    halo.userData.keep = true;

    // wall bracket + body
    box(g, 0.42, 0.32, 0.03, M.metalDark, 0, y, 0.018);
    const bodyMat = std(0x0d0f13, 0.32, 0.4);
    roundedBox(g, SCREEN_W + 0.05, SCREEN_H + 0.055, 0.045, 0.012, bodyMat, 0, y, 0.058);
    // screen
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.canvasTex, toneMapped: false });
    this.screen = plane(g, SCREEN_W, SCREEN_H, this.screenMat, 0, y + 0.004, 0.0815);
    this.screen.userData.keep = true;
    // glossy glass sheen over the screen
    const sheen = makeCanvas(256, 144);
    const sg = sheen.getContext('2d');
    const grd = sg.createLinearGradient(0, 0, 256, 144);
    grd.addColorStop(0, 'rgba(255,255,255,0.10)');
    grd.addColorStop(0.42, 'rgba(255,255,255,0.02)');
    grd.addColorStop(0.43, 'rgba(255,255,255,0)');
    grd.addColorStop(1, 'rgba(255,255,255,0.03)');
    sg.fillStyle = grd;
    sg.fillRect(0, 0, 256, 144);
    const sheenMesh = plane(g, SCREEN_W, SCREEN_H, new THREE.MeshBasicMaterial({ map: canvasTex(sheen), transparent: true, depthWrite: false, toneMapped: false }), 0, y + 0.004, 0.0822);
    sheenMesh.raycast = () => {};
    sheenMesh.userData.keep = true;
    // bottom bezel logo + standby LED
    plane(g, 0.12, 0.022, labelMat('alorika', { width: 256, height: 48, bg: '#0d0f13', fg: '#c9d1dd', size: 30 }), 0, y - SCREEN_H / 2 - 0.014, 0.081);
    this.led = new Led(g, V(SCREEN_W / 2 - 0.03, y - SCREEN_H / 2 - 0.016, 0.082), { size: 0.005, color: 'white' });

    // soundbar
    const sbY = y - SCREEN_H / 2 - 0.13;
    box(g, 1.1, 0.03, 0.12, M.metalDark, 0, sbY - 0.04, 0.06);
    roundedBox(g, 1.0, 0.07, 0.08, 0.03, std(0x15181d, 0.85), 0, sbY, 0.07);
    plane(g, 0.96, 0.05, std(0x23272e, 0.95), 0, sbY, 0.1105);
    plane(g, 0.22, 0.03, labelMat('ALORIKA TV', { width: 256, height: 36, bg: '#1d2129', fg: '#7dd3fc', size: 20 }), 0.36, sbY + 0.048, 0.0705).rotation.x = -Math.PI / 2;

    // big invisible click target over the whole TV + soundbar (its top stops at the screen edge,
    // so the rubber duck sitting on top of the TV stays clickable)
    const hit = new THREE.Mesh(new THREE.BoxGeometry(SCREEN_W + 0.1, SCREEN_H + 0.2, 0.2), M.proxy);
    hit.position.set(0, y - 0.1, 0.09);
    g.add(hit);
    register(this.ctx, [hit, this.screen], 'tv:watch', 'Alorika TV', {
      range: 11,
      describe: () => ({
        title: 'Alorika TV 📺',
        sub: this.program.kind === 'video' ? `Now playing: ${this.currentVideo()?.title || 'Tutorial'} · Click to watch` : 'Company showreel · Click to watch (theater mode)'
      })
    });

    mergeStatic(g);
    this.ctx.bus.on('action', ({ action }) => {
      if (action === 'tv:watch') this.openTheater();
    });
    this.worldPos = g.localToWorld(V(0, y, 0.2));
  }

  currentVideo() {
    return this.program.kind === 'video' ? this.videos[this.program.index] : null;
  }

  /* ---------------- playlist / video ---------------- */

  async loadPlaylist() {
    try {
      const res = await fetch('assets/videos/playlist.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.videos) ? data.videos : [];
      this.videos = list
        .filter((v) => v && typeof v.file === 'string' && v.file.trim())
        .map((v) => ({ ...v, src: /^(https?:)?\//.test(v.file) || v.file.startsWith('assets/') ? v.file : `assets/videos/${v.file}` }));
      this.showreelBetween = data.showreel !== false;
      this.renderPlaylist();
    } catch {
      this.videos = [];
    }
  }

  ensureVideo() {
    if (this.video) return this.video;
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.addEventListener('ended', () => this.nextProgram());
    v.addEventListener('error', () => {
      if (this.program.kind === 'video') this.nextProgram();
    });
    this.video = v;
    this.videoTex = new THREE.VideoTexture(v);
    this.videoTex.colorSpace = THREE.SRGBColorSpace;
    this.hiddenHost = document.createElement('div');
    this.hiddenHost.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:-10px;';
    this.hiddenHost.appendChild(v);
    document.body.appendChild(this.hiddenHost);
    return v;
  }

  /** Routes TV sound (video + jingle) into the ambience bus so voice lines duck it. */
  ensureAudio() {
    const a = this.ctx.audio;
    if (this.audioReady || !a || !a.ctx) return !!this.audioReady;
    const ac = a.ctx;
    const dest = a.ambience || a.master;
    this.mix = ac.createGain();
    this.mix.gain.value = this.soundOn ? 1 : 0;
    this.spatial = ac.createGain();
    this.direct = ac.createGain();
    this.direct.gain.value = 0;
    this.panner = ac.createPanner();
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 2.2;
    this.panner.rolloffFactor = 1.4;
    this.panner.maxDistance = 30;
    const p = this.worldPos;
    if (this.panner.positionX) {
      this.panner.positionX.value = p.x;
      this.panner.positionY.value = p.y;
      this.panner.positionZ.value = p.z;
    } else {
      this.panner.setPosition(p.x, p.y, p.z);
    }
    this.mix.connect(this.spatial).connect(this.panner).connect(dest);
    this.mix.connect(this.direct).connect(dest);
    this.audioReady = true;
    return true;
  }

  routeVideoAudio() {
    if (!this.video || this.videoRouted || !this.ensureAudio()) return;
    try {
      const src = this.ctx.audio.ctx.createMediaElementSource(this.video);
      const vg = this.ctx.audio.ctx.createGain();
      vg.gain.value = 1.6;
      src.connect(vg).connect(this.mix);
      this.videoRouted = true;
    } catch {
      // the element keeps its own (non-spatial) output
    }
  }

  setProgram(kind, index = -1) {
    this.program = { kind, index };
    if (kind === 'video') {
      const v = this.ensureVideo();
      const item = this.videos[index];
      if (!item) return this.setProgram('showreel');
      this.routeVideoAudio();
      if (v.dataset.src !== item.src) {
        v.dataset.src = item.src;
        v.src = item.src;
        if (item.poster) v.poster = item.poster.startsWith('assets/') ? item.poster : `assets/videos/${item.poster}`;
        this.setCaptions(item);
      }
      v.currentTime = 0;
      const p = v.play();
      if (p && p.catch) {
        p.catch(() => {
          v.muted = true;
          v.play().catch(() => {});
        });
      }
      this.screenMat.map = this.videoTex;
    } else {
      if (this.video) this.video.pause();
      this.screenMat.map = this.canvasTex;
      this.reelStart = this.time;
    }
    this.screenMat.needsUpdate = true;
    this.renderPlaylist();
    this.updateTheaterStage();
  }

  setCaptions(item) {
    const v = this.video;
    [...v.querySelectorAll('track')].forEach((t) => t.remove());
    if (!item.captions) return;
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = 'English';
    track.srclang = 'en';
    track.src = item.captions.startsWith('assets/') ? item.captions : `assets/videos/${item.captions}`;
    track.default = true;
    v.appendChild(track);
  }

  nextProgram() {
    if (!this.videos.length) return this.setProgram('showreel');
    if (this.program.kind === 'video') {
      const next = this.program.index + 1;
      if (next >= this.videos.length && this.showreelBetween) return this.setProgram('showreel');
      return this.setProgram('video', next % this.videos.length);
    }
    return this.setProgram('video', 0);
  }

  /* ---------------- theater mode ---------------- */

  buildTheater() {
    const el = document.createElement('div');
    el.id = 'tv-theater';
    el.className = 'modal tv-theater';
    el.innerHTML = `
      <div class="tvt-card" role="dialog" aria-label="Alorika TV">
        <header class="tvt-head">
          <div class="tvt-brand"><span class="tvt-dot"></span>ALORIKA TV <small>LIVE</small></div>
          <div class="tvt-tabs"><button type="button" class="tvt-tab active" data-tv="tab:watch">📺 Watch</button><button type="button" class="tvt-tab" data-tv="tab:trivia">🎮 Tech Trivia</button></div>
          <div class="tvt-now" id="tvt-now">Company showreel</div>
          <button type="button" class="tvt-btn" data-tv="sound" id="tvt-sound"></button>
          <button type="button" class="tvt-close" data-tv="close" aria-label="Close">&times;</button>
        </header>
        <div class="tvt-main">
          <div class="tvt-stage" id="tvt-stage"></div>
          <aside class="tvt-list">
            <div class="tvt-list-head">Now on Alorika TV</div>
            <div id="tvt-items"></div>
            <p class="tvt-hint">Your trainers' video tutorials appear here once they are added to the playlist.</p>
          </aside>
          <div class="tvt-trivia" id="tvt-trivia"></div>
        </div>
        <footer class="tvt-foot"><kbd>Esc</kbd> back to work &middot; the TV keeps playing in the IT Hub</footer>
      </div>`;
    document.body.appendChild(el);
    this.theater = el;
    this.stage = el.querySelector('#tvt-stage');
    this.hiCanvas = makeCanvas(1280, 720);
    this.hiG = this.hiCanvas.getContext('2d');
    this.hiCanvas.className = 'tvt-canvas';
    this.trivia.mount(el.querySelector('#tvt-trivia'));
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tv]');
      if (e.target === el) this.closeTheater();
      if (!btn) return;
      const act = btn.dataset.tv;
      if (act === 'close') this.closeTheater();
      else if (act === 'sound') this.toggleSound();
      else if (act === 'reel') this.setProgram('showreel');
      else if (act === 'tab:watch' || act === 'tab:trivia') this.setTheaterTab(act.slice(4));
      else if (act.startsWith('vid:')) this.setProgram('video', Number(act.slice(4)));
    });
    window.addEventListener('keydown', (e) => {
      if (!this.theaterOpen) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeTheater();
      } else if (this.theaterTab === 'trivia' && !e.repeat && this.trivia.key(e)) {
        e.preventDefault();
        e.stopPropagation();
      } else if (!(e.target instanceof HTMLInputElement)) {
        e.stopPropagation(); // keep WASD / phone keys from leaking into the game
      }
    }, true);
    this.syncSoundButton();
    this.renderPlaylist();
  }

  renderPlaylist() {
    const host = this.theater && this.theater.querySelector('#tvt-items');
    if (!host) return;
    const reelActive = this.program.kind === 'showreel';
    const items = [`<button type="button" class="tvt-item ${reelActive ? 'active' : ''}" data-tv="reel"><span class="tvt-thumb reel">▶</span><span><b>Alorika company showreel</b><small>Live dashboard · team · tech tips</small></span></button>`];
    this.videos.forEach((v, i) => {
      const active = this.program.kind === 'video' && this.program.index === i;
      const meta = [v.presenter, v.duration].filter(Boolean).map(escapeHtml).join(' · ') || 'Video tutorial';
      items.push(`<button type="button" class="tvt-item ${active ? 'active' : ''}" data-tv="vid:${i}"><span class="tvt-thumb">▶</span><span><b>${escapeHtml(v.title || v.file)}</b><small>${meta}</small></span></button>`);
    });
    host.innerHTML = items.join('');
    const now = this.theater.querySelector('#tvt-now');
    if (now) now.textContent = this.program.kind === 'video' ? `Now playing: ${this.currentVideo()?.title || 'Tutorial'}` : 'Now playing: Company showreel';
  }

  /** 📺 Watch ↔ 🎮 Tech Trivia (a playing tutorial pauses while you quiz). */
  setTheaterTab(tab) {
    if (tab === this.theaterTab) return;
    this.theaterTab = tab;
    const card = this.theater.querySelector('.tvt-card');
    card.classList.toggle('trivia', tab === 'trivia');
    this.theater.querySelectorAll('.tvt-tab').forEach((b) => b.classList.toggle('active', b.dataset.tv === `tab:${tab}`));
    if (tab === 'trivia') {
      if (this.video && !this.video.paused) {
        this.video.pause();
        this.pausedForTrivia = true;
      }
      const now = this.theater.querySelector('#tvt-now');
      if (now) now.textContent = 'Tech Trivia · hosted by Sir Uncle Dags';
      this.trivia.render();
    } else {
      if (this.pausedForTrivia && this.video && this.program.kind === 'video') this.video.play().catch(() => {});
      this.pausedForTrivia = false;
      this.renderPlaylist();
    }
    if (this.ctx.audio && typeof this.ctx.audio.tap === 'function') this.ctx.audio.tap();
  }

  /** The in-world TV shows the quiz while someone plays it. */
  triviaOnTv() {
    return this.theaterOpen && this.theaterTab === 'trivia';
  }

  updateTheaterStage() {
    if (!this.theaterOpen) return;
    if (this.program.kind === 'video' && this.video) {
      this.video.controls = true;
      if (this.video.parentElement !== this.stage) {
        this.stage.innerHTML = '';
        this.stage.appendChild(this.video);
      }
    } else if (this.hiCanvas.parentElement !== this.stage) {
      this.stage.innerHTML = '';
      this.stage.appendChild(this.hiCanvas);
    }
  }

  openTheater() {
    if (this.theaterOpen) return;
    this.theaterOpen = true;
    if (this.ctx.audio && typeof this.ctx.audio.init === 'function') this.ctx.audio.init();
    this.ensureAudio();
    this.setListening(true);
    this.ctx.hud.openModal('#tv-theater');
    this.updateTheaterStage();
    this.renderPlaylist();
    this.ctx.bus.emit('training:tv', { video: this.program.kind === 'video' ? this.currentVideo()?.title || true : null });
    if (this.ctx.audio && typeof this.ctx.audio.tap === 'function') this.ctx.audio.tap();
  }

  closeTheater() {
    if (!this.theaterOpen) return;
    this.theaterOpen = false;
    if (this.pausedForTrivia) {
      this.pausedForTrivia = false;
      this.theaterTab = 'watch';
      this.theater.querySelector('.tvt-card').classList.remove('trivia');
      this.theater.querySelectorAll('.tvt-tab').forEach((b) => b.classList.toggle('active', b.dataset.tv === 'tab:watch'));
    }
    if (this.video) {
      this.video.controls = false;
      if (this.video.parentElement !== this.hiddenHost) this.hiddenHost.appendChild(this.video);
      if (this.program.kind === 'video' && this.video.paused) this.video.play().catch(() => {});
    }
    this.setListening(false);
    this.ctx.hud.closeModal('#tv-theater');
  }

  /** In theater mode the sound is direct (not spatial) and a bit louder. */
  setListening(theater) {
    if (!this.audioReady) return;
    const ac = this.ctx.audio.ctx;
    this.spatial.gain.setTargetAtTime(theater ? 0 : 1, ac.currentTime, 0.15);
    this.direct.gain.setTargetAtTime(theater ? 0.55 : 0, ac.currentTime, 0.15);
  }

  toggleSound() {
    this.soundOn = !this.soundOn;
    localStorage.setItem(SOUND_KEY, this.soundOn ? '1' : '0');
    if (this.audioReady) this.mix.gain.setTargetAtTime(this.soundOn ? 1 : 0, this.ctx.audio.ctx.currentTime, 0.1);
    this.syncSoundButton();
  }

  syncSoundButton() {
    const b = this.theater && this.theater.querySelector('#tvt-sound');
    if (b) b.innerHTML = this.soundOn ? '🔊 TV sound on' : '🔇 TV sound off';
  }

  /* ---------------- per frame ---------------- */

  update(dt) {
    this.time += dt;
    const { ctx } = this;
    const zone = ctx.player ? ctx.player.zone : 'hub';
    const near = ctx.state.started && (zone === 'hub' || zone === 'hallway');
    this.group.visible = zone !== 'cubicleA' && zone !== 'cubicleB' || !ctx.state.started;
    this.led.update(this.time);

    // in view?
    const cam = ctx.camera;
    this.projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    const inView = this.group.visible && this.frustum.intersectsObject(this.screen);
    this.visible = inView;

    // programme schedule: showreel ↔ your tutorial videos (videos only play while someone can watch)
    if (this.videos.length && ctx.state.started) {
      const reelFor = this.reelLoops ? this.reel.total : 30;
      if (this.program.kind === 'showreel' && (near || this.theaterOpen) && this.time - (this.reelStart || 0) > reelFor) {
        this.reelLoops = (this.reelLoops || 0) + 1;
        this.nextProgram();
      } else if (this.program.kind === 'video' && this.video) {
        const watching = near || this.theaterOpen;
        if (!watching && !this.video.paused) {
          this.autoPaused = true;
          this.video.pause();
        } else if (watching && this.autoPaused && this.video.paused) {
          this.autoPaused = false;
          this.video.play().catch(() => {});
        }
      }
    }

    // music only while you can hear it (IT Hub / hallway, or theater)
    const wantMusic = this.program.kind === 'showreel' && (near || this.theaterOpen) && ctx.audio && ctx.audio.ctx;
    if (wantMusic && this.ensureAudio()) this.music.start(this.mix);
    else this.music.stop();

    // screen texture: the quiz (canvas) while trivia is on, otherwise the programme
    const triviaOn = this.triviaOnTv();
    if (triviaOn) this.trivia.update(dt);
    const wantMap = triviaOn || this.program.kind !== 'video' || !this.videoTex ? this.canvasTex : this.videoTex;
    if (this.screenMat.map !== wantMap) {
      this.screenMat.map = wantMap;
      this.screenMat.needsUpdate = true;
    }
    if (triviaOn) {
      this.drawAccum += dt;
      if (this.drawAccum >= 1 / 12) {
        this.drawAccum = 0;
        this.drawTrivia(this.g, this.canvas.width, this.canvas.height, this.time);
        this.canvasTex.needsUpdate = true;
      }
    } else if (this.program.kind === 'showreel') {
      this.drawAccum += dt;
      if (inView && this.drawAccum >= 1 / 15) { // 15 fps is plenty for slides + a ticker, and halves texture uploads
        this.drawAccum = 0;
        this.reel.draw(this.g, this.canvas.width, this.canvas.height, this.time);
        this.canvasTex.needsUpdate = true;
      }
      if (this.theaterOpen) this.reel.draw(this.hiG, 1280, 720, this.time);
    }

    // ambilight follows the picture
    this.ambiAccum += dt;
    if (inView && this.ambiAccum > 0.2) {
      this.ambiAccum = 0;
      this.sampleAmbient();
    }

    // Sir Uncle Dags mentions the TV the first time you walk up to it
    if (!this.greeted && ctx.state.started && zone === 'hub' && cam.position.distanceTo(this.worldPos) < 4.2) {
      this.greeted = true;
      ctx.bus.emit('voice:play', { id: 'm_tv', priority: 1 });
    }

    // refresh leaderboard occasionally
    if (Math.floor(this.time) % 90 === 0 && Math.floor(this.time - dt) % 90 !== 0) this.reel.refreshLeaders();
  }

  /** The quiz as seen on the wall TV (1280×720 design space). */
  drawTrivia(g, cw, ch, t) {
    const v = this.trivia.view();
    g.save();
    g.scale(cw / W, ch / H);
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, '#120a2e');
    grd.addColorStop(1, '#0b2a6e');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) {
      const x = W * (0.2 + 0.3 * i) + Math.sin(t * 0.7 + i * 2) * 120;
      const rg = g.createRadialGradient(x, 0, 0, x, 0, 520);
      rg.addColorStop(0, ['rgba(255,122,0,0.22)', 'rgba(53,224,255,0.2)', 'rgba(201,167,255,0.2)'][i]);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffcf3f';
    g.font = `900 54px ${FONT}`;
    g.fillText('🎮 ALORIKA TECH TRIVIA', W / 2, 150);
    g.fillStyle = '#9fd8ff';
    g.font = `700 24px ${FONT}`;
    g.fillText(v.state === 'lobby' ? 'hosted by Sir Uncle Dags · click the TV to play!' : `Question ${Math.min(v.i + 1, v.n)}/${v.n}  ·  ⭐ ${v.score || 0}${v.streak >= 3 ? '  ·  🔥 x2' : ''}`, W / 2, 192);
    if (v.state === 'question' || v.state === 'reveal') {
      const c = v.cur;
      g.fillStyle = '#ffffff';
      g.font = `800 40px ${FONT}`;
      wrap(g, c.q, W / 2, 262, 1040, 48);
      c.options.forEach((txt, k) => {
        const x = 150 + (k % 2) * 500;
        const y = 380 + Math.floor(k / 2) * 110;
        let fill = 'rgba(8,18,42,0.8)';
        if (v.state === 'reveal') fill = k === c.correct ? 'rgba(46,232,122,0.85)' : k === v.chosen ? 'rgba(255,77,94,0.85)' : 'rgba(8,18,42,0.45)';
        if (c.hidden.has(k)) fill = 'rgba(8,18,42,0.2)';
        g.fillStyle = fill;
        roundRect(g, x, y, 480, 90, 18);
        g.fill();
        g.fillStyle = c.hidden.has(k) ? 'rgba(255,255,255,0.25)' : '#ffffff';
        g.textAlign = 'left';
        g.font = `900 30px ${FONT}`;
        g.fillText('ABCD'[k], x + 24, y + 56);
        g.font = `700 26px ${FONT}`;
        g.fillText(clip(g, txt, 400), x + 70, y + 55);
        g.textAlign = 'center';
      });
      if (v.state === 'question') {
        g.fillStyle = 'rgba(255,255,255,0.15)';
        g.fillRect(150, 612, 980, 14);
        g.fillStyle = v.timeLeft < 5 ? '#ff4d5e' : '#35e0ff';
        g.fillRect(150, 612, 980 * Math.max(0, v.timeLeft / v.time), 14);
      }
    } else if (v.state === 'end') {
      g.fillStyle = '#ffffff';
      g.font = `900 72px ${FONT}`;
      g.fillText(`${v.correct}/${v.n} correct`, W / 2, 360);
      g.font = `800 44px ${FONT}`;
      g.fillStyle = '#ffcf3f';
      g.fillText(`${v.score} points`, W / 2, 440);
    } else {
      g.fillStyle = '#ffffff';
      g.font = `800 40px ${FONT}`;
      g.fillText('10 questions · streaks double your points', W / 2, 380);
      g.fillStyle = '#ffcf3f';
      g.fillText(v.best && v.best.games ? `Best score: ${v.best.score}` : 'No high score yet!', W / 2, 460);
    }
    g.restore();
    g.save();
    g.scale(cw / W, ch / H);
    this.reel.drawChrome(g, t);
    g.restore();
  }

  sampleAmbient() {
    // Showreel: we know our own palette, so no pixel readback (it would stall the GPU canvas).
    if (this.program.kind !== 'video' || !this.video || this.video.readyState < 2) {
      const lt = this.time % this.reel.total;
      let acc = 0;
      let key = 'brand';
      for (const seg of this.reel.segments) {
        if (lt < acc + seg.dur) {
          key = seg.key;
          break;
        }
        acc += seg.dur;
      }
      const tint = { brand: 0x2f6bff, stats: 0x1e8fd8, team: 0x3b5bdb, tip: 0xff8a1f, live: 0x19c2b5, labs: 0x2f9bff, tutorials: 0xff7a00 }[key] || 0x2f6bff;
      this.ambiMat.color.setHex(tint).multiplyScalar(1.3 + 0.2 * Math.sin(this.time * 1.7));
      return;
    }
    if (!this.tiny) {
      this.tiny = makeCanvas(4, 4);
      this.tinyG = this.tiny.getContext('2d', { willReadFrequently: true });
    }
    try {
      const src = this.video;
      this.tinyG.drawImage(src, 0, 0, 4, 4);
      const d = this.tinyG.getImageData(0, 0, 4, 4).data;
      let r = 0;
      let gg = 0;
      let b = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        gg += d[i + 1];
        b += d[i + 2];
      }
      const n = d.length / 4;
      this.ambiMat.color.setRGB(r / n / 255, gg / n / 255, b / n / 255).convertSRGBToLinear();
      this.ambiMat.color.multiplyScalar(1.6);
    } catch {
      // cross-origin video etc. — keep the last colour
    }
  }
}
