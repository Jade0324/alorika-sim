/**
 * phoneUI.js
 * - PhoneUI: GTA-style smartphone (Tickets, Senior Tech chat, Fast Travel map, Inventory)
 * - Hud: objective card, timer, mistakes, tooltips, toasts, workbench bar,
 *   countdown, fades and the modal cards (summary, final, leaderboard, help).
 */
import { ZONES } from './rooms.js';
import { ITEMS } from './tickets.js';
import { getLeaderboard, PAR_TIMES } from './api.js';

const $ = (sel) => document.querySelector(sel);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Escapes HTML, then renders **bold**. */
function rich(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function clock() {
  const d = new Date();
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const ICONS = {
  monitor: `<svg viewBox="0 0 64 64"><rect x="6" y="10" width="52" height="32" rx="3" fill="#1b1f26"/><rect x="9" y="13" width="46" height="26" rx="1" fill="url(#gScreen)"/><rect x="29" y="42" width="6" height="8" fill="#2c323c"/><rect x="20" y="50" width="24" height="4" rx="2" fill="#1b1f26"/><defs><linearGradient id="gScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1450d8"/><stop offset="1" stop-color="#19c2b5"/></linearGradient></defs></svg>`,
  'monitor-bad': `<svg viewBox="0 0 64 64"><rect x="6" y="10" width="52" height="32" rx="3" fill="#1b1f26"/><rect x="9" y="13" width="46" height="26" fill="#0b1a12"/><g fill="#29ff6a"><rect x="14" y="13" width="2" height="26"/><rect x="22" y="13" width="1" height="26"/><rect x="31" y="13" width="3" height="26"/><rect x="43" y="13" width="1" height="26"/><rect x="49" y="13" width="2" height="26"/></g><rect x="29" y="42" width="6" height="8" fill="#2c323c"/><rect x="20" y="50" width="24" height="4" rx="2" fill="#1b1f26"/><circle cx="52" cy="12" r="9" fill="#ff3b3b"/><text x="52" y="16" font-size="12" text-anchor="middle" fill="#fff" font-weight="700">!</text></svg>`,
  cable: `<svg viewBox="0 0 64 64"><circle cx="30" cy="32" r="17" fill="none" stroke="#2f6bff" stroke-width="6"/><circle cx="30" cy="32" r="9" fill="none" stroke="#2f6bff" stroke-width="5" opacity=".75"/><rect x="44" y="40" width="12" height="9" rx="2" fill="#dfe9f2" stroke="#2f6bff" stroke-width="2"/></svg>`,
  'cable-bad': `<svg viewBox="0 0 64 64"><circle cx="30" cy="32" r="17" fill="none" stroke="#d62828" stroke-width="6" stroke-dasharray="70 8"/><path d="M44 42l4 2-2 4 5 1-1 5" stroke="#ffb020" stroke-width="2.5" fill="none"/><path d="M46 40l7-3M47 43l8 1M46 46l6 5" stroke="#ff9a3c" stroke-width="1.5"/></svg>`
};

const APP_TITLES = { tickets: 'Tickets', chat: 'Senior Tech', map: 'Fast Travel', inventory: 'Inventory' };

/* ================================================================== */
/* Phone                                                              */
/* ================================================================== */

export class PhoneUI {
  constructor(ctx) {
    this.ctx = ctx;
    this.el = $('#phone');
    this.toggleBtn = $('#phone-toggle');
    this.isOpen = false;
    this.app = 'home';
    this.unread = 0;
    this.queue = [];
    this.typingBusy = false;
    this.notifTimer = null;

    this.toggleBtn.addEventListener('click', () => this.toggle());
    $('#phone-home').addEventListener('click', () => this.goHome());
    this.el.querySelectorAll('[data-open]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctx.audio.tap();
        this.openApp(b.dataset.open);
      })
    );
    this.el.querySelectorAll('.app-back').forEach((b) => b.addEventListener('click', () => this.goHome()));
    $('#phone-notif').addEventListener('click', () => this.openApp('chat'));

    const { bus } = ctx;
    bus.on('chat:message', (m) => this.enqueue(m));
    bus.on('inventory:changed', () => this.renderInventory());
    bus.on('ticket:updated', () => this.renderTickets());
    bus.on('ticket:tracked', () => this.renderTickets());

    this.buildMap();
    this.renderInventory();
    this.updateClock();
    setInterval(() => this.updateClock(), 15000);
  }

  updateClock() {
    const c = clock();
    $('#phone-time').textContent = c;
    $('#home-clock').textContent = c;
    $('#home-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  toggle(force) {
    const open = typeof force === 'boolean' ? force : !this.isOpen;
    if (open === this.isOpen) return;
    if (open && !this.ctx.state.started) return;
    this.isOpen = open;
    this.el.classList.toggle('open', open);
    this.el.setAttribute('aria-hidden', String(!open));
    this.toggleBtn.classList.toggle('hidden-btn', open);
    if (open) {
      this.ctx.audio.phoneOpen();
      this.hideNotif();
      this.renderTickets();
      if (this.app === 'chat') this.markRead();
    } else {
      this.ctx.audio.phoneClose();
    }
  }

  openApp(name) {
    if (!this.isOpen) this.toggle(true);
    this.app = name;
    this.el.querySelectorAll('.app').forEach((a) => a.classList.toggle('active', a.dataset.app === name));
    if (name === 'chat') {
      this.markRead();
      this.scrollChat();
    }
    if (name === 'tickets') this.renderTickets();
    if (name === 'map') this.renderTravelButtons();
  }

  goHome() {
    this.ctx.audio.tap();
    this.openApp('home');
  }

  /* ---------------- chat ---------------- */

  enqueue(msg) {
    this.queue.push(msg);
    if (!this.typingBusy) this.processQueue();
  }

  processQueue() {
    const msg = this.queue.shift();
    if (!msg) {
      this.typingBusy = false;
      return;
    }
    this.typingBusy = true;
    const typing = $('#chat-typing');
    typing.classList.add('show');
    $('#home-typing').classList.add('show');
    this.scrollChat();
    const delay = Math.min(1500, 450 + msg.text.length * 9);
    setTimeout(() => {
      typing.classList.remove('show');
      $('#home-typing').classList.remove('show');
      this.appendMessage(msg);
      setTimeout(() => this.processQueue(), 250);
    }, delay);
  }

  appendMessage({ text }) {
    const body = $('#chat-body');
    const row = document.createElement('div');
    row.className = 'msg-row';
    row.innerHTML = `<div class="avatar">SM</div><div class="bubble">${rich(text)}<span class="time">${clock()}</span></div>`;
    body.insertBefore(row, $('#chat-typing'));
    this.scrollChat();
    this.ctx.audio.ping();
    $('#home-last-msg').innerHTML = rich(text);
    const viewing = this.isOpen && this.app === 'chat';
    if (!viewing) {
      this.unread += 1;
      this.updateBadges();
      if (!this.isOpen) this.showNotif(text);
    }
  }

  scrollChat() {
    const body = $('#chat-body');
    requestAnimationFrame(() => {
      body.scrollTop = body.scrollHeight;
    });
  }

  markRead() {
    this.unread = 0;
    this.updateBadges();
  }

  updateBadges() {
    const n = this.unread;
    for (const el of document.querySelectorAll('.chat-badge')) {
      el.textContent = n > 9 ? '9+' : String(n);
      el.classList.toggle('show', n > 0);
    }
  }

  showNotif(text) {
    const el = $('#phone-notif');
    $('#notif-text').innerHTML = rich(text);
    el.classList.add('show');
    clearTimeout(this.notifTimer);
    this.notifTimer = setTimeout(() => this.hideNotif(), 5200);
  }

  hideNotif() {
    $('#phone-notif').classList.remove('show');
  }

  /* ---------------- tickets ---------------- */

  renderTickets() {
    const list = $('#tickets-list');
    const tickets = this.ctx.tickets.ticketsView();
    const resolved = tickets.filter((t) => t.status === 'resolved').length;
    $('#tickets-summary').textContent = `${resolved}/${tickets.length} resolved`;
    list.innerHTML = tickets
      .map((t) => {
        const pct = Math.round((t.step / t.steps.length) * 100);
        const statusText = t.status === 'resolved' ? 'Resolved' : t.tracked ? 'Tracking' : t.status === 'progress' ? 'In progress' : 'Open';
        const statusCls = t.status === 'resolved' ? 'resolved' : t.tracked ? 'tracking' : t.status;
        const steps = t.steps
          .map((s, i) => `<li class="${i < t.step ? 'done' : i === t.step && t.status !== 'resolved' ? 'current' : ''}">${escapeHtml(s.label)}</li>`)
          .join('');
        const resultLine = t.result
          ? `<div class="tk-result"><span>Score <b>${t.result.score.total}</b></span><span>Grade <b>${t.result.score.grade}</b></span><span>${formatTime(t.result.time)}</span><span>${t.result.mistakes} mistake${t.result.mistakes === 1 ? '' : 's'}</span></div>`
          : `<div class="tk-meta"><span>⏱ ${formatTime(t.elapsed)}</span><span>✖ ${t.mistakes}</span><span>Par ${formatTime(PAR_TIMES[t.id])}</span></div>`;
        const button =
          t.status === 'resolved'
            ? '<button class="tk-btn done" disabled>✔ Resolved</button>'
            : t.tracked
              ? `<button class="tk-btn tracking" data-track="${t.id}">◎ Tracking — Navigate</button>`
              : `<button class="tk-btn" data-track="${t.id}">Track Ticket</button>`;
        return `<article class="ticket ${statusCls}">
          <header><span class="tk-id">#${t.id}</span><span class="tk-prio ${t.priority.toLowerCase()}">${t.priority}</span><span class="tk-status ${statusCls}">${statusText}</span></header>
          <h4>${escapeHtml(t.title)}</h4>
          <div class="tk-person"><b>${escapeHtml(t.employee)}</b><span>${escapeHtml(t.role)}</span></div>
          <div class="tk-loc">📍 ${escapeHtml(t.locationName)}</div>
          <p class="tk-desc">${escapeHtml(t.description)}</p>
          <div class="tk-progress"><div style="width:${pct}%"></div></div>
          <details ${t.tracked ? 'open' : ''}><summary>Steps (${Math.min(t.step, t.steps.length)}/${t.steps.length})</summary><ol>${steps}</ol></details>
          ${resultLine}
          ${button}
        </article>`;
      })
      .join('');
    list.querySelectorAll('[data-track]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.track;
        this.ctx.audio.tap();
        if (this.ctx.tickets.trackedId === id) {
          const zone = this.ctx.tickets.get(id).def.zone;
          const target = this.ctx.tickets.zoneOfStep(this.ctx.tickets.get(id)) || zone;
          this.ctx.fastTravel(target);
          return;
        }
        this.ctx.tickets.track(id);
        this.renderTickets();
      })
    );
    this.renderHomeWidget(tickets);
  }

  renderHomeWidget(tickets) {
    const tracked = tickets.find((t) => t.tracked);
    const el = $('#home-widget');
    if (!tracked) {
      el.innerHTML = `<div class="hw-kicker">ACTIVE TICKET</div><div class="hw-title">${tickets.every((t) => t.status === 'resolved') ? 'All tickets resolved 🎉' : 'None — open Tickets'}</div>`;
      return;
    }
    const step = tracked.steps[tracked.step];
    el.innerHTML = `<div class="hw-kicker">ACTIVE TICKET · #${tracked.id}</div><div class="hw-title">${escapeHtml(tracked.title)}</div><div class="hw-step">${escapeHtml(step ? step.label : 'Resolved')}</div>`;
  }

  /* ---------------- inventory ---------------- */

  renderInventory() {
    const inv = this.ctx.tickets ? this.ctx.tickets.inventory : [];
    const grid = $('#inventory-grid');
    $('#inv-count').textContent = `${inv.length} item${inv.length === 1 ? '' : 's'}`;
    for (const el of document.querySelectorAll('.inv-badge')) {
      el.textContent = String(inv.length);
      el.classList.toggle('show', inv.length > 0);
    }
    if (!inv.length) {
      grid.innerHTML = `<div class="inv-empty"><svg viewBox="0 0 64 64"><path d="M14 22h36l-4 30H18z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 22c0-8 16-8 16 0" fill="none" stroke="currentColor" stroke-width="3"/></svg><p>Your bag is empty.</p><small>Pick up parts in the Equipment Room.</small></div>`;
      return;
    }
    grid.innerHTML = inv
      .map((id) => {
        const it = ITEMS[id];
        return `<div class="inv-item ${it.bad ? 'bad' : ''}"><div class="inv-icon">${ICONS[it.icon]}</div><div class="inv-text"><b>${escapeHtml(it.name)}</b><span>${escapeHtml(it.desc)}</span></div><span class="inv-tag">${it.bad ? 'DEFECTIVE' : 'READY'}</span></div>`;
      })
      .join('');
  }

  /* ---------------- map / fast travel ---------------- */

  buildMap() {
    const svg = $('#map-svg');
    const zoneRects = ['hub', 'equipment', 'cubicleA', 'cubicleB', 'hallway']
      .map((k) => {
        const z = ZONES[k];
        const b = z.bounds;
        const w = b.maxX - b.minX;
        const h = b.maxZ - b.minZ;
        return `<g class="map-zone" data-zone="${k}">
          <rect x="${b.minX + 0.15}" y="${b.minZ + 0.15}" width="${w - 0.3}" height="${h - 0.3}" rx="0.6" fill="${z.color}" fill-opacity="${k === 'hallway' ? 0.12 : 0.22}" stroke="${z.color}" stroke-width="0.18"/>
          ${k === 'hallway' ? '' : `<text x="${(b.minX + b.maxX) / 2}" y="${(b.minZ + b.maxZ) / 2 + (k.startsWith('cub') ? 2.2 : -2.0)}" text-anchor="middle" class="map-label">${z.short}</text>`}
        </g>`;
      })
      .join('');
    const markers = [
      { id: '101', x: -6, z: 6.6 },
      { id: '102', x: 6, z: 6.6 },
      { id: '103', x: 6, z: -10.4 }
    ]
      .map((m) => `<g class="map-ticket" id="map-tk-${m.id}" transform="translate(${m.x} ${m.z})"><circle r="1.05"/><text y="0.38" text-anchor="middle">${m.id}</text></g>`)
      .join('');
    svg.innerHTML = `
      ${zoneRects}
      <g class="map-poi"><circle cx="-9.95" cy="-7.6" r="0.45"/><text x="-9.95" y="-8.4" text-anchor="middle" class="map-small">Sir Marco</text></g>
      <g class="map-poi"><circle cx="0.75" cy="-4.4" r="0.45"/><text x="2.6" y="-4.1" text-anchor="middle" class="map-small">RMA</text></g>
      <g class="map-poi"><circle cx="0.6" cy="-7.6" r="0.45"/><text x="2.8" y="-7.3" text-anchor="middle" class="map-small">Spares</text></g>
      ${markers}
      <g id="map-player"><circle r="0.7" class="pl-dot"/><path d="M0,-1.9 L0.85,-0.3 L-0.85,-0.3 Z" class="pl-dir"/></g>`;
    svg.querySelectorAll('.map-zone').forEach((g) =>
      g.addEventListener('click', () => {
        const zone = g.dataset.zone;
        if (zone !== 'hallway') this.ctx.fastTravel(zone);
      })
    );
    this.renderTravelButtons();
  }

  renderTravelButtons() {
    const current = this.ctx.player ? this.ctx.player.zone : 'hub';
    const icons = {
      hub: '<path d="M4 20V9l8-5 8 5v11h-5v-6H9v6z"/>',
      equipment: '<path d="M5 3h14v5H5zM5 10h14v5H5zM5 17h14v4H5z"/>',
      cubicleA: '<path d="M3 20V8h8v12M13 20V4h8v16M3 20h18"/>',
      cubicleB: '<path d="M3 20V8h8v12M13 20V4h8v16M3 20h18"/>'
    };
    $('#travel-buttons').innerHTML = ['hub', 'equipment', 'cubicleA', 'cubicleB']
      .map((k) => {
        const z = ZONES[k];
        const here = current === k;
        return `<button class="travel-btn ${here ? 'here' : ''}" data-zone="${k}" style="--zc:${z.color}">
          <svg viewBox="0 0 24 24">${icons[k]}</svg><span><b>${z.short}</b><small>${here ? 'You are here' : z.name}</small></span></button>`;
      })
      .join('');
    $('#travel-buttons')
      .querySelectorAll('.travel-btn')
      .forEach((b) => b.addEventListener('click', () => this.ctx.fastTravel(b.dataset.zone)));
  }

  updateMapLive() {
    if (!this.isOpen || this.app !== 'map') return;
    const { player, tickets } = this.ctx;
    const deg = (-player.yaw * 180) / Math.PI;
    $('#map-player').setAttribute('transform', `translate(${player.pos.x.toFixed(2)} ${player.pos.z.toFixed(2)}) rotate(${deg.toFixed(1)})`);
    for (const t of tickets.ticketsView()) {
      const el = document.getElementById(`map-tk-${t.id}`);
      el.setAttribute('class', `map-ticket ${t.status === 'resolved' ? 'resolved' : t.tracked ? 'tracked' : ''}`);
    }
  }

  update() {
    this.updateMapLive();
  }
}

