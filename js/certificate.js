/**
 * certificate.js — your OJT certificate as a downloadable PNG (Claude's lane, see COLLAB.md §6).
 *
 * Drawn on a canvas from your real progress: tickets resolved, achievements, lab records, ducks.
 * Open it from the achievements list (J → 📜) or with ctx.training.certificate.open().
 * It says clearly that it comes from a training game, so nobody mistakes it for a real credential.
 */
import { makeCanvas, roundRect, escapeHtml } from './stationKit.js';

const W = 1600;
const H = 1130;
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", Arial, sans-serif';
const SCRIPT = '"Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const NAVY = '#13234a';
const GOLD = '#b88a2a';

export class Certificate {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.canvas = makeCanvas(W, H);
    this.el = null;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.isOpen()) {
        e.stopImmediatePropagation();
        this.close();
      }
    }, true);
  }

  update() {}

  isOpen() {
    return !!(this.el && this.el.classList.contains('show'));
  }

  /** Everything the certificate shows, from the other modules (all optional). */
  data() {
    const { ctx, center: c } = this;
    const tm = ctx.tickets;
    const list = tm && tm.tickets ? [...tm.tickets.values()] : [];
    const ach = ctx.achievements;
    const achN = ach && ach.unlocked ? ach.unlocked.size : 0;
    const achT = ach && ach.all ? ach.all.length : 0;
    const d = c.ducks;
    return {
      name: (ctx.state.playerName || 'Trainee').slice(0, 40),
      date: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
      tickets: list.filter((t) => t.status === 'resolved').length,
      ticketTotal: list.length,
      ach: achN,
      achTotal: achT,
      cables: c.crimper && c.crimper.stats ? c.crimper.stats.made || 0 : 0,
      builds: c.pc && c.pc.stats ? c.pc.stats.builds || 0 : 0,
      faults: c.pc && c.pc.stats ? c.pc.stats.faults || 0 : 0,
      trivia: c.tv && c.tv.trivia && c.tv.trivia.best ? c.tv.trivia.best.score || 0 : 0,
      ducks: d && d.found ? d.found.size : 0,
      duckTotal: d && d.ducks && d.ducks.length ? d.ducks.length : 7
    };
  }

  /** A title that grows with what you did. */
  rank(v) {
    const t = v.ticketTotal ? v.tickets / v.ticketTotal : 0;
    const a = v.achTotal ? v.ach / v.achTotal : 0;
    const score = t * 0.6 + a * 0.4;
    if (score >= 0.999) return 'IT Legend';
    if (score >= 0.7) return 'Senior Tech Material';
    if (score >= 0.4) return 'Helpdesk Hero';
    if (score > 0) return 'Promising OJT';
    return 'Rubber-Duck Rookie';
  }

  draw() {
    const g = this.canvas.getContext('2d');
    const v = this.data();
    // paper
    const paper = g.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, W * 0.7);
    paper.addColorStop(0, '#fffdf6');
    paper.addColorStop(1, '#f3ead3');
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    // borders: navy, gold, fine guilloche lines
    g.lineWidth = 18;
    g.strokeStyle = NAVY;
    roundRect(g, 30, 30, W - 60, H - 60, 26);
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = GOLD;
    roundRect(g, 56, 56, W - 112, H - 112, 18);
    g.stroke();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(184, 138, 42, 0.35)';
    for (let i = 0; i < 4; i++) {
      roundRect(g, 70 + i * 6, 70 + i * 6, W - 140 - i * 12, H - 140 - i * 12, 14);
      g.stroke();
    }
    // corner flourishes
    g.fillStyle = GOLD;
    for (const [x, y] of [[92, 92], [W - 92, 92], [92, H - 92], [W - 92, H - 92]]) {
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.fill();
    }

    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    // header
    g.fillStyle = NAVY;
    g.font = `800 34px ${SANS}`;
    g.fillText('A L O R I K A', W / 2, 150);
    g.fillStyle = '#5b6b8c';
    g.font = `600 18px ${SANS}`;
    g.fillText('IT SUPPORT HUB  ·  FLOOR 3  ·  TRAINING CENTER', W / 2, 182);
    g.fillStyle = NAVY;
    g.font = `700 74px ${SERIF}`;
    g.fillText('Certificate of Completion', W / 2, 282);
    g.fillStyle = GOLD;
    g.font = `italic 28px ${SERIF}`;
    g.fillText('On-the-Job Training · Tech Support Simulator', W / 2, 328);

    g.fillStyle = '#3b4763';
    g.font = `24px ${SERIF}`;
    g.fillText('This certifies that', W / 2, 400);
    // name
    g.fillStyle = NAVY;
    let size = 84;
    g.font = `${size}px ${SCRIPT}`;
    while (g.measureText(v.name).width > W - 420 && size > 40) {
      size -= 4;
      g.font = `${size}px ${SCRIPT}`;
    }
    g.fillText(v.name, W / 2, 492);
    g.strokeStyle = GOLD;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(W / 2 - 430, 516);
    g.lineTo(W / 2 + 430, 516);
    g.stroke();

    g.fillStyle = '#3b4763';
    g.font = `24px ${SERIF}`;
    g.fillText(v.tickets ? `resolved ${v.tickets} of ${v.ticketTotal || 5} support tickets and trained at the Alorika IT Hub labs` : 'has started on-the-job training at the Alorika IT Hub and its labs', W / 2, 566);
    g.fillText('under the supervision of Sir Uncle Dags, Senior Tech.', W / 2, 600);
    g.fillStyle = GOLD;
    g.font = `700 30px ${SERIF}`;
    g.fillText(`Rank: ${this.rank(v)}`, W / 2, 652);

    // stats row
    const stats = [
      ['🎫', `${v.tickets}/${v.ticketTotal || 5}`, 'tickets'],
      ['🏆', `${v.ach}/${v.achTotal}`, 'achievements'],
      ['🔌', String(v.cables), 'cables crimped'],
      ['🖥️', String(v.builds), 'PC builds'],
      ['🕵️', String(v.faults), 'faults fixed'],
      ['🎓', String(v.trivia), 'trivia best'],
      ['🦆', `${v.ducks}/${v.duckTotal}`, 'ducks found']
    ];
    const bw = 176;
    const gap = 16;
    const x0 = (W - (stats.length * bw + (stats.length - 1) * gap)) / 2;
    stats.forEach(([icon, val, label], i) => {
      const x = x0 + i * (bw + gap);
      const y = 700;
      g.fillStyle = 'rgba(19, 35, 74, 0.05)';
      roundRect(g, x, y, bw, 118, 14);
      g.fill();
      g.strokeStyle = 'rgba(184, 138, 42, 0.45)';
      g.lineWidth = 1.5;
      roundRect(g, x, y, bw, 118, 14);
      g.stroke();
      g.font = `30px ${EMOJI}`;
      g.fillStyle = NAVY;
      g.fillText(icon, x + bw / 2, y + 40);
      g.font = `800 30px ${SANS}`;
      g.fillText(val, x + bw / 2, y + 80);
      g.font = `600 15px ${SANS}`;
      g.fillStyle = '#5b6b8c';
      g.fillText(label.toUpperCase(), x + bw / 2, y + 104);
    });

    // signatures
    const sigY = 960;
    g.strokeStyle = '#7c86a0';
    g.lineWidth = 1.5;
    for (const cx of [380, W - 380]) {
      g.beginPath();
      g.moveTo(cx - 190, sigY);
      g.lineTo(cx + 190, sigY);
      g.stroke();
    }
    g.fillStyle = NAVY;
    g.font = `46px ${SCRIPT}`;
    g.fillText('Sir Uncle Dags', 380, sigY - 14);
    g.font = `600 30px ${SERIF}`;
    g.fillText(v.date, W - 380, sigY - 18);
    g.fillStyle = '#5b6b8c';
    g.font = `600 17px ${SANS}`;
    g.fillText('SIR UNCLE DAGS · SENIOR TECH, IT HUB', 380, sigY + 30);
    g.fillText('DATE', W - 380, sigY + 30);

    // gold seal
    this.seal(g, W / 2, 935, 86);

    // the honest footer
    g.fillStyle = '#8a93a8';
    g.font = `italic 15px ${SERIF}`;
    g.fillText('Issued by the Alorika Tech Support Simulator, a 3D training game (college multimedia project). Not a real credential.', W / 2, H - 78);
    return this.canvas;
  }

  seal(g, x, y, r) {
    g.save();
    g.translate(x, y);
    // star-burst edge
    g.beginPath();
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rr = i % 2 ? r : r * 0.9;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    const gold = g.createRadialGradient(-r * 0.3, -r * 0.3, 4, 0, 0, r);
    gold.addColorStop(0, '#ffe7a3');
    gold.addColorStop(0.6, '#d8a943');
    gold.addColorStop(1, '#9c7020');
    g.fillStyle = gold;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255, 245, 210, 0.9)';
    g.beginPath();
    g.arc(0, 0, r * 0.7, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#5a3c08';
    g.textAlign = 'center';
    g.font = `900 19px ${SANS}`;
    g.fillText('OJT', 0, -10);
    g.font = `800 15px ${SANS}`;
    g.fillText('CERTIFIED', 0, 12);
    g.font = `20px ${EMOJI}`;
    g.fillText('⭐', 0, 40);
    g.restore();
  }

  buildUi() {
    const el = document.createElement('div');
    el.id = 'cert-modal';
    el.className = 'modal cert-modal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Your OJT certificate');
    el.innerHTML = `<div class="cert-card">
        <div class="cert-head"><b>📜 Your OJT certificate</b><span>Made from your real progress. Finish more tickets and labs to level up your rank.</span></div>
        <div class="cert-img"></div>
        <div class="cert-actions"><button type="button" class="lp-btn accent" data-cert="download">⬇ Download PNG</button><button type="button" class="lp-btn ghost" data-cert="close">Close <kbd>Esc</kbd></button></div>
      </div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cert]');
      if (b) {
        b.blur();
        if (b.dataset.cert === 'download') this.download();
        else this.close();
      } else if (e.target === el) this.close();
    });
    document.body.appendChild(el);
    this.el = el;
  }

  open() {
    if (!this.el) this.buildUi();
    this.draw();
    const slot = this.el.querySelector('.cert-img');
    slot.innerHTML = '';
    this.canvas.className = 'cert-canvas';
    slot.appendChild(this.canvas);
    if (this.ctx.hud && this.ctx.hud.openModal) this.ctx.hud.openModal('#cert-modal');
    else this.el.classList.add('show');
    if (this.ctx.audio && typeof this.ctx.audio.chime === 'function') this.ctx.audio.chime();
  }

  close() {
    if (!this.isOpen()) return;
    if (this.ctx.hud && this.ctx.hud.closeModal) this.ctx.hud.closeModal('#cert-modal');
    else this.el.classList.remove('show');
  }

  fileName() {
    const slug = this.data().name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trainee';
    return `alorika-ojt-certificate-${slug}.png`;
  }

  download() {
    this.draw();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.fileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (this.ctx.hud && this.ctx.hud.toast) this.ctx.hud.toast(`📜 Saved ${escapeHtml(this.fileName())}`, 'success', 3200);
    }, 'image/png');
  }
}
