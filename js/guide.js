/**
 * guide.js — Sir Uncle Dags' OJT tutorials (Claude's lane, loaded by training.js).
 *
 * Every part of the game has a short, hands-on tutorial that Sir Uncle Dags presents in an animated
 * "coach card" (a cartoon of him that blinks, frowns, grins and talks). Tutorials start by
 * themselves the first time you meet a mechanic (first steps, phone, workbench, each ticket, tools,
 * labs, TV, pop quizzes, ducks, ...). Steps can wait for you to actually try something ("Walk a few
 * steps"), point at a HUD element (spotlight) or at a place in the office (a pin with the distance).
 *
 *   G                 → tutorial library (replay anything, auto-tips / read-aloud switches)
 *   Enter / Next ▸    → next step       ✕ / Skip → end the tutorial
 *
 * Voice: steps with a generated ElevenLabs clip play it (bus 'voice:play'); everything else can be
 * read aloud with the browser's speech synthesis (best English voice available; switch in the library).
 * Progress is kept in localStorage 'alorika_sim_guide'. Public API: ctx.training.guide.play(id),
 * .trigger(id), .openLibrary(), .visible, .speaking.
 */
import * as THREE from 'three';
import { richText, escapeHtml, injectCss } from './stationKit.js';

const STORE_KEY = 'alorika_sim_guide';
const NAME = 'Sir Uncle Dags';

/** World places a step can point at (pin + distance). */
const PLACES = {
  dags: [-9.95, 1.95, -7.6],
  tv: [-0.25, 2.0, -4.3],
  crimp: [9.9, 1.35, -6.8],
  pclab: [3.0, 1.35, -2.75],
  fame: [-9.4, 2.2, -2.1],
  coffee: [-11.3, 1.4, -3.6]
};

/** Extra advice per ticket (the rest comes from the ticket definition itself). */
const TICKET_TIPS = {
  101: 'The broken monitor goes in the yellow **RMA bin** and the tested spare waits on the **IT Spares** shelf, both in the **Equipment Room**.',
  102: 'Prove the fault with the **Cable Tester** before you swap anything: **+50 bonus**. Cables you crimp yourself in my lab work here too!',
  103: 'Switches are shy. **OFF, count two seconds, ON.** Then the yellow uplink goes back into **Port 4↑**.',
  104: 'Wrist strap **first**, case **second**. Static kills RAM faster than gossip kills a career.',
  105: 'Link LED is green, so the cable is fine. This one is solved in the **IT Terminal**. Type, don’t yank!'
};