/* ================================================================== */
/* HUD + modals                                                        */
/* ================================================================== */

export class Hud {
  constructor(ctx) {
    this.ctx = ctx;
    this.root = $('#hud');
    this.tooltip = $('#tooltip');
    this.lastTimerText = '';
    this.summaryContinue = null;
    this.countdownTimer = null;

    $('#wb-exit').addEventListener('click', () => this.ctx.workbench.exit());
    $('#sum-continue').addEventListener('click', () => {
      this.closeModal('#summary-modal');
      const cb = this.summaryContinue;
      this.summaryContinue = null;
      if (cb) cb();
    });
    $('#lb-close').addEventListener('click', () => this.closeModal('#leaderboard-modal'));
    $('#help-close').addEventListener('click', () => this.closeModal('#help-modal'));
    $('#final-leaderboard').addEventListener('click', () => this.showLeaderboard());
    $('#final-restart').addEventListener('click', () => window.location.reload());
    $('#btn-help').addEventListener('click', () => this.toggleHelp());
    $('#btn-mute').addEventListener('click', () => this.ctx.toggleMute());
  }

  show() {
    this.root.classList.remove('hidden');
    $('#phone-toggle').classList.remove('hidden');
  }

  setMuted(muted) {
    $('#btn-mute').classList.toggle('muted', muted);
    $('#btn-mute').setAttribute('aria-pressed', String(muted));
  }

