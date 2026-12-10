/**
 * trivia.js — "Alorika Tech Trivia", a quiz show hosted by Sir Uncle Dags on Alorika TV
 * (theater mode → 🎮 Tech Trivia tab). Claude's lane, see COLLAB.md §5.
 *
 * 10 random questions from a 40-question bank (cabling, hardware, networking, support, Alorika),
 * 20 s each, streaks double your points, one "Ask Sir Uncle Dags" 50:50 lifeline, and a short "why"
 * after every answer — so even a wrong answer teaches something. The live question is also drawn
 * on the in-world TV (tv.js reads `trivia.view()`).
 *
 * Your own questions: add them to assets/trivia/custom-questions.json (see VIDEO.md). They join
 * the bank (and Sir Uncle Dags' pop quizzes) on the next page load.
 */
import { escapeHtml } from './stationKit.js';

const STORE = 'alorika_sim_trivia';
const PER_GAME = 10;
const TIME = 20;

// a[0] is always the correct answer; options are shuffled when asked.
const BANK = [
  // ---- cabling ----
  { c: 'Cabling', q: 'In T568B, which wire goes to pin 1?', a: ['Orange-white', 'Green-white', 'Blue', 'Brown-white'], why: 'T568B: orange-white, orange, green-white, blue, blue-white, green, brown-white, brown.' },
  { c: 'Cabling', q: 'In T568B, which pins carry the green pair?', a: ['Pins 3 and 6', 'Pins 1 and 2', 'Pins 4 and 5', 'Pins 7 and 8'], why: 'The green pair is split across pins 3 and 6. That is why getting it wrong causes a split pair.' },
  { c: 'Cabling', q: 'A crossover cable has…', a: ['T568A on one end, T568B on the other', 'T568B on both ends', 'Only four wires', 'A yellow jacket, always'], why: 'Different standards on each end swap the transmit and receive pairs.' },
  { c: 'Cabling', q: 'The tester shows 1→1 … 8→8, but pins 3 and 6 are not one twisted pair. That is a…', a: ['Split pair', 'Crossover', 'Rollover cable', 'Perfect cable'], why: 'Continuity is fine, but the twist is broken: expect slow speeds and errors. Basic testers miss it.' },
  { c: 'Cabling', q: 'Maximum length of a normal Cat6 Ethernet run?', a: ['100 metres', '10 metres', '500 metres', '1 kilometre'], why: '100 m (90 m permanent link + patch cords) is the Ethernet copper limit.' },
  { c: 'Cabling', q: '“RJ45” is the everyday name for which connector?', a: ['The 8P8C modular plug', 'A 4-pin phone plug', 'A fibre LC connector', 'USB-C'], why: '8 positions, 8 contacts: 8P8C. Everyone calls it RJ45.' },
  { c: 'Cabling', q: 'How much outer jacket do you strip before sorting the wires?', a: ['About 2.5 cm (1 inch)', 'About 1 mm', 'About 10 cm', 'All of it'], why: 'Enough to sort the wires; you trim them to about 13 mm afterwards.' },
  { c: 'Cabling', q: 'After trimming, the jacket should end…', a: ['Inside the plug, under the strain relief', 'Far outside the plug', 'At the gold pins', 'In the bin'], why: 'The crimp wedge grips the jacket so the cable cannot be pulled out.' },
  // ---- hardware ----
  { c: 'Hardware', q: 'What does POST stand for?', a: ['Power-On Self-Test', 'Primary Operating System Tool', 'Processor Output Status Test', 'Power Over Serial Transfer'], why: 'The firmware checks CPU, RAM and graphics before handing over to the OS.' },
  { c: 'Hardware', q: 'Many BIOSes beep 3 short beeps (like ticket #104). That usually means…', a: ['A memory (RAM) problem', 'A happy PC', 'No keyboard', 'The monitor is unplugged'], why: 'Beep codes vary by vendor, but memory errors are the classic 3-beep pattern.' },
  { c: 'Hardware', q: 'Two RAM sticks on a 4-slot board usually go in…', a: ['A2 and B2', 'A1 and A2', 'B1 and B2', 'Any two, it does not matter'], why: 'One stick per channel = dual channel. Check the manual, it is usually A2 + B2.' },
  { c: 'Hardware', q: 'How much thermal paste?', a: ['A pea-sized dot', 'The whole tube', 'None, it is optional', 'A smiley face'], why: 'The cooler’s pressure spreads it. More paste is just more mess.' },
  { c: 'Hardware', q: 'The I/O shield goes in…', a: ['Before the motherboard', 'After the graphics card', 'Never', 'On the front panel'], why: 'It clips into the case from the inside; the board then lines up with it.' },
  { c: 'Hardware', q: 'Which cable powers the CPU (top-left of the board)?', a: ['EPS 8-pin', 'SATA power', '24-pin ATX', 'PCIe 8-pin'], why: 'Forget the EPS cable and the PC will not POST at all.' },
  { c: 'Hardware', q: 'Fans spin, no picture, VGA debug LED red, GPU installed. Check first…', a: ['The GPU’s PCIe power cable', 'The CMOS battery', 'The keyboard', 'The hard drive'], why: 'Graphics cards need their own power connector. No power, no picture.' },
  { c: 'Hardware', q: 'With a graphics card installed, the monitor cable goes into…', a: ['The graphics card', 'The motherboard HDMI', 'Any USB port', 'The PSU'], why: 'The motherboard port only works if the CPU has built-in graphics (and it is enabled).' },
  { c: 'Hardware', q: 'What does the CMOS battery do?', a: ['Keeps BIOS settings and the clock alive', 'Powers the CPU', 'Charges the UPS', 'Cools the RAM'], why: 'A dead CMOS battery = the PC forgets the date after every power cut.' },
  { c: 'Hardware', q: 'Which storage is fastest?', a: ['NVMe M.2 SSD', 'SATA SSD', '7200 RPM hard disk', 'DVD drive'], why: 'NVMe talks PCIe directly: several times faster than SATA.' },
  { c: 'Hardware', q: 'A PSU converts…', a: ['Wall AC into DC (12 V, 5 V, 3.3 V)', 'DC into AC', 'Wi-Fi into Ethernet', 'Heat into electricity'], why: 'Every part inside the PC runs on low-voltage DC.' },
  { c: 'Hardware', q: 'Before touching parts inside a PC, you…', a: ['Unplug it and wear an ESD strap', 'Lick your fingers', 'Keep it running', 'Shake the case'], why: 'Power off for safety, ESD strap so static cannot kill the parts.' },
  { c: 'Hardware', q: 'Why should you never open a PSU?', a: ['Its capacitors can hold a dangerous charge', 'It voids the RGB', 'It makes it louder', 'It is glued shut with coffee'], why: 'Even unplugged, PSU capacitors can shock you. Replace, do not repair.' },
  // ---- networking ----
  { c: 'Networking', q: 'Which OSI layer is the cable itself?', a: ['Layer 1, Physical', 'Layer 3, Network', 'Layer 7, Application', 'Layer 4, Transport'], why: 'Cables, plugs, link LEDs: always check Layer 1 first.' },
  { c: 'Networking', q: 'An IP address starting with 169.254 means…', a: ['DHCP failed, Windows picked an APIPA address', 'It is a public IP', 'It is the router', 'Full internet access'], why: 'APIPA = no DHCP answer. Check the cable, then ipconfig /renew.' },
  { c: 'Networking', q: 'Which command clears the DNS cache on Windows?', a: ['ipconfig /flushdns', 'ipconfig /all', 'ping /reset', 'dns --clean'], why: 'Stale DNS entries are a classic “the site will not load” cause (ticket #105).' },
  { c: 'Networking', q: 'Which command asks DHCP for a new IP address?', a: ['ipconfig /renew', 'netstat', 'tracert', 'ipconfig /displaydns'], why: 'Often paired with ipconfig /release first.' },
  { c: 'Networking', q: 'What does DNS do?', a: ['Turns names into IP addresses', 'Encrypts the Wi-Fi', 'Assigns MAC addresses', 'Charges your phone'], why: 'portal.alorika.local → 10.x.x.x. When DNS breaks, “the internet is down”.' },
  { c: 'Networking', q: '“ping” checks whether…', a: ['Another host answers on the network', 'Your typing is fast', 'The printer has toner', 'The CPU is hot'], why: 'It sends ICMP echo requests and times the replies.' },
  { c: 'Networking', q: 'A switch port LED is off or red. That usually means…', a: ['No link: a Layer 1 problem', 'A perfect connection', 'Too much internet', 'A DNS error'], why: 'Re-seat or replace the cable, then check the other end.' },
  { c: 'Networking', q: 'The right way to power-cycle a switch:', a: ['OFF, wait a few seconds, ON', 'Flick it ten times fast', 'Pull the uplink cable', 'Unplug the monitor'], why: 'The pause lets the capacitors drain for a true cold start (ticket #103).' },
  { c: 'Networking', q: 'Which device connects the PCs inside one office network?', a: ['A switch', 'A monitor', 'A toner cartridge', 'A stapler'], why: 'The switch forwards Ethernet frames between ports by MAC address.' },
  { c: 'Networking', q: 'A MAC address is…', a: ['The network card’s hardware ID', 'A macOS password', 'The Wi-Fi name', 'An IP range'], why: '48 bits, written like 00:1A:2B:3C:4D:5E.' },
  // ---- support ----
  { c: 'Support', q: 'A user’s monitor shows “No Signal”. First step?', a: ['Check the cable and that it is in the right port', 'Replace the whole PC', 'Reinstall the OS', 'Call the CEO'], why: 'Start simple: power, cable, input source, then hardware.' },
  { c: 'Support', q: 'Defective hardware goes to…', a: ['The RMA / e-waste bin, with a ticket note', 'Your bag', 'Behind the coffee machine', 'Under the desk'], why: 'RMA = return it for repair or replacement, and document it.' },
  { c: 'Support', q: 'When the fix is done, you…', a: ['Test it, document it and close the ticket', 'Walk away quietly', 'Open a new ticket', 'Hide from the user'], why: 'An undocumented fix did not happen (as far as the SLA knows).' },
  { c: 'Support', q: 'Nobody from IT will ever ask for your…', a: ['Password', 'Name', 'Ticket number', 'Desk location'], why: 'Anyone asking for your password is phishing. Even if they say they are Sir Uncle Dags.' },
  { c: 'Support', q: 'What does Win + L do?', a: ['Locks your PC', 'Launches Linux', 'Logs a ticket', 'Lowers the volume'], why: 'Lock it every time you leave your desk. Yes, even for coffee.' },
  // ---- Alorika ----
  { c: 'Alorika', q: 'What does Sir Uncle Dags hate most after a PC build?', a: ['Leftover screws', 'Coffee', 'RGB lights', 'The PA system'], why: 'A leftover screw means something is not screwed in.' },
  { c: 'Alorika', q: 'Who microwaved fish on Floor 3?', a: ['Nobody knows. IT is still investigating', 'Sir Uncle Dags', 'The CEO', 'The rubber ducks'], why: 'The PA announcements continue.' },
  { c: 'Alorika', q: 'The IT Hub coffee machine gives you…', a: ['A sprint boost', 'Free RAM', 'A promotion', 'Wi-Fi'], why: 'Kapeng barako: walk faster, fix faster.' },
  { c: 'Alorika', q: 'The first rule of IT support?', a: ['Have you tried turning it off and on again?', 'Never answer the phone', 'Blame the printer', 'Unplug everything'], why: 'Funny because it fixes a surprising number of problems.' }
];