const TUTORIALS = [
  /* ---------------- Basics (the first-day tour chains these) ---------------- */
  {
    id: 'welcome', group: 'Basics', icon: '👋', title: 'Welcome to Alorika', blurb: 'Meet your mentor and Floor 3.', when: ['free'], next: 'move',
    steps: [
      { say: 'Welcome to **Alorika**, {name}! I’m **Sir Uncle Dags**, your OJT mentor. Coffee is free. Mistakes are not. 😄', mood: 'happy', clip: 'm_welcome' },
      { say: 'This is **Floor 3**: the **IT Support Hub** (you are here), **Cubicles A & B** where our agents take calls, and the **Equipment Room** with the servers and my training labs.', mood: 'talk' },
      { say: 'Today you fix **real-looking IT problems** and learn the rules every tech lives by. I’ll show you around. One minute lang, promise!', mood: 'wink' }
    ]
  },
  {
    id: 'move', group: 'Basics', icon: '🚶', title: 'Walking around', blurb: 'WASD, jogging and turning.', when: ['free'], next: 'look',
    steps: [
      { say: 'First, legs! Walk with **W A S D** or the arrow keys. Hold **Shift** to jog, like when the free coffee runs out.', task: 'Walk a few steps', done: (g) => g.walked() > 2.2, spot: '#controls-hint', mood: 'talk' },
      { say: '**Q** and **E** turn you left and right without the mouse. Very handy on a laptop touchpad.', mood: 'wink' }
    ]
  },
  {
    id: 'look', group: 'Basics', icon: '👀', title: 'Looking around', blurb: 'Drag to look, F for FPS look.', when: ['free'], next: 'interact',
    steps: [
      { say: 'Now **click and drag** with the mouse to look around the office.', task: 'Look around', done: (g) => g.turned() > 0.8, mood: 'talk' },
      { say: 'Prefer shooter-game controls? Press **F** for **FPS look**: the mouse moves the camera directly, and **Esc** gives your cursor back.', spot: '#btn-fps', mood: 'wink' }
    ]
  },
  {
    id: 'interact', group: 'Basics', icon: '🖱️', title: 'Using things', blurb: 'Glowing rings, hover, click.', when: ['free'], next: 'phone',
    steps: [
      { say: 'Anything with a **glowing cyan ring**, or that lights up when you point at it, can be used. **Hover** to see what it is, **click** to use it.', mood: 'talk' },
      { say: 'Try it! Click something: the **coffee machine**, a poster, **my desk**… even me. I don’t bite. Usually.', task: 'Click anything in the office', on: 'action', at: 'dags', atLabel: NAME, mood: 'happy' }
    ]
  },
  {
    id: 'phone', group: 'Basics', icon: '📱', title: 'Your work phone', blurb: 'Chat, Tickets, Map, Inventory.', when: ['free', 'phone'], next: 'objective',
    steps: [
      { say: 'Your **work phone** is your best friend here. Press **TAB** (or **P**, or the phone button) to open it.', task: 'Open your phone', done: (g) => g.ctx.phone.isOpen, spot: '#phone-toggle', mood: 'talk' },
      { say: '**Chat** is me: hints, symptoms and golden rules. **Tickets** lists today’s jobs, **Map** fast-travels you, and **Inventory** shows what you carry.', spot: '#phone', mood: 'happy' },
      { say: 'Close it again with **TAB** or **Esc**. Phone in hand during a repair? Hindi pwede! 📵', task: 'Close the phone', done: (g) => !g.ctx.phone.isOpen, mood: 'wink' }
    ]
  },
  {
    id: 'objective', group: 'Basics', icon: '🎯', title: 'Objective card & compass', blurb: 'Where to go and what to do next.', when: ['free'],
    steps: [
      { say: 'Top-left is your **Objective Card**: the ticket, the very next step, your timer and your mistakes. When in doubt, read the card.', spot: '#objective-card', mood: 'talk' },
      { say: 'Its buttons **take you there in one click** or **ask me** for help, and the **compass** at the top points to your goal.', spot: '#hud-actions', mood: 'happy' },
      { say: 'That’s the basics! Stuck anytime? Press **G** and I’ll show you any tutorial again. Now go save Jessa’s monitor! 💪', clip: 'ud_guide', spot: '.ud-hud-btn', mood: 'proud' }
    ]
  },

  /* ---------------- The job ---------------- */
  {
    id: 'workbench', group: 'The job', icon: '🔧', title: 'Workbench close-ups', blurb: 'Views, tools and stepping back.', when: ['workbench'],
    steps: [
      { say: 'This is a **workbench close-up**. No walking here: you work on what’s in front of you.', spot: '#workbench-bar', mood: 'talk' },
      { say: 'Press **V** to cycle camera views, or **1** / **2** to jump to one. Cables hide on the **back panel**!', task: 'Switch the view', on: 'workbench:view', spot: '#wb-views', mood: 'happy' },
      { say: 'Tools sit on this bar when a step needs them. **Esc** (or **Exit**) steps you back into the office.', spot: '#wb-tools', mood: 'wink' }
    ]
  },
  {
    id: 'benchcam', group: 'The job', icon: '🎥', title: 'Free camera', blurb: 'Rotate, pan and zoom any workbench.', when: ['workbench', 'lab'],
    steps: [
      { say: 'Can’t see a cable or a plug? **Drag** to rotate the camera around the bench. **Right-drag** pans, **scroll** zooms.', task: 'Rotate the camera', on: 'benchcam:moved', mood: 'talk' },
      { say: '**W A S D** or the arrow keys orbit too, **Q** / **E** move closer or back. **C** (or **⟲ Reset**) snaps back to the preset view.', spot: '.bc-chip', mood: 'wink' }
    ]
  },
  {
    id: 'inventory', group: 'The job', icon: '🎒', title: 'Carrying parts', blurb: 'Inventory and the RMA bin.', when: ['free', 'workbench'],
    steps: [
      { say: 'You’re carrying something now! It shows at the bottom-left and in the phone’s **Inventory** app. Bring it where the card says.', spot: '#status-pills', mood: 'talk' },
      { say: 'Broken parts go in the yellow **RMA bin**, never back on the shelf. The next OJT will thank you.', mood: 'wink' }
    ]
  },
  {
    id: 'mistake', group: 'The job', icon: '❌', title: 'Mistakes & hints', blurb: 'What a mistake costs, how to ask.', when: ['free', 'workbench'],
    steps: [
      { say: 'Oops! A **mistake** costs **125 points** and shows on your card. In real life it costs a port. Or a finger. 😅', spot: '#hud-mistakes-wrap', mood: 'surprised' },
      { say: 'Read the step first. Still unsure? **Chat → Give me a hint 💡**. Asking is free in Guided mode, and smart techs ask.', mood: 'talk' }
    ]
  },
  {
    id: 'tester', group: 'The job', icon: '📟', title: 'Cable Tester', blurb: 'Reading the 8 pins.', when: ['tester'],
    steps: [
      { say: 'The **Cable Tester** sends a signal down all **8 wires**. Lights 1 to 8 in order = good cable.', spot: '#tester-tx', mood: 'talk' },
      { say: 'A dark pin is an **open** wire, two pins at once is a **short**. Prove the fault before you replace it: that’s what real techs do (and it pays a bonus).', spot: '#tester-result', mood: 'wink' }
    ]
  },
  {
    id: 'terminal', group: 'The job', icon: '⌨️', title: 'IT Terminal', blurb: 'ipconfig, flushdns, renew, ping.', when: ['terminal'],
    steps: [
      { say: 'The **IT Terminal**: type a command and press **Enter**, or tap a chip below if you forget the spelling. `help` lists everything.', spot: '#term-chips', mood: 'talk' },
      { say: 'The classic order: `ipconfig` to look, `ipconfig /flushdns` and `ipconfig /renew` to fix, then `ping` to prove it. Never `shutdown`. Never! 😤', mood: 'stern' }
    ]
  },
  {
    id: 'chat', group: 'The job', icon: '💬', title: 'Chatting with me', blurb: 'Hints, symptoms, golden rules.', when: ['phone'],
    steps: [
      { say: 'This is our chat! Tap a **quick reply**: a **hint** for the next step, a **symptom summary**, or the **golden rule** for your ticket.', spot: '#chat-replies', mood: 'happy' }
    ]
  },
  {
    id: 'map', group: 'The job', icon: '🗺️', title: 'Map & fast travel', blurb: 'Jump to any room.', when: ['phone'],
    steps: [
      { say: 'The **Map** shows all of Floor 3. Tap a room to **fast-travel** there. Walking is good exercise, but SLA timers don’t care. 🏃', spot: '#travel-buttons', mood: 'talk' }
    ]
  },
  {
    id: 'resolved', group: 'The job', icon: '✅', title: 'Closing tickets & score', blurb: 'How points work.', when: ['free'],
    steps: [
      { say: 'Ticket closed! 🎉 Your score is **base points + speed bonus + diagnostic bonus − mistakes**.', mood: 'proud' },
      { say: 'Clean steps in a row build a **streak bonus**. Grab the next job from the **Tickets** app, or just follow your card.', mood: 'talk' }
    ]
  },
  {
    id: 'combo', group: 'The job', icon: '🔥', title: 'Streaks', blurb: 'Clean steps in a row.', when: ['free', 'workbench'],
    steps: [
      { say: '**Streak!** Every clean step in a row adds to your combo, and one mistake resets it. Slow is smooth, smooth is fast.', spot: '#combo-pill', mood: 'proud' }
    ]
  },
  {
    id: 'coffee', group: 'The job', icon: '☕', title: 'Kapeng Barako', blurb: 'The 30-second sprint boost.', when: ['free'],
    steps: [
      { say: '**Kapeng Barako!** You move faster for **30 seconds**. Too many cups and your hands start shaking, so sip cold water to calm down.', spot: '#coffee-pill', mood: 'wink' }
    ]
  },

  /* ---------------- Modes ---------------- */
  {
    id: 'pro', group: 'Modes', icon: '🧠', title: 'Pro Tech Mode', blurb: 'No hints, ×1.25 score.', when: ['free'],
    steps: [
      { say: '**Pro Tech Mode**: no cyan hints, no waypoints, **×1.25 score**. If you really need me: **Chat → Request hint** (costs 50 points). I like your confidence!', mood: 'wink' }
    ]
  },
  {
    id: 'shift', group: 'Modes', icon: '🚨', title: 'Live Shift', blurb: 'SLA timers and waves.', when: ['free', 'workbench'],
    steps: [
      { say: '**Live Shift!** Each wave drops **three urgent tickets** with an **SLA timer**. Beat it for **+100**.', spot: '#hud-sla-wrap', mood: 'surprised' },
      { say: 'Expect **chaos events** too: printer jams, brownouts, an overheating CRAC. Handle them fast for bonus points!', mood: 'talk' }
    ]
  },
  {
    id: 'chaos', group: 'Modes', icon: '⚡', title: 'Chaos events', blurb: 'Printer jams, brownouts, hot CRAC.', when: ['free', 'workbench'],
    steps: [
      { say: '**Chaos event!** Read the red message: a jammed printer or an overheating CRAC needs a click **before its timer ends**. A brownout? Keep calm and keep fixing.', mood: 'surprised' }
    ]
  },

  /* ---------------- Training Center ---------------- */
  {
    id: 'equipment', group: 'Training Center', icon: '🗄️', title: 'The Equipment Room', blurb: 'Racks, spares and two labs.', when: ['free'],
    steps: [
      { say: 'Welcome to the **Equipment Room**: server racks, the core switch, spare parts… and my two **training labs**.', mood: 'happy' },
      { say: 'The **RJ45 Crimping Station**: make your own network cables, tester and all.', at: 'crimp', atLabel: 'Crimping Station', mood: 'talk' },
      { say: 'The **PC Parts Lab**: take a real PC apart and build it back. Click a bench anytime to start.', at: 'pclab', atLabel: 'PC Parts Lab', mood: 'wink' }
    ]
  },
  {
    id: 'tv', group: 'Training Center', icon: '📺', title: 'Alorika TV', blurb: 'Tutorial videos and the ticker.', when: ['free'],
    steps: [
      { say: 'That’s **Alorika TV**! Click it to watch your trainers’ **video tutorials**, or switch to **Tech Trivia**.', at: 'tv', atLabel: 'Alorika TV', mood: 'happy' },
      { say: 'The news **ticker** at the bottom has company news… and secret **duck riddles**. 🦆 Just saying.', at: 'tv', atLabel: 'Alorika TV', mood: 'wink' }
    ]
  },
  {
    id: 'trivia', group: 'Training Center', icon: '🎮', title: 'Tech Trivia', blurb: '10 questions, streaks, lifeline.', when: ['theater'],
    steps: [
      { say: '**Tech Trivia**: 10 questions, 20 seconds each. Answer with **1–4** (or **A–D**). Three right in a row **doubles** your points!', mood: 'happy' },
      { say: 'Stuck? **L** calls me for a **50:50**. Once per game only. I’m busy. 😏', mood: 'wink' }
    ]
  },
  {
    id: 'crimper', group: 'Training Center', icon: '🔌', title: 'RJ45 Crimping Station', blurb: 'Make and test a Cat6 cable.', when: ['lab'],
    steps: [
      { say: 'The **Crimping Station**! The panel on the left coaches every step, and I’m on the **video call** right there.', mood: 'happy' },
      { say: '**Watch** me do one first, **Practice** with the colour chart, or go **Challenge** with no help. **Space** strips, trims and squeezes.', mood: 'talk' },
      { say: 'Colour order **T568B**: orange-white, orange, green-white, blue, blue-white, green, brown-white, brown. The poster behind the bench is allowed. 😉', mood: 'wink' }
    ]
  },
  {
    id: 'pclab', group: 'Training Center', icon: '🖥️', title: 'PC Parts Lab', blurb: 'Teardown, rebuild, Fault Hunt.', when: ['lab'],
    steps: [
      { say: 'The **PC Parts Lab**! Click any part to learn what it does, then take the PC apart and build it back.', mood: 'happy' },
      { say: '**R** rotates the CPU into its socket and **X** toggles the **exploded view**. Power off and unplug before you touch anything!', mood: 'stern' },
      { say: 'Feeling brave? **🕵️ Fault Hunt**: I secretly break something and you find it from the symptoms.', mood: 'wink' }
    ]
  },
  {
    id: 'pcrebuild', group: 'Training Center', icon: '🧩', title: 'Rebuilding the PC', blurb: 'Every part back in, in the right order.', when: ['lab'],
    steps: [
      { say: 'Rebuild time! The **coach card** on the panel always shows the **next step**, and the orange **arrow** on the bench points at what to click.', spot: '.pc-coach', mood: 'happy' },
      { say: 'Click a part on the **mat** to put it in. The CPU, RAM and GPU go into your hand first: then click the glowing **slot**.', mood: 'talk' },
      { say: 'Order matters: **PSU → I/O shield → board → CPU → paste → cooler**, then RAM, drives and cables. Lost? **🎯 Show me** swings the camera right there.', mood: 'stern' }
    ]
  },
  {
    id: 'faulthunt', group: 'Training Center', icon: '🕵️', title: 'Fault Hunt', blurb: 'Diagnose from symptoms.', when: ['lab'],
    steps: [
      { say: '**Fault Hunt!** Listen to the beeps, watch the LEDs, read the screen. Then fix only what’s broken. “Replace everything” is not a diagnosis! 🕵️', mood: 'wink' }
    ]
  },
  {
    id: 'frontpanel', group: 'Training Center', icon: '📍', title: 'Front-panel header', blurb: 'PW, RS, HD, PL pins.', when: ['lab'],
    steps: [
      { say: 'Front-panel pins: match **PW**, **RS**, **HD** and **PL** on the silkscreen. LED plugs have a **+** side, so flip them if needed.', mood: 'talk' }
    ]
  },

  /* ---------------- Extras ---------------- */
  {
    id: 'popquiz', group: 'Extras', icon: '📞', title: 'Pop quizzes', blurb: 'Surprise calls while you roam.', when: ['free'],
    steps: [
      { say: 'Surprise! I **call you** with pop quizzes while you walk around. Press **1–4** to answer. Three in a row wins a trophy. Busy? **🔕** mutes them.', mood: 'wink' }
    ]
  },
  {
    id: 'ducks', group: 'Extras', icon: '🦆', title: 'Rubber-duck hunt', blurb: 'Seven ducks, one golden prize.', when: ['free'],
    steps: [
      { say: 'You found a **rubber duck**! 🦆 Seven are hidden on Floor 3, and the TV ticker has riddles. Find them all for something golden on the **Wall of Fame**.', mood: 'happy' }
    ]
  },
  {
    id: 'fame', group: 'Extras', icon: '🏅', title: 'Wall of Fame', blurb: 'Plaques for achievements.', when: ['free'],
    steps: [
      { say: 'The **OJT Wall of Fame**! Every achievement you unlock gets a plaque here. Click it (or press **J**) for the full list.', at: 'fame', atLabel: 'Wall of Fame', mood: 'proud' }
    ]
  },
  {
    id: 'achievements', group: 'Extras', icon: '🏆', title: 'Achievements', blurb: 'J opens the list.', when: ['free', 'workbench', 'lab'],
    steps: [
      { say: 'Achievement unlocked! 🏆 Press **J** to see all of them. Your **OJT certificate** lives in there too.', spot: '#btn-ach', mood: 'proud' }
    ]
  },
  {
    id: 'certificate', group: 'Extras', icon: '🎓', title: 'Your OJT certificate', blurb: 'Download it as a PNG.', when: ['free'],
    steps: [
      { say: 'All tickets done! Press **J → Certificate** to download your OJT certificate. Not a real credential… but frame it anyway. 🎓', spot: '#btn-ach', mood: 'proud' }
    ]
  },
  {
    id: 'settings', group: 'Extras', icon: '⚙️', title: 'Settings & shortcuts', blurb: 'Volumes, quality, accessibility.', when: ['free'],
    steps: [
      { say: '**O** opens Settings: volumes (voices too), mouse sensitivity, graphics quality, colour-blind LEDs and **Reduce Motion**.', spot: '#btn-settings', mood: 'talk' },
      { say: '**N** turns voices on or off, **M** mutes everything, **H** shows the help sheet and **G** brings me back. 👋', mood: 'happy' }
    ]
  }
];