  /* ---------------- objective card ---------------- */

  setObjective({ id, title, text, sub, progress, mistakes }) {
    $('#hud-ticket').textContent = id ? `#${id}` : '—';
    $('#hud-ticket').classList.toggle('none', !id);
    $('#hud-title').textContent = title;
    const obj = $('#hud-objective');
    if (obj.textContent !== text) {
      obj.textContent = text;
      obj.classList.remove('pop');
      void obj.offsetWidth;
      obj.classList.add('pop');
    }
    $('#hud-sub').textContent = sub || '';
    $('#hud-progress').style.width = `${Math.round(progress * 100)}%`;
    $('#hud-mistakes').textContent = String(mistakes);
  }

  setTimer(seconds) {
    const txt = formatTime(seconds);
    if (txt !== this.lastTimerText) {
      this.lastTimerText = txt;
      $('#hud-timer').textContent = txt;
    }
  }

  setLocation(name) {
    $('#hud-location').textContent = name;
  }

  flashMistake() {
    const el = $('#hud-mistakes-wrap');
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    const card = $('#objective-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
    const v = $('#mistake-vignette');
    v.classList.remove('show');
    void v.offsetWidth;
    v.classList.add('show');
  }

  /* ---------------- tooltip + toasts ---------------- */

  showTooltip(x, y, title, sub, tone = 'ok') {
    const tt = this.tooltip;
    tt.querySelector('.tt-title').textContent = title;
    tt.querySelector('.tt-sub').textContent = sub || '';
    tt.dataset.tone = tone;
    const pad = 18;
    const w = tt.offsetWidth || 200;
    const left = x + pad + w > window.innerWidth ? x - pad - w : x + pad;
    tt.style.transform = `translate(${Math.round(left)}px, ${Math.round(y + pad)}px)`;
    tt.classList.add('show');
  }

  hideTooltip() {
    this.tooltip.classList.remove('show');
  }

  toast(text, kind = 'info', ms = 3200) {
    const stack = $('#toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    stack.appendChild(el);
    while (stack.children.length > 4) stack.firstChild.remove();
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 350);
    }, ms);
  }

  /* ---------------- workbench ---------------- */

  showWorkbench(station, onView, onExit) {
    $('#wb-station').textContent = station.title;
    const views = $('#wb-views');
    views.innerHTML = Object.entries(station.views)
      .map(([key, v], i) => `<button class="wb-view" data-view="${key}"><kbd>${i + 1}</kbd>${escapeHtml(v.label)}</button>`)
      .join('');
    views.querySelectorAll('.wb-view').forEach((b) => b.addEventListener('click', () => onView(b.dataset.view)));
    this.onWorkbenchExit = onExit;
    $('#workbench-bar').classList.add('show');
    $('#wb-vignette').classList.add('show');
    $('#controls-hint').classList.add('hidden');
  }

  setWorkbenchView(key) {
    document.querySelectorAll('.wb-view').forEach((b) => b.classList.toggle('active', b.dataset.view === key));
  }

  hideWorkbench() {
    $('#workbench-bar').classList.remove('show');
    $('#wb-vignette').classList.remove('show');
    $('#controls-hint').classList.remove('hidden');
  }

  showCountdown(seconds, onDone, onTick) {
    const el = $('#countdown');
    const num = $('#countdown-num');
    const ring = $('#countdown-ring');
    const total = seconds * 1000;
    const start = performance.now();
    let lastWhole = Math.ceil(seconds);
    el.classList.add('show');
    clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => {
      const left = Math.max(0, total - (performance.now() - start));
      num.textContent = (left / 1000).toFixed(1);
      ring.style.strokeDashoffset = String(283 * (1 - left / total));
      const whole = Math.ceil(left / 1000);
      if (whole < lastWhole && onTick) onTick(whole);
      lastWhole = whole;
      if (left <= 0) {
        clearInterval(this.countdownTimer);
        num.textContent = '0.0';
        setTimeout(() => el.classList.remove('show'), 350);
        onDone();
      }
    }, 50);
  }

  /** Fade to black (0.3 s), run `mid`, fade back in. */
  fade(mid) {
    const el = $('#fade');
    el.classList.add('show');
    setTimeout(() => {
      mid();
      setTimeout(() => el.classList.remove('show'), 60);
    }, 300);
  }

  /* ---------------- modals ---------------- */

  openModal(sel) {
    $(sel).classList.add('show');
    this.ctx.state.modalOpen = document.querySelectorAll('.modal.show').length > 0;
    this.hideTooltip();
  }

  closeModal(sel) {
    $(sel).classList.remove('show');
    this.ctx.state.modalOpen = document.querySelectorAll('.modal.show').length > 0;
  }

  isOpen(sel) {
    return $(sel).classList.contains('show');
  }

  toggleHelp() {
    if (this.isOpen('#help-modal')) this.closeModal('#help-modal');
    else this.openModal('#help-modal');
  }

  showSummary({ def, time, mistakes, score }, onContinue) {
    this.summaryContinue = onContinue;
    $('#sum-title').textContent = `#${def.id} · ${def.title}`;
    $('#sum-employee').textContent = `${def.employee} · ${ZONES[def.zone].name}`;
    const grade = $('#sum-grade');
    grade.textContent = score.grade;
    grade.dataset.grade = score.grade;
    $('#sum-time').textContent = formatTime(time);
    $('#sum-par').textContent = `par ${formatTime(score.par)}`;
    $('#sum-mistakes').textContent = String(mistakes);
    const rows = [
      ['Speed', time <= score.par ? 'Under par' : `${formatTime(time - score.par)} over par`, score.speed],
      ['Accuracy', `${mistakes} mistake${mistakes === 1 ? '' : 's'} × −125`, score.accuracy],
      ['Flawless bonus', 'Zero mistakes', score.flawless],
      ['Express bonus', 'Under 60% of par', score.express]
    ];
    $('#sum-breakdown').innerHTML = rows
      .map(([label, note, pts]) => `<div class="row ${pts ? '' : 'zero'}"><span>${label}<small>${note}</small></span><b>+${pts}</b></div>`)
      .join('');
    const save = $('#sum-save');
    save.className = 'sum-save saving';
    save.innerHTML = '<span class="spinner"></span> Saving result…';
    this.countUp($('#sum-score'), score.total);
    this.openModal('#summary-modal');
    setTimeout(() => $('#sum-continue').focus(), 50);
  }

  updateSummarySave(res) {
    const save = $('#sum-save');
    if (res.source === 'mysql') {
      save.className = 'sum-save ok';
      save.innerHTML = `✔ Saved to MySQL database${res.rank ? ` · Leaderboard rank <b>#${res.rank}</b>` : ''}`;
    } else {
      save.className = 'sum-save local';
      save.innerHTML = '✔ Saved locally (offline mode — database not connected)';
    }
  }

  countUp(el, target) {
    const start = performance.now();
    const dur = 900;
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / dur);
      el.textContent = String(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  showFinal(stats) {
    $('#final-name').textContent = stats.name;
    this.countUp($('#final-score'), stats.totalScore);
    $('#final-time').textContent = formatTime(stats.totalTime);
    $('#final-mistakes').textContent = String(stats.totalMistakes);
    $('#final-rank').textContent = stats.rank ? `#${stats.rank}` : stats.source === 'mysql' ? '—' : 'Offline';
    $('#final-tickets').innerHTML = stats.tickets
      .map((t) => `<div class="ft-row"><span>#${t.id} ${escapeHtml(t.title)}</span><span>${formatTime(t.time)}</span><b data-grade="${t.score.grade}">${t.score.grade}</b><b>${t.score.total}</b></div>`)
      .join('');
    this.openModal('#final-modal');
  }

  async showLeaderboard() {
    this.openModal('#leaderboard-modal');
    const body = $('#lb-body');
    const src = $('#lb-source');
    body.innerHTML = '<tr><td colspan="5" class="lb-loading"><span class="spinner"></span> Loading…</td></tr>';
    src.className = 'lb-source';
    src.textContent = 'Connecting…';
    const { source, entries } = await getLeaderboard(10);
    src.className = `lb-source ${source}`;
    src.textContent = source === 'mysql' ? '● Live · MySQL' : '● Offline · this browser';
    const me = (this.ctx.state.playerName || '').toLowerCase();
    body.innerHTML = entries.length
      ? entries
          .map((e, i) => {
            const medal = ['🥇', '🥈', '🥉'][i] || i + 1;
            return `<tr class="${e.name.toLowerCase() === me ? 'me' : ''}"><td>${medal}</td><td>${escapeHtml(e.name)}</td><td>${e.tickets_completed}/3</td><td>${formatTime(e.total_time)}</td><td><b>${e.total_score}</b></td></tr>`;
          })
          .join('')
      : '<tr><td colspan="5" class="lb-empty">No scores yet — be the first OJT on the board!</td></tr>';
  }
}
