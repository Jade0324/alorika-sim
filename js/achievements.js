/**
 * achievements.js — light-hearted achievements, unlocked from bus events only.
 * Saved per browser in localStorage; shows a slide-in trophy popup.
 * Press J to see the list. No edits to other modules are needed (see COLLAB.md).
 */

const STORE_KEY = 'alorika_sim_achievements';

const LIST = [
  { id: 'first', icon: '🎉', title: 'First Day Jitters', desc: 'Resolve your first ticket.' },
  { id: 'flawless', icon: '💎', title: 'Flawless', desc: 'Resolve a ticket with zero mistakes.' },
  { id: 'speed', icon: '⚡', title: 'Speedrunner', desc: 'Resolve a ticket in under 60% of par time.' },
  { id: 'oops', icon: '😅', title: 'Learning Experience', desc: 'Make 3 mistakes on one ticket (and still fix it).' },
  { id: 'shift', icon: '🏆', title: 'Full Shift', desc: 'Resolve every ticket in the queue.' },
  { id: 'pro', icon: '🧠', title: 'No Training Wheels', desc: 'Resolve a ticket in Pro Mode.' },
  { id: 'coffee', icon: '☕', title: 'Caffeine Overflow', desc: 'Visit the coffee machine 5 times.' },
  { id: 'social', icon: '🗣️', title: 'Office Socialite', desc: 'Talk to 3 different coworkers.' },
  { id: 'manual', icon: '📋', title: 'Read the Manual', desc: 'Read the OJT Golden Rules whiteboard.' },
  { id: 'explorer', icon: '🧭', title: 'Explorer', desc: 'Visit all five areas of the office.' },
  // Training Center (TV, Crimping Station, PC Parts Lab)
  { id: 'tv', icon: '📺', title: 'Couch Potato', desc: 'Watch Alorika TV in theater mode.' },
  { id: 'cable', icon: '🔌', title: 'Cable Guy', desc: 'Crimp a cable that passes the tester.' },
  { id: 'crossover', icon: '🔀', title: 'Crossover Artist', desc: 'Make a working crossover cable (T568B ↔ T568A).' },
  { id: 'spool', icon: '🧵', title: 'Spool Master', desc: 'Make 5 cables that pass the test.' },
  { id: 'split', icon: '🕵️', title: 'Trust the Tester', desc: 'Get caught by a split pair. Now you know!' },
  { id: 'teardown', icon: '🪛', title: 'Screwdriver Certified', desc: 'Strip the training PC down to the last part.' },
  { id: 'post', icon: '🖥️', title: 'It POSTs!', desc: 'Rebuild the training PC and boot it.' },
  { id: 'paste', icon: '🧴', title: 'Thermal Paste Artist', desc: 'Use the ENTIRE tube of thermal paste. Why?!' },
  { id: 'shield', icon: '🛡️', title: 'The I/O Shield Club', desc: 'Forget the I/O shield. Everybody does, once.' },
  { id: 'detective', icon: '🕵️', title: 'Fault Finder', desc: 'Fix a PC that Sir Uncle Dags sabotaged (Fault Hunt).' },
  { id: 'ducks', icon: '🦆', title: 'Rubber Duck Debugger', desc: 'Find all 7 rubber ducks hidden around the office.' },
  { id: 'trivia', icon: '🎓', title: 'Know-It-All', desc: 'Get 8 or more right in Tech Trivia on Alorika TV.' },
  { id: 'popquiz', icon: '📞', title: 'Pop Quiz Hotshot', desc: 'Answer 3 of Sir Uncle Dags’ surprise pop quizzes in a row.' }
];