const HOST = {
  right: ['Correct! You were listening. 👏', 'Yes! Write that on the whiteboard.', 'Correct. Sir Uncle Dags nods slowly.', 'Ding ding ding! ✅', 'Textbook answer.'],
  wrong: ['Ay, not quite.', 'Close… but no coffee.', 'Hmm. Let us review that one.', 'The rubber duck would have known. 🦆'],
  timeout: ['Time! The SLA just breached. ⏰', 'Too slow: the user already rebooted it.'],
  streak: ['🔥 Streak! Double points!', '🔥 You are on fire, OJT!']
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const CUSTOM_URL = 'assets/trivia/custom-questions.json';
let customLoad = null;

/** One question from custom-questions.json, cleaned up (or null if it is not usable). */
function cleanQuestion(raw) {
  const text = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
  if (!raw || !Array.isArray(raw.a) || raw.a.length !== 4) return null;
  const q = text(raw.q, 200);
  const a = raw.a.map((x) => text(x, 90));
  if (!q || a.some((x) => !x) || new Set(a).size !== 4) return null;
  return { c: text(raw.c, 24) || 'Custom', q, a, why: text(raw.why, 240), custom: true };
}

/** Adds your own questions to the bank once per page load. Resolves to how many were added. */
export function loadCustomQuestions() {
  if (!customLoad) {
    customLoad = fetch(CUSTOM_URL, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        let added = 0;
        for (const raw of (data && Array.isArray(data.questions) ? data.questions : []).slice(0, 300)) {
          const q = cleanQuestion(raw);
          if (q && !BANK.some((b) => b.q === q.q)) {
            BANK.push(q);
            added++;
          }
        }
        return added;
      })
      .catch(() => 0);
  }
  return customLoad;
}

