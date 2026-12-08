/**
 * fame.js — the OJT Wall of Fame in the IT Hub (Claude's lane, see COLLAB.md §6).
 *
 * A framed board on the hub's south-west wall (the spot Gemini reserved for Claude in round 1)
 * shows every achievement as a plaque: gold once you have it, dimmed with a lock until then, plus
 * a progress bar and your lab record (ducks, trivia, pop quizzes, cables, PC builds, faults).
 * A plaque you just earned glows for a few seconds. Click the wall to open the achievements
 * list (same as J). Find all seven rubber ducks and a golden duck appears on top of the frame.
 *
 * Redraws only when something changes (achievement / lab events, or a new player name).
 */
import * as THREE from 'three';
import { V, box, plane, mats, std, glowMat, register, mergeStatic, keep, makeCanvas, canvasTex, roundRect } from './stationKit.js';

const AT = { x: -9.4, y: 1.8, z: -2.1 }; // hub south wall (inner face), facing north into the hub
const W = 2.7;
const H = 1.35;
const CW = 1280;
const CH = 640;
const FONT = '"Segoe UI", Arial, sans-serif';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const FLASH = 3.2; // seconds a new plaque glows

export class WallOfFame {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.time = 0;
    this.dirty = true;
    this.flash = null; // { id, until }
    this.lastName = null;
    this.lastDraw = -1;
    this.build();
    const bus = ctx.bus;
    bus.on('achievement:unlocked', ({ id }) => {
      this.flash = { id, until: this.time + FLASH };
      this.dirty = true;
    });
    for (const ev of ['training:duck', 'training:trivia', 'training:popquiz', 'training:cable', 'training:pc']) bus.on(ev, () => (this.dirty = true));
    bus.on('training:duck', ({ found, total } = {}) => {
      if (found >= total) this.showGoldenDuck(true);
    });
    bus.on('action', ({ action }) => {
      if (action === 'fame:wall' && ctx.achievements && typeof ctx.achievements.togglePanel === 'function') {
        ctx.achievements.togglePanel();
        if (this.center.sfx) this.center.sfx.tap();
      }
    });
    // the duck hunt module loads in parallel: check once everything is in
    Promise.resolve(center.ready).then(() => {
      const d = center.ducks;
      if (d && d.found && d.ducks && d.found.size >= d.ducks.length && d.ducks.length) this.showGoldenDuck(false);
      this.dirty = true;
    });
  }

  build() {
    const M = mats();
    const g = keep(new THREE.Group());
    g.name = 'wall-of-fame';
    g.position.set(AT.x, AT.y, AT.z);
    g.rotation.y = Math.PI; // face -z (into the hub)
    this.ctx.world.root.add(g);
    this.group = g;

    // backing board + brass frame
    box(g, W + 0.06, H + 0.06, 0.024, std(0x0c1222, 0.7), 0, 0, 0.012);
    const brass = std(0xc9a14a, 0.32, 0.85);
    const t = 0.05;
    box(g, W + 0.16, t, 0.05, brass, 0, H / 2 + t / 2 + 0.01, 0.025);
    box(g, W + 0.16, t, 0.05, brass, 0, -H / 2 - t / 2 - 0.01, 0.025);
    box(g, t, H + 0.12, 0.05, brass, W / 2 + t / 2 + 0.01, 0, 0.025);
    box(g, t, H + 0.12, 0.05, brass, -W / 2 - t / 2 - 0.01, 0, 0.025);
    // picture light above the frame
    box(g, 1.2, 0.05, 0.12, M.metalDark, 0, H / 2 + 0.16, 0.08);
    box(g, 1.14, 0.012, 0.09, glowMat(0xffe2a8), 0, H / 2 + 0.13, 0.085);
    box(g, 0.03, 0.12, 0.03, M.metalDark, -0.4, H / 2 + 0.1, 0.03);
    box(g, 0.03, 0.12, 0.03, M.metalDark, 0.4, H / 2 + 0.1, 0.03);
    mergeStatic(g);

    // the board itself (a canvas, redrawn on change)
    this.canvas = makeCanvas(CW, CH);
    this.g2d = this.canvas.getContext('2d');
    this.tex = canvasTex(this.canvas, { anisotropy: 8 });
    this.board = keep(plane(g, W, H, new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }), 0, 0, 0.026));
    register(this.ctx, [this.board], 'fame:wall', 'Wall of Fame', {
      range: 7,
      describe: () => {
        const a = this.ctx.achievements;
        const n = a ? a.unlocked.size : 0;
        const total = a && a.all ? a.all.length : 0;
        return { title: '🏆 OJT Wall of Fame', sub: `${n}/${total} achievements · Click to see how to get them` };
      }
    });
  }

  showGoldenDuck(celebrate) {
    if (this.goldDuck || !this.center.ducks || typeof this.center.ducks.buildDuck !== 'function') return;
    const duck = this.center.ducks.buildDuck();
    const gold = std(0xffc83d, 0.22, 0.95, { emissive: 0x4a3000 });
    duck.traverse((o) => {
      if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xffd21f) o.material = gold;
    });
    duck.scale.setScalar(1.8);
    duck.position.set(0.95, H / 2 + 0.035, 0.03);
    duck.rotation.y = -0.5;
    this.group.add(duck);
    this.goldDuck = duck;
    if (celebrate && this.ctx.hud && this.ctx.hud.toast) setTimeout(() => this.ctx.hud.toast('🏆 A golden duck just appeared on the Wall of Fame in the IT Hub!', 'success', 4200), 6800);
  }

  /** Lab record from the other Training Center modules (all optional). */
  record() {
    const c = this.center;
    const ducks = c.ducks && c.ducks.found ? c.ducks.found.size : 0;
    const duckTotal = c.ducks && c.ducks.ducks && c.ducks.ducks.length ? c.ducks.ducks.length : 7;
    const trivia = c.tv && c.tv.trivia && c.tv.trivia.best ? c.tv.trivia.best.score : 0;
    const pq = c.popquiz && c.popquiz.stats ? c.popquiz.stats : null;
    const cables = c.crimper && c.crimper.stats ? c.crimper.stats.made || 0 : 0;
    const builds = c.pc && c.pc.stats ? c.pc.stats.builds || 0 : 0;
    const faults = c.pc && c.pc.stats ? c.pc.stats.faults || 0 : 0;
    return [
      ['🦆', `Ducks ${ducks}/${duckTotal}`],
      ['🎓', `Trivia best ${trivia}`],
      ['📞', `Pop quiz ${pq ? pq.right : 0} right · streak ${pq ? pq.best : 0}`],
      ['🔌', `Cables ${cables}`],
      ['🖥️', `Builds ${builds}`],
      ['🕵️', `Faults ${faults}`]
    ];
  }

  draw() {
    const g = this.g2d;
    const a = this.ctx.achievements;
    const list = a && a.all ? a.all : [];
    const got = a ? a.unlocked : new Set();
    const name = (this.ctx.state && this.ctx.state.playerName) || 'Trainee';
    this.lastName = name;

    const bg = g.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#111b36');
    bg.addColorStop(1, '#070b18');
    g.fillStyle = bg;
    g.fillRect(0, 0, CW, CH);

    // header
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#ffcf5a';
    g.font = `46px ${EMOJI}`;
    g.fillText('🏆', 30, 66);
    g.font = `800 40px ${FONT}`;
    g.fillText('WALL OF FAME', 92, 64);
    g.textAlign = 'right';
    g.fillStyle = '#c9d6f0';
    g.font = `600 24px ${FONT}`;
    g.fillText(`OJT ${name.slice(0, 28)}`, CW - 30, 42);
    g.fillStyle = '#ffcf5a';
    g.font = `800 26px ${FONT}`;
    g.fillText(`${got.size} / ${list.length} unlocked`, CW - 30, 74);
    // progress bar
    const pct = list.length ? got.size / list.length : 0;
    g.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(g, 30, 88, CW - 60, 10, 5);
    g.fill();
    if (pct > 0) {
      const bar = g.createLinearGradient(30, 0, CW - 30, 0);
      bar.addColorStop(0, '#ff9f1c');
      bar.addColorStop(1, '#ffd65a');
      g.fillStyle = bar;
      roundRect(g, 30, 88, Math.max(10, (CW - 60) * pct), 10, 5);
      g.fill();
    }

    // plaques: 6 × 4 grid
    const cols = 6;
    const gap = 12;
    const top = 114;
    const pw = (CW - 60 - gap * (cols - 1)) / cols;
    const ph = 100;
    const flashing = this.flash && this.time < this.flash.until ? this.flash.id : null;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 9);
    list.forEach((ach, i) => {
      const x = 30 + (i % cols) * (pw + gap);
      const y = top + Math.floor(i / cols) * (ph + gap);
      const have = got.has(ach.id);
      const isNew = flashing === ach.id;
      g.save();
      if (isNew) {
        g.shadowColor = 'rgba(255, 207, 90, 0.95)';
        g.shadowBlur = 16 + 20 * pulse;
      }
      if (have) {
        const pg = g.createLinearGradient(x, y, x, y + ph);
        pg.addColorStop(0, isNew ? '#5a4210' : '#3a2b0a');
        pg.addColorStop(1, '#1a1306');
        g.fillStyle = pg;
      } else g.fillStyle = '#121a2e';
      roundRect(g, x, y, pw, ph, 14);
      g.fill();
      g.restore();
      g.lineWidth = isNew ? 4 : 2;
      g.strokeStyle = have ? (isNew ? `rgba(255, 230, 140, ${0.7 + 0.3 * pulse})` : 'rgba(255, 191, 64, 0.85)') : 'rgba(120, 140, 190, 0.22)';
      roundRect(g, x, y, pw, ph, 14);
      g.stroke();
      // icon
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `38px ${EMOJI}`;
      g.globalAlpha = have ? 1 : 0.35;
      g.fillText(have ? ach.icon : '🔒', x + 36, y + ph / 2 + 2);
      g.globalAlpha = 1;
      // title (two lines max)
      g.textAlign = 'left';
      g.fillStyle = have ? '#ffe9b0' : '#5f6b88';
      g.font = `700 19px ${FONT}`;
      const lines = wrap(g, ach.title, pw - 80, 2);
      const ly = y + ph / 2 - (lines.length - 1) * 11;
      lines.forEach((ln, k) => g.fillText(ln, x + 68, ly + k * 22));
      if (isNew) {
        g.fillStyle = '#ffcf5a';
        g.font = `900 14px ${FONT}`;
        g.textAlign = 'right';
        g.fillText('NEW!', x + pw - 10, y + 16);
      }
    });
    // last free slot: completion %
    if (list.length % cols !== 0) {
      const i = list.length;
      const x = 30 + (i % cols) * (pw + gap);
      const y = top + Math.floor(i / cols) * (ph + gap);
      g.strokeStyle = 'rgba(255, 207, 90, 0.35)';
      g.setLineDash([8, 6]);
      g.lineWidth = 2;
      roundRect(g, x, y, pw, ph, 14);
      g.stroke();
      g.setLineDash([]);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffcf5a';
      g.font = `800 34px ${FONT}`;
      g.fillText(`${Math.round(pct * 100)}%`, x + pw / 2, y + ph / 2 - 10);
      g.fillStyle = '#8ea3c9';
      g.font = `600 15px ${FONT}`;
      g.fillText(pct >= 1 ? 'Legend status!' : 'complete', x + pw / 2, y + ph / 2 + 22);
    }

    // footer: lab record
    const fy = CH - 34;
    g.fillStyle = 'rgba(255,255,255,0.05)';
    roundRect(g, 30, fy - 26, CW - 60, 48, 12);
    g.fill();
    g.textBaseline = 'middle';
    const rec = this.record();
    const slot = (CW - 60) / rec.length;
    rec.forEach(([icon, text], k) => {
      const x = 30 + k * slot + 14;
      g.textAlign = 'left';
      g.font = `22px ${EMOJI}`;
      g.fillStyle = '#fff';
      g.fillText(icon, x, fy);
      g.font = `600 17px ${FONT}`;
      g.fillStyle = '#c9d6f0';
      g.fillText(fit(g, text, slot - 44), x + 32, fy);
    });

    this.tex.needsUpdate = true;
  }

  update(dt) {
    this.time += dt;
    const name = this.ctx.state && this.ctx.state.playerName;
    if (name && name !== this.lastName) this.dirty = true;
    const zone = this.ctx.player ? this.ctx.player.zone : 'hub';
    const nearby = !this.ctx.state.started || zone === 'hub' || zone === 'hallway';
    if (this.goldDuck && nearby && !(this.center && this.center.reduceMotion)) this.goldDuck.rotation.y = -0.5 + Math.sin(this.time * 0.8) * 0.35;
    const flashing = this.flash && this.time < this.flash.until + 0.2;
    if (flashing && nearby && this.time - this.lastDraw > 1 / 8) this.dirty = true; // animate the glow (8 fps)
    if (!this.dirty || !nearby) return;
    this.dirty = false;
    this.lastDraw = this.time;
    this.draw();
  }
}

function wrap(g, text, maxW, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    keep[maxLines - 1] = fit(g, `${keep[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxW);
    return keep;
  }
  return lines.map((l) => fit(g, l, maxW));
}

function fit(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}