export class Achievements {
  constructor(ctx) {
    this.ctx = ctx;
    this.unlocked = this.load();
    this.counts = { coffee: 0 };
    this.talked = new Set();
    this.zones = new Set();
    this.queue = [];
    this.showing = false;
    this.buildUi();
    this.hook();
  }

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      return new Set(Array.isArray(saved) ? saved : []);
    } catch {
      return new Set();
    }
  }

  save() {
    localStorage.setItem(STORE_KEY, JSON.stringify([...this.unlocked]));
  }

  /** Every achievement definition ({ id, icon, title, desc }), for other lanes' UIs. */
  get all() {
    return LIST;
  }

  /** "🦆 Rubber Duck Debugger" for an id, or null if unknown (e.g. for the end-of-shift card). */
  label(id) {
    const a = LIST.find((x) => x.id === id);
    return a ? `${a.icon} ${a.title}` : null;
  }

  buildUi() {
    this.popup = document.createElement('div');
    this.popup.className = 'ach-popup';
    this.popup.innerHTML = '<div class="ach-icon"></div><div><div class="ach-kicker">ACHIEVEMENT UNLOCKED</div><div class="ach-title"></div><div class="ach-desc"></div></div>';
    document.body.appendChild(this.popup);

    this.panel = document.createElement('div');
    this.panel.className = 'ach-panel';
    document.body.appendChild(this.panel);
    this.panel.addEventListener('click', (e) => {
      const cert = this.ctx.training && this.ctx.training.certificate;
      if (!e.target.closest('[data-cert-open]') || !cert) return;
      this.togglePanel();
      cert.open();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyJ' || e.target instanceof HTMLInputElement || !this.ctx.state.started) return;
      if (this.ctx.state.modalOpen && !this.panel.classList.contains('show')) return;
      this.togglePanel();
    });
  }

  hook() {
    const { bus } = this.ctx;
    bus.on('ticket:resolved', ({ id }) => {
      const t = this.ctx.tickets.get(id);
      this.unlock('first');
      if (t) {
        if (t.mistakes === 0) this.unlock('flawless');
        if (t.mistakes >= 3) this.unlock('oops');
        if (t.result && t.result.score && t.result.score.express > 0) this.unlock('speed');
        if (this.ctx.tickets.isPro) this.unlock('pro');
      }
      const open = [...this.ctx.tickets.tickets.values()].filter((x) => x.status !== 'resolved');
      if (!open.length) this.unlock('shift');
    });
    bus.on('action', ({ action }) => {
      if (action === 'deco:coffee' && ++this.counts.coffee >= 5) this.unlock('coffee');
      if (action === 'deco:whiteboard') this.unlock('manual');
      if (action.startsWith('npc:')) {
        this.talked.add(action);
        if (this.talked.size >= 3) this.unlock('social');
      }
    });
    bus.on('zone:changed', (zone) => {
      this.zones.add(zone);
      if (this.zones.size >= 5) this.unlock('explorer');
    });
    // Training Center events (js/tv.js, js/crimper.js, js/pcBuilder.js)
    bus.on('training:tv', () => this.unlock('tv'));
    bus.on('training:cable', ({ pass, code, type, made } = {}) => {
      if (code === 'split') this.unlock('split');
      if (!pass) return;
      this.unlock('cable');
      if (type === 'crossover') this.unlock('crossover');
      if (made >= 5) this.unlock('spool');
    });
    bus.on('training:pc', ({ phase, paste } = {}) => {
      if (phase === 'teardown') this.unlock('teardown');
      if (phase === 'build') this.unlock('post');
      if (phase === 'paste' && paste === 'tube') this.unlock('paste');
      if (phase === 'shield') this.unlock('shield');
      if (phase === 'fault') this.unlock('detective');
    });
    bus.on('training:duck', ({ found, total } = {}) => {
      if (found >= total) this.unlock('ducks');
    });
    bus.on('training:popquiz', ({ streak } = {}) => {
      if (streak >= 3) this.unlock('popquiz');
    });
    bus.on('training:trivia', ({ correct } = {}) => {
      if (correct >= 8) this.unlock('trivia');
    });
  }

  unlock(id) {
    if (this.unlocked.has(id)) return;
    const a = LIST.find((x) => x.id === id);
    if (!a) return;
    this.unlocked.add(id);
    this.save();
    this.ctx.bus.emit('achievement:unlocked', { id, icon: a.icon, title: a.title, count: this.unlocked.size, total: LIST.length });
    this.queue.push(a);
    if (!this.showing) this.showNext();
  }

  showNext() {
    const a = this.queue.shift();
    if (!a) {
      this.showing = false;
      return;
    }
    this.showing = true;
    this.popup.querySelector('.ach-icon').textContent = a.icon;
    this.popup.querySelector('.ach-title').textContent = a.title;
    this.popup.querySelector('.ach-desc').textContent = a.desc;
    this.popup.classList.add('show');
    if (this.ctx.audio && typeof this.ctx.audio.chime === 'function') this.ctx.audio.chime();
    setTimeout(() => {
      this.popup.classList.remove('show');
      setTimeout(() => this.showNext(), 450);
    }, 3600);
  }

  togglePanel() {
    const open = !this.panel.classList.contains('show');
    if (open) {
      this.panel.innerHTML = `<h3>🏆 Achievements <span>${this.unlocked.size}/${LIST.length}</span></h3>` +
        LIST.map((a) => {
          const got = this.unlocked.has(a.id);
          return `<div class="ach-row ${got ? 'got' : ''}"><span class="ach-row-icon">${got ? a.icon : '🔒'}</span><span><b>${a.title}</b><small>${a.desc}</small></span></div>`;
        }).join('') +
        (this.ctx.training && this.ctx.training.certificate ? '<button type="button" class="ach-cert" data-cert-open>📜 Get my OJT certificate (PNG)</button>' : '') +
        '<p class="ach-hint">Press <kbd>J</kbd> to close</p>';
    }
    this.panel.classList.toggle('show', open);
  }
}