/** Tips that only make sense in a particular moment (a tool, a lab, an app) jump ahead of general extras. */
const CONTEXT_TIPS = new Set(['workbench', 'tester', 'terminal', 'chat', 'map', 'mistake', 'crimper', 'pclab', 'trivia', 'faulthunt', 'frontpanel']);

const GROUPS = ['Basics', 'The job', 'Tickets', 'Modes', 'Training Center', 'Extras'];

/* ---------------- Sir Uncle Dags, the cartoon ---------------- */

function avatarSvg(uid) {
  return `<svg class="ud-svg" viewBox="0 0 120 120" aria-hidden="true">
  <defs>
    <radialGradient id="udBg${uid}" cx="50%" cy="32%" r="72%"><stop offset="0" stop-color="#3d7bff"/><stop offset="1" stop-color="#0b1f52"/></radialGradient>
    <clipPath id="udClip${uid}"><circle cx="60" cy="60" r="57"/></clipPath>
  </defs>
  <circle cx="60" cy="60" r="57" fill="url(#udBg${uid})"/>
  <g clip-path="url(#udClip${uid})">
    <path d="M20 66 h80" stroke="rgba(255,255,255,0.07)" stroke-width="18"/>
    <g class="ud-body">
      <path d="M12 122 C14 97 34 88 60 88 C86 88 106 97 108 122 Z" fill="#1b2f5e"/>
      <path d="M44 88 L60 104 L76 88 L69 85 L60 95 L51 85 Z" fill="#2c4a8c"/>
      <path d="M47 90 L57 117 M73 90 L63 117" stroke="#ff7a00" stroke-width="3.2" stroke-linecap="round"/>
      <rect x="52" y="108" width="16" height="13" rx="2.5" fill="#fff"/>
      <rect x="54.5" y="110.5" width="11" height="3" rx="1" fill="#2f6bff"/>
      <rect x="54.5" y="115" width="7" height="2" rx="1" fill="#9fb0d0"/>
    </g>
    <path d="M51 74 h18 v15 a9 5 0 0 1 -18 0 z" fill="#b07650"/>
    <g class="ud-head">
      <ellipse cx="33.5" cy="57" rx="5.2" ry="7.5" fill="#c68e65"/><ellipse cx="86.5" cy="57" rx="5.2" ry="7.5" fill="#c68e65"/>
      <ellipse cx="33.5" cy="57" rx="2.2" ry="3.8" fill="#a8704c"/><ellipse cx="86.5" cy="57" rx="2.2" ry="3.8" fill="#a8704c"/>
      <ellipse cx="60" cy="55" rx="26.5" ry="29.5" fill="#c68e65"/>
      <path d="M34.5 51 C33 31 45 21.5 60 21.5 C75 21.5 87 31 85.5 51 C84 44 81 39.5 77 37.5 C71 34.5 65 35.5 60 35.5 C55 35.5 49 34.5 43 37.5 C39 39.5 36 44 34.5 51 Z" fill="#4b4a50"/>
      <path d="M43 29.5 q8 -4.5 16 -3.2 M62 26.5 q8 0.2 14 5.5 M38 41 q2 -6 7 -9" stroke="#a9a9b2" stroke-width="1.7" fill="none" stroke-linecap="round"/>
      <path d="M33.8 49 q-1 -5 2 -9 M86.2 49 q1 -5 -2 -9" stroke="#8e8e96" stroke-width="3" fill="none" stroke-linecap="round"/>
      <g class="ud-brows" stroke="#2a2522" stroke-width="3.4" fill="none" stroke-linecap="round">
        <path class="ud-brow ud-brow-l" d="M41.5 43.5 q7.5 -4.2 15 -1.2"/>
        <path class="ud-brow ud-brow-r" d="M63.5 42.3 q7.5 -3 15 1.2"/>
      </g>
      <g class="ud-eyes">
        <g class="ud-eye ud-eye-l"><ellipse cx="49" cy="54.5" rx="3.1" ry="3.6" fill="#1d1a18"/><circle cx="50.1" cy="53.3" r="1" fill="#fff"/></g>
        <g class="ud-eye ud-eye-r"><ellipse cx="71" cy="54.5" rx="3.1" ry="3.6" fill="#1d1a18"/><circle cx="72.1" cy="53.3" r="1" fill="#fff"/></g>
      </g>
      <g class="ud-eyes-happy" stroke="#1d1a18" stroke-width="2.4" fill="none" stroke-linecap="round">
        <path d="M45 56 q4 -4.5 8 0"/><path d="M67 56 q4 -4.5 8 0"/>
      </g>
      <path class="ud-wink" d="M67 55.5 q4 2.6 8 0" stroke="#1d1a18" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <g class="ud-glasses" stroke="#141414" stroke-width="2.6" fill="rgba(190,225,255,0.16)">
        <rect x="38.5" y="46" width="21" height="16.5" rx="5.5"/><rect x="60.5" y="46" width="21" height="16.5" rx="5.5"/>
        <path d="M59.5 52.5 h1 M38.5 51 l-5 -2 M81.5 51 l5 -2" fill="none"/>
        <path d="M42 49.5 l5 -1.5" stroke="rgba(255,255,255,0.55)" stroke-width="1.6"/><path d="M64 49.5 l5 -1.5" stroke="rgba(255,255,255,0.55)" stroke-width="1.6"/>
      </g>
      <path d="M60 57.5 q-4.6 8.5 -1.2 10.4 q3.2 1.2 5.4 -0.8" fill="none" stroke="#9c6546" stroke-width="1.9" stroke-linecap="round"/>
      <ellipse cx="43.5" cy="68" rx="5.2" ry="3" fill="#e0806f" opacity="0.32"/><ellipse cx="76.5" cy="68" rx="5.2" ry="3" fill="#e0806f" opacity="0.32"/>
      <g class="ud-mouth">
        <path class="ud-smile" d="M50.5 75.5 q9.5 7.5 19 0" fill="none" stroke="#5a2a1e" stroke-width="2.5" stroke-linecap="round"/>
        <path class="ud-grin" d="M49.5 74.5 q10.5 11 21 0 z" fill="#5a2a1e"/>
        <path class="ud-flat" d="M52 77 q8 1.5 16 0" fill="none" stroke="#5a2a1e" stroke-width="2.5" stroke-linecap="round"/>
        <g class="ud-open"><ellipse cx="60" cy="76.5" rx="6.6" ry="4.8" fill="#4a1d15"/><ellipse cx="60" cy="79" rx="3.8" ry="1.8" fill="#d9675d"/></g>
      </g>
      <path class="ud-stache" d="M44.5 71.5 C48.5 64.5 55.5 65.5 60 68.6 C64.5 65.5 71.5 64.5 75.5 71.5 C72 73.2 66.5 72.4 60 71.6 C53.5 72.4 48 73.2 44.5 71.5 Z" fill="#35302f"/>
      <path d="M50 69 q4 -2 8 0.4 M62 69.4 q4 -2.4 8 -0.4" stroke="#6b6362" stroke-width="1" fill="none"/>
    </g>
    <g class="ud-mug">
      <path class="ud-steam" d="M92 92 q-3 -4 0 -8 q3 -4 0 -8 M98 93 q-3 -4 0 -8" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" opacity="0.6"/>
      <rect x="87" y="95" width="15" height="17" rx="3.2" fill="#fff"/>
      <path d="M102 99 q6.5 0 6.5 5.2 q0 5.2 -6.5 5.2" stroke="#fff" stroke-width="2.6" fill="none"/>
      <rect x="87" y="99" width="15" height="4.2" fill="#ff7a00"/>
    </g>
  </g>
  <circle class="ud-ring" cx="60" cy="60" r="57" fill="none" stroke="#35e0ff" stroke-width="3"/>
</svg>`;
}

