/**
 * phoneUI.js
 * - PhoneUI: GTA-style smartphone (Tickets, Senior Tech chat, Fast Travel map, Inventory)
 * - Hud: objective card, timer, mistakes, tooltips, toasts, workbench bar,
 *   countdown, fades and the modal cards (summary, final, leaderboard, help).
 */
import { ZONES } from './rooms.js';
import { ITEMS } from './tickets.js';
import { getLeaderboard, saveLabRecord, getLabLeaderboard, PAR_TIMES } from './api.js';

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
  'cable-bad': `<svg viewBox="0 0 64 64"><circle cx="30" cy="32" r="17" fill="none" stroke="#d62828" stroke-width="6" stroke-dasharray="70 8"/><path d="M44 42l4 2-2 4 5 1-1 5" stroke="#ffb020" stroke-width="2.5" fill="none"/><path d="M46 40l7-3M47 43l8 1M46 46l6 5" stroke="#ff9a3c" stroke-width="1.5"/></svg>`,
  ram: `<svg viewBox="0 0 64 64"><rect x="6" y="20" width="52" height="22" rx="3" fill="#1450d8"/><rect x="12" y="25" width="8" height="10" rx="1" fill="#0d1424"/><rect x="23" y="25" width="8" height="10" rx="1" fill="#0d1424"/><rect x="34" y="25" width="8" height="10" rx="1" fill="#0d1424"/><rect x="45" y="25" width="8" height="10" rx="1" fill="#0d1424"/><rect x="8" y="42" width="48" height="4" fill="#ffcf3f"/></svg>`,
  'ram-bad': `<svg viewBox="0 0 64 64"><rect x="6" y="20" width="52" height="22" rx="3" fill="#9c2228"/><rect x="12" y="25" width="8" height="10" rx="1" fill="#1b0e10"/><rect x="23" y="25" width="8" height="10" rx="1" fill="#1b0e10"/><rect x="34" y="25" width="8" height="10" rx="1" fill="#1b0e10"/><rect x="8" y="42" width="48" height="4" fill="#c99e36"/><circle cx="52" cy="14" r="9" fill="#ff3b3b"/><text x="52" y="18" font-size="12" text-anchor="middle" fill="#fff" font-weight="700">!</text></svg>`
};