function shuffle(a) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export class TechTrivia {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = 'lobby';
    this.best = this.loadBest();
    this.el = null;
    this.lastTick = 0;
    this.customCount = 0;
    loadCustomQuestions().then((n) => {
      this.customCount = n;
      if (this.state === 'lobby') this.render();
    });
  }

  loadBest() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || '{}');
      return { score: v.score || 0, correct: v.correct || 0, games: v.games || 0 };
    } catch {
      return { score: 0, correct: 0, games: 0 };
    }
  }

  mount(el) {
    this.el = el;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tq]');
      if (!b || b.disabled) return;
      const act = b.dataset.tq;
      if (act === 'start' || act === 'again') this.start();
      else if (act === 'next') this.next();
      else if (act === 'lifeline') this.lifeline();
      else if (act === 'popquiz') {
        const pq = this.ctx.training && this.ctx.training.popquiz;
        if (pq) pq.setEnabled(!pq.enabled);
        this.render();
      }
      else if (/^\d$/.test(act)) this.answer(Number(act));
    });
    this.render();
  }

  sfx(name, ...args) {
    const a = this.ctx.audio;
    if (a && a.ctx && typeof a[name] === 'function') a[name](...args);
  }

  start() {
    // a balanced mix: shuffle each category, then deal round-robin
    const cats = {};
    for (const q of BANK) (cats[q.c] = cats[q.c] || []).push(q);
    const decks = Object.values(cats).map(shuffle);
    const mix = [];
    while (mix.length < PER_GAME && decks.some((d) => d.length)) for (const d of shuffle(decks)) if (d.length && mix.length < PER_GAME) mix.push(d.pop());
    this.questions = shuffle(mix);
    this.i = 0;
    this.score = 0;
    this.correct = 0;
    this.streak = 0;
    this.lifelineLeft = true;
    this.sfx('chime');
    this.ask();
  }

  ask() {
    const q = this.questions[this.i];
    const order = shuffle([0, 1, 2, 3]);
    this.cur = { ...q, options: order.map((k) => q.a[k]), correct: order.indexOf(0), hidden: new Set() };
    this.timeLeft = TIME;
    this.chosen = null;
    this.state = 'question';
    this.host = this.i === 0 ? 'Sir Uncle Dags: “First question. No pressure.” 😏' : '';
    this.render();
  }

  answer(idx) {
    if (this.state !== 'question' || this.cur.hidden.has(idx)) return;
    const right = idx === this.cur.correct;
    this.chosen = idx;
    if (right) {
      this.streak++;
      const mult = this.streak >= 3 ? 2 : this.streak === 2 ? 1.5 : 1;
      const pts = Math.round((100 + 50 * Math.max(0, this.timeLeft) / TIME) * mult);
      this.score += pts;
      this.correct++;
      this.gained = pts;
      this.host = this.streak >= 3 ? pick(HOST.streak) : pick(HOST.right);
      this.sfx('chime');
      if (Math.random() < 0.4) this.ctx.bus.emit('voice:play', { speaker: 'marco', group: 'good', cooldown: 12 });
    } else {
      this.streak = 0;
      this.gained = 0;
      this.host = idx < 0 ? pick(HOST.timeout) : pick(HOST.wrong);
      this.sfx('buzz');
    }
    this.state = 'reveal';
    this.render();
  }

  lifeline() {
    if (this.state !== 'question' || !this.lifelineLeft) return;
    this.lifelineLeft = false;
    const wrong = shuffle([0, 1, 2, 3].filter((k) => k !== this.cur.correct)).slice(0, 2);
    wrong.forEach((k) => this.cur.hidden.add(k));
    this.host = `Sir Uncle Dags (on the phone): “Definitely not ${wrong.map((k) => 'ABCD'[k]).sort().join(' or ')}.” 📞`;
    this.sfx('tap');
    this.render();
  }

  next() {
    if (this.state === 'reveal') {
      if (this.i + 1 >= this.questions.length) this.finish();
      else {
        this.i++;
        this.ask();
      }
    } else if (this.state === 'lobby' || this.state === 'end') this.start();
  }

  finish() {
    this.state = 'end';
    this.newBest = this.score > this.best.score;
    this.best = { score: Math.max(this.best.score, this.score), correct: Math.max(this.best.correct, this.correct), games: this.best.games + 1 };
    localStorage.setItem(STORE, JSON.stringify(this.best));
    this.sfx(this.correct >= 8 ? 'chime' : 'tap');
    this.ctx.bus.emit('training:trivia', { correct: this.correct, score: this.score, total: this.questions.length });
    this.render();
  }

  grade() {
    const c = this.correct;
    return c >= 10 ? 'S' : c >= 8 ? 'A' : c >= 6 ? 'B' : c >= 4 ? 'C' : 'D';
  }

  /** Keyboard: 1–4 / A–D answer, L lifeline, Space / Enter next. Returns true when used. */
  key(e) {
    if (this.state === 'question') {
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };
      if (e.code in map) {
        this.answer(map[e.code]);
        return true;
      }
      if (e.code === 'KeyL') {
        this.lifeline();
        return true;
      }
    }
    if ((e.code === 'Space' || e.code === 'Enter') && this.state !== 'question') {
      this.next();
      return true;
    }
    return false;
  }

  /** Runs only while the Trivia tab is on screen (the clock pauses otherwise). */
  update(dt) {
    if (this.state !== 'question') return;
    this.timeLeft -= dt;
    const bar = this.el && this.el.querySelector('.tq-timer i');
    if (bar) {
      bar.style.width = `${Math.max(0, (this.timeLeft / TIME) * 100)}%`;
      bar.classList.toggle('low', this.timeLeft < 5);
    }
    const sec = Math.ceil(this.timeLeft);
    if (sec <= 5 && sec > 0 && sec !== this.lastTick) {
      this.lastTick = sec;
      const a = this.ctx.audio;
      if (a && a.ctx && typeof a.tone === 'function') a.tone({ type: 'square', freq: 1320, dur: 0.05, gain: 0.04, filter: { freq: 3000 } });
    }
    if (this.timeLeft <= 0) this.answer(-1);
  }

  /** Snapshot for the in-world TV. */
  view() {
    return { state: this.state, i: this.i, n: this.questions ? this.questions.length : PER_GAME, cur: this.cur, chosen: this.chosen, score: this.score, streak: this.streak, timeLeft: this.timeLeft, time: TIME, correct: this.correct, best: this.best };
  }

  /** Lobby switch for Sir Uncle Dags' surprise pop quizzes (popquiz.js). */
  popQuizRow() {
    const pq = this.ctx.training && this.ctx.training.popquiz;
    if (!pq) return '';
    const s = pq.stats;
    const record = s.asked ? ` · ${s.right}/${s.asked} right, best streak ${s.best}` : '';
    return `<div class="tq-pq"><span>📞 Surprise pop quizzes while you work${record}</span>
      <button type="button" class="tq-switch ${pq.enabled ? 'on' : ''}" data-tq="popquiz" aria-pressed="${pq.enabled}">${pq.enabled ? 'ON' : 'OFF'}</button></div>`;
  }

  render() {
    const el = this.el;
    if (!el) return;
    const s = this.state;
    if (s === 'lobby') {
      el.innerHTML = `<div class="tq tq-lobby">
        <div class="tq-logo">🎮 Alorika <b>Tech Trivia</b></div>
        <p class="tq-sub">Hosted by Sir Uncle Dags · 10 questions · ${TIME} s each${this.customCount ? ` · includes <b>${this.customCount}</b> of your own` : ''}</p>
        <ul class="tq-rules"><li>⚡ Answer faster for bonus points</li><li>🔥 3 in a row = <b>double points</b></li><li>📞 One <b>Ask Sir Uncle Dags</b> 50:50 lifeline</li><li>💡 Every answer explains <i>why</i></li></ul>
        <div class="tq-best">${this.best.games ? `Best score <b>${this.best.score}</b> · best ${this.best.correct}/10 · ${this.best.games} game${this.best.games === 1 ? '' : 's'} played` : 'No games yet. Set the first high score!'}</div>
        <button type="button" class="lp-btn accent tq-big" data-tq="start">▶ Start the quiz <kbd>Enter</kbd></button>
        ${this.popQuizRow()}</div>`;
      return;
    }
    if (s === 'end') {
      const g = this.grade();
      el.innerHTML = `<div class="tq tq-end">
        <div class="lp-grade" data-g="${g === 'D' ? 'F' : g}">${g}</div>
        <h2>${this.correct}/${this.questions.length} correct · ${this.score} points</h2>
        <p class="tq-sub">${this.newBest ? '🏆 New personal best!' : `Best: ${this.best.score} points`}</p>
        <p class="tq-host">${escapeHtml(this.correct >= 8 ? 'Sir Uncle Dags: “Okay, okay. You can teach the next batch.” 🎓' : this.correct >= 5 ? 'Sir Uncle Dags: “Not bad! Review the ones you missed and try again.”' : 'Sir Uncle Dags: “Hmm. More coffee, more labs, then rematch.” ☕')}</p>
        <button type="button" class="lp-btn accent tq-big" data-tq="again">🔁 Play again <kbd>Enter</kbd></button></div>`;
      return;
    }
    const cur = this.cur;
    const answers = cur.options.map((txt, k) => {
      let cls = '';
      if (s === 'reveal') cls = k === cur.correct ? 'ok' : k === this.chosen ? 'bad' : 'dim';
      if (cur.hidden.has(k)) cls += ' gone';
      return `<button type="button" class="tq-a ${cls}" data-tq="${k}" ${s === 'reveal' || cur.hidden.has(k) ? 'disabled' : ''}><kbd>${'ABCD'[k]}</kbd><span>${escapeHtml(txt)}</span></button>`;
    }).join('');
    const reveal = s === 'reveal'
      ? `<div class="tq-why ${this.chosen === cur.correct ? 'ok' : 'bad'}">${this.chosen === cur.correct ? `✔ +${this.gained} points` : this.chosen < 0 ? '⏰ Time is up' : '✘ Not this time'} · ${escapeHtml(cur.why)}</div>
         <button type="button" class="lp-btn accent" data-tq="next">${this.i + 1 >= this.questions.length ? '🏁 See results' : 'Next question ▶'} <kbd>Enter</kbd></button>`
      : `<button type="button" class="lp-btn ghost small" data-tq="lifeline" ${this.lifelineLeft ? '' : 'disabled'}>📞 Ask Sir Uncle Dags (50:50) <kbd>L</kbd></button>`;
    el.innerHTML = `<div class="tq">
      <div class="tq-top"><span class="tq-chip">${escapeHtml(cur.c)}</span><span>Question <b>${this.i + 1}</b>/${this.questions.length}</span><span class="tq-score">⭐ <b>${this.score}</b>${this.streak >= 2 ? ` <i>🔥×${this.streak >= 3 ? 2 : 1.5}</i>` : ''}</span></div>
      <div class="tq-timer"><i style="width:${Math.max(0, (this.timeLeft / TIME) * 100)}%"></i></div>
      <h2 class="tq-q">${escapeHtml(cur.q)}</h2>
      <div class="tq-answers">${answers}</div>
      <div class="tq-foot">${reveal}<span class="tq-host">${escapeHtml(this.host || '')}</span></div></div>`;
  }
}

export const TRIVIA_QUESTION_COUNT = BANK.length; // built-in questions (custom ones are added later)
// shared with popquiz.js (Sir Uncle Dags' surprise one-question calls)
export { BANK as TRIVIA_BANK, HOST as TRIVIA_HOST, shuffle };
