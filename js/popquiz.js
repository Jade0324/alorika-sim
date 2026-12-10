/**
 * popquiz.js — Sir Uncle Dags' surprise pop quizzes (Claude's lane, see COLLAB.md §6).
 *
 * Every few minutes of free roaming, Sir Uncle Dags "calls": his face pops up in the corner bubble and
 * ONE quick question from the Tech Trivia bank appears beside it. Press 1-4 (or click/tap) within
 * 15 s. Right answers build a streak; a wrong answer shows the one-line "why", so it still teaches.
 * Not answering is fine: he hangs up, and it does not count against you (he called *you*).
 *
 * It never interrupts anything: no calls during a workbench, a modal, the phone, the TV theater,
 * a lab video call, or while Uncle Dags is already talking, and the countdown only runs while you are
 * free. If something opens mid-question, he hangs up and the question does not count. 🔕 on the
 * card turns pop quizzes off; the Tech Trivia lobby on Alorika TV turns them back on.
 *
 * Emits `training:popquiz` { right, missed, streak, best, total } after every call that got to the end.
 */
import { TRIVIA_BANK, TRIVIA_HOST, shuffle } from './trivia.js';
import { escapeHtml } from './stationKit.js';

const STORE = 'alorika_sim_popquiz';
const TIME = 15;
const FIRST_CALL = [75, 115]; // seconds of free roaming before the first call
const BETWEEN = [150, 270]; // seconds between calls
const OPENERS = ['Pop quiz, OJT! 📞', 'Quick one while you walk…', 'Sir Uncle Dags here. Quiz time! 😏', 'Hoy! Answer this, quick.', 'Coffee-break question ☕', 'No Googling. 👀'];
const KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };

const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class PopQuiz {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.stats = this.load();
    this.state = 'idle'; // idle | asking | result
    this.cooldown = rand(FIRST_CALL);
    this.cur = null;
    this.recent = [];
    this.buildUi();
    window.addEventListener('keydown', (e) => this.key(e));
  }

  load() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || '{}');
      return { asked: v.asked || 0, right: v.right || 0, streak: v.streak || 0, best: v.best || 0, off: !!v.off };
    } catch {
      return { asked: 0, right: 0, streak: 0, best: 0, off: false };
    }
  }

  save() {
    localStorage.setItem(STORE, JSON.stringify(this.stats));
  }

  get enabled() {
    return !this.stats.off;
  }

  setEnabled(on) {
    this.stats.off = !on;
    this.save();
    if (!on && this.state !== 'idle') this.close();
    if (on) this.cooldown = Math.min(this.cooldown, rand(FIRST_CALL));
  }

  buildUi() {
    this.card = document.createElement('div');
    this.card.className = 'pq-card';
    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-label', 'Pop quiz from Sir Uncle Dags');
    document.body.appendChild(this.card);
    this.card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pq]');
      if (!b || b.disabled) return;
      b.blur();
      const act = b.dataset.pq;
      if (act === 'off') {
        this.setEnabled(false);
        this.toast('🔕 No more pop quizzes. Turn them back on in Alorika TV → 🎮 Tech Trivia.', 'info', 4600);
      } else if (/^\d$/.test(act)) this.answer(Number(act));
    });
  }

  toast(text, kind = 'info', ms = 3000) {
    const hud = this.ctx.hud;
    if (hud && hud.toast) hud.toast(text, kind, ms);
  }

  /** Something that needs the player's full attention is open. */
  busy() {
    const { ctx, center } = this;
    if (!ctx.state.started || ctx.state.modalOpen || document.hidden) return true;
    if (ctx.workbench && (ctx.workbench.active || ctx.workbench.returning)) return true;
    if (ctx.phone && ctx.phone.isOpen) return true;
    if (center.guide && center.guide.visible) return true; // he is already teaching you something
    return !!(center.call && center.call.active);
  }

  /** Free to take a call: not busy, and Uncle Dags is not already on the line. */
  canCall() {
    return !this.busy() && !(this.center.remoteCall && this.center.remoteCall.active);
  }

  /** Starts a pop quiz now (also handy from the console: ctx.training.popquiz.call(true)). */
  call(force = false) {
    if (this.state !== 'idle' || (!force && (!this.enabled || !this.canCall()))) return false;
    let pool = TRIVIA_BANK.filter((q) => !this.recent.includes(q.q));
    if (!pool.length) {
      this.recent = [];
      pool = TRIVIA_BANK;
    }
    const q = pick(pool);
    this.recent.push(q.q);
    if (this.recent.length > 16) this.recent.shift();
    const order = shuffle([0, 1, 2, 3]);
    this.cur = { ...q, options: order.map((k) => q.a[k]), correct: order.indexOf(0) };
    this.chosen = null;
    this.timeLeft = TIME;
    this.lastTick = TIME;
    this.state = 'asking';
    this.ring();
    const { center } = this;
    center.bubbleHold = true;
    clearTimeout(center.bubbleTimer);
    center.remoteCall.start(null, { instant: true });
    center.remoteCall.say(pick(OPENERS), { hold: TIME });
    center.bubble.classList.add('show');
    this.render();
    this.card.classList.add('show');
    // voiced once assets/voice/pq_ring.mp3 exists (voice.js ignores ids that are not in the manifest)
    this.ctx.bus.emit('voice:play', { id: 'pq_ring', priority: 2 });
    return true;
  }

  ring() {
    const sfx = this.center.sfx;
    if (!sfx) return;
    // a desk-phone trill: two short bursts of alternating tones
    for (const burst of [0, 0.42]) for (let i = 0; i < 6; i++) sfx.tone({ type: 'sine', freq: i % 2 ? 1320 : 1040, start: burst + i * 0.045, dur: 0.045, gain: 0.045 });
  }

  answer(idx) {
    if (this.state !== 'asking') return;
    const right = idx === this.cur.correct;
    this.chosen = idx;
    this.finish(right, right ? pick(TRIVIA_HOST.right) : pick(TRIVIA_HOST.wrong));
    if (right) {
      this.center.sfx.success();
      if (Math.random() < 0.5) this.ctx.bus.emit('voice:play', { speaker: 'marco', group: 'good' });
    } else this.center.sfx.error();
  }

  timeout() {
    this.chosen = -1;
    this.finish(null, pick(TRIVIA_HOST.timeout));
    this.center.sfx.error();
    this.ctx.bus.emit('voice:play', { id: 'pq_late', priority: 2 });
  }

  /** right: true / false, or null when time ran out (not counted: the streak survives). */
  finish(right, line) {
    const s = this.stats;
    const missed = right === null;
    if (!missed) {
      s.asked++;
      if (right) {
        s.right++;
        s.streak++;
        s.best = Math.max(s.best, s.streak);
      } else s.streak = 0;
      this.save();
    }
    this.state = 'result';
    this.resultLeft = right ? 4.5 : 7.5; // a little longer to read the "why"
    this.center.remoteCall.say(line, { hold: this.resultLeft });
    this.render();
    this.ctx.bus.emit('training:popquiz', { right: !!right, missed, streak: s.streak, best: s.best, total: s.right });
  }

  /** Hang up (quietly when interrupted: the question does not count). */
  close() {
    const { center } = this;
    this.state = 'idle';
    this.cur = null;
    this.card.classList.remove('show');
    center.bubbleHold = false;
    center.bubble.classList.remove('show');
    center.remoteCall.end();
    this.cooldown = rand(BETWEEN);
  }

  key(e) {
    if (this.state !== 'asking' || e.repeat || !(e.code in KEYS)) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.busy()) return;
    e.preventDefault();
    this.answer(KEYS[e.code]);
  }

  update(dt) {
    if (this.state === 'idle') {
      // the countdown only runs while you are free to take a call
      if (this.enabled && this.canCall()) {
        this.cooldown -= dt;
        if (this.cooldown <= 0) this.call();
      }
      return;
    }
    if (this.busy()) {
      this.close(); // a modal / workbench / phone opened: Uncle Dags hangs up, no harm done
      return;
    }
    if (this.state === 'asking') {
      this.timeLeft -= dt;
      if (this.bar) this.bar.style.transform = `scaleX(${Math.max(0, this.timeLeft / TIME).toFixed(3)})`;
      const whole = Math.ceil(this.timeLeft);
      if (whole < this.lastTick) {
        this.lastTick = whole;
        if (whole <= 5 && whole > 0) this.center.sfx.beepTone(whole <= 2 ? 1320 : 990, 0.05, 0.035);
        if (whole <= 5 && this.bar) this.bar.parentElement.classList.add('hurry');
      }
      if (this.timeLeft <= 0) this.timeout();
    } else if (this.state === 'result') {
      this.resultLeft -= dt;
      if (this.resultLeft <= 0) this.close();
    }
  }

  render() {
    const c = this.cur;
    if (!c) return;
    const done = this.state === 'result';
    const opts = c.options
      .map((o, i) => {
        let cls = '';
        if (done) cls = i === c.correct ? 'right' : i === this.chosen ? 'wrong' : 'dim';
        return `<button type="button" class="pq-opt ${cls}" data-pq="${i}" ${done ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${escapeHtml(o)}</span></button>`;
      })
      .join('');
    const right = done && this.chosen === c.correct;
    const s = this.stats;
    const foot = done
      ? `<div class="pq-why ${right ? 'ok' : 'no'}">${right ? '✔' : this.chosen === -1 ? '⏰' : '✘'} ${escapeHtml(c.why)}</div>`
      : `<div class="pq-bar"><i></i></div><div class="pq-foot">Press <kbd>1</kbd>–<kbd>4</kbd> or tap · keep walking and he hangs up</div>`;
    this.card.innerHTML = `
      <div class="pq-head">
        <span class="pq-cat">${escapeHtml(c.c)}</span>
        <span class="pq-title">📞 Sir Uncle Dags' pop quiz</span>
        <span class="pq-streak">${s.streak >= 2 ? `🔥 ${s.streak} in a row` : s.right ? `✔ ${s.right}` : ''}</span>
        <button type="button" class="pq-off" data-pq="off" title="No more pop quizzes" aria-label="Turn pop quizzes off">🔕</button>
      </div>
      <div class="pq-q">${escapeHtml(c.q)}</div>
      <div class="pq-opts">${opts}</div>
      ${foot}`;
    this.bar = this.card.querySelector('.pq-bar i');
  }
}