/** Illustrated Sir Uncle Dags portrait matching guide.js (no duplicate SVG ids). */
export const DAGS_AVATAR_SVG = `<svg class="dags-face" viewBox="0 0 120 120" aria-hidden="true">
  <path d="M12 122 C14 97 34 88 60 88 C86 88 106 97 108 122 Z" fill="#1b2f5e"/>
  <path d="M44 88 L60 104 L76 88 L69 85 L60 95 L51 85 Z" fill="#2c4a8c"/>
  <path d="M47 90 L57 117 M73 90 L63 117" stroke="#ff7a00" stroke-width="3.6" stroke-linecap="round"/>
  <rect x="52" y="108" width="16" height="13" rx="2.5" fill="#fff"/>
  <rect x="54.5" y="110.5" width="11" height="3" rx="1" fill="#2f6bff"/>
  <path d="M51 74 h18 v15 a9 5 0 0 1 -18 0 z" fill="#b07650"/>
  <ellipse cx="33.5" cy="57" rx="5.2" ry="7.5" fill="#c68e65"/>
  <ellipse cx="86.5" cy="57" rx="5.2" ry="7.5" fill="#c68e65"/>
  <ellipse cx="60" cy="55" rx="26.5" ry="29.5" fill="#c68e65"/>
  <path d="M34.5 51 C33 31 45 21.5 60 21.5 C75 21.5 87 31 85.5 51 C84 44 81 39.5 77 37.5 C71 34.5 65 35.5 60 35.5 C55 35.5 49 34.5 43 37.5 C39 39.5 36 44 34.5 51 Z" fill="#4b4a50"/>
  <path d="M43 29.5 q8 -4.5 16 -3.2 M62 26.5 q8 0.2 14 5.5" stroke="#a9a9b2" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M33.8 49 q-1 -5 2 -9 M86.2 49 q1 -5 -2 -9" stroke="#8e8e96" stroke-width="3.2" fill="none" stroke-linecap="round"/>
  <path d="M41.5 43.5 q7.5 -4.2 15 -1.2 M63.5 42.3 q7.5 -3 15 1.2" stroke="#2a2522" stroke-width="3.6" fill="none" stroke-linecap="round"/>
  <ellipse cx="49" cy="54.5" rx="3.2" ry="3.8" fill="#1d1a18"/>
  <ellipse cx="71" cy="54.5" rx="3.2" ry="3.8" fill="#1d1a18"/>
  <circle cx="50.2" cy="53.2" r="1.2" fill="#fff"/>
  <circle cx="72.2" cy="53.2" r="1.2" fill="#fff"/>
  <rect x="38.5" y="46" width="21" height="16.5" rx="5.5" stroke="#141414" stroke-width="2.8" fill="rgba(190,225,255,0.18)"/>
  <rect x="60.5" y="46" width="21" height="16.5" rx="5.5" stroke="#141414" stroke-width="2.8" fill="rgba(190,225,255,0.18)"/>
  <path d="M59.5 52.5 h1 M38.5 51 l-5 -2 M81.5 51 l5 -2" stroke="#141414" stroke-width="2.8" fill="none"/>
  <path d="M50 75 q10 8.5 20 0" fill="none" stroke="#5a2a1e" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M44.5 71.5 C48.5 64.5 55.5 65.5 60 68.6 C64.5 65.5 71.5 64.5 75.5 71.5 C72 73.2 66.5 72.4 60 71.6 C53.5 72.4 48 73.2 44.5 71.5 Z" fill="#35302f"/>
</svg>`;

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
    this.guideFilter = 'All';
    this.ducks = { found: 0, total: 7 };
    try {
      const savedDucks = JSON.parse(localStorage.getItem('alorika_sim_ducks') || '[]');
      if (Array.isArray(savedDucks)) this.ducks.found = savedDucks.length;
    } catch {
      // ignore
    }

    // Hydrate every static Sir Uncle Dags avatar placeholder with his illustrated SVG portrait
    document.querySelectorAll('.dags-av').forEach((el) => {
      el.innerHTML = DAGS_AVATAR_SVG;
    });

    this.toggleBtn.addEventListener('click', () => this.toggle());
    $('#phone-close')?.addEventListener('click', () => this.toggle(false));
    $('#phone-home').addEventListener('click', () => {
      if (this.app === 'home') this.toggle(false);
      else this.goHome();
    });
    this.el.querySelectorAll('[data-open]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctx.audio.tap();
        this.openApp(b.dataset.open);
      })
    );
    $('#phone-ach-app')?.addEventListener('click', () => {
      this.ctx.audio.tap();
      this.toggle(false);
      this.ctx.achievements?.togglePanel();
    });
    $('#chat-open-guide')?.addEventListener('click', () => {
      this.ctx.audio.tap();
      this.openApp('guide');
    });
    this.el.querySelectorAll('.app-back').forEach((b) => b.addEventListener('click', () => this.goHome()));
    $('#phone-notif').addEventListener('click', () => this.openApp('chat'));
    $('#chat-replies').querySelectorAll('[data-reply]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctx.audio.tap();
        if (b.dataset.reply === 'tutorial') {
          this.launchContextualTutorial();
          return;
        }
        this.ctx.tickets.handleChatReply(b.dataset.reply);
      })
    );

    const { bus } = ctx;
    bus.on('chat:message', (m) => this.enqueue(m));
    bus.on('chat:user', (m) => this.appendUserMessage(m));
    bus.on('inventory:changed', () => this.renderInventory());
    bus.on('ticket:updated', () => this.renderTickets());
    bus.on('ticket:tracked', () => this.renderTickets());
    bus.on('training:duck', ({ found, total } = {}) => {
      if (typeof found === 'number') this.ducks = { found, total: total || 7 };
      if (this.ctx.tickets) this.renderHomeWidget(this.ctx.tickets.ticketsView());
    });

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
      if (document.pointerLockElement) document.exitPointerLock();
      this.ctx.interactions?.setHover(null);
      this.ctx.audio.phoneOpen();
      this.hideNotif();
      this.renderTickets();
      this.updateGuideBadge();
      if (this.app === 'guide') this.renderGuide();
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
    if (name === 'guide') this.renderGuide();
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
    row.innerHTML = `<div class="avatar">${DAGS_AVATAR_SVG}</div><div class="bubble">${rich(text)}<span class="time">${clock()}</span></div>`;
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

  appendUserMessage({ text }) {
    const body = $('#chat-body');
    const row = document.createElement('div');
    row.className = 'msg-row me';
    row.innerHTML = `<div class="bubble">${rich(text)}<span class="time">${clock()}</span></div>`;
    body.insertBefore(row, $('#chat-typing'));
    this.scrollChat();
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
    const resolved = tickets.filter((t) => t.status === 'resolved').length;
    const combo = this.ctx.tickets?.combo || 0;
    const duckTag = this.ducks.found > 0 ? ` · 🦆 ${this.ducks.found}/${this.ducks.total}` : '';
    const el = $('#home-widget');
    if (!tracked) {
      el.innerHTML = `<div class="hw-kicker">SHIFT PROGRESS · ${resolved}/${tickets.length}${duckTag}</div><div class="hw-title">${tickets.every((t) => t.status === 'resolved') ? 'All tickets resolved 🎉' : 'None — open Tickets'}</div>`;
      return;
    }
    const step = tracked.steps[tracked.step];
    const streakTag = combo >= 2 ? ` · 🔥 ${combo}x` : '';
    el.innerHTML = `<div class="hw-kicker">ACTIVE TICKET · #${tracked.id} · ${resolved}/${tickets.length}${streakTag}${duckTag}</div><div class="hw-title">${escapeHtml(tracked.title)}</div><div class="hw-step">${escapeHtml(step ? step.label : 'Resolved')}</div>`;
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

  /* ---------------- OJT Guide app (synced with guide.js) ---------------- */

  recommendedTutorialId() {
    const guide = this.ctx.training?.guide;
    if (!guide) return null;
    const { workbench, tickets, player } = this.ctx;
    if (!guide.seen('welcome')) return 'welcome';
    if (workbench?.active) return !guide.seen('workbench') ? 'workbench' : tickets?.tracked ? `ticket:${tickets.tracked.def.id}` : 'workbench';
    if (player?.zone === 'equipment' && !guide.seen('equipment')) return 'equipment';
    if (tickets?.tracked && tickets.tracked.status !== 'resolved') return `ticket:${tickets.tracked.def.id}`;
    return 'welcome';
  }

  launchTutorial(id) {
    const guide = this.ctx.training?.guide;
    if (!guide) {
      this.ctx.hud.toggleHelp();
      return;
    }
    this.toggle(false);
    if (id && guide.tut(id)) {
      guide.play(id);
      guide.pump();
    } else {
      guide.openLibrary();
    }
  }

  launchContextualTutorial() {
    const id = this.recommendedTutorialId();
    if (id) this.launchTutorial(id);
    else this.openApp('guide');
  }

  updateGuideBadge() {
    const guide = this.ctx.training?.guide;
    const badge = this.el.querySelector('.guide-badge');
    if (!badge) return;
    if (!guide) {
      badge.classList.remove('show');
      return;
    }
    const basicsLeft = ['welcome', 'move', 'look', 'interact', 'phone', 'objective'].filter((id) => !guide.seen(id)).length;
    badge.textContent = basicsLeft > 0 ? String(basicsLeft) : '';
    badge.classList.toggle('show', basicsLeft > 0);
  }

  renderGuide() {
    const host = $('#phone-guide-body');
    const meta = $('#guide-progress-meta');
    if (!host) return;
    const guide = this.ctx.training?.guide;
    if (!guide || typeof guide.allTuts !== 'function') {
      if (meta) meta.textContent = 'Controls';
      host.innerHTML = `<div class="gd-hero"><div class="avatar">${DAGS_AVATAR_SVG}</div><div class="gd-hero-text"><b>Sir Uncle Dags’ OJT Guide</b><p>Walk with WASD, click glowing objects, and press <b>H</b> anytime for full controls.</p></div></div>`;
      return;
    }

    const tuts = guide.allTuts();
    const seenCount = tuts.filter((t) => guide.seen(t.id)).length;
    const pct = tuts.length ? Math.round((seenCount / tuts.length) * 100) : 0;
    if (meta) meta.textContent = `${seenCount}/${tuts.length}`;

    const recId = this.recommendedTutorialId();
    const rec = recId ? guide.tut(recId) : null;
    const nextUnseen = tuts.find((t) => !guide.seen(t.id)) || tuts[0];
    const cats = ['All', ...new Set(tuts.map((t) => t.group))];
    if (!cats.includes(this.guideFilter)) this.guideFilter = 'All';
    const filtered = this.guideFilter === 'All' ? tuts : tuts.filter((t) => t.group === this.guideFilter);

    host.innerHTML = `
      <div class="gd-hero">
        <div class="avatar">${DAGS_AVATAR_SVG}</div>
        <div class="gd-hero-text">
          <b>Sir Uncle Dags</b>
          <p>Tap any lesson and I’ll walk you through it live on Floor 3!</p>
          <div class="gd-bar"><div style="width:${pct}%"></div></div>
        </div>
      </div>
      <div class="gd-hero-btns">
        <button type="button" class="gd-btn primary" data-gd-play="${escapeHtml(nextUnseen.id)}">&#9654; ${seenCount === 0 ? 'Start Welcome Tour' : 'Next Lesson'}</button>
        <button type="button" class="gd-btn" data-gd-lib="1">&#128218; Full View (G)</button>
      </div>
      ${
        rec
          ? `<button type="button" class="gd-rec" data-gd-play="${escapeHtml(rec.id)}">
              <span class="i">${rec.icon}</span>
              <span class="t"><small>Recommended right now</small><b>${escapeHtml(rec.title)}</b><span>${escapeHtml(rec.blurb || '')}</span></span>
              <em>PLAY</em>
            </button>`
          : ''
      }
      <div class="gd-opts">
        <label class="gd-opt"><span>Auto Tips</span><input type="checkbox" data-gd-opt="auto" ${guide.store.auto ? 'checked' : ''}></label>
        <label class="gd-opt"><span>Read Aloud</span><input type="checkbox" data-gd-opt="speak" ${guide.store.speak ? 'checked' : ''}></label>
      </div>
      <div class="gd-cats">${cats
        .map((c) => `<button type="button" class="gd-cat ${c === this.guideFilter ? 'active' : ''}" data-gd-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
        .join('')}</div>
      <div class="gd-list">${filtered
        .map(
          (t) => `<button type="button" class="gd-item ${guide.seen(t.id) ? 'seen' : ''}" data-gd-play="${escapeHtml(t.id)}">
            <span class="i">${t.icon}</span>
            <span class="t"><b>${escapeHtml(t.title)}</b><small>${escapeHtml(t.blurb || t.group)}</small></span>
            <em>${guide.seen(t.id) ? '✓' : 'NEW'}</em>
          </button>`
        )
        .join('')}</div>`;

    host.querySelectorAll('[data-gd-play]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctx.audio.tap();
        this.launchTutorial(b.dataset.gdPlay);
      })
    );
    host.querySelector('[data-gd-lib]')?.addEventListener('click', () => {
      this.ctx.audio.tap();
      this.toggle(false);
      guide.openLibrary();
    });
    host.querySelectorAll('[data-gd-cat]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ctx.audio.tap();
        this.guideFilter = b.dataset.gdCat;
        this.renderGuide();
      })
    );
    host.querySelectorAll('[data-gd-opt]').forEach((inp) =>
      inp.addEventListener('change', () => {
        this.ctx.audio.tap();
        if (inp.dataset.gdOpt === 'auto') {
          guide.store.auto = !!inp.checked;
          guide.save();
        } else if (inp.dataset.gdOpt === 'speak') {
          guide.setSpeak(inp.checked);
        }
        this.updateGuideBadge();
      })
    );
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
      { id: '101', x: -6.8, z: 6.7 },
      { id: '102', x: 6.0, z: 6.7 },
      { id: '103', x: 6.0, z: -10.4 },
      { id: '104', x: 9.8, z: -4.2 },
      { id: '105', x: -3.5, z: 6.7 }
    ]
      .map((m) => `<g class="map-ticket" id="map-tk-${m.id}" transform="translate(${m.x} ${m.z})"><circle r="1.0"/><text y="0.35" text-anchor="middle">${m.id}</text></g>`)
      .join('');
    svg.innerHTML = `
      ${zoneRects}
      <g class="map-poi"><circle cx="-9.95" cy="-7.6" r="0.45"/><text x="-9.95" y="-8.4" text-anchor="middle" class="map-small">Uncle Dags</text></g>
      <g class="map-poi"><circle cx="0.75" cy="-4.4" r="0.45"/><text x="2.6" y="-4.1" text-anchor="middle" class="map-small">RMA</text></g>
      <g class="map-poi"><circle cx="0.6" cy="-7.6" r="0.45"/><text x="2.8" y="-7.3" text-anchor="middle" class="map-small">Spares</text></g>
      <g class="map-poi" id="map-poi-tv" style="display:none"><circle cx="-0.4" cy="-4.3" r="0.42" fill="#35e0ff"/><text x="-1.9" y="-4.0" text-anchor="middle" class="map-small">TV</text></g>
      <g class="map-poi" id="map-poi-fame" style="display:none"><circle cx="-9.4" cy="-2.55" r="0.42" fill="#ffcf3f"/><text x="-9.4" y="-3.3" text-anchor="middle" class="map-small">Fame</text></g>
      <g class="map-poi" id="map-poi-crimp" style="display:none"><circle cx="9.9" cy="-6.8" r="0.42" fill="#35e0ff"/><text x="9.9" y="-7.6" text-anchor="middle" class="map-small">RJ45</text></g>
      <g class="map-poi" id="map-poi-pcbuild" style="display:none"><circle cx="3.0" cy="-2.75" r="0.42" fill="#35e0ff"/><text x="3.0" y="-3.4" text-anchor="middle" class="map-small">PC Lab</text></g>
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
    const active = new Map(tickets.ticketsView().map((t) => [t.id, t]));
    for (const id of ['101', '102', '103', '104', '105']) {
      const el = document.getElementById(`map-tk-${id}`);
      if (!el) continue;
      const t = active.get(id);
      if (!t) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      el.setAttribute('class', `map-ticket ${t.status === 'resolved' ? 'resolved' : t.tracked ? 'tracked' : ''}`);
    }
    // Reveal Claude's Training Center POIs dynamically when those stations are mounted
    const tvPoi = document.getElementById('map-poi-tv');
    if (tvPoi) tvPoi.style.display = this.ctx.training?.tv ? '' : 'none';
    const famePoi = document.getElementById('map-poi-fame');
    if (famePoi) famePoi.style.display = this.ctx.training?.fame ? '' : 'none';
    const crimpPoi = document.getElementById('map-poi-crimp');
    if (crimpPoi) crimpPoi.style.display = this.ctx.world?.stations?.crimp ? '' : 'none';
    const pcPoi = document.getElementById('map-poi-pcbuild');
    if (pcPoi) pcPoi.style.display = this.ctx.world?.stations?.pcbuild ? '' : 'none';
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
    this.ttTitleEl = this.tooltip.querySelector('.tt-title');
    this.ttSubEl = this.tooltip.querySelector('.tt-sub');
    this.hudTimerEl = $('#hud-timer');
    this.hudSlaWrap = $('#hud-sla-wrap');
    this.hudSlaEl = $('#hud-sla');
    this.hudDistWrap = $('#hud-dist-wrap');
    this.hudDistEl = $('#hud-dist');
    this.hudMoodWrap = $('#hud-mood-wrap');
    this.hudMoodEl = $('#hud-mood');
    this.coffeePill = $('#coffee-pill');
    this.coffeeTimerEl = $('#coffee-timer');
    this.lastTimerText = '';
    this.lastSlaText = '';
    this.lastDistText = '';
    this.lastMoodState = '';
    this.lastCoffeeText = '';
    this.lastTtKey = '';
    this.lastTtX = -1;
    this.lastTtY = -1;
    this.lastWinW = 0;
    this.lastWinH = 0;
    this.ttWidth = 220;
    this.ttHeight = 56;
    this.lastActionsKey = '';
    this.summaryContinue = null;
    this.countdownTimer = null;
    this.testerTimer = null;
    this.testerConfig = null;
    this.termHandler = null;
    this.termTicket = null;

    $('#wb-exit').addEventListener('click', () => this.ctx.workbench.exit());
    $('#sum-continue').addEventListener('click', () => {
      this.closeModal('#summary-modal');
      const cb = this.summaryContinue;
      this.summaryContinue = null;
      if (cb) cb();
    });
    $('#lb-close').addEventListener('click', () => this.closeModal('#leaderboard-modal'));
    $('#lb-tab-tickets')?.addEventListener('click', () => this.showLeaderboard('tickets'));
    $('#lb-tab-labs')?.addEventListener('click', () => this.showLeaderboard('labs'));
    $('#help-close').addEventListener('click', () => this.closeModal('#help-modal'));
    $('#whiteboard-close').addEventListener('click', () => this.closeModal('#whiteboard-modal'));
    $('#tester-close').addEventListener('click', () => this.closeCableTester());
    $('#tester-rerun').addEventListener('click', () => {
      if (this.testerConfig) this.showCableTester(this.testerConfig);
    });
    $('#term-close').addEventListener('click', () => this.closeTerminal());
    $('#term-chips').querySelectorAll('[data-cmd]').forEach((b) =>
      b.addEventListener('click', () => this.submitTerminal(b.dataset.cmd))
    );
    $('#term-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#term-input');
      const val = inp.value.trim();
      if (!val) return;
      inp.value = '';
      this.submitTerminal(val);
    });
    $('#final-cert')?.addEventListener('click', () => {
      this.ctx.audio.tap();
      this.ctx.training?.certificate?.open();
    });
    $('#final-explore').addEventListener('click', () => {
      this.closeModal('#final-modal');
      this.toast('Free-roam active! Explore the office or try the Training Center stations.', 'info', 3400);
    });
    $('#final-leaderboard').addEventListener('click', () => this.showLeaderboard());
    $('#final-next-wave').addEventListener('click', () => {
      this.closeModal('#final-modal');
      this.ctx.tickets.startShiftWave();
    });
    $('#final-shift').addEventListener('click', () => {
      this.closeModal('#final-modal');
      this.ctx.tickets.start('shift');
    });
    $('#final-restart').addEventListener('click', () => window.location.reload());
    $('#btn-ach')?.addEventListener('click', () => {
      this.ctx.audio.tap();
      this.ctx.achievements?.togglePanel();
    });
    $('#btn-fps').addEventListener('click', () => this.ctx.toggleFps());
    $('#btn-help').addEventListener('click', () => this.toggleHelp());
    $('#btn-mute').addEventListener('click', () => this.ctx.toggleMute());

    // Click dark backdrop to dismiss non-blocking modals
    for (const [sel, closeFn] of [
      ['#help-modal', () => this.closeModal('#help-modal')],
      ['#settings-modal', () => this.closeModal('#settings-modal')],
      ['#leaderboard-modal', () => this.closeModal('#leaderboard-modal')],
      ['#whiteboard-modal', () => this.closeModal('#whiteboard-modal')],
      ['#tester-modal', () => this.closeCableTester()]
    ]) {
      const m = $(sel);
      if (m) m.addEventListener('click', (e) => { if (e.target === m) closeFn(); });
    }
    this.initCompass();

    // Record Training Center lab best times automatically from Claude's training:* events
    ctx.bus.on('training:cable', ({ pass, grade, type, seconds, mistakes } = {}) => {
      if (!pass || !seconds) return;
      const isCross = type === 'crossover';
      saveLabRecord({
        playerName: ctx.state.playerName || 'OJT',
        lab: isCross ? 'crimp-crossover' : 'crimp-straight',
        label: isCross ? 'RJ45 Crossover' : 'RJ45 Straight-Through',
        seconds,
        grade: grade || 'A',
        mistakes: mistakes || 0
      });
    });
    ctx.bus.on('training:pc', ({ phase, grade, seconds, mistakes } = {}) => {
      const names = { build: 'PC Lab Rebuild', teardown: 'PC Lab Teardown', fault: 'PC Fault Hunt' };
      if (!names[phase] || !seconds) return;
      saveLabRecord({
        playerName: ctx.state.playerName || 'OJT',
        lab: `pc-${phase}`,
        label: names[phase],
        seconds,
        grade: grade || 'A',
        mistakes: mistakes || 0
      });
    });
    ctx.bus.on('training:trivia', ({ correct, score, total } = {}) => {
      if (!total) return;
      const pct = (correct || 0) / total;
      const grade = pct >= 0.9 ? 'S' : pct >= 0.75 ? 'A' : pct >= 0.5 ? 'B' : 'C';
      saveLabRecord({
        playerName: ctx.state.playerName || 'OJT',
        lab: 'tv-trivia',
        label: 'Alorika TV Trivia',
        seconds: Math.max(1, 10000 - (score || 0)),
        metric: `${correct}/${total} (${score || 0} pts)`,
        grade,
        mistakes: Math.max(0, total - (correct || 0))
      });
    });
  }

  initCompass() {
    const track = $('#compass-track');
    if (!track) return;
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const pxPerDeg = 2.4;
    let html = '';
    for (let deg = -180; deg <= 540; deg += 15) {
      const norm = ((deg % 360) + 360) % 360;
      const x = deg * pxPerDeg;
      const lbl = labels[norm];
      if (lbl) {
        const cls = lbl.length === 1 ? (lbl === 'N' ? 'cardinal north' : 'cardinal') : '';
        html += `<span class="compass-mark ${cls}" style="left:${x}px">${lbl}</span>`;
      } else {
        html += `<span class="compass-mark tick" style="left:${x}px"></span>`;
      }
    }
    track.innerHTML = html;
    this.compassTrack = track;
    this.compassEl = $('#compass');
    this.compassPip = $('#compass-pip');
    this.compassWidth = 300;
    this.lastCompassDim = null;
    this.lastCompassOffset = NaN;
    this.lastPipVis = null;
    this.lastPipLeft = NaN;
    const syncCompassW = () => {
      if (this.compassEl) this.compassWidth = this.compassEl.clientWidth || Math.min(300, Math.round(window.innerWidth * 0.4));
    };
    window.addEventListener('resize', syncCompassW, { passive: true });
    this.syncCompassWidth = syncCompassW;
  }

  setCompass(player, waypoint) {
    if (!this.compassTrack || !this.compassEl) return;
    const dim = !!(this.ctx.workbench?.active || this.ctx.state.modalOpen);
    if (dim !== this.lastCompassDim) {
      this.lastCompassDim = dim;
      this.compassEl.classList.toggle('dim', dim);
    }
    if (dim) return;
    const pxPerDeg = 2.4;
    const width = this.compassWidth || 300;
    const heading = (((-player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const offset = Math.round((width / 2 - heading * pxPerDeg) * 2) / 2;
    if (offset !== this.lastCompassOffset) {
      this.lastCompassOffset = offset;
      this.compassTrack.style.transform = `translate3d(${offset}px, 0, 0)`;
    }

    if (!waypoint) {
      if (this.lastPipVis !== false) {
        this.lastPipVis = false;
        this.compassPip.classList.add('hidden');
      }
      return;
    }
    const dx = waypoint.x - player.pos.x;
    const dz = waypoint.z - player.pos.z;
    if (dx * dx + dz * dz < 1.21) {
      if (this.lastPipVis !== false) {
        this.lastPipVis = false;
        this.compassPip.classList.add('hidden');
      }
      return;
    }
    const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
    const rel = ((bearing - heading + 540) % 360) - 180;
    const maxAngle = Math.min(58, (width / 2 - 14) / pxPerDeg);
    const clamped = Math.max(-maxAngle, Math.min(maxAngle, rel));
    if (this.lastPipVis !== true) {
      this.lastPipVis = true;
      this.compassPip.classList.remove('hidden');
    }
    const pipLeft = Math.round((width / 2 + clamped * pxPerDeg) * 2) / 2;
    if (pipLeft !== this.lastPipLeft) {
      this.lastPipLeft = pipLeft;
      this.compassPip.style.left = `${pipLeft}px`;
      this.compassPip.style.opacity = Math.abs(rel) > maxAngle ? '0.65' : '1';
    }
  }

  show() {
    this.root.classList.remove('hidden');
    $('#phone-toggle').classList.remove('hidden');
    if (this.syncCompassWidth) this.syncCompassWidth();
  }

  setMuted(muted) {
    $('#btn-mute').classList.toggle('muted', muted);
    $('#btn-mute').setAttribute('aria-pressed', String(muted));
  }

  setFps(active) {
    $('#btn-fps').classList.toggle('active', active);
    $('#btn-fps').setAttribute('aria-pressed', String(active));
    $('#crosshair').classList.toggle('show', active);
  }

  /* ---------------- objective card ---------------- */

  setObjective({ id, title, text, sub, progress, mistakes, mode = 'guided', wave = 0 }) {
    $('#hud-ticket').textContent = id ? `#${id}` : '—';
    $('#hud-ticket').classList.toggle('none', !id);
    $('#hud-title').textContent = title;
    const pill = $('#hud-mode-pill');
    if (mode === 'pro') {
      pill.textContent = 'PRO ×1.25';
      pill.className = 'oc-mode';
    } else if (mode === 'shift') {
      pill.textContent = `SHIFT W${wave || 1}`;
      pill.className = 'oc-mode shift';
    } else {
      pill.className = 'oc-mode hidden';
    }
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

  setObjectiveActions(actions = []) {
    const box = $('#hud-actions');
    if (!box) return;
    const key = actions.map((a) => `${a.label}|${a.cls || ''}`).join('\0');
    if (key === this.lastActionsKey) return;
    this.lastActionsKey = key;
    box.innerHTML = '';
    for (const a of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `oc-act ${a.cls || ''}`.trim();
      btn.textContent = a.label;
      btn.addEventListener('click', () => {
        this.ctx.audio.tap();
        a.onClick();
      });
      box.appendChild(btn);
    }
  }

  setTimer(seconds, slaLeft = null) {
    const txt = formatTime(seconds);
    if (txt !== this.lastTimerText) {
      this.lastTimerText = txt;
      this.hudTimerEl.textContent = txt;
    }
    const slaWrap = this.hudSlaWrap;
    if (slaLeft == null) {
      if (this.lastSlaText !== null) {
        this.lastSlaText = null;
        slaWrap.classList.add('hidden');
      }
      return;
    }
    const stxt = slaLeft <= 0 ? 'BREACH' : formatTime(slaLeft);
    if (stxt !== this.lastSlaText) {
      if (this.lastSlaText === null) slaWrap.classList.remove('hidden');
      this.lastSlaText = stxt;
      this.hudSlaEl.textContent = stxt;
      slaWrap.classList.toggle('warn', slaLeft > 20 && slaLeft <= 45);
      slaWrap.classList.toggle('danger', slaLeft <= 20);
    }
  }

  setDistance(meters) {
    const txt = meters == null || meters < 1.2 ? '' : `${Math.round(meters)}m`;
    if (txt === this.lastDistText) return;
    this.lastDistText = txt;
    if (!txt) {
      this.hudDistWrap.classList.add('hidden');
      return;
    }
    this.hudDistWrap.classList.remove('hidden');
    this.hudDistEl.textContent = txt;
  }

  setMood(state) {
    if (!this.hudMoodWrap) return;
    const key = state || '';
    if (key === this.lastMoodState) return;
    this.lastMoodState = key;
    if (!key) {
      this.hudMoodWrap.classList.add('hidden');
      return;
    }
    this.hudMoodWrap.classList.remove('hidden', 'waiting', 'urgent');
    if (key === 'calm') {
      this.hudMoodEl.textContent = '😊 Calm';
    } else if (key === 'waiting') {
      this.hudMoodWrap.classList.add('waiting');
      this.hudMoodEl.textContent = '😅 Waiting';
    } else {
      this.hudMoodWrap.classList.add('urgent');
      this.hudMoodEl.textContent = '😰 Urgent';
    }
  }

  setCarry(items) {
    const el = $('#carry-pill');
    if (!items || !items.length) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    const hasBad = items.some((i) => i.bad);
    el.classList.toggle('bad', hasBad);
    el.innerHTML = `${hasBad ? '⚠' : '📦'} Carrying: <b>${escapeHtml(items.map((i) => i.name).join(' + '))}</b>`;
  }

  setCoffee(secondsLeft) {
    const txt = !secondsLeft || secondsLeft <= 0 ? '' : `${Math.ceil(secondsLeft)}s`;
    if (txt === this.lastCoffeeText) return;
    this.lastCoffeeText = txt;
    if (!txt) {
      this.coffeePill.classList.add('hidden');
      return;
    }
    this.coffeePill.classList.remove('hidden');
    this.coffeeTimerEl.textContent = txt;
  }

  setCombo(count) {
    const el = $('#combo-pill');
    if (!el) return;
    if (!count || count < 2) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    $('#combo-count').textContent = `${count}x`;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  callout(text, tone = 'ok') {
    const host = $('#callouts');
    const el = document.createElement('div');
    el.className = `callout ${tone}`;
    el.textContent = text;
    host.appendChild(el);
    while (host.children.length > 3) host.firstChild.remove();
    setTimeout(() => el.remove(), 1750);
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
    const key = `${title}\0${sub || ''}\0${tone}`;
    let contentChanged = false;
    if (key !== this.lastTtKey) {
      this.lastTtKey = key;
      this.ttTitleEl.textContent = title;
      this.ttSubEl.textContent = sub || '';
      tt.dataset.tone = tone;
      this.ttWidth = tt.offsetWidth || 220;
      this.ttHeight = tt.offsetHeight || 56;
      contentChanged = true;
    }
    const rx = Math.round(x);
    const ry = Math.round(y);
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    if (contentChanged || rx !== this.lastTtX || ry !== this.lastTtY || winW !== this.lastWinW || winH !== this.lastWinH || !tt.classList.contains('show')) {
      this.lastTtX = rx;
      this.lastTtY = ry;
      this.lastWinW = winW;
      this.lastWinH = winH;
      const pad = 18;
      const rawLeft = rx + pad + this.ttWidth > winW - 8 ? rx - pad - this.ttWidth : rx + pad;
      const rawTop = ry + pad + this.ttHeight > winH - 8 ? ry - pad - this.ttHeight : ry + pad;
      const left = Math.max(8, Math.min(winW - this.ttWidth - 8, rawLeft));
      const top = Math.max(8, Math.min(winH - this.ttHeight - 8, rawTop));
      tt.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      tt.classList.add('show');
    }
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

  showWorkbench(station, onView) {
    $('#wb-station').textContent = station.title;
    const views = $('#wb-views');
    views.innerHTML = Object.entries(station.views)
      .map(([key, v], i) => `<button class="wb-view" data-view="${key}"><kbd>${i + 1}</kbd>${escapeHtml(v.label)}</button>`)
      .join('');
    views.querySelectorAll('.wb-view').forEach((b) => b.addEventListener('click', () => onView(b.dataset.view)));
    this.updateWorkbenchTools(station.key);
    $('#workbench-bar').classList.add('show');
    $('#wb-vignette').classList.add('show');
    $('#controls-hint').classList.add('hidden');
  }

  updateWorkbenchTools(stationKey) {
    const box = $('#wb-tools');
    if (!box) return;
    const btns = [];
    if (stationKey === 'B' || stationKey === 'C') {
      btns.push('<button type="button" class="wb-tool" data-tool="tester">&#128268; Cable Tester</button>');
    }
    if (stationKey === 'C') {
      btns.push('<button type="button" class="wb-tool" data-tool="terminal">&gt;_ IT Terminal</button>');
    }
    if (stationKey === 'bench') {
      btns.push('<button type="button" class="wb-tool" data-tool="post">&#128266; Replay POST Beeps</button>');
    }
    box.innerHTML = btns.join('');
    box.querySelectorAll('[data-tool]').forEach((b) =>
      b.addEventListener('click', () => {
        const tool = b.dataset.tool;
        if (tool === 'tester') this.ctx.tickets.openCableTester();
        else if (tool === 'terminal') this.ctx.tickets.openTerminal();
        else if (tool === 'post') this.ctx.audio.postFail();
      })
    );
  }

  setWorkbenchView(key) {
    document.querySelectorAll('.wb-view').forEach((b) => b.classList.toggle('active', b.dataset.view === key));
  }

  hideWorkbench() {
    $('#workbench-bar').classList.remove('show');
    $('#wb-vignette').classList.remove('show');
    $('#controls-hint').classList.remove('hidden');
  }

  /* ---------------- interactive tools: Cable Tester & Terminal ---------------- */

  showCableTester(cfg) {
    this.testerConfig = cfg;
    clearInterval(this.testerTimer);
    $('#tester-label').textContent = cfg.label;
    const mkRow = (id) => {
      $(id).innerHTML = Array.from({ length: 8 }, (_, i) => `<div class="t-pin" data-p="${i}"><i></i><span>${i + 1}</span><em class="t-tag"></em></div>`).join('');
    };
    mkRow('#tester-tx');
    mkRow('#tester-rx');
    const res = $('#tester-result');
    res.className = 'tester-result';
    res.textContent = 'Scanning wire pairs 1–8…';
    this.openModal('#tester-modal');

    const txPins = [...document.querySelectorAll('#tester-tx .t-pin')];
    const rxPins = [...document.querySelectorAll('#tester-rx .t-pin')];
    let idx = 0;
    this.testerTimer = setInterval(() => {
      txPins.forEach((p) => p.classList.remove('active'));
      rxPins.forEach((p) => p.classList.remove('active'));
      if (idx >= 8) {
        clearInterval(this.testerTimer);
        const allOk = cfg.pins.every((v) => v === 1);
        res.className = `tester-result ${allOk ? 'ok' : 'fail'}`;
        res.textContent = cfg.summary;
        if (cfg.onDone) cfg.onDone();
        return;
      }
      const state = cfg.pins[idx]; // 1=ok, 0=open, -1=short
      txPins[idx].classList.add('active', 'ok');
      const txTag = txPins[idx].querySelector('.t-tag');
      if (txTag) txTag.textContent = 'TX';
      const rxCls = state === 1 ? 'ok' : state === 0 ? 'open' : 'short';
      rxPins[idx].classList.add('active', rxCls);
      const rxTag = rxPins[idx].querySelector('.t-tag');
      if (rxTag) rxTag.textContent = state === 1 ? 'OK' : state === 0 ? 'OPEN' : 'SHORT';
      this.ctx.audio.testerBeep(state === 1);
      idx += 1;
    }, 185);
  }

  closeCableTester() {
    clearInterval(this.testerTimer);
    this.closeModal('#tester-modal');
  }

  showTerminal(ticket, { onCommand }) {
    this.termTicket = ticket;
    this.termHandler = onCommand;
    const log = $('#term-log');
    if (!ticket.flags.termInited) {
      ticket.flags.termInited = true;
      log.innerHTML = `<div class="term-line info">Alorika OS [Version 24.04] — IT Diagnostic Shell</div><div class="term-line info">Type 'help' or click a command chip below to diagnose and repair DNS/DHCP.</div>`;
    }
    this.syncTerminalSteps();
    this.openModal('#terminal-modal');
    setTimeout(() => $('#term-input').focus(), 80);
  }

  syncTerminalSteps() {
    if (!this.termTicket) return;
    const f = this.termTicket.flags;
    const map = { ip: !!f.cmdIp, flush: !!f.cmdFlush, renew: !!f.cmdRenew, ping: !!f.cmdPing };
    document.querySelectorAll('#term-steps [data-tstep]').forEach((el) => {
      el.classList.toggle('done', !!map[el.dataset.tstep]);
    });
  }

  submitTerminal(cmd) {
    if (!this.termHandler) return;
    const log = $('#term-log');
    const cmdLine = document.createElement('div');
    cmdLine.className = 'term-line cmd';
    cmdLine.textContent = `C:\\Alorika\\IT> ${cmd}`;
    log.appendChild(cmdLine);
    const out = this.termHandler(cmd);
    if (out && out.lines) {
      for (const line of out.lines) {
        const el = document.createElement('div');
        el.className = `term-line ${out.tone || ''}`;
        el.textContent = line;
        log.appendChild(el);
      }
    }
    log.scrollTop = log.scrollHeight;
    this.syncTerminalSteps();
  }

  closeTerminal() {
    this.closeModal('#terminal-modal');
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

  hideCountdown() {
    clearInterval(this.countdownTimer);
    $('#countdown')?.classList.remove('show');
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
    if (document.pointerLockElement) document.exitPointerLock();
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

  showSummary({ def, time, mistakes, score, slaMet = null }, onContinue) {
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
    if (score.diagBonus > 0) rows.push([slaMet ? 'SLA & Diagnostic bonus' : 'Diagnostic tool bonus', slaMet ? 'Resolved within SLA' : 'Verified with tool', score.diagBonus]);
    if (score.hintPenalty > 0) rows.push(['Pro hints used', 'Requested Sir Uncle Dags hints', -score.hintPenalty]);
    if (score.proBonus > 0) rows.push(['Pro Tech bonus', '×1.25 unassisted multiplier', score.proBonus]);
    $('#sum-breakdown').innerHTML = rows
      .map(([label, note, pts]) => `<div class="row ${pts ? '' : 'zero'}"><span>${label}<small>${note}</small></span><b>${pts >= 0 ? `+${pts}` : pts}</b></div>`)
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
    const isShift = stats.mode === 'shift';
    $('#final-kicker').textContent = isShift ? `LIVE SHIFT · WAVE ${stats.shiftWave} CLEARED` : stats.mode === 'pro' ? 'PRO TECH SHIFT COMPLETE' : 'SHIFT COMPLETE';
    $('#final-name').textContent = stats.name;
    $('#final-sub').textContent = isShift
      ? `SLA streak: ${stats.shiftStreak} · Keep the queue moving for the next wave!`
      : `All ${stats.tickets.length} tickets resolved. Here’s your OJT performance report.`;
    this.countUp($('#final-score'), stats.totalScore);
    $('#final-time').textContent = formatTime(stats.totalTime);
    $('#final-mistakes').textContent = String(stats.totalMistakes);
    this.updateFinalRank(stats);

    const badge = $('#final-rank-badge');
    if (badge) {
      const avg = stats.tickets.length ? stats.totalScore / stats.tickets.length : 0;
      if (avg >= 1200 && stats.totalMistakes === 0) {
        badge.textContent = '★ ALORIKA LEGEND';
        badge.className = 'final-rank-badge legend';
      } else if (avg >= 1000) {
        badge.textContent = '⚡ SENIOR TECH MATERIAL';
        badge.className = 'final-rank-badge senior';
      } else if (avg >= 800) {
        badge.textContent = '✔ HELPDESK ACE';
        badge.className = 'final-rank-badge';
      } else {
        badge.textContent = '📘 ROOKIE TRAINEE';
        badge.className = 'final-rank-badge';
      }
    }

    const achBox = $('#final-ach');
    if (achBox) {
      const ach = this.ctx.achievements;
      const unlocked = ach?.unlocked;
      if (unlocked && unlocked.size > 0) {
        const labels = {
          first: '🎉 First Day Jitters',
          flawless: '💎 Flawless',
          speed: '⚡ Speedrunner',
          oops: '😅 Learning Experience',
          shift: '🏆 Full Shift',
          pro: '🧠 No Training Wheels',
          coffee: '☕ Caffeine Overflow',
          social: '🗣️ Office Socialite',
          manual: '📋 Read the Manual',
          explorer: '🧭 Explorer',
          tv: '📺 Couch Potato',
          cable: '🔌 Cable Guy',
          crossover: '🔀 Crossover Artist',
          spool: '🧵 Spool Master',
          split: '🕵️ Trust the Tester',
          teardown: '🪛 Screwdriver Certified',
          post: '🖥️ It POSTs!',
          paste: '🧴 Thermal Paste Artist',
          shield: '🛡️ The I/O Shield Club',
          detective: '🕵️ Fault Finder',
          ducks: '🦆 Rubber Duck Debugger',
          trivia: '🧠 Know-It-All'
        };
        const totalAch = ach?.all?.length || Object.keys(labels).length;
        const chips = [...unlocked]
          .map((id) => `<span class="final-ach-chip">${escapeHtml(ach?.label?.(id) || labels[id] || `🏅 ${id}`)}</span>`)
          .join('');
        achBox.innerHTML = `<div class="final-ach-head">Achievements Unlocked (${unlocked.size}/${totalAch}) · Press J anytime</div><div class="final-ach-list">${chips}</div>`;
        achBox.classList.remove('hidden');
      } else {
        achBox.classList.add('hidden');
      }
    }

    $('#final-tickets').innerHTML = stats.tickets
      .map((t) => `<div class="ft-row"><span>#${t.id} ${escapeHtml(t.title)}</span><span>${formatTime(t.time)}</span><b data-grade="${t.score.grade}">${t.score.grade}</b><b>${t.score.total}</b></div>`)
      .join('');
    $('#final-cert')?.classList.toggle('hidden', !this.ctx.training?.certificate);
    $('#final-next-wave').classList.toggle('hidden', !isShift);
    $('#final-shift').classList.toggle('hidden', isShift);
    this.openModal('#final-modal');
  }

  updateFinalRank(stats) {
    $('#final-rank').textContent = stats.rank ? `#${stats.rank}` : stats.source === 'pending' ? 'Saving…' : stats.source === 'mysql' ? '—' : 'Offline';
  }

  async showLeaderboard(tab = 'tickets') {
    this.openModal('#leaderboard-modal');
    const body = $('#lb-body');
    const head = $('#lb-head');
    const desc = $('#lb-desc');
    const src = $('#lb-source');
    const isLabs = tab === 'labs';
    $('#lb-tab-tickets')?.classList.toggle('active', !isLabs);
    $('#lb-tab-labs')?.classList.toggle('active', isLabs);
    $('#lb-tab-tickets')?.setAttribute('aria-selected', String(!isLabs));
    $('#lb-tab-labs')?.setAttribute('aria-selected', String(isLabs));
    const me = (this.ctx.state.playerName || '').toLowerCase();

    if (isLabs) {
      if (desc) desc.textContent = 'Fastest verified times & best Trivia scores across the Training Center.';
      if (head) head.innerHTML = '<tr><th>#</th><th>OJT</th><th>Lab</th><th>Result</th><th>Grade</th></tr>';
      src.className = 'lb-source local';
      src.textContent = '● Local · Training Center';
      const rows = getLabLeaderboard(15);
      body.innerHTML = rows.length
        ? rows
            .map((e, i) => {
              const medal = ['🥇', '🥈', '🥉'][i] || i + 1;
              const result = e.metric ? escapeHtml(e.metric) : formatTime(e.seconds);
              return `<tr class="${(e.name || '').toLowerCase() === me ? 'me' : ''}"><td>${medal}</td><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.label)}</td><td>${result}</td><td><span class="lb-grade" data-grade="${escapeHtml(e.grade)}">${escapeHtml(e.grade)}</span></td></tr>`;
            })
            .join('')
        : '<tr><td colspan="5" class="lb-empty">No lab runs yet — try the RJ45 Crimping Station, PC Parts Lab, or Alorika TV Trivia!</td></tr>';
      return;
    }

    if (desc) desc.textContent = 'Best score on each ticket, summed. Ties broken by total time.';
    if (head) head.innerHTML = '<tr><th>#</th><th>OJT</th><th>Tickets</th><th>Time</th><th>Score</th></tr>';
    body.innerHTML = '<tr><td colspan="5" class="lb-loading"><span class="spinner"></span> Loading…</td></tr>';
    src.className = 'lb-source';
    src.textContent = 'Connecting…';
    const { source, entries } = await getLeaderboard(10);
    src.className = `lb-source ${source}`;
    src.textContent = source === 'mysql' ? '● Live · MySQL' : '● Offline · this browser';
    body.innerHTML = entries.length
      ? entries
          .map((e, i) => {
            const medal = ['🥇', '🥈', '🥉'][i] || i + 1;
            return `<tr class="${e.name.toLowerCase() === me ? 'me' : ''}"><td>${medal}</td><td>${escapeHtml(e.name)}</td><td>${e.tickets_completed}/5</td><td>${formatTime(e.total_time)}</td><td><b>${e.total_score}</b></td></tr>`;
          })
          .join('')
      : '<tr><td colspan="5" class="lb-empty">No scores yet — be the first OJT on the board!</td></tr>';
  }
}