/* ---------------- read-aloud (browser speech synthesis) ---------------- */

const SAY_FIXES = [
  [/\*\*|`/g, ''],
  [/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ''],
  [/\bW A S D\b/g, 'W, A, S, D'],
  [/\bOJT\b/g, 'O J T'],
  [/\bTAB\b/g, 'Tab'],
  [/\bESD\b/g, 'E S D'],
  [/\bRJ45\b/g, 'R J 45'],
  [/\bSLA\b/g, 'S L A'],
  [/\bCRAC\b/g, 'crack'],
  [/\bI\/O\b/g, 'I O'],
  [/\bLEDs\b/g, 'L E Ds'],
  [/\bLED\b/g, 'L E D'],
  [/\bPW\b/g, 'P W'],
  [/\bRS\b/g, 'R S'],
  [/\bHD\b/g, 'H D'],
  [/\bPL\b/g, 'P L'],
  [/\bPNG\b/g, 'P N G'],
  [/ipconfig/g, 'I P config'],
  [/\/flushdns/g, 'flush D N S'],
  [/\/renew/g, 'renew'],
  [/×1\.25/g, 'times 1.25'],
  [/(\d)–(\d)/g, '$1 to $2'],
  [/\bA–D\b/g, 'A to D'],
  [/−/g, 'minus '],
  [/→/g, ', '],
  [/↑/g, ''],
  [/\s+/g, ' ']
];

function speakable(text) {
  let s = text;
  for (const [re, to] of SAY_FIXES) s = s.replace(re, to);
  return s.trim();
}

class DagsVoice {
  constructor() {
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this.voice = null;
    this.speaking = false;
    this.token = 0;
    if (!this.synth) return;
    this.pick();
    if (typeof this.synth.addEventListener === 'function') this.synth.addEventListener('voiceschanged', () => this.pick());
  }

  get available() {
    return !!this.synth;
  }

  /** Prefers natural Filipino-English / male neural voices, then good Google voices, then any English voice. */
  pick() {
    const all = this.synth.getVoices().filter((v) => /^en/i.test(v.lang));
    if (!all.length) return;
    const prefs = [
      /James.*(Natural|Online).*Philippines/i,
      /(Andrew|Guy|Brian|Christopher|Eric|Roger|Steffan|Davis|Tony|Jason|Ryan|Thomas|William).*(Natural|Online)/i,
      /Google UK English Male/i,
      /(Natural|Online)/i,
      /Google US English/i,
      /Microsoft (Mark|David|George|James|Ravi|Richard)/i
    ];
    for (const re of prefs) {
      const v = all.find((x) => re.test(`${x.name} ${x.lang}`));
      if (v) {
        this.voice = v;
        return;
      }
    }
    this.voice = all.find((v) => v.lang === 'en-US') || all[0];
  }

  get voiceName() {
    return this.voice ? this.voice.name.replace(/^(Microsoft|Google)\s+/, '').replace(/\s*-\s*English.*$/, '') : '';
  }

  speak(text, volume = 1, onEnd = null) {
    if (!this.synth) return false;
    this.cancel();
    const line = speakable(text);
    if (!line) return false;
    const u = new SpeechSynthesisUtterance(line);
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice ? this.voice.lang : 'en-US';
    u.rate = /Natural|Online/i.test(u.voice?.name || '') ? 1.04 : 1.0;
    u.pitch = 0.92;
    u.volume = Math.max(0, Math.min(1, volume));
    const token = ++this.token;
    const end = () => {
      if (token !== this.token) return;
      this.speaking = false;
      clearTimeout(this.safety);
      if (onEnd) onEnd();
    };
    u.onend = end;
    u.onerror = end;
    u.onboundary = () => {
      this.lastBoundary = performance.now();
    };
    this.speaking = true;
    // some network voices never fire onend: give up after a generous estimate
    clearTimeout(this.safety);
    this.safety = setTimeout(end, 2500 + line.length * 95);
    this.synth.speak(u);
    return true;
  }

  cancel() {
    this.token++;
    clearTimeout(this.safety);
    if (this.synth && (this.synth.speaking || this.synth.pending)) this.synth.cancel();
    this.speaking = false;
  }
}

/* ---------------- the guide ---------------- */

function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return { seen: s.seen && typeof s.seen === 'object' ? s.seen : {}, auto: s.auto !== false, speak: s.speak !== false };
  } catch {
    return { seen: {}, auto: true, speak: true };
  }
}

export class UncleDagsGuide {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.store = loadStore();
    this.queue = [];
    this.cur = null;
    this.shown = false;
    this.libOpen = false;
    this.tts = new DagsVoice();
    this.tmp = new THREE.Vector3();
    this.places = Object.fromEntries(Object.entries(PLACES).map(([k, v]) => [k, new THREE.Vector3(...v)]));
    this.startedAt = -1;
    this.nextCheck = 0;
    this.mouth = 0;
    this.blinkAt = 2;
    this.quipUntil = 0;
    this.welcomeClipPlayed = false;
    injectCss('css/guide.css');
    this.buildCard();
    this.buildMarkers();
    this.buildLibrary();
    this.addHudButton();
    this.hookEvents();
  }

  /* ---------- persistence ---------- */

  save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.store));
    } catch {
      // private mode: tutorials simply show again next time
    }
  }

  seen(id) {
    return !!this.store.seen[id];
  }

  markSeen(id) {
    if (this.store.seen[id]) return;
    this.store.seen[id] = 1;
    this.save();
  }

  /** voice.js asks this before greeting: the first-day tour plays the welcome itself. */
  willWelcome() {
    return this.store.auto && !this.seen('welcome');
  }

  /* ---------- tutorial lookup (tickets are generated from their definitions) ---------- */

  tut(id) {
    if (id.startsWith('ticket:')) return this.ticketTut(id.slice(7));
    return TUTORIALS.find((t) => t.id === id) || null;
  }

  ticketTut(tid) {
    const t = this.ctx.tickets && this.ctx.tickets.get(tid);
    if (!t) return null;
    const d = t.def;
    const who = d.employee || 'an agent';
    const first = who.split(/[ —]/)[0];
    const steps = [
      { say: `**Ticket #${d.id}: ${d.title}.** ${who}${d.role ? ` (${d.role})` : ''} needs you. ${d.symptom}`, mood: 'talk', atTicket: d.station, atLabel: `#${d.id} · ${first.replace(/^NOC$/, 'NOC rack')}` },
      { say: `It takes **${d.steps.length} steps** and your **Objective Card** always shows the next one. The glowing rings show where to click.`, mood: 'happy' },
      { say: `📘 **Golden rule:** ${d.rule}`, mood: 'stern' }
    ];
    if (TICKET_TIPS[d.id]) steps.push({ say: TICKET_TIPS[d.id], mood: 'wink' });
    return { id: `ticket:${d.id}`, group: 'Tickets', icon: '🎫', title: `#${d.id} ${d.title}`, blurb: who, when: ['free', 'workbench'], steps };
  }

  allTuts() {
    const list = TUTORIALS.slice();
    const tm = this.ctx.tickets;
    if (tm && tm.tickets) {
      for (const id of [...tm.tickets.keys()].sort()) {
        const tt = this.ticketTut(id);
        if (tt) list.push(tt);
      }
    }
    return list;
  }

  /* ---------- triggers ---------- */

  /** Queue a tutorial the first time its moment comes (respects the "auto tips" switch). */
  trigger(id) {
    if (!this.store.auto || this.seen(id)) return;
    if (this.cur && this.cur.id === id) return;
    if (this.queue.some((q) => q.id === id)) return;
    if (!this.tut(id)) return;
    this.queue.push({ id, step: 0 });
    // ticket briefings first (that's the job), then tips tied to what you're doing, then extras
    const rank = (q) => this.priority(q.id);
    this.queue.sort((a, b) => rank(b) - rank(a));
  }

  priority(id) {
    if (id.startsWith('ticket:')) return 2;
    return CONTEXT_TIPS.has(id) ? 1 : 0;
  }

  /** Play a tutorial now (library / other modules), even if it was seen before. */
  play(id) {
    const tut = this.tut(id);
    if (!tut) return false;
    this.queue = this.queue.filter((q) => q.id !== id);
    if (this.cur) {
      this.queue.unshift({ id: this.cur.id, step: this.cur.step, forced: this.cur.forced });
      this.stopStep();
    }
    this.begin(id, 0, true);
    return true;
  }

  hookEvents() {
    const { bus } = this.ctx;
    bus.on('action', (p) => {
      this.onEvent('action', p);
      if (p && p.action === 'deco:coffee') setTimeout(() => this.trigger('coffee'), 600);
      if (p && /^fame:/.test(p.action || '')) this.trigger('fame');
    });
    bus.on('workbench:view', (p) => this.onEvent('workbench:view', p));
    bus.on('benchcam:moved', (p) => this.onEvent('benchcam:moved', p));
    bus.on('ticket:resolved', () => setTimeout(() => this.trigger('resolved'), 400));
    bus.on('training:popquiz', () => setTimeout(() => this.trigger('popquiz'), 3500));
    bus.on('training:duck', () => setTimeout(() => this.trigger('ducks'), 1400));
    bus.on('achievement:unlocked', () => setTimeout(() => this.trigger('achievements'), 4200));
    bus.on('voice:start', (p) => this.onVoiceStart(p));
    bus.on('voice:end', (p) => this.onVoiceEnd(p));

    // the labs announce their special moments through their own methods: wrap them once they load
    if (this.center.ready) {
      this.center.ready.then(() => {
        const pc = this.center.pc;
        this.wrap(pc, 'startFaultHunt', () => this.trigger('faulthunt'));
        this.wrap(pc, 'openHeader', () => this.trigger('frontpanel'));
        const tv = this.center.tv;
        this.wrap(tv, 'setTheaterTab', (tab) => {
          if (tab === 'trivia') this.trigger('trivia');
        });
      });
    }

    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  wrap(obj, name, after) {
    if (!obj || typeof obj[name] !== 'function') return;
    const orig = obj[name].bind(obj);
    obj[name] = (...args) => {
      const r = orig(...args);
      try {
        after(...args);
      } catch (err) {
        console.error('[guide] trigger failed', err);
      }
      return r;
    };
  }

  /** Polled a few times per second: first-time moments that have no event of their own. */
  checkTriggers() {
    const { ctx } = this;
    const { tickets: tm, phone, hud, player, workbench } = ctx;
    const tc = this.center;
    const since = performance.now() / 1000 - this.startedAt;
    const paPlaying = ctx.voice && ctx.voice.current && ctx.voice.current.clip && ctx.voice.current.clip.speaker === 'pa';
    if (since > 1.6 && !paPlaying) this.trigger('welcome');
    if (since > 1.6 && tm) {
      if (tm.mode === 'pro') this.trigger('pro');
      if (tm.mode === 'shift') this.trigger('shift');
    }
    if (workbench && workbench.active) {
      this.trigger('workbench');
      this.trigger('benchcam');
    }
    if (hud.isOpen('#tester-modal')) this.trigger('tester');
    if (hud.isOpen('#terminal-modal')) this.trigger('terminal');
    if (phone && phone.isOpen && phone.app === 'chat') this.trigger('chat');
    if (phone && phone.isOpen && phone.app === 'map') this.trigger('map');
    if (tm) {
      if (Array.isArray(tm.inventory) && tm.inventory.length) this.trigger('inventory');
      if (tm.combo >= 2) this.trigger('combo');
      const ch = tm.chaos;
      if (ch && (ch.active || ch.brownoutLeft > 0)) this.trigger('chaos');
      if (tm.tickets && tm.tickets.size) {
        const list = [...tm.tickets.values()];
        if (list.some((t) => t.mistakes > 0)) this.trigger('mistake');
        if (tm.mode !== 'shift' && list.every((t) => t.status === 'resolved')) this.trigger('certificate');
        // a short briefing the first time each ticket is being worked on (Pro Mode means no hints)
        const t = tm.tracked;
        if (t && t.status !== 'resolved' && tm.mode !== 'pro' && this.seen('objective')) this.trigger(`ticket:${t.def.id}`);
      }
    }
    if (player.zone === 'equipment') this.trigger('equipment');
    if (player.zone === 'hub') {
      const p = player.pos;
      if (Math.hypot(p.x - PLACES.tv[0], p.z - PLACES.tv[2]) < 4.2) this.trigger('tv');
      if (Math.hypot(p.x - PLACES.fame[0], p.z - PLACES.fame[2]) < 3.4) this.trigger('fame');
    }
    if (tc.crimper && tc.crimper.active) this.trigger('crimper');
    if (tc.pc && tc.pc.active) this.trigger('pclab');
  }

  /* ---------- contexts: where a tutorial may show ---------- */

  context() {
    const { ctx } = this;
    if (!ctx.state.started) return new Set();
    const s = new Set();
    const lab = document.body.classList.contains('lab-mode');
    const theater = !!document.querySelector('#tv-theater.show');
    const cert = !!document.querySelector('#cert-modal.show');
    const quiz = this.center.popquiz && this.center.popquiz.state !== 'idle';
    const achOpen = ctx.achievements && ctx.achievements.panel && ctx.achievements.panel.classList.contains('show');
    if (cert || this.libOpen || achOpen) return s;
    if (ctx.hud.isOpen('#tester-modal')) s.add('tester');
    if (ctx.hud.isOpen('#terminal-modal')) s.add('terminal');
    if (theater) s.add('theater');
    if (lab) s.add('lab');
    if (ctx.state.modalOpen || theater || lab || quiz) return s;
    if (ctx.phone && ctx.phone.isOpen) {
      s.add('phone');
      return s;
    }
    if (ctx.workbench && ctx.workbench.active) s.add('workbench');
    else s.add('free');
    return s;
  }

  allowed(entry, here) {
    const tut = this.tut(entry.id);
    if (!tut) return false;
    if (tut.when.some((w) => here.has(w))) return true;
    // replays from the library may also run in the open office
    return !!entry.forced && here.has('free');
  }

  /* ---------- running a tutorial ---------- */

  begin(id, step = 0, forced = false) {
    const tut = this.tut(id);
    if (!tut) return;
    this.cur = { id, tut, step: -1, forced };
    this.markSeen(id);
    this.go(Math.min(step, tut.steps.length - 1));
  }

  go(i) {
    const c = this.cur;
    const st = c.tut.steps[i];
    this.stopStep();
    c.step = i;
    c.st = st;
    c.text = st.say.replace(/\{name\}/g, this.ctx.state.playerName || 'OJT');
    c.chars = Array.from(c.text.replace(/\*\*|`/g, ''));
    c.typed = 0;
    c.age = 0;
    c.taskDone = false;
    c.doneAge = 0;
    c.spoken = false;
    c.speechDone = false;
    c.waitClip = null;
    const p = this.ctx.player;
    c.base = { x: p.pos.x, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, turned: 0, lastYaw: p.yaw, lastPitch: p.pitch };
    this.renderCard();
  }

  /** Called when the card actually becomes visible for this step (so speech starts with the text). */
  startSpeech() {
    const c = this.cur;
    if (!c || c.spoken) return;
    c.spoken = true;
    const st = c.st;
    const voiceOn = !this.ctx.voice || this.ctx.voice.enabled;
    if (!this.store.speak || !voiceOn || this.ctx.audio.muted) {
      c.speechDone = true;
      return;
    }
    const clips = this.ctx.voice && this.ctx.voice.clips;
    if (st.clip && clips && clips.has(st.clip)) {
      c.waitClip = st.clip;
      c.clipDeadline = c.age + 9;
      this.ctx.bus.emit('voice:play', { id: st.clip, priority: 1 });
      return;
    }
    const gain = this.ctx.settings && typeof this.ctx.settings.voiceGain === 'number' ? this.ctx.settings.voiceGain : 1;
    const ok = this.tts.speak(c.text, Math.min(1, gain * 0.95), () => {
      if (this.cur === c) c.speechDone = true;
      if (this.ctx.voice && this.ctx.voice.duck && !this.ctx.voice.current) this.ctx.voice.duck(false);
    });
    if (ok && this.ctx.voice && this.ctx.voice.duck) this.ctx.voice.duck(true);
    if (!ok) c.speechDone = true;
  }

  /** Other modules (the PC Lab step coach) can have Uncle Dags read a short line aloud. Never over his card or a clip. */
  sayAloud(text) {
    const voiceOn = !this.ctx.voice || this.ctx.voice.enabled;
    if (!this.store.speak || !voiceOn || this.ctx.audio.muted || this.visible || !this.tts.available) return false;
    if (this.ctx.voice && this.ctx.voice.current) return false;
    const gain = this.ctx.settings && typeof this.ctx.settings.voiceGain === 'number' ? this.ctx.settings.voiceGain : 1;
    return this.tts.speak(text, Math.min(1, gain * 0.95));
  }

  stopStep() {
    this.tts.cancel();
    const v = this.ctx.voice;
    if (this.cur && this.cur.waitClip && v && v.current && v.current.clip && v.current.clip.id === this.cur.waitClip) v.stop(false);
    if (v && v.duck && !v.current) v.duck(false);
  }

  next() {
    const c = this.cur;
    if (!c) return;
    if (c.step + 1 < c.tut.steps.length) {
      this.center.sfx && this.center.sfx.tap();
      this.go(c.step + 1);
    } else {
      this.finish();
    }
  }

  finish() {
    const c = this.cur;
    if (!c) return;
    const chain = c.tut.next;
    this.center.sfx && this.center.sfx.pop();
    this.close();
    // a replayed tour (library / Settings) keeps going; the first-day tour continues with what you haven't seen
    if (chain && c.forced) this.queue.unshift({ id: chain, step: 0, forced: true });
    else if (chain && !this.seen(chain) && this.store.auto) this.queue.unshift({ id: chain, step: 0 });
  }

  /** ✕ / Skip: ends this tutorial (and the rest of the first-day tour, if that is what is running). */
  skip() {
    const c = this.cur;
    if (!c) return;
    let id = c.tut.next;
    let chained = false;
    while (id) {
      this.markSeen(id);
      this.queue = this.queue.filter((q) => q.id !== id);
      chained = true;
      id = this.tut(id) && this.tut(id).next;
    }
    this.close();
    if (chained) this.ctx.hud.toast('Tour skipped. Press G anytime for Sir Uncle Dags’ tutorials. 🎓', 'info', 3600);
  }

  close() {
    this.stopStep();
    this.cur = null;
    this.setShown(false);
  }

  onEvent(name, payload) {
    const c = this.cur;
    if (!c || !this.shown || c.taskDone || !c.st.task || c.st.on !== name) return;
    if (name === 'action' && payload && /^(ud|guide):/.test(payload.action || '')) return;
    this.completeTask();
  }

  completeTask() {
    const c = this.cur;
    c.taskDone = true;
    c.doneAge = c.age;
    this.center.sfx && this.center.sfx.success();
    this.card.classList.add('task-done');
    this.setMood('proud');
    const praise = ['Nice!', 'Ayos!', 'Galing!', 'Perfect!', 'Smooth!'][Math.floor(Math.random() * 5)];
    this.taskText.textContent = `✓ ${praise}`;
  }

  /* ---------- per frame ---------- */

  update(dt) {
    const { ctx } = this;
    if (!ctx.state.started) return;
    const now = performance.now() / 1000;
    if (this.startedAt < 0) this.startedAt = now;
    if (now >= this.nextCheck) {
      this.nextCheck = now + 0.25;
      try {
        this.checkTriggers();
      } catch (err) {
        console.error('[guide] trigger check failed', err);
      }
      this.pump();
    }
    if (!this.cur || !this.shown) {
      this.updateMarkers(null);
      return;
    }
    this.step(dt, now);
  }

  /** Decide what is on screen: the current tutorial, a queued one that fits better, or nothing. */
  pump() {
    const here = this.context();
    if (this.cur && this.allowed(this.cur, here)) {
      this.setShown(true);
      return;
    }
    const i = this.queue.findIndex((q) => this.allowed(q, here));
    if (i >= 0) {
      const q = this.queue.splice(i, 1)[0];
      if (this.cur) {
        // park the paused tutorial where it was; it resumes when its moment comes back
        this.queue.unshift({ id: this.cur.id, step: this.cur.step, forced: this.cur.forced });
        this.stopStep();
      }
      this.begin(q.id, q.step, q.forced);
      this.setShown(true);
      return;
    }
    if (this.cur) {
      if (this.shown) this.stopStep();
      if (this.cur) this.cur.spoken = false;
      this.setShown(false);
    }
  }

  step(dt, now) {
    const c = this.cur;
    const st = c.st;
    c.age += dt;
    if (!c.spoken) this.startSpeech();

    // typed text
    if (c.typed < c.chars.length) {
      const before = Math.floor(c.typed);
      c.typed = Math.min(c.chars.length, c.typed + dt * 46);
      if (Math.floor(c.typed) !== before) this.renderText();
    }
    if (c.waitClip && c.age > c.clipDeadline) {
      c.waitClip = null;
      c.speechDone = true;
    }

    // tasks
    if (st.task && !c.taskDone) {
      const p = this.ctx.player;
      let dy = p.yaw - c.base.lastYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      c.base.turned += Math.abs(dy) + Math.abs(p.pitch - c.base.lastPitch) * 0.6;
      c.base.lastYaw = p.yaw;
      c.base.lastPitch = p.pitch;
      if (st.done) {
        let ok = false;
        try {
          ok = st.done(this);
        } catch {
          ok = false;
        }
        if (ok && c.age > 0.4) this.completeTask();
      }
    }

    // advancing
    const typedDone = c.typed >= c.chars.length;
    const talking = this.speaking;
    const readTime = Math.max(3.4, c.chars.length / 15) + 1.2;
    let fill = 0;
    if (st.task) {
      if (c.taskDone && c.age - c.doneAge > 1.15) this.next();
    } else if (typedDone) {
      if (!this.hovered && !talking) {
        c.waitAfter = (c.waitAfter || 0) + dt;
      }
      fill = Math.min(1, Math.max(c.age / readTime, 0) * (talking ? 0.9 : 1));
      if (!this.hovered && !talking && c.age > readTime && c.waitAfter > 1.1) {
        this.next();
        return;
      }
    }
    if (Math.abs(fill - (this.lastFill || 0)) > 0.01) {
      this.lastFill = fill;
      this.nextFill.style.transform = `scaleX(${fill.toFixed(3)})`;
    }

    this.animateAvatar(dt, now, talking);
    this.updateMarkers(c);
  }

  /** Metres walked since the current step started (for "Walk a few steps"). */
  walked() {
    const c = this.cur;
    const p = this.ctx.player.pos;
    return c ? Math.hypot(p.x - c.base.x, p.z - c.base.z) : 0;
  }

  /** Radians looked around since the current step started (for "Look around"). */
  turned() {
    return this.cur ? this.cur.base.turned : 0;
  }

  get speaking() {
    if (this.tts.speaking) return true;
    const v = this.ctx.voice;
    return !!(v && v.current && v.current.clip && v.current.clip.speaker === 'marco');
  }

  get visible() {
    return this.shown;
  }

  /* ---------- voice hooks ---------- */

  onVoiceStart({ speaker, id, text, duration }) {
    if (speaker !== 'marco') return;
    // a real voice line from Sir Uncle Dags always wins over the read-aloud voice
    if (this.tts.speaking && !(this.cur && this.cur.waitClip === id)) this.tts.cancel();
    if (!this.shown || (this.cur && this.cur.waitClip === id)) return;
    // a bark while the card is up ("Nice! Clean work."): show it as a quick quip
    this.quip.textContent = text || '';
    this.quip.classList.add('show');
    this.quipUntil = performance.now() / 1000 + Math.max(1.6, (duration || 2) + 0.3);
  }

  onVoiceEnd({ speaker, id }) {
    if (speaker !== 'marco') return;
    if (this.cur && this.cur.waitClip === id) {
      this.cur.waitClip = null;
      this.cur.speechDone = true;
    }
  }

  /* ---------- the card ---------- */

  buildCard() {
    const el = document.createElement('div');
    el.className = 'ud-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-label', `${NAME}' tutorial`);
    el.innerHTML = `
      <div class="ud-av" data-mood="happy">${avatarSvg('c')}<span class="ud-quip"></span></div>
      <div class="ud-main">
        <div class="ud-top">
          <b class="ud-name">${NAME}</b><span class="ud-role">OJT Mentor</span>
          <span class="ud-sp"></span>
          <button type="button" class="ud-ico ud-speak" title="Read tips aloud" aria-label="Read tips aloud"></button>
          <button type="button" class="ud-ico ud-lib-btn" title="All tutorials (G)" aria-label="All tutorials">📚</button>
          <button type="button" class="ud-ico ud-x" title="Close tutorial" aria-label="Close tutorial">✕</button>
        </div>
        <div class="ud-title"><span class="ud-icon"></span><b class="ud-ttl"></b><span class="ud-count"></span></div>
        <div class="ud-text"></div>
        <div class="ud-task"><span class="ud-task-ico">🎯</span><span class="ud-task-text"></span></div>
        <div class="ud-foot">
          <div class="ud-dots"></div>
          <button type="button" class="ud-skip" title="End this tutorial">Skip tutorial</button>
          <button type="button" class="ud-next"><i class="ud-next-fill"></i><span class="ud-next-lbl">Next ▸</span><kbd>Enter</kbd></button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this.card = el;
    this.av = el.querySelector('.ud-av');
    this.quip = el.querySelector('.ud-quip');
    this.titleEl = el.querySelector('.ud-ttl');
    this.iconEl = el.querySelector('.ud-icon');
    this.countEl = el.querySelector('.ud-count');
    this.textEl = el.querySelector('.ud-text');
    this.taskEl = el.querySelector('.ud-task');
    this.taskText = el.querySelector('.ud-task-text');
    this.dotsEl = el.querySelector('.ud-dots');
    this.nextBtn = el.querySelector('.ud-next');
    this.nextLbl = el.querySelector('.ud-next-lbl');
    this.nextFill = el.querySelector('.ud-next-fill');
    this.speakBtn = el.querySelector('.ud-speak');
    this.mouthEl = el.querySelector('.ud-open');
    this.headEl = el.querySelector('.ud-head');
    this.syncSpeakButton();
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('pointerenter', () => {
      this.hovered = true;
    });
    el.addEventListener('pointerleave', () => {
      this.hovered = false;
    });
    this.nextBtn.addEventListener('click', () => this.next());
    el.querySelector('.ud-skip').addEventListener('click', () => this.skip());
    el.querySelector('.ud-x').addEventListener('click', () => this.skip());
    el.querySelector('.ud-lib-btn').addEventListener('click', () => this.openLibrary());
    this.speakBtn.addEventListener('click', () => this.setSpeak(!this.store.speak));
    // keep the HUD (status pills, pop-ups) above the card
    this.resizeObs = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.syncHeight()) : null;
    if (this.resizeObs) this.resizeObs.observe(el);
  }

  syncHeight() {
    document.body.style.setProperty('--ud-h', `${Math.round(this.card.offsetHeight)}px`);
  }

  syncSpeakButton() {
    this.speakBtn.textContent = this.store.speak ? '🔊' : '🔇';
    this.speakBtn.classList.toggle('off', !this.store.speak);
    this.speakBtn.setAttribute('aria-pressed', String(this.store.speak));
  }

  setSpeak(on) {
    this.store.speak = !!on;
    this.save();
    this.syncSpeakButton();
    if (!on) {
      this.stopStep();
      if (this.cur) this.cur.speechDone = true;
    }
    if (this.libEl) this.renderLibrary();
  }

  setShown(on) {
    if (on === this.shown) return;
    this.shown = on;
    this.card.classList.toggle('show', on);
    document.body.classList.toggle('ud-on', on);
    if (on) this.syncHeight();
    if (!on) {
      this.spot.classList.remove('show');
      this.pin.classList.remove('show');
      this.spotTarget = null;
    }
  }

  renderCard() {
    const c = this.cur;
    const st = c.st;
    const n = c.tut.steps.length;
    this.iconEl.textContent = c.tut.icon;
    this.titleEl.textContent = c.tut.title;
    this.countEl.textContent = n > 1 ? `${c.step + 1}/${n}` : '';
    this.dotsEl.innerHTML = n > 1 ? c.tut.steps.map((_, i) => `<i class="${i < c.step ? 'done' : i === c.step ? 'on' : ''}"></i>`).join('') : '';
    this.card.classList.remove('task-done');
    this.card.classList.toggle('has-task', !!st.task);
    this.taskText.textContent = st.task ? `Try it: ${st.task}` : '';
    this.nextLbl.textContent = st.task ? 'Skip step ▸' : c.step + 1 < n ? 'Next ▸' : 'Got it ✓';
    this.lastFill = -1;
    this.nextFill.style.transform = 'scaleX(0)';
    this.setMood(st.mood || 'talk');
    this.renderText();
    this.spotTarget = st.spot || null;
    this.spotEl = null;
    this.spotCheck = 0;
    this.quip.classList.remove('show');
    if (this.shown) this.syncHeight();
  }

  renderText() {
    const c = this.cur;
    const n = Math.floor(c.typed);
    if (n >= c.chars.length) {
      this.textEl.innerHTML = richText(c.text);
      return;
    }
    this.textEl.textContent = c.chars.slice(0, n).join('');
    this.textEl.insertAdjacentHTML('beforeend', '<i class="ud-caret"></i>');
  }

  setMood(m) {
    this.av.dataset.mood = m;
  }

  animateAvatar(dt, now, talking) {
    // mouth: the real clip's loudness, or a speech-like flap for read-aloud
    let target = 0;
    if (talking) {
      const v = this.ctx.voice;
      if (v && v.current && v.current.clip && v.current.clip.speaker === 'marco' && typeof v.levelOf === 'function') target = v.levelOf('marco');
      else target = 0.25 + 0.55 * Math.abs(Math.sin(now * 11.5)) * (0.55 + 0.45 * Math.sin(now * 3.3));
    }
    this.mouth += (target - this.mouth) * Math.min(1, dt * 18);
    const m = this.mouth > 0.06 ? Math.min(1, this.mouth) : 0;
    const key = m.toFixed(2);
    if (key !== this.mouthKey) {
      this.mouthKey = key;
      this.av.classList.toggle('talking', m > 0);
      this.mouthEl.style.transform = `scaleY(${(0.25 + m * 0.95).toFixed(2)})`;
    }
    // blink every few seconds
    if (now > this.blinkAt) {
      this.av.classList.add('blink');
      if (now > this.blinkAt + 0.14) {
        this.av.classList.remove('blink');
        this.blinkAt = now + 2.4 + Math.random() * 3.2;
      }
    }
    if (this.quipUntil && now > this.quipUntil) {
      this.quipUntil = 0;
      this.quip.classList.remove('show');
    }
  }

  /* ---------- spotlight (HUD element) + pin (place in the office) ---------- */

  buildMarkers() {
    this.spot = document.createElement('div');
    this.spot.className = 'ud-spot';
    document.body.appendChild(this.spot);
    this.pin = document.createElement('div');
    this.pin.className = 'ud-pin';
    this.pin.innerHTML = '<span class="ud-pin-arrow">▼</span><b class="ud-pin-lbl"></b><span class="ud-pin-dist"></span>';
    document.body.appendChild(this.pin);
    this.pinLbl = this.pin.querySelector('.ud-pin-lbl');
    this.pinDist = this.pin.querySelector('.ud-pin-dist');
    this.pinArrow = this.pin.querySelector('.ud-pin-arrow');
  }

  updateMarkers(c) {
    // spotlight
    const now = performance.now();
    if (c && this.spotTarget) {
      if (now > (this.spotCheck || 0)) {
        this.spotCheck = now + 200;
        const el = document.querySelector(this.spotTarget);
        const r = el && el.getClientRects().length ? el.getBoundingClientRect() : null;
        const ok = r && r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0.05;
        if (ok) {
          const pad = 6;
          const s = this.spot.style;
          s.left = `${Math.round(r.left - pad)}px`;
          s.top = `${Math.round(r.top - pad)}px`;
          s.width = `${Math.round(r.width + pad * 2)}px`;
          s.height = `${Math.round(r.height + pad * 2)}px`;
        }
        this.spot.classList.toggle('show', !!ok);
      }
    } else if (this.spot.classList.contains('show')) {
      this.spot.classList.remove('show');
    }

    // pin
    const st = c && c.st;
    let target = null;
    if (st && st.at) target = this.places[st.at];
    if (st && st.atTicket && this.ctx.world.poi) target = this.ctx.world.poi[st.atTicket] || null;
    const free = this.ctx.workbench ? !this.ctx.workbench.active : true;
    if (!target || !free) {
      if (this.pin.classList.contains('show')) this.pin.classList.remove('show');
      return;
    }
    const cam = this.ctx.camera;
    const p = this.tmp.copy(target).project(cam);
    const behind = p.z > 1;
    let x = p.x;
    let y = p.y;
    if (behind) {
      x = -x;
      y = -y;
    }
    const inside = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.88;
    let edge = false;
    if (!inside) {
      const k = 0.9 / Math.max(Math.abs(x), Math.abs(y) / 0.95, 1e-3);
      x *= k;
      y *= k;
      if (behind && Math.abs(y) < 0.5) y = -0.5;
      edge = true;
    }
    const sx = ((x + 1) / 2) * window.innerWidth;
    const sy = ((1 - y) / 2) * window.innerHeight;
    const dist = cam.position.distanceTo(target);
    const lbl = st.atLabel || '';
    if (lbl !== this.pinLblText) {
      this.pinLblText = lbl;
      this.pinLbl.textContent = lbl;
    }
    const d = `${Math.round(dist)} m`;
    if (d !== this.pinDistText) {
      this.pinDistText = d;
      this.pinDist.textContent = d;
    }
    this.pin.classList.toggle('edge', edge);
    this.pin.classList.add('show');
    this.pin.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, ${edge ? '-50%' : '-100%'})`;
    if (edge) {
      const ang = Math.atan2(-(y), x);
      this.pinArrow.style.transform = `rotate(${(ang * 180) / Math.PI - 90}deg)`;
    } else {
      this.pinArrow.style.transform = '';
    }
  }

  /* ---------- library (G) ---------- */

  buildLibrary() {
    const el = document.createElement('div');
    el.id = 'ud-library';
    el.className = 'modal ud-lib';
    el.innerHTML = `<div class="card ud-lib-card" role="dialog" aria-label="${NAME}' tutorials"></div>`;
    el.addEventListener('pointerdown', (e) => {
      if (e.target === el) this.closeLibrary();
    });
    el.addEventListener('click', (e) => this.onLibClick(e));
    el.addEventListener('change', (e) => {
      const opt = e.target && e.target.dataset && e.target.dataset.opt;
      if (opt === 'auto') {
        this.store.auto = !!e.target.checked;
        this.save();
      } else if (opt === 'speak') {
        this.setSpeak(e.target.checked);
      }
    });
    document.body.appendChild(el);
    this.libEl = el;
    this.libCard = el.querySelector('.ud-lib-card');
  }

  renderLibrary() {
    const tuts = this.allTuts();
    const seenN = tuts.filter((t) => this.seen(t.id)).length;
    const groups = GROUPS.map((g) => {
      const items = tuts.filter((t) => t.group === g);
      if (!items.length) return '';
      return `<section><h4>${escapeHtml(g)}</h4><div class="ud-lib-grid">${items
        .map((t) => `<button type="button" class="ud-lib-item${this.seen(t.id) ? ' seen' : ''}" data-play="${escapeHtml(t.id)}"><span class="i">${t.icon}</span><span class="t"><b>${escapeHtml(t.title)}</b><small>${escapeHtml(t.blurb || '')}</small></span><em>${this.seen(t.id) ? '✓' : 'NEW'}</em></button>`)
        .join('')}</div></section>`;
    }).join('');
    const vName = this.tts.available ? this.tts.voiceName : '';
    this.libCard.innerHTML = `
      <div class="ud-lib-head">
        <div class="ud-av ud-av-sm" data-mood="happy">${avatarSvg('l')}</div>
        <div class="ud-lib-hd"><h2>${NAME}’ OJT Tutorials</h2><p>Pick anything and I’ll walk you through it. <b>${seenN}/${tuts.length}</b> watched.</p></div>
        <button type="button" class="ud-ico ud-lib-x" data-act="close" aria-label="Close">✕</button>
      </div>
      <div class="ud-lib-opts">
        <label class="ud-switch"><input type="checkbox" data-opt="auto" ${this.store.auto ? 'checked' : ''}><i></i>Show tips automatically</label>
        <label class="ud-switch"><input type="checkbox" data-opt="speak" ${this.store.speak ? 'checked' : ''} ${this.tts.available || this.ctx.voice ? '' : 'disabled'}><i></i>Read tips aloud${vName ? ` <small>(${escapeHtml(vName)})</small>` : ''}</label>
        <button type="button" class="lp-btn ghost small" data-act="reset">↺ Reset tips</button>
      </div>
      <div class="ud-lib-groups">${groups}</div>
      <p class="ud-lib-foot"><kbd>G</kbd> opens this list anytime &middot; <kbd>Enter</kbd> next tip &middot; <kbd>Esc</kbd> close</p>`;
  }

  onLibClick(e) {
    const b = e.target.closest('[data-play], [data-act]');
    if (!b) return;
    if (b.dataset.act === 'close') {
      this.closeLibrary();
      return;
    }
    if (b.dataset.act === 'reset') {
      this.store.seen = {};
      this.save();
      this.renderLibrary();
      this.ctx.hud.toast('All tips will show again as you play. 🎓', 'info', 2400);
      return;
    }
    if (b.dataset.play) {
      const id = b.dataset.play;
      this.closeLibrary();
      this.play(id);
      this.pump();
    }
  }

  openLibrary() {
    if (!this.ctx.state.started) return;
    if (this.ctx.phone && this.ctx.phone.isOpen) this.ctx.phone.toggle(false);
    this.renderLibrary();
    this.libOpen = true;
    this.ctx.hud.openModal('#ud-library');
    this.setShown(false);
    this.stopStep();
    if (this.cur) this.cur.spoken = false;
  }

  closeLibrary() {
    if (!this.libOpen) return;
    this.libOpen = false;
    this.ctx.hud.closeModal('#ud-library');
    if (this.ctx.canvas) this.ctx.canvas.focus();
  }

  addHudButton() {
    const btn = document.createElement('button');
    btn.className = 'round-btn ud-hud-btn';
    btn.title = `${NAME}' tutorials (G)`;
    btn.setAttribute('aria-label', 'Tutorials');
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5"/><path d="M22 9v6"/></svg>';
    btn.addEventListener('click', () => (this.libOpen ? this.closeLibrary() : this.openLibrary()));
    const bar = document.querySelector('#hud .top-right');
    if (bar) bar.prepend(btn);
    const hint = document.getElementById('controls-hint');
    if (hint && !hint.querySelector('.ud-hint')) {
      const span = document.createElement('span');
      span.className = 'ud-hint';
      span.innerHTML = '<kbd>G</kbd> guide';
      const help = [...hint.children].find((c) => /help/.test(c.textContent));
      hint.insertBefore(span, help || null);
    }
  }

  onKey(e) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (!this.ctx.state.started) return;
    if (e.code === 'Escape' && this.libOpen) {
      e.stopImmediatePropagation();
      this.closeLibrary();
      return;
    }
    if (e.code === 'KeyG' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (this.libOpen) {
        e.stopImmediatePropagation();
        this.closeLibrary();
        return;
      }
      // only from the open office / workbench (not over another modal, the TV theater or a lab panel)
      if (this.ctx.state.modalOpen || document.querySelector('#tv-theater.show, #cert-modal.show')) return;
      e.stopImmediatePropagation();
      this.openLibrary();
      return;
    }
    if (e.code === 'Enter' && this.shown && this.cur) {
      // Enter belongs to trivia / terminal / forms when those are open
      if (this.ctx.state.modalOpen || document.querySelector('#tv-theater.show') || document.body.classList.contains('lab-mode')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.next();
    }
  }
}
