/**
 * tickets.js
 * Ticket state machine for the five repair jobs (#101-#105), Guided/Pro/Live-Shift
 * modes, interactive diagnostic tools (RJ45 Cable Tester & IT Terminal), Sir Uncle Dags'
 * interactive quick-reply chat, mistake tracking, inventory, scoring and result saving.
 *
 * Input:  'action' events from interactions.js (e.g. 'A:hdmi', 'bench:badram', 'C:screen')
 * Output: 3D station changes (rooms.js), chat messages, HUD/phone updates.
 */
import { ZONES } from './rooms.js';
import { saveTicketResult, computeScore, PAR_TIMES } from './api.js';

export const ITEMS = {
  faultyMonitor: { name: 'Faulty 24" Monitor', desc: 'Vertical green lines — dead panel. Tag it for RMA.', icon: 'monitor-bad', bad: true },
  spareMonitor: { name: 'Spare 24" Monitor', desc: 'Tested & working. Mount it at Cubicle A.', icon: 'monitor' },
  damagedCable: { name: 'Damaged LAN Cable', desc: 'Red patch cable with a frayed end. Dispose as e-waste.', icon: 'cable-bad', bad: true },
  cat6: { name: 'Cat6 LAN Cable (3 m)', desc: 'Blue T568B patch cable for Cubicle B.', icon: 'cable' },
  faultyRam: { name: 'Faulty 8GB DDR4 RAM', desc: 'Scorched DIMM from Slot A1 (3 POST beeps). Tag for RMA.', icon: 'ram-bad', bad: true },
  spareRam: { name: 'Spare 8GB DDR4 RAM', desc: 'ESD-safe tested module. Seat firmly in Slot A1.', icon: 'ram' }
};

const DEFS = [
  {
    id: '101',
    title: 'Faulty Monitor',
    employee: 'Jessa Villanueva',
    role: 'CSR · Telco Care',
    zone: 'cubicleA',
    station: 'A',
    npc: 'jessa',
    priority: 'High',
    symptom: 'Green vertical lines across the LCD panel — classic hardware display failure.',
    rule: 'Always **unplug power and video cables** before removing a monitor so you never yank a live cord or rip a port.',
    description: '“My monitor suddenly shows green vertical lines and I can’t read my CRM. Customers are waiting!”',
    intro: 'Ticket **#101**: Jessa in **Cubicle A** says her monitor is covered in green vertical lines. Head over and inspect it. Tip: the **Map** app can fast-travel you there.',
    done: 'Clean Alorika desktop — no more lines! Jessa is back on the phones. Ticket **#101** resolved. 🎉',
    thanks: 'Jessa: Salamat po! My screen is perfect now 💙',
    steps: [
      {
        key: 'inspect', where: 'A', label: 'Inspect the monitor at Cubicle A',
        hint: 'Go to **Cubicle A** and click Jessa’s workstation to open the Workbench.'
      },
      {
        key: 'unplug', where: 'A', label: 'Unplug the Power and HDMI cables',
        say: 'See those vertical green lines? That’s a failing LCD panel — not a settings problem. We’ll swap the monitor. Switch to **Back Panel View** and unplug the **Power** cable and the **HDMI** cable first.',
        hint: 'In **Back Panel View**, click the two plugs on the back of the monitor to unplug them.'
      },
      {
        key: 'remove', where: 'A', label: 'Remove the faulty monitor',
        say: 'Both cables are free. Now lift the faulty monitor off the stand — click the monitor.',
        hint: 'Click the monitor to lift it off the stand.'
      },
      {
        key: 'swap', where: 'storage101', label: 'Equipment Room: RMA the faulty unit + grab the spare',
        say: 'Bring it to the **Equipment Room**. Drop the faulty unit in the yellow **RMA bin**, then take the tested **Spare 24" Monitor** from the IT Spares shelf.',
        hint: 'In the **Equipment Room**: click the yellow **RMA bin**, then the **Spare 24" Monitor** on the shelf.'
      },
      {
        key: 'mount', where: 'A', label: 'Mount the spare monitor on the desk stand',
        say: 'Got it. Back to **Cubicle A** — click the glowing desk stand to mount the new monitor.',
        hint: 'At Cubicle A, click the glowing outline on the monitor stand.'
      },
      {
        key: 'reconnect', where: 'A', label: 'Reconnect the HDMI and Power cables',
        say: 'Mounted! **Back Panel View** again — reconnect the **HDMI** and **Power** cables to the new monitor.',
        hint: 'In **Back Panel View**, click the glowing HDMI and Power ports.'
      },
      {
        key: 'power', where: 'A', label: 'Press the monitor power button',
        say: 'Cables are seated. Switch to **Front View** and press the **power button** (bottom-right of the bezel).',
        hint: 'In **Front View**, click the small power button on the bottom-right of the bezel.'
      }
    ]
  },
  {
    id: '102',
    title: 'No Internet / LAN Repair',
    employee: 'Paolo Reyes',
    role: 'CSR · Billing Support',
    zone: 'cubicleB',
    station: 'B',
    npc: 'paolo',
    priority: 'High',
    symptom: 'Browser shows NET_ERR::DISCONNECTED and NIC link LED is red — Layer 1 physical fault.',
    rule: 'Troubleshoot the **OSI Model from the bottom up**: verify **Layer 1 (physical cable & link LED)** before touching software. Bonus tip: use the **Cable Tester** tool!',
    description: '“My browser says ‘No Internet Connection’ and I can’t open the billing portal. My seatmates are fine.”',
    intro: 'Ticket **#102**: Paolo in **Cubicle B** can’t reach the portal — “No Internet”. His seatmates are online, so it’s probably his machine. Go take a look.',
    done: 'NIC link is blinking green and the portal is online. Paolo is back in business — Ticket **#102** resolved! 🎉',
    thanks: 'Paolo: Ayos! Portal’s up. You’re a lifesaver! 🙌',
    steps: [
      {
        key: 'inspect', where: 'B', label: 'Inspect the workstation at Cubicle B',
        hint: 'Go to **Cubicle B** and click Paolo’s workstation.'
      },
      {
        key: 'diagnose', where: 'B', label: 'Check the PC’s Back Panel',
        say: '“No Internet” plus a red network icon. Rule #1: check **Layer 1** — the physical cable — before blaming the ISP. Switch to **Back Panel View**.',
        hint: 'Click **Back Panel View** in the workbench bar (or press **V**).'
      },
      {
        key: 'remove', where: 'B', label: 'Remove the damaged red cable',
        say: 'There it is — that red patch cable is frayed and not even seated, and the NIC link LED is red. Pull the damaged cable out (click it). Tip: you can run the **Cable Tester** for a diagnostic bonus!',
        hint: 'Click the frayed red cable behind the PC to remove it.'
      },
      {
        key: 'swap', where: 'storage102', label: 'Equipment Room: dispose cable + grab a Cat6',
        say: 'Never tape or reuse a frayed cable. Toss it in the **RMA / E-Waste bin** in the Equipment Room and grab a new blue **Cat6 LAN Cable** from the shelf.',
        hint: 'In the **Equipment Room**: click the **RMA bin**, then the blue **Cat6** coils on the shelf.'
      },
      {
        key: 'connect', where: 'B', label: 'Connect the Cat6: PC RJ45 port ↔ wall jack',
        say: 'Back to **Cubicle B**. Plug the new Cat6 into the PC’s **RJ45 port** and the other end into the **wall Ethernet jack**.',
        hint: 'In **Back Panel View**, click the glowing **RJ45 port** on the PC and the **wall jack** on the partition.'
      }
    ]
  },
  {
    id: '103',
    title: 'Network Switch Reset',
    employee: 'NOC — Grace Mendoza',
    role: 'Network Operations Center',
    zone: 'equipment',
    station: 'rack',
    priority: 'Critical',
    symptom: 'ALK-SW01 shows amber SYS LED, red UPLINK LED, and a loose yellow uplink patch cable.',
    rule: 'A true **cold power cycle** is **OFF → wait 2 seconds (capacitor drain) → ON**, then reseat the uplink into the marked **Port 4↑**.',
    description: '“Floor 3 agents are dropping calls. Access switch ALK-SW01 shows UPLINK DOWN. Please power cycle and reseat the uplink.”',
    intro: 'Ticket **#103** from the NOC: access switch **ALK-SW01** in the **Equipment Room** lost its uplink and Floor 3 is dropping calls. We’ll do a controlled power cycle and reseat the uplink.',
    done: 'All LEDs green — uplink restored and Floor 3 is back online. Ticket **#103** resolved! 🎉',
    thanks: 'NOC (Grace): Uplink is up and latency is back to 2 ms. Nice work! 📡',
    steps: [
      {
        key: 'inspect', where: 'rack', label: 'Inspect the server rack switch',
        hint: 'In the **Equipment Room**, click the open server rack in the middle.'
      },
      {
        key: 'powerOff', where: 'rack', label: 'Toggle the switch power OFF',
        say: 'This is ALK-SW01: SYS LED amber, UPLINK LED red. Step 1: toggle the switch **POWER OFF** — the red rocker on the right.',
        hint: 'Click the red **POWER** rocker on the right side of the switch.'
      },
      {
        key: 'wait', where: 'rack', label: 'Wait 2 seconds (let it fully discharge)',
        say: 'Good. Now **wait 2 seconds** so the capacitors drain and it does a true cold reset.',
        hint: 'Wait for the countdown to finish.'
      },
      {
        key: 'powerOn', where: 'rack', label: 'Toggle the switch power ON',
        say: 'That’s enough. Toggle the power back **ON**.',
        hint: 'Click the **POWER** rocker again to switch it on.'
      },
      {
        key: 'uplink', where: 'rack', label: 'Snap the loose uplink cable into Port 4',
        say: 'It’s booting… but UPLINK is still red — the yellow uplink patch cable is loose. Grab it and snap it into **Port 4** (marked 4↑).',
        hint: 'Click the dangling **yellow cable**, then click **Port 4**.'
      }
    ]
  },
  {
    id: '104',
    title: 'PC POST / RAM Replacement',
    employee: 'Mika Ramos',
    role: 'CSR · Billing Support',
    zone: 'equipment',
    station: 'bench',
    priority: 'High',
    symptom: 'PC halts during BIOS POST with 3 short beeps and a blinking red DRAM LED on DIMM Slot A1.',
    rule: 'Always **ground yourself with the ESD strap** before opening a PC case or handling RAM modules — static electricity can kill DDR4 chips silently.',
    description: '“My workstation froze and now just beeps 3 times on startup. I dropped the tower off on the Equipment Room ESD bench.”',
    intro: 'Ticket **#104**: Mika’s tower is on the **ESD Repair Bench** in the **Equipment Room** failing BIOS POST with 3 short beeps. Head over to diagnose and swap the bad memory stick.',
    done: 'Single crisp POST beep and 16 GB dual-channel DDR4 verified! Mika’s PC is ready for deployment — Ticket **#104** resolved! 🎉',
    thanks: 'Mika: Woohoo, no more angry beeps! Thanks IT! 🖥️',
    steps: [
      {
        key: 'inspect', where: 'bench', label: 'Inspect Mika’s PC on the ESD Repair Bench',
        hint: 'In the **Equipment Room**, click the green **ESD Repair Bench** on the right.'
      },
      {
        key: 'esd', where: 'bench', label: 'Clip on the ESD Grounding Strap',
        say: 'Hear those **3 short BIOS beeps**? The diagnostic screen confirms a **DIMM_A1 DRAM fault**. Before touching the PC, clip on the blue **ESD Grounding Strap** on the mat so static doesn’t fry the motherboard.',
        hint: 'Click the blue **ESD Strap** on the front-left of the green ESD mat.'
      },
      {
        key: 'openCase', where: 'bench', label: 'Remove the PC side panel',
        say: 'ESD grounded ✔. Now switch to **Motherboard View** (or click the **PC Side Panel**) to unscrew and slide off the cover.',
        hint: 'Click the **PC Side Panel** on top of the tower to open it.'
      },
      {
        key: 'unseatRam', where: 'bench', label: 'Remove the faulty DDR4 RAM from Slot A1',
        say: 'Look at **DIMM_A1** — red DRAM LED blinking and a scorch mark on the stick. Click the faulty red RAM stick to unclip and pull it out.',
        hint: 'In **Motherboard View**, click the red faulty **DDR4 RAM stick** in Slot A1.'
      },
      {
        key: 'swap', where: 'storage104', label: 'Equipment Room: RMA faulty RAM + grab spare DDR4',
        say: 'Exit the bench (`ESC`), drop the scorched stick in the yellow **RMA bin**, and grab a tested **Spare 8GB DDR4 RAM** from the IT Spares shelf (on top of the RAM DDR4 crate).',
        hint: 'In the **Equipment Room**: click the **RMA bin**, then the **DDR4 8GB** stick on the IT Spares shelf.'
      },
      {
        key: 'installRam', where: 'bench', label: 'Seat the new 8GB DDR4 RAM in Slot A1',
        say: 'Back to the **ESD Repair Bench** → **Motherboard View**. Click the empty **DIMM_A1 slot** to seat the new stick until both clips snap.',
        hint: 'Click the empty **DIMM Slot A1** on the motherboard to install the new RAM.'
      },
      {
        key: 'closeCase', where: 'bench', label: 'Reattach the PC side panel',
        say: 'DRAM LED turned solid green! Slide the **PC Side Panel** back on before running the final bench power-on check.',
        hint: 'Click the removed **PC Side Panel** sitting to the right of the case.'
      },
      {
        key: 'bootTest', where: 'bench', label: 'Press the PC Power Button to verify POST',
        say: 'Case sealed. Press the **PC Power Button** on the front of the tower and listen for the clean single POST beep.',
        hint: 'Click the silver **PC Power Button** on the front edge of the tower.'
      }
    ]
  },
  {
    id: '105',
    title: 'DNS & IP Network Repair',
    employee: 'Ken Bautista',
    role: 'CSR · Telco Care',
    zone: 'cubicleA',
    station: 'C',
    npc: 'ken',
    priority: 'Medium',
    symptom: 'Browser shows DNS_PROBE_FINISHED_NXDOMAIN with APIPA IP 169.254.88.14, while NIC link LED is solid green.',
    rule: 'When **Layer 1 is green** (cable & NIC healthy), never yank the cable — move up to **Layer 3** and flush DNS / renew the DHCP lease in the terminal.',
    description: '“The CRM says DNS_PROBE_FINISHED_NXDOMAIN, even though my network icon looks connected! Can IT check my machine?”',
    intro: 'Ticket **#105**: Ken in **Cubicle A** (east desk) can’t load the CRM — DNS error. Remember OSI troubleshooting: verify Layer 1 first, then fix the network stack.',
    done: 'Fresh DHCP lease acquired and portal ping is 2 ms! Ken is back on calls — Ticket **#105** resolved! 🎉',
    thanks: 'Ken: Solid! CRM loaded right away. Appreciate it! ⚡',
    steps: [
      {
        key: 'inspect', where: 'C', label: 'Inspect Ken’s workstation in Cubicle A',
        hint: 'Go to **Cubicle A** and click **Ken Bautista’s workstation** (the east desk).'
      },
      {
        key: 'checkLayer1', where: 'C', label: 'Verify Layer 1 in Back Panel View',
        say: 'Notice the taskbar network icon has NO red X! Still, follow OSI order: switch to **Back Panel View** and inspect the **PC RJ45 port** to confirm Layer 1 is solid.',
        hint: 'Switch to **Back Panel View** (press **V**) and click Ken’s **RJ45 port** (don’t unplug the healthy blue cable!).'
      },
      {
        key: 'terminal', where: 'C', label: 'Run IT Terminal commands (ipconfig / flushdns / renew / ping)',
        say: 'Layer 1 is blinking green — the cable is healthy! So this is a **Layer 3 / DNS** issue. Switch to **Front View** and click Ken’s **monitor** to open the **IT Command Prompt**.',
        hint: 'In **Front View**, click Ken’s **monitor** (or the **IT Terminal** button) and run `ipconfig`, `ipconfig /flushdns`, `ipconfig /renew`, and `ping portal.alorika.local`.'
      }
    ]
  }
];

const MARCO = 'marco';
const RESUME_KEY = 'alorika_sim_resume';

export class TicketManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.defs = DEFS;
    this.mode = 'guided'; // 'guided' | 'pro' | 'shift'
    this.shiftWave = 0;
    this.shiftTotalScore = 0;
    this.shiftStreak = 0;
    this.combo = 0;
    this.coffeeCount = 0;
    this.corkIndex = 0;
    this.chaos = { active: null, nextAt: 0, waveElapsed: 0, brownoutLeft: 0 };
    this.customDescribers = [];
    this.activeIds = DEFS.map((d) => d.id);
    this.tickets = new Map();
    this.trackedId = null;
    this.inventory = [];
    this.cooldowns = new Map();
    this.zone = 'hub';
    this.summaryPending = false;
    this.proHintUntil = 0;
    this.initTicketMap(this.activeIds);

    const { bus } = ctx;
    bus.on('action', ({ action }) => this.handle(action));
    bus.on('workbench:enter', ({ station }) => this.onWorkbenchEnter(station));
    bus.on('workbench:view', ({ station, view }) => this.onWorkbenchView(station, view));
    bus.on('workbench:exit', () => this.refresh());
    bus.on('zone:changed', (zone) => {
      this.zone = zone;
      this.refresh();
    });
    // Cross-lane payoff: crimping a passing straight-through Cat6 during Ticket #102 equips it directly!
    bus.on('training:cable', ({ pass, type } = {}) => {
      if (!pass || type === 'crossover') return;
      const t = this.get('102');
      if (t && this.stepKey(t) === 'swap' && !t.flags.cat6) {
        this.equipHandmadeCat6(t);
      }
    });
  }

  initTicketMap(ids, { sla = false } = {}) {
    this.activeIds = [...ids];
    this.tickets = new Map(
      ids.map((id) => {
        const def = DEFS.find((d) => d.id === id);
        const slaLimit = sla ? Math.round((PAR_TIMES[id] || 180) * 0.85) : null;
        return [
          id,
          {
            def,
            status: 'open',
            step: 0,
            elapsed: 0,
            mistakes: 0,
            hintsUsed: 0,
            diagBonus: 0,
            slaLimit,
            slaBreached: false,
            flags: {},
            started: false,
            lastProgress: 0,
            remindedStep: -1,
            result: null
          }
        ];
      })
    );
  }

  /* ---------------- helpers ---------------- */

  get isPro() {
    return this.mode === 'pro';
  }

  get isShift() {
    return this.mode === 'shift';
  }

  get(id) {
    return this.tickets.get(id) || null;
  }

  get tracked() {
    return this.trackedId ? this.get(this.trackedId) : null;
  }

  stepOf(t) {
    return t ? t.def.steps[t.step] || null : null;
  }

  stepKey(t) {
    if (!t) return null;
    return t.status === 'resolved' ? 'done' : this.stepOf(t)?.key;
  }

  say(text) {
    const name = this.ctx.state.playerName || 'OJT';
    this.ctx.bus.emit('chat:message', { from: MARCO, text: text.replace(/\{name\}/g, name) });
  }

  toast(text, kind = 'info') {
    this.ctx.hud.toast(text, kind);
  }

  callout(text, tone = 'ok') {
    if (this.ctx.hud.callout) this.ctx.hud.callout(text, tone);
  }

  hasItem(id) {
    return this.inventory.includes(id);
  }

  addItem(id) {
    if (!this.hasItem(id)) this.inventory.push(id);
    this.toast(`Picked up: ${ITEMS[id].name}`, 'item');
    this.ctx.bus.emit('inventory:changed', this.inventory);
  }

  removeItem(id) {
    this.inventory = this.inventory.filter((i) => i !== id);
    this.ctx.bus.emit('inventory:changed', this.inventory);
  }

  changed() {
    this.ctx.bus.emit('ticket:updated');
    this.refresh();
  }

  /** Register custom tooltip describers for add-on station prefixes (COLLAB.md). */
  registerDescriber(prefix, fn) {
    if (typeof prefix === 'string' && typeof fn === 'function') {
      this.customDescribers.push({ prefix, fn });
    }
  }

  /* ---------------- auto-save / resume shift ---------------- */

  getSavedShift() {
    try {
      const raw = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null');
      if (!raw || typeof raw !== 'object' || !raw.resolved) return null;
      const done = Object.keys(raw.resolved).filter((id) => DEFS.some((d) => d.id === id));
      if (!done.length || done.length >= DEFS.length) return null;
      return raw;
    } catch {
      return null;
    }
  }

  saveShiftProgress() {
    if (this.isShift) return;
    const resolved = {};
    for (const [id, t] of this.tickets) {
      if (t.status === 'resolved' && t.result) {
        resolved[id] = { time: t.result.time, mistakes: t.result.mistakes, score: t.result.score };
      }
    }
    const count = Object.keys(resolved).length;
    if (count === 0 || count >= DEFS.length) {
      this.clearSavedShift();
      return;
    }
    try {
      localStorage.setItem(
        RESUME_KEY,
        JSON.stringify({
          playerName: this.ctx.state.playerName,
          mode: this.mode,
          savedAt: Date.now(),
          resolved
        })
      );
    } catch {
      // ignore storage quota
    }
  }

  clearSavedShift() {
    try {
      localStorage.removeItem(RESUME_KEY);
    } catch {
      // ignore
    }
  }

  resumeSavedShift(saved) {
    const mode = saved?.mode === 'pro' ? 'pro' : 'guided';
    this.mode = mode;
    this.inventory = [];
    this.summaryPending = false;
    this.proHintUntil = 0;
    this.combo = 0;
    this.coffeeCount = 0;
    this.resetChaos();
    this.ctx.hud.setCombo(0);
    this.ctx.bus.emit('inventory:changed', this.inventory);
    this.ctx.world.resetAll();
    this.initTicketMap(DEFS.map((d) => d.id), { sla: false });

    const { world } = this.ctx;
    let doneCount = 0;
    for (const [id, rec] of Object.entries(saved.resolved || {})) {
      const t = this.get(id);
      if (!t || !rec || !rec.score) continue;
      t.status = 'resolved';
      t.started = true;
      t.step = t.def.steps.length;
      t.elapsed = rec.time || 0;
      t.mistakes = rec.mistakes || 0;
      t.result = { time: t.elapsed, mistakes: t.mistakes, score: rec.score, save: { source: 'local' } };
      doneCount += 1;
      if (t.def.npc) world.setNpcResolved(t.def.npc, true);
      if (id === '101') {
        world.stations.A.screen.setData({ user: 'Jessa', subtitle: 'Status: Ready for calls' });
        world.stations.A.screen.setMode('desktop');
        world.stations.A.monitor.powerLed.set('blue');
      } else if (id === '102') {
        const B = world.stations.B;
        B.removeBadCable(() => {
          B.setNewCable('both');
          B.setNic(true);
          B.screen.setMode('portal');
        });
      } else if (id === '103') {
        world.stations.rack.setUplink('port4');
        world.stations.rack.setLeds('allGreen');
      } else if (id === '104') {
        const bench = world.stations.bench;
        bench.setEsd(true);
        bench.removeBadRam(() => bench.installGoodRam(() => bench.bootOk()));
      } else if (id === '105') {
        world.stations.C.screen.setMode('portal');
      }
    }

    const open = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
    this.say(`Welcome back, **{name}**! Resumed your shift with **${doneCount}/${DEFS.length}** tickets already resolved. 💪`);
    if (open.length) this.track(open[0].def.id, { silent: false });
    else this.changed();
  }

  /* ---------------- lifecycle ---------------- */

  start(mode = 'guided') {
    this.mode = mode;
    this.inventory = [];
    this.summaryPending = false;
    this.proHintUntil = 0;
    this.combo = 0;
    this.coffeeCount = 0;
    this.resetChaos();
    this.ctx.hud.setCombo(0);
    if (mode !== 'shift') this.clearSavedShift();
    this.ctx.bus.emit('inventory:changed', this.inventory);
    const name = this.ctx.state.playerName;

    if (mode === 'shift') {
      this.shiftWave = 0;
      this.shiftTotalScore = 0;
      this.shiftStreak = 0;
      this.startShiftWave();
      return;
    }

    this.ctx.world.resetAll();
    this.initTicketMap(DEFS.map((d) => d.id), { sla: false });
    this.say(`Welcome to **Alorika**, **${name}**! I’m **Sir Uncle Dags**, Senior Tech & your OJT mentor on Floor 3. 👋`);
    if (mode === 'pro') {
      this.say('**Pro Tech Mode** active (**×1.25 score bonus**)! Cyan hints and waypoints are hidden — diagnose faults on your own, tap **Request Hint** below, or press **G** for my OJT Guide.');
    } else {
      this.say(`We have **${DEFS.length} tickets** in today’s queue plus Training Center labs. Press **G** (or open **OJT Guide** on your phone) anytime for a step-by-step tutorial. Kaya mo ’yan! 💪`);
    }
    this.track('101', { silent: false });
  }

  startShiftWave() {
    this.shiftWave += 1;
    this.inventory = [];
    this.summaryPending = false;
    this.proHintUntil = 0;
    this.combo = 0;
    this.chaos = { active: null, nextAt: 22 + Math.random() * 14, waveElapsed: 0, brownoutLeft: 0 };
    if (this.ctx.world.setBrownout) this.ctx.world.setBrownout(1);
    if (this.ctx.world.setCracHot) this.ctx.world.setCracHot(false);
    this.ctx.hud.setCombo(0);
    this.ctx.workbench.forceExit();
    this.ctx.world.resetAll();
    this.ctx.bus.emit('inventory:changed', this.inventory);

    // Shuffle all 5 tickets and pick 3 urgent emergency tickets for this shift wave
    const pool = DEFS.map((d) => d.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const waveIds = pool.slice(0, 3);
    this.initTicketMap(waveIds, { sla: true });
    this.ctx.audio.ring();
    this.say(`🚨 **LIVE SHIFT — Wave ${this.shiftWave}**! Three urgent SLA tickets just dropped: **#${waveIds.join('**, **#')}**. Beat each SLA timer for a **+100 SLA bonus**!`);
    this.trackedId = null;
    this.track(waveIds[0], { silent: true });
    this.changed();
  }

  track(id, { silent = false } = {}) {
    const t = this.get(id);
    if (!t || t.status === 'resolved') return;
    const switching = this.trackedId && this.trackedId !== id;
    this.trackedId = id;
    this.proHintUntil = 0;
    if (!t.started) {
      t.started = true;
      t.status = 'progress';
      this.say(t.def.intro);
    } else if (switching && !silent) {
      this.toast(`Now tracking Ticket #${id}`, 'info');
    }
    this.ctx.bus.emit('ticket:tracked', id);
    this.changed();
  }

  ensureTracked(id) {
    const t = this.get(id);
    if (!t) return false;
    if (t.status !== 'resolved' && this.trackedId !== id) this.track(id);
    return true;
  }

  advance(t, calloutText = null) {
    t.step += 1;
    t.lastProgress = t.elapsed;
    this.proHintUntil = 0;
    this.combo += 1;
    this.ctx.hud.setCombo(this.combo);
    if (this.combo >= 2) {
      t.diagBonus = Math.min(100, t.diagBonus + 10);
      if (this.ctx.audio.comboChime) this.ctx.audio.comboChime(this.combo);
    }
    if (calloutText) this.callout(calloutText, 'ok');
    else if (this.combo === 5) this.callout('⚡ UNSTOPPABLE 5x STREAK!', 'ok');
    else if (this.combo >= 3) this.callout(`🔥 ${this.combo}x Clean Streak!`, 'ok');
    if (t.step >= t.def.steps.length) {
      this.resolve(t);
      return;
    }
    const step = this.stepOf(t);
    if (step.say && !this.isPro) this.say(step.say);
    this.changed();
  }

  mistake(t, key, text) {
    const now = performance.now();
    if (now - (this.cooldowns.get(key) || 0) < 2500) {
      this.ctx.audio.buzz();
      return;
    }
    this.cooldowns.set(key, now);
    t.mistakes += 1;
    this.combo = 0;
    this.ctx.hud.setCombo(0);
    this.ctx.audio.buzz();
    this.ctx.hud.flashMistake();
    this.callout('−125 Mistake', 'err');
    this.toast('Mistake! Sir Uncle Dags sent you a message.', 'error');
    this.say(text);
    this.changed();
  }

  update(dt) {
    if (!this.ctx.state.started || this.ctx.state.modalOpen) return;
    const t = this.tracked;
    if (this.proHintUntil > 0 && performance.now() > this.proHintUntil) {
      this.proHintUntil = 0;
      this.refresh();
    }
    if (!t || t.status === 'resolved') {
      this.ctx.hud.setTimer(t ? t.elapsed : 0, null);
      this.ctx.hud.setDistance(null);
      if (this.ctx.hud.setMood) this.ctx.hud.setMood(null);
      return;
    }
    t.elapsed += dt;
    const slaLeft = t.slaLimit != null ? Math.max(0, t.slaLimit - t.elapsed) : null;
    if (t.slaLimit != null && slaLeft === 0 && !t.slaBreached) {
      t.slaBreached = true;
      this.ctx.audio.buzz();
      this.toast(`SLA breached on #${t.def.id} — finish the repair to close the ticket!`, 'error');
    }
    this.ctx.hud.setTimer(t.elapsed, slaLeft);
    // Live customer satisfaction / urgency meter
    const par = PAR_TIMES[t.def.id] || 180;
    const ratio = t.elapsed / par;
    if (this.ctx.hud.setMood) {
      this.ctx.hud.setMood(ratio < 0.6 ? 'calm' : ratio < 0.9 ? 'waiting' : 'urgent');
    }
    if (t.def.npc && ratio >= 0.78 && !t.flags.nudged && !this.ctx.workbench.active) {
      t.flags.nudged = true;
      const firstName = t.def.employee.split(' ')[0];
      this.toast(`${firstName}: Hey IT, calls are queueing up — how’s Ticket #${t.def.id} looking?`, 'info');
    }
    if (this.isShift) this.updateChaos(dt);

    // Live distance readout to active target
    const wp = this.waypointFor(t);
    if (wp && !this.ctx.workbench.active && (!this.isPro || this.proHintUntil > 0)) {
      const p = this.ctx.player.pos;
      const dist = Math.hypot(wp.x - p.x, wp.z - p.z);
      this.ctx.hud.setDistance(dist);
    } else {
      this.ctx.hud.setDistance(null);
    }

    if (!this.isPro && t.elapsed - t.lastProgress > 50 && t.remindedStep !== t.step && !t.flags.busy) {
      t.remindedStep = t.step;
      const step = this.stepOf(t);
      this.say(`Need a hand? ${step.hint}`);
    }
  }

  /* ---------------- Live Shift chaos events ---------------- */

  resetChaos() {
    this.chaos = { active: null, nextAt: 0, waveElapsed: 0, brownoutLeft: 0 };
    if (this.ctx.world.setBrownout) this.ctx.world.setBrownout(1);
    if (this.ctx.world.setCracHot) this.ctx.world.setCracHot(false);
    if (this.ctx.hud.hideCountdown) this.ctx.hud.hideCountdown();
  }

  updateChaos(dt) {
    const ch = this.chaos;
    ch.waveElapsed += dt;
    if (ch.brownoutLeft > 0) {
      ch.brownoutLeft = Math.max(0, ch.brownoutLeft - dt);
      if (ch.brownoutLeft === 0) {
        if (this.ctx.world.setBrownout) this.ctx.world.setBrownout(1);
        this.ctx.audio.beep();
        this.toast('⚡ Utility power restored — UPS back online ✔', 'success');
      } else if (this.ctx.world.setBrownout) {
        const flick = ch.brownoutLeft > 3.5 ? 0.25 + 0.55 * (Math.sin(ch.waveElapsed * 38) > 0 ? 1 : 0) : 0.42 + 0.14 * Math.sin(ch.waveElapsed * 14);
        this.ctx.world.setBrownout(flick);
      }
    }
    if (ch.active && performance.now() > ch.active.expiresAt) {
      const kind = ch.active.type;
      ch.active = null;
      if (kind === 'crac' && this.ctx.world.setCracHot) this.ctx.world.setCracHot(false);
      this.toast(kind === 'crac' ? 'Backup blower cooled the Equipment Room CRAC back to 18°C.' : 'Facilities cleared the hallway printer jam.', 'info');
    }
    if (ch.nextAt > 0 && ch.waveElapsed >= ch.nextAt && !this.ctx.workbench.active) {
      ch.nextAt = 0; // at most one chaos event per shift wave
      const mod = this.shiftWave % 3;
      if (mod === 1) {
        ch.active = { type: 'printer', expiresAt: performance.now() + 28000 };
        if (this.ctx.audio.printerJam) this.ctx.audio.printerJam();
        this.callout('🖨️ SHIFT EVENT: Hallway Printer Jam (+75)', 'err');
        this.toast('Floor 3 Shared Printer jammed (Hallway SE)! Clear it within 28s for +75 Shift Bonus!', 'error');
      } else if (mod === 2) {
        ch.brownoutLeft = 5.5;
        if (this.ctx.audio.brownout) this.ctx.audio.brownout();
        this.callout('⚡ FLOOR 3 BROWNOUT — UPS ON BATTERY', 'err');
        this.toast('Power sag on Floor 3! Backup UPS holding steady — keep closing tickets!', 'info');
      } else {
        ch.active = { type: 'crac', expiresAt: performance.now() + 30000 };
        if (this.ctx.world.setCracHot) this.ctx.world.setCracHot(true);
        if (this.ctx.audio.buzz) this.ctx.audio.buzz();
        this.callout('🌡️ CRAC OVERHEAT 34°C! (+75)', 'err');
        this.toast('Equipment Room CRAC spiked to 34°C! Reset the cooling unit within 30s for +75 Shift Bonus!', 'error');
      }
    }
  }

  /* ---------------- interactive Sir Uncle Dags quick-replies ---------------- */

  handleChatReply(kind) {
    const t = this.tracked;
    const playerMsg = {
      hint: this.isPro ? 'Request a hint (−50 pts) 💡' : 'Give me a hint 💡',
      symptom: 'Summarize the symptoms 🔍',
      rule: 'What IT rule applies here? 📘',
      ack: 'Got it, Sir Uncle Dags! On it 💪'
    }[kind];
    if (playerMsg) this.ctx.bus.emit('chat:user', { text: playerMsg });

    if (kind === 'ack') {
      this.say('That’s the spirit! Ping me here anytime you need backup. 👍');
      return;
    }
    if (!t || t.status === 'resolved') {
      const left = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
      this.say(left.length ? `Open the **Tickets** app and track **#${left[0].def.id}** next.` : 'All tickets are resolved! Grab a coffee, you crushed it! ☕');
      return;
    }
    if (kind === 'symptom') {
      this.say(`**#${t.def.id} (${t.def.title})** — ${t.def.symptom}`);
      return;
    }
    if (kind === 'rule') {
      this.say(`📘 **Golden Rule**: ${t.def.rule}`);
      return;
    }
    if (kind === 'hint') {
      if (this.isPro) {
        t.hintsUsed += 1;
        this.proHintUntil = performance.now() + 14000;
        this.callout('Hint Active (14s)', 'info');
        this.say(`💡 Hint unlocked for 14 s (−50 pts): ${this.stepOf(t).hint}`);
        this.changed();
      } else {
        this.say(`Ticket **#${t.def.id}** — ${this.stepOf(t).hint}`);
      }
    }
  }

  /* ---------------- interactive tools (Cable Tester + IT Terminal) ---------------- */

  openCableTester() {
    const wb = this.ctx.workbench;
    if (!wb.active || (wb.station !== 'B' && wb.station !== 'C')) {
      this.toast('Use the Cable Tester at Cubicle B or Ken’s workstation in Cubicle A.', 'info');
      return;
    }
    if (wb.station === 'B') {
      const t = this.get('102');
      const B = this.ctx.world.stations.B;
      const isGood = B.newCableState === 'both';
      const isBad = !isGood && t && (this.stepKey(t) === 'diagnose' || this.stepKey(t) === 'remove');
      if (!isGood && !isBad) {
        this.toast('No cable currently attached to test — install the new Cat6 first.', 'info');
        return;
      }
      this.ctx.hud.showCableTester({
        label: isBad ? 'Cubicle B — Red Patch Cable' : 'Cubicle B — New Blue Cat6',
        pins: isBad ? [1, 1, 0, 1, 1, -1, 1, 1] : [1, 1, 1, 1, 1, 1, 1, 1],
        summary: isBad ? 'FAIL: Pin 3 OPEN, Pin 6 SHORT (Pair 3/6 damaged) — Replace cable!' : 'PASS: T568B Straight-Through 1000BASE-T OK!',
        onDone: () => {
          if (isBad && t && !t.flags.testedBad) {
            t.flags.testedBad = true;
            t.diagBonus = Math.min(100, t.diagBonus + 50);
            this.callout('+50 Cable Tester Bonus', 'ok');
            this.toast('Cable tester confirmed: Pair 3/6 fault (+50 bonus!)', 'success');
          }
        }
      });
      return;
    }
    if (wb.station === 'C') {
      const t = this.get('105');
      this.ctx.hud.showCableTester({
        label: 'Cubicle A (Ken) — Blue Cat6 Patch',
        pins: [1, 1, 1, 1, 1, 1, 1, 1],
        summary: 'PASS: All 8 pins T568B OK — Layer 1 physical cable is healthy!',
        onDone: () => {
          if (t && !t.flags.testedC) {
            t.flags.testedC = true;
            t.diagBonus = Math.min(100, t.diagBonus + 50);
            this.callout('+50 Layer 1 Verified', 'ok');
            if (this.stepKey(t) === 'checkLayer1') this.advance(t);
          }
        }
      });
    }
  }

  openTerminal() {
    const t = this.get('105');
    if (!t) {
      this.toast('Ken’s PC is operating normally right now.', 'info');
      return;
    }
    if (t.status === 'resolved') {
      this.toast('Ken’s network is already online (10.20.4.118 · 2 ms ping). ✔', 'success');
      return;
    }
    this.ensureTracked('105');
    const step = this.stepKey(t);
    if (step === 'checkLayer1') {
      this.toast('Check Layer 1 first — switch to Back Panel View and inspect the RJ45 link LED!', 'info');
      this.say('Remember OSI order: check **Layer 1** in **Back Panel View** (click the RJ45 port) before running terminal commands.');
      return;
    }
    if (step !== 'terminal') return;
    this.ctx.hud.showTerminal(t, {
      onCommand: (raw) => this.runTerminalCommand(t, raw)
    });
  }

  runTerminalCommand(t, raw) {
    const cmd = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    const f = t.flags;
    this.ctx.audio.keyClick();

    if (cmd === 'help' || cmd === '?') {
      return {
        lines: [
          'Available diagnostic commands:',
          '  ipconfig                  Inspect current IPv4 & gateway',
          '  ipconfig /flushdns        Clear stale DNS resolver cache',
          '  ipconfig /renew           Request a fresh DHCP lease',
          '  ping portal.alorika.local Verify connectivity to CRM portal'
        ],
        tone: 'info'
      };
    }

    if (cmd.startsWith('shutdown') || cmd === 'del' || cmd.startsWith('format')) {
      this.mistake(t, 'cmd-danger', 'Whoa! Don’t shut down or wipe an agent’s PC for a DNS issue — use **ipconfig** and **ping** instead!');
      return { lines: ['[BLOCKED] Destructive command rejected by Alorika IT Policy.'], tone: 'err' };
    }

    if (cmd === 'ipconfig' || cmd === 'ipconfig /all') {
      f.cmdIp = true;
      if (!f.cmdRenew) {
        return {
          lines: [
            'Ethernet adapter Ethernet0:',
            '   Media State . . . . . . . . . : Media connected (1 Gbps)',
            '   Autoconfiguration IPv4 Address: 169.254.88.14 (APIPA - No DHCP!)',
            '   Subnet Mask . . . . . . . . . : 255.255.0.0',
            '   Default Gateway . . . . . . . : (none)',
            '   DNS Cache Status  . . . . . . : STALE / POISONED'
          ],
          tone: 'warn'
        };
      }
      return {
        lines: [
          'Ethernet adapter Ethernet0:',
          '   Media State . . . . . . . . . : Media connected (1 Gbps)',
          '   IPv4 Address. . . . . . . . . : 10.20.4.118 (Preferred)',
          '   Subnet Mask . . . . . . . . . : 255.255.255.0',
          '   Default Gateway . . . . . . . : 10.20.4.1',
          '   DNS Servers . . . . . . . . . : 10.20.4.10'
        ],
        tone: 'ok'
      };
    }

    if (cmd === 'ipconfig /flushdns' || cmd === 'flushdns') {
      f.cmdFlush = true;
      this.ctx.audio.beep();
      return {
        lines: [
          'Windows IP Configuration',
          'Successfully flushed the DNS Resolver Cache. ✔'
        ],
        tone: 'ok'
      };
    }

    if (cmd === 'ipconfig /release') {
      f.cmdRenew = false;
      return {
        lines: ['DHCP lease released. Run `ipconfig /renew` to obtain a fresh corporate IP.'],
        tone: 'warn'
      };
    }

    if (cmd === 'ipconfig /renew' || cmd === 'renew') {
      f.cmdRenew = true;
      this.ctx.audio.beep();
      return {
        lines: [
          'Contacting DHCP server 10.20.4.1...',
          'IPv4 Address assigned: 10.20.4.118 (Subnet 255.255.255.0)',
          'Default Gateway: 10.20.4.1 · DNS: 10.20.4.10 ✔'
        ],
        tone: 'ok'
      };
    }

    if (cmd.startsWith('ping')) {
      if (f.cmdPing) {
        return {
          lines: ['Connectivity already verified (2 ms to portal.alorika.local) — closing terminal…'],
          tone: 'ok'
        };
      }
      if (!f.cmdFlush || !f.cmdRenew) {
        const missing = !f.cmdFlush && !f.cmdRenew ? 'Flush DNS (`ipconfig /flushdns`) and renew DHCP (`ipconfig /renew`) first.' : !f.cmdFlush ? 'Run `ipconfig /flushdns` first to clear the stale DNS entry.' : 'Run `ipconfig /renew` first to drop the 169.254.x.x APIPA address.';
        return {
          lines: [
            'Ping request could not find host portal.alorika.local.',
            `Hint: ${missing}`
          ],
          tone: 'err'
        };
      }
      f.cmdPing = true;
      if (f.cmdIp) t.diagBonus = Math.min(100, t.diagBonus + 50);
      this.ctx.audio.bootUp();
      setTimeout(() => {
        this.ctx.hud.closeTerminal();
        this.ctx.world.stations.C.screen.setMode('portal');
        this.advance(t, 'DNS & DHCP Restored ✔');
      }, 950);
      return {
        lines: [
          'Pinging portal.alorika.local [10.20.4.10] with 32 bytes of data:',
          'Reply from 10.20.4.10: bytes=32 time=2ms TTL=64',
          'Reply from 10.20.4.10: bytes=32 time=1ms TTL=64',
          'Reply from 10.20.4.10: bytes=32 time=2ms TTL=64',
          'Packets: Sent = 3, Received = 3, Lost = 0 (0% loss) ✔'
        ],
        tone: 'ok',
        done: true
      };
    }

    return {
      lines: [`'${raw.trim()}' is not recognized. Type 'help' or click a quick command below.`],
      tone: 'warn'
    };
  }

  /* ---------------- dispatch ---------------- */

  handle(action) {
    if (!this.ctx.state.started || this.ctx.state.modalOpen || this.summaryPending) return;
    switch (action) {
      case 'npc:marco': this.talkToMarco(); return;
      case 'npc:jessa': this.talkToEmployee('101', 'Jessa'); return;
      case 'npc:paolo': this.talkToEmployee('102', 'Paolo'); return;
      case 'npc:ken': this.talkToEmployee('105', 'Ken'); return;
      case 'ojt:desk':
        this.ctx.phone.openApp('tickets');
        return;
      case 'deco:coffee':
        this.coffeeCount += 1;
        this.ctx.audio.coffeeBoost();
        this.ctx.player.applyCoffeeBoost(30);
        if (this.coffeeCount >= 3) {
          this.ctx.player.applyCaffeineJitter(12);
          this.callout('☕⚡ CAFFEINE OVERDRIVE!', 'info');
          this.toast('Too much kapeng barako! Hands are shaking — easy on the espresso!', 'info');
        } else {
          this.callout('☕ Espresso Sprint +35% (30s)', 'info');
          this.toast('☕ Kapeng barako boost! +35% movement speed for 30 seconds!', 'success');
        }
        return;
      case 'deco:printer':
        if (this.chaos.active && this.chaos.active.type === 'printer') {
          this.chaos.active = null;
          this.shiftTotalScore += 75;
          const tr = this.tracked;
          if (tr && tr.status !== 'resolved') tr.diagBonus = Math.min(100, tr.diagBonus + 75);
          this.ctx.audio.chime();
          if (this.ctx.world.spawnConfetti) this.ctx.world.spawnConfetti({ x: 9.4, y: 1.1, z: 1.48 });
          this.callout('🖨️ Paper Jam Cleared! +75 Bonus', 'ok');
          this.toast('Hallway printer cleared — Floor 3 cheers! (+75 Shift Bonus)', 'success');
          this.say('Quick save on the Floor 3 printer! That saved us an escalation. 🖨️👏');
          return;
        }
        if (this.ctx.audio.printerJam) this.ctx.audio.printerJam();
        this.callout('⚠ PC LOAD LETTER', 'err');
        this.toast('Floor 3 printer jammed — good thing nobody filed a ticket for it yet!', 'info');
        return;
      case 'deco:water':
        if (this.ctx.audio.waterPour) this.ctx.audio.waterPour();
        if (this.ctx.player.jitterLeft > 0) {
          this.ctx.player.jitterLeft = 0;
          this.coffeeCount = 0;
          this.callout('💧 Hydrated · Jitters Calmed', 'ok');
          this.toast('💧 Ice-cold water calmed the caffeine jitters — sprint boost stays active!', 'success');
        } else {
          this.callout('💧 Stay Hydrated', 'info');
          this.toast('💧 Crisp cold water! Staying sharp on Floor 3.', 'info');
        }
        return;
      case 'deco:whiteboard':
        this.ctx.audio.tap();
        this.ctx.hud.openModal('#whiteboard-modal');
        return;
      case 'deco:crac':
        if (this.chaos.active && this.chaos.active.type === 'crac') {
          this.chaos.active = null;
          if (this.ctx.world.setCracHot) this.ctx.world.setCracHot(false);
          this.shiftTotalScore += 75;
          const tr = this.tracked;
          if (tr && tr.status !== 'resolved') tr.diagBonus = Math.min(100, tr.diagBonus + 75);
          if (this.ctx.audio.coolWhoosh) this.ctx.audio.coolWhoosh();
          this.ctx.audio.chime();
          if (this.ctx.world.spawnConfetti) this.ctx.world.spawnConfetti({ x: 11.0, y: 1.4, z: -9.2 });
          this.callout('❄️ CRAC Reset · 18°C! +75 Bonus', 'ok');
          this.toast('Equipment Room cooling restored to 18°C! (+75 Shift Bonus)', 'success');
          this.say('Nice save on the CRAC unit — the racks stay frosty at 18°C! ❄️👏');
          return;
        }
        if (this.ctx.audio.coolWhoosh) this.ctx.audio.coolWhoosh();
        this.toast('CRAC Cooling Unit: 18°C · Humidity 45% — Equipment Room nominal ❄️', 'info');
        return;
      case 'deco:corkboard': {
        this.ctx.audio.tap();
        const memos = [
          '📌 Memo: Rumor has it 7 yellow rubber ducks are hiding around Floor 3…',
          '📌 Memo: Click Alorika TV in the IT Hub to play Tech Trivia in Theater Mode!',
          '📌 Memo: Cat6 cables you crimp at the RJ45 Station earn a +50 Craft Bonus in Ticket #102!',
          '📌 Memo: Too much Kapeng Barako? Sip cold water next to the coffee bar to calm your hands!',
          '📌 Memo: Press the backquote key (`) anytime for the live FPS & draw-call monitor.',
          `📌 Memo: Press J to check all ${this.ctx.achievements?.all?.length || 23} Floor 3 achievements!`
        ];
        this.toast(memos[this.corkIndex % memos.length], 'info', 4200);
        this.corkIndex += 1;
        return;
      }
      case 'deco:sofa':
        this.ctx.audio.tap();
        this.toast('No power naps on Day 1, OJT! Grab a Kapeng Barako at the Fuel Station instead ☕', 'info');
        return;
      case 'A:inspect': this.enterStation('A'); return;
      case 'B:inspect': this.enterStation('B'); return;
      case 'C:inspect': this.enterStation('C'); return;
      case 'rack:inspect': this.enterStation('rack'); return;
      case 'bench:inspect': this.enterStation('bench'); return;
      case 'store:spare': this.takeSpare(); return;
      case 'store:cat6': this.takeCat6(); return;
      case 'store:ram': this.takeRam(); return;
      case 'store:bin': this.useBin(); return;
      case 'crimp:crate': {
        const t102 = this.get('102');
        const made = this.ctx.training?.crimper?.stats?.made || 0;
        if (t102 && this.stepKey(t102) === 'swap' && !t102.flags.cat6 && made > 0) {
          this.equipHandmadeCat6(t102);
        }
        return;
      }
      default: break;
    }
    if (action.startsWith('A:')) this.handle101(action);
    else if (action.startsWith('B:')) this.handle102(action);
    else if (action.startsWith('rack:')) this.handle103(action);
    else if (action.startsWith('bench:')) this.handle104(action);
    else if (action.startsWith('C:')) this.handle105(action);
  }

  enterStation(key) {
    const id = { A: '101', B: '102', rack: '103', bench: '104', C: '105' }[key];
    if (this.get(id)) this.ensureTracked(id);
    this.ctx.workbench.enter(key);
  }

  onWorkbenchEnter(stationKey) {
    const id = { A: '101', B: '102', rack: '103', bench: '104', C: '105' }[stationKey];
    const t = this.get(id);
    if (t && t.status !== 'resolved' && this.stepKey(t) === 'inspect') {
      if (id === '104') this.ctx.audio.postFail();
      this.advance(t);
    } else {
      this.refresh();
    }
  }

  onWorkbenchView(stationKey, view) {
    if (stationKey === 'B' && view === 'back') {
      const t = this.get('102');
      if (t && this.stepKey(t) === 'diagnose') {
        this.advance(t, 'Layer 1 Inspected');
        return;
      }
    }
    this.refresh();
  }

  talkToMarco() {
    this.ctx.phone.openApp('chat');
    const t = this.tracked;
    if (!t || t.status === 'resolved') {
      const left = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
      this.say(left.length ? `Pick your next ticket in the **Tickets** app — #${left[0].def.id} is still open.` : 'All tickets are closed. Go grab a coffee, you earned it! ☕');
      return;
    }
    if (this.isPro) {
      this.say(`You’re in **Pro Mode** on **#${t.def.id}** — tap **Summarize symptoms** for free, **Request hint (−50 pts)**, or **Show Me Step-by-Step** below.`);
    } else {
      this.say(`Ticket **#${t.def.id}** — ${this.stepOf(t).hint} Tap **Show Me Step-by-Step** (or press **G**) if you want a visual walkthrough!`);
    }
  }

  talkToEmployee(id, fallbackName) {
    const t = this.get(id);
    if (!t) {
      this.toast(`${fallbackName}: Everything on my desk is running smoothly this shift! 👍`, 'info');
      return;
    }
    const name = t.def.employee.split(' ')[0];
    if (t.status === 'resolved') this.toast(t.def.thanks, 'success');
    else if (!t.started) this.toast(`${name}: Hi! Are you from IT? I submitted Ticket #${id}…`, 'info');
    else this.toast(`${name}: Thanks for helping! I’ll wait here. 🙏`, 'info');
  }

  /* ---------------- storage room ---------------- */

  takeSpare() {
    const t = this.get('101');
    const { storage } = this.ctx.world;
    if (storage.spareTaken) return;
    if (!t || this.stepKey(t) !== 'swap') {
      this.toast('That spare monitor is reserved for Ticket #101 — you’ll need it after removing the faulty one.', 'info');
      return;
    }
    this.ensureTracked('101');
    this.ctx.audio.pickup();
    storage.takeSpare();
    this.addItem('spareMonitor');
    t.flags.spare = true;
    this.checkSwap101(t);
  }

  equipHandmadeCat6(t) {
    this.ensureTracked('102');
    this.ctx.audio.pickup();
    if (!this.ctx.world.storage.cat6Taken) this.ctx.world.storage.takeCat6();
    this.addItem('cat6');
    t.flags.cat6 = true;
    t.flags.usedHandmade = true;
    t.diagBonus = Math.min(100, t.diagBonus + 50);
    this.callout('🔌 Handmade Cat6! (+50 Craft Bonus)', 'ok');
    this.toast('Equipped your handmade Cat6 cable from the RJ45 Lab! (+50 bonus)', 'success');
    this.say('Using a Cat6 cable you crimped yourself at the **RJ45 Station**?! Now **that’s** real IT craftsmanship! 🔌💪');
    this.checkSwap102(t);
  }

  takeCat6() {
    const t = this.get('102');
    const { storage } = this.ctx.world;
    if (storage.cat6Taken) return;
    if (!t || this.stepKey(t) !== 'swap') {
      this.toast('Spare Cat6 cables — only take one when a ticket needs it.', 'info');
      return;
    }
    const made = this.ctx.training?.crimper?.stats?.made || 0;
    if (made > 0) {
      this.equipHandmadeCat6(t);
      return;
    }
    this.ensureTracked('102');
    this.ctx.audio.pickup();
    storage.takeCat6();
    this.addItem('cat6');
    t.flags.cat6 = true;
    this.checkSwap102(t);
  }

  takeRam() {
    const t = this.get('104');
    const { storage } = this.ctx.world;
    if (storage.ramTaken) return;
    if (!t || this.stepKey(t) !== 'swap') {
      this.toast('Tested 8GB DDR4 RAM — reserved for Ticket #104 after removing the faulty stick.', 'info');
      return;
    }
    this.ensureTracked('104');
    this.ctx.audio.pickup();
    storage.takeRam();
    this.addItem('spareRam');
    t.flags.ram = true;
    this.checkSwap104(t);
  }

  useBin() {
    const { storage } = this.ctx.world;
    const disposed = [];
    if (this.hasItem('faultyMonitor')) {
      this.removeItem('faultyMonitor');
      storage.binAdd('monitor');
      disposed.push('101');
    }
    if (this.hasItem('damagedCable')) {
      this.removeItem('damagedCable');
      storage.binAdd('cable');
      disposed.push('102');
    }
    if (this.hasItem('faultyRam')) {
      this.removeItem('faultyRam');
      storage.binAdd('ram');
      disposed.push('104');
    }
    if (!disposed.length) {
      this.toast('RMA / E-Waste bin: defective parts go here. You’re not carrying any.', 'info');
      return;
    }
    this.ctx.audio.drop();
    for (const id of disposed) {
      const t = this.get(id);
      if (!t) continue;
      if (id === '101') {
        this.toast('Faulty monitor tagged for RMA ✔', 'success');
        t.flags.rma = true;
        this.checkSwap101(t);
      } else if (id === '102') {
        this.toast('Damaged cable disposed as e-waste ✔', 'success');
        t.flags.disposed = true;
        this.checkSwap102(t);
      } else if (id === '104') {
        this.toast('Scorched DDR4 stick tagged for RMA ✔', 'success');
        t.flags.rmaRam = true;
        this.checkSwap104(t);
      }
    }
  }

  checkSwap101(t) {
    if (this.stepKey(t) !== 'swap') return;
    if (t.flags.rma && t.flags.spare) {
      this.advance(t, 'Spare Monitor Ready');
    } else {
      if (!this.isPro) {
        if (t.flags.spare) this.say('Got the spare 👍 Don’t forget to drop the faulty unit in the **RMA bin** first.');
        else this.say('Logged for RMA. Now grab the **Spare 24" Monitor** from the shelf.');
      }
      this.changed();
    }
  }

  checkSwap102(t) {
    if (this.stepKey(t) !== 'swap') return;
    if (t.flags.disposed && t.flags.cat6) {
      this.advance(t, 'New Cat6 Ready');
    } else {
      if (!this.isPro) {
        if (t.flags.cat6) this.say('Good cable. Now dispose of the damaged one in the **RMA / E-Waste bin**.');
        else this.say('Disposed properly. Now grab a blue **Cat6** cable from the shelf.');
      }
      this.changed();
    }
  }

  checkSwap104(t) {
    if (this.stepKey(t) !== 'swap') return;
    if (t.flags.rmaRam && t.flags.ram) {
      this.advance(t, 'Spare DDR4 Ready');
    } else {
      if (!this.isPro) {
        if (t.flags.ram) this.say('Got the spare DDR4 👍 Don’t forget to drop the scorched RAM in the **RMA bin**.');
        else this.say('Faulty RAM logged for RMA. Now grab the **Spare 8GB DDR4 RAM** on top of the RAM crate.');
      }
      this.changed();
    }
  }

  /* ---------------- Ticket #101: Faulty Monitor ---------------- */

  handle101(action) {
    const t = this.get('101');
    const A = this.ctx.world.stations.A;
    const { audio } = this.ctx;
    if (!t || t.status === 'resolved') {
      this.toast('Jessa’s monitor is working perfectly. ✔', 'success');
      return;
    }
    this.ensureTracked('101');
    if (t.flags.busy) return;
    const step = this.stepKey(t);

    switch (action) {
      case 'A:monitor': {
        if (!A.monitorMounted) return;
        if (step === 'unplug') {
          this.mistake(t, 'remove-early', 'WAIT! ✋ Never pull a monitor off its stand while cables are still attached — you can damage the ports or yank the power cord. Unplug **both** cables first.');
          return;
        }
        if (step === 'remove') {
          t.flags.busy = true;
          audio.pickup();
          A.removeMonitor(() => {
            t.flags.busy = false;
            this.addItem('faultyMonitor');
            this.advance(t, 'Monitor Unmounted');
          });
          return;
        }
        if (step === 'reconnect' || step === 'power') this.toast('The new monitor is mounted securely.', 'info');
        return;
      }
      case 'A:hdmi':
      case 'A:power-cable': {
        const name = action === 'A:hdmi' ? 'hdmi' : 'power';
        const label = name === 'hdmi' ? 'HDMI' : 'Power';
        const state = A.cableState[name];
        if (step === 'unplug' && state === 'plugged') {
          A.setCable(name, 'dangling');
          audio.unplug();
          this.toast(`${label} cable unplugged`, 'success');
          if (A.cableState.hdmi === 'dangling' && A.cableState.power === 'dangling') this.advance(t, 'Cables Disconnected ✔');
          else this.changed();
          return;
        }
        if (step === 'reconnect' && state === 'dangling') {
          A.setCable(name, 'plugged');
          audio.click();
          this.toast(`${label} cable connected — click!`, 'success');
          if (A.cableState.hdmi === 'plugged' && A.cableState.power === 'plugged') this.advance(t, 'Cables Seated ✔');
          else this.changed();
          return;
        }
        if (state === 'dangling') this.toast('Mount the new monitor before reconnecting cables.', 'info');
        else this.toast(`${label} cable is firmly seated.`, 'info');
        return;
      }
      case 'A:stand': {
        if (step !== 'mount') {
          this.toast(A.monitorMounted ? 'The desk stand is holding the monitor.' : 'Empty stand — the spare monitor goes here.', 'info');
          return;
        }
        if (!this.hasItem('spareMonitor')) {
          this.toast('You need the Spare 24" Monitor from the Equipment Room.', 'info');
          return;
        }
        t.flags.busy = true;
        this.removeItem('spareMonitor');
        audio.click();
        A.mountMonitor(() => {
          t.flags.busy = false;
          this.advance(t, 'New Monitor Mounted');
        });
        return;
      }
      case 'A:powerbtn': {
        if (step === 'power') {
          t.flags.busy = true;
          A.pressPowerButton();
          audio.beep();
          A.monitor.powerLed.set('blue');
          A.screen.setMode('boot', {
            duration: 2.6,
            onDone: () => {
              A.screen.setData({ user: 'Jessa', subtitle: 'Status: Ready for calls' });
              A.screen.setMode('desktop');
              audio.bootUp();
              t.flags.busy = false;
              this.advance(t, 'Display Online ✔');
            }
          });
          this.changed();
          return;
        }
        if (step === 'reconnect') {
          A.pressPowerButton();
          this.mistake(t, 'power-early', 'Nothing happens — there’s no power or signal yet! Reconnect **HDMI** and **Power** before pressing the button.');
          return;
        }
        A.pressPowerButton();
        audio.beep();
        this.toast('Power-cycling won’t fix a dead panel. The monitor needs replacing.', 'info');
        return;
      }
      case 'A:pc':
        this.toast('Jessa’s PC is fine — the fault is in the display panel itself.', 'info');
        return;
      default:
    }
  }

  /* ---------------- Ticket #102: No Internet ---------------- */

  handle102(action) {
    const t = this.get('102');
    const B = this.ctx.world.stations.B;
    const { audio } = this.ctx;
    if (!t || t.status === 'resolved') {
      this.toast('Paolo’s connection is rock solid now. ✔', 'success');
      return;
    }
    this.ensureTracked('102');
    if (t.flags.busy) return;
    const step = this.stepKey(t);

    switch (action) {
      case 'B:monitor':
        this.toast(step === 'diagnose' ? 'The browser can’t reach the network. Check the back of the PC.' : 'Paolo’s monitor.', 'info');
        return;
      case 'B:pc':
        this.toast(step === 'diagnose' ? 'Switch to the Back Panel View to see the ports (press V).' : 'Paolo’s PC tower.', 'info');
        return;
      case 'B:badcable': {
        if (step === 'remove' || step === 'diagnose') {
          if (step === 'diagnose') t.step += 1;
          t.flags.busy = true;
          audio.unplug();
          B.removeBadCable(() => {
            t.flags.busy = false;
            this.addItem('damagedCable');
            this.advance(t, 'Damaged Cable Removed');
          });
        }
        return;
      }
      case 'B:nic':
      case 'B:jack': {
        const end = action === 'B:nic' ? 'nic' : 'jack';
        if (step === 'diagnose' || step === 'remove') {
          this.mistake(t, 'connect-early', 'Hold on! That damaged red cable is still there. Remove it first — a frayed cable means intermittent drops and angry customers.');
          return;
        }
        if (step === 'swap') {
          if (!this.hasItem('cat6')) this.toast('You need a new Cat6 cable from the Equipment Room.', 'info');
          else this.toast('Dispose of the damaged cable in the RMA bin first.', 'info');
          return;
        }
        if (step !== 'connect') return;
        if (t.flags[end]) {
          this.toast('That end is already connected.', 'info');
          return;
        }
        t.flags[end] = true;
        if (this.hasItem('cat6')) this.removeItem('cat6');
        audio.click();
        const both = t.flags.nic && t.flags.jack;
        B.setNewCable(both ? 'both' : end);
        this.toast(end === 'nic' ? 'Click! Plugged into the PC’s RJ45 port.' : 'Click! Plugged into the wall jack.', 'success');
        if (!both) {
          if (!this.isPro) this.say(end === 'nic' ? 'Nice and snug. Now the other end into the **wall jack**.' : 'Wall side done. Now the **RJ45 port** on the PC.');
          this.changed();
          return;
        }
        t.flags.busy = true;
        B.setNic(true);
        this.changed();
        setTimeout(() => {
          B.screen.setMode('portal');
          audio.beep();
          t.flags.busy = false;
          this.advance(t, 'Link UP · 1 Gbps ✔');
        }, 1300);
        return;
      }
      case 'B:newcable':
        this.toast('Cat6 cable seated. ✔', 'info');
        return;
      default:
    }
  }

  /* ---------------- Ticket #103: Switch reset ---------------- */

  handle103(action) {
    const t = this.get('103');
    const rack = this.ctx.world.stations.rack;
    const { audio, hud } = this.ctx;
    if (!t || t.status === 'resolved') {
      this.toast('ALK-SW01 is healthy — all links up. ✔', 'success');
      return;
    }
    this.ensureTracked('103');
    if (t.flags.busy) return;
    const step = this.stepKey(t);

    switch (action) {
      case 'rack:power': {
        if (step === 'powerOff') {
          rack.setPower(false);
          rack.setLeds('off');
          audio.powerDown();
          audio.setServerFans(false);
          this.advance(t, 'Power OFF — Draining');
          hud.showCountdown(2, () => {
            audio.tick();
            this.advance(t, 'Discharge Complete');
          }, () => audio.tick());
          return;
        }
        if (step === 'wait') {
          this.mistake(t, 'early-on', 'Too early! ⏱ Give it the full **2 seconds** so the capacitors drain and the switch does a proper cold reset.');
          return;
        }
        if (step === 'powerOn') {
          t.flags.busy = true;
          rack.setPower(true);
          rack.setLeds('booting');
          audio.bootUp();
          audio.setServerFans(true);
          this.changed();
          setTimeout(() => {
            rack.setLeds('noUplink');
            t.flags.busy = false;
            this.advance(t, 'Switch Booted');
          }, 1600);
          return;
        }
        if (step === 'uplink') {
          this.mistake(t, 'power-again', 'Don’t power it off again — it just booted! Now reseat the **uplink cable** into Port 4.');
        }
        return;
      }
      case 'rack:uplink': {
        if (step === 'powerOff' || step === 'wait' || step === 'powerOn') {
          this.mistake(t, 'uplink-early', 'Follow the procedure: **power cycle first** (OFF → wait → ON), then reseat the uplink.');
          return;
        }
        if (step === 'uplink' && !t.flags.held) {
          t.flags.held = true;
          rack.setUplink('held');
          audio.pickup();
          this.toast('Holding the uplink cable — now click Port 4.', 'info');
          this.changed();
        } else if (t.flags.held) {
          this.toast('Click Port 4 to snap the cable in.', 'info');
        }
        return;
      }
      case 'rack:port:4': {
        if (step !== 'uplink') {
          this.toast('Port 4 is the uplink port.', 'info');
          return;
        }
        if (!t.flags.held) {
          this.toast('Grab the loose yellow uplink cable first.', 'info');
          return;
        }
        t.flags.busy = true;
        rack.setUplink('port4');
        audio.click();
        this.changed();
        setTimeout(() => {
          rack.setLeds('allGreen');
          audio.beep();
          t.flags.busy = false;
          this.advance(t, 'Uplink Restored ✔');
        }, 700);
        return;
      }
      case 'rack:port:8': {
        if (step === 'uplink' && t.flags.held) {
          this.mistake(t, 'wrong-port', 'That’s **Port 8**, an unused access port. The uplink belongs in **Port 4** — check the orange 4↑ label.');
        } else {
          this.toast('Port 8 — unused.', 'info');
        }
        return;
      }
      default:
    }
  }

  /* ---------------- Ticket #104: ESD Bench RAM Swap ---------------- */

  handle104(action) {
    const t = this.get('104');
    const bench = this.ctx.world.stations.bench;
    const { audio } = this.ctx;
    if (!t || t.status === 'resolved') {
      this.toast('Mika’s PC passed POST — 16 GB DDR4 verified! ✔', 'success');
      return;
    }
    this.ensureTracked('104');
    if (t.flags.busy) return;
    const step = this.stepKey(t);

    switch (action) {
      case 'bench:monitor':
        if (step !== 'bootTest') audio.postFail();
        this.toast('BIOS Diagnostic: 3 short beeps = DRAM failure in DIMM Slot A1.', 'info');
        return;
      case 'bench:esd':
        if (step === 'esd') {
          bench.setEsd(true);
          audio.click();
          this.toast('ESD Grounding Strap clipped — static-safe! ✔', 'success');
          this.advance(t, 'ESD Grounded ⚡');
        } else {
          this.toast('You are safely grounded to the ESD mat. ✔', 'info');
        }
        return;
      case 'bench:panel':
        if (step === 'esd') {
          audio.spark();
          this.mistake(t, 'no-esd', 'ZAP! ⚡ Never open a PC case without grounding yourself first — clip on the blue **ESD Grounding Strap** on the mat!');
          return;
        }
        if (step === 'openCase') {
          t.flags.busy = true;
          audio.screw();
          bench.setPanel(true, () => {
            t.flags.busy = false;
            this.advance(t, 'Side Panel Open');
          });
          return;
        }
        if (step === 'closeCase') {
          t.flags.busy = true;
          audio.screw();
          bench.setPanel(false, () => {
            t.flags.busy = false;
            this.advance(t, 'Case Sealed ✔');
          });
          return;
        }
        this.toast(bench.panelOpen ? 'Leave the panel open until the new RAM is installed.' : 'Side panel secured.', 'info');
        return;
      case 'bench:badram':
        if (step === 'esd' || step === 'openCase') {
          audio.spark();
          this.mistake(t, 'ram-early', 'Ground yourself with the ESD strap and remove the side panel first!');
          return;
        }
        if (step === 'unseatRam') {
          t.flags.busy = true;
          audio.ramClick();
          bench.removeBadRam(() => {
            t.flags.busy = false;
            this.addItem('faultyRam');
            this.advance(t, 'Faulty RAM Removed');
          });
        }
        return;
      case 'bench:slot':
        if (step === 'installRam') {
          if (!this.hasItem('spareRam')) {
            this.toast('Grab the Spare 8GB DDR4 RAM from the IT Spares shelf first.', 'info');
            return;
          }
          t.flags.busy = true;
          this.removeItem('spareRam');
          audio.ramClick();
          bench.installGoodRam(() => {
            t.flags.busy = false;
            this.advance(t, '8GB DDR4 Seated ✔');
          });
          return;
        }
        if (step === 'unseatRam') this.toast('Click the red faulty DDR4 stick to unclip it first.', 'info');
        else if (step === 'swap') this.toast('Drop the bad RAM in the RMA bin and grab a spare from the shelf.', 'info');
        else this.toast('DIMM Slot A1.', 'info');
        return;
      case 'bench:power':
        if (step === 'bootTest') {
          t.flags.busy = true;
          audio.postOk();
          bench.bootOk(() => {
            audio.bootUp();
            t.flags.busy = false;
            this.advance(t, 'POST OK · 16GB DDR4 ✔');
          });
          this.changed();
          return;
        }
        if (step === 'closeCase') {
          this.mistake(t, 'panel-open', 'Slide the **PC Side Panel** back on before running the final bench power-on check!');
          return;
        }
        audio.postFail();
        this.mistake(t, 'post-early', 'Beep-beep-beep! Still failing DRAM POST — replace the faulty RAM stick in **DIMM_A1** before powering on.');
        return;
      default:
    }
  }

  /* ---------------- Ticket #105: DNS & IP CLI Diagnostics ---------------- */

  handle105(action) {
    const t = this.get('105');
    if (!t || t.status === 'resolved') {
      this.toast('Ken’s CRM & DNS are completely healthy! ✔', 'success');
      return;
    }
    this.ensureTracked('105');
    const step = this.stepKey(t);

    switch (action) {
      case 'C:nic':
        if (step === 'checkLayer1') {
          this.ctx.audio.beep();
          this.toast('NIC Link LED is blinking green (1 Gbps) — Layer 1 is healthy! ✔', 'success');
          this.advance(t, 'Layer 1 Verified ✔');
        } else {
          this.toast('NIC Link LED: green (1 Gbps · healthy).', 'info');
        }
        return;
      case 'C:cable':
        this.mistake(t, 'good-cable', 'Whoa! Don’t pull a healthy cable — the green NIC LED proves **Layer 1 is working**. Leave it seated and fix the IP/DNS settings in the **IT Terminal**!');
        return;
      case 'C:screen':
        this.openTerminal();
        return;
      case 'C:pc':
        this.toast(step === 'checkLayer1' ? 'Switch to Back Panel View (V) and check the RJ45 port.' : 'Hardware is healthy — click the monitor to open the IT Terminal.', 'info');
        return;
      default:
    }
  }

  /* ---------------- resolution & scoring ---------------- */

  resolve(t) {
    t.status = 'resolved';
    t.step = t.def.steps.length;
    this.summaryPending = true;
    const time = Math.max(1, Math.round(t.elapsed));
    if (t.slaLimit != null && !t.slaBreached) {
      t.diagBonus = Math.min(100, t.diagBonus + 100);
    }
    const score = computeScore(t.def.id, time, t.mistakes, {
      proMode: this.isPro,
      hintsUsed: t.hintsUsed,
      diagBonus: t.diagBonus
    });
    t.result = { time, mistakes: t.mistakes, score };
    if (this.isShift) {
      this.shiftTotalScore += score.total;
      if (!t.slaBreached) this.shiftStreak += 1;
    }

    if (t.def.npc) this.ctx.world.setNpcResolved(t.def.npc, true);
    if (score.express > 0 && t.mistakes === 0) this.callout('💙 5-Star CSAT!', 'ok');
    const confettiOrigin = this.ctx.world.poi[t.def.station];
    if (confettiOrigin && this.ctx.world.spawnConfetti) this.ctx.world.spawnConfetti(confettiOrigin);
    this.ctx.audio.chime();
    this.say(t.def.done);
    this.toast(t.def.thanks, 'success');
    this.saveShiftProgress();
    this.ctx.bus.emit('ticket:resolved', { id: t.def.id });
    this.changed();

    const save = saveTicketResult({
      playerName: this.ctx.state.playerName,
      ticketCode: t.def.id,
      ticketTitle: t.def.title,
      timeSeconds: time,
      mistakes: t.mistakes,
      proMode: this.isPro,
      hintsUsed: t.hintsUsed,
      diagBonus: t.diagBonus
    });
    t.savePromise = save;

    setTimeout(() => {
      this.summaryPending = false;
      this.ctx.hud.showSummary({ def: t.def, ...t.result, slaMet: t.slaLimit != null ? !t.slaBreached : null }, () => this.afterSummary());
      save.then((res) => {
        t.result.save = res;
        this.ctx.hud.updateSummarySave(res);
        if (this.ctx.hud.isOpen('#final-modal')) this.ctx.hud.updateFinalRank(this.finalStats());
        if (this.ctx.refreshOjtPoster) this.ctx.refreshOjtPoster();
      });
    }, 1500);
  }

  afterSummary() {
    this.ctx.workbench.exit();
    const open = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
    if (!open.length) {
      this.trackedId = null;
      this.changed();
      if (this.isShift) {
        this.say(`🔥 **Live Shift Wave ${this.shiftWave} cleared**, **{name}**! Ready for the next wave?`);
      } else {
        this.say(`Five for five on your first day, **{name}**! I’m proud of you. Check the leaderboard — or try **Live Shift Mode** for a real rush! 👏`);
      }
      this.ctx.hud.showFinal(this.finalStats());
      return;
    }
    const next = open[0];
    if (this.isShift) this.ctx.audio.ring();
    this.say(`Next up: Ticket **#${next.def.id}** — ${next.def.title}. I’ve set it as your tracked ticket.`);
    this.track(next.def.id);
  }

  finalStats() {
    const list = [...this.tickets.values()];
    const resolvedRank = list.map((t) => t.result?.save?.rank).filter((r) => r != null).pop() ?? null;
    const anySaved = list.some((t) => t.result?.save);
    return {
      name: this.ctx.state.playerName,
      mode: this.mode,
      shiftWave: this.shiftWave,
      shiftStreak: this.shiftStreak,
      tickets: list.map((t) => ({ id: t.def.id, title: t.def.title, ...t.result })),
      totalScore: list.reduce((s, t) => s + (t.result?.score.total || 0), 0),
      totalTime: list.reduce((s, t) => s + (t.result?.time || 0), 0),
      totalMistakes: list.reduce((s, t) => s + (t.result?.mistakes || 0), 0),
      rank: resolvedRank,
      source: !anySaved ? 'pending' : list.every((t) => t.result?.save?.source === 'mysql') ? 'mysql' : 'local'
    };
  }

  /* ---------------- guidance: hints, waypoint, HUD ---------------- */

  hintIds(t) {
    const step = this.stepKey(t);
    const f = t.flags;
    const A = this.ctx.world.stations.A;
    const ids = [];
    if (t.def.id === '101') {
      if (step === 'unplug') ['hdmi', 'power'].forEach((c) => A.cableState[c] === 'plugged' && ids.push(c === 'hdmi' ? 'A:hdmi' : 'A:power-cable'));
      if (step === 'remove') ids.push('A:monitor');
      if (step === 'swap') {
        if (!f.rma) ids.push('store:bin');
        if (!f.spare) ids.push('store:spare');
      }
      if (step === 'mount') ids.push('A:stand');
      if (step === 'reconnect') ['hdmi', 'power'].forEach((c) => A.cableState[c] === 'dangling' && ids.push(c === 'hdmi' ? 'A:hdmi' : 'A:power-cable'));
      if (step === 'power' && !f.busy) ids.push('A:powerbtn');
    } else if (t.def.id === '102') {
      if (step === 'remove') ids.push('B:badcable');
      if (step === 'swap') {
        if (!f.disposed) ids.push('store:bin');
        if (!f.cat6) ids.push('store:cat6');
      }
      if (step === 'connect') {
        if (!f.nic) ids.push('B:nic');
        if (!f.jack) ids.push('B:jack');
      }
    } else if (t.def.id === '103') {
      if ((step === 'powerOff' || step === 'powerOn') && !f.busy) ids.push('rack:power');
      if (step === 'uplink' && !f.busy) ids.push(f.held ? 'rack:port:4' : 'rack:uplink');
    } else if (t.def.id === '104') {
      if (step === 'esd') ids.push('bench:esd');
      if ((step === 'openCase' || step === 'closeCase') && !f.busy) ids.push('bench:panel');
      if (step === 'unseatRam' && !f.busy) ids.push('bench:badram');
      if (step === 'swap') {
        if (!f.rmaRam) ids.push('store:bin');
        if (!f.ram) ids.push('store:ram');
      }
      if (step === 'installRam' && !f.busy) ids.push('bench:slot');
      if (step === 'bootTest' && !f.busy) ids.push('bench:power');
    } else if (t.def.id === '105') {
      if (step === 'checkLayer1') ids.push('C:nic');
      if (step === 'terminal') ids.push('C:screen');
    }
    return ids;
  }

  waypointFor(t) {
    const step = this.stepOf(t);
    if (!step) return null;
    const { poi } = this.ctx.world;
    if (step.where === 'storage101') return !t.flags.rma ? poi.bin : !t.flags.spare ? poi.spare : null;
    if (step.where === 'storage102') return !t.flags.disposed ? poi.bin : !t.flags.cat6 ? poi.cat6 : null;
    if (step.where === 'storage104') return !t.flags.rmaRam ? poi.bin : !t.flags.ram ? poi.ram : null;
    return poi[step.where] || null;
  }

  /** Waypoint used by the top HUD compass strip (respects Pro Mode hint hiding). */
  activeWaypoint() {
    const t = this.tracked;
    if (!t || t.status === 'resolved') return null;
    if (this.isPro && this.proHintUntil <= 0) return null;
    return this.waypointFor(t);
  }

  zoneOfStep(t) {
    const where = this.stepOf(t)?.where;
    if (!where) return null;
    if (where.startsWith('storage') || where === 'rack' || where === 'bench') return 'equipment';
    return where === 'A' || where === 'C' ? 'cubicleA' : 'cubicleB';
  }

  contextTip(t) {
    if (this.isPro && this.proHintUntil <= 0) {
      return 'Pro Mode — diagnose independently (Chat ▸ Hint if needed)';
    }
    const wb = this.ctx.workbench;
    const step = this.stepKey(t);
    const zone = this.zoneOfStep(t);
    if (!wb.active) {
      if (zone && zone !== this.zone) return `Go to ${ZONES[zone].name} — Phone ▸ Map to fast travel`;
      if (zone === 'equipment' && step !== 'swap') return t.def.station === 'bench' ? 'Click the green ESD Repair Bench' : 'Click the server rack to open the Workbench';
      if (zone === 'cubicleA' || zone === 'cubicleB') return 'Click the workstation to open the Workbench';
      return 'Look for the glowing markers';
    }
    const v = wb.view;
    if (t.def.id === '101') {
      if ((step === 'unplug' || step === 'reconnect') && v !== 'back') return 'Switch to Back Panel View (press V)';
      if (step === 'power' && v !== 'front') return 'Switch to Front View (press V)';
      if (step === 'swap') return 'Exit the Workbench (ESC) and head to the Equipment Room';
    }
    if (t.def.id === '102') {
      if (step === 'diagnose') return 'Switch to Back Panel View (press V)';
      if ((step === 'remove' || step === 'connect') && v !== 'back') return 'Switch to Back Panel View (press V)';
      if (step === 'swap') return 'Exit the Workbench (ESC) and head to the Equipment Room';
    }
    if (t.def.id === '103' && step === 'wait') return 'Hands off — let the countdown finish';
    if (t.def.id === '104') {
      if ((step === 'unseatRam' || step === 'installRam') && v !== 'board') return 'Switch to Motherboard View (press V)';
      if (step === 'swap') return 'Exit the Workbench (ESC) — RMA bin & IT Spares shelf are in this room';
    }
    if (t.def.id === '105') {
      if (step === 'checkLayer1' && v !== 'back') return 'Switch to Back Panel View (press V)';
      if (step === 'terminal' && v !== 'front') return 'Switch to Front View (press V) and click the monitor';
    }
    return 'Click the glowing markers';
  }

  refresh() {
    const { world, hud, workbench } = this.ctx;
    const t = this.tracked;
    const showHints = !this.isPro || this.proHintUntil > 0;
    let hintIds = [];
    let waypoint = null;
    if (t && t.status !== 'resolved') {
      const stationOf = (id) =>
        id.startsWith('A:') ? 'A' : id.startsWith('B:') ? 'B' : id.startsWith('C:') ? 'C' : id.startsWith('rack:') ? 'rack' : id.startsWith('bench:') ? 'bench' : 'store';
      if (showHints) {
        hintIds = this.hintIds(t).filter((id) => {
          const s = stationOf(id);
          return s === 'store' ? !workbench.active : workbench.active && workbench.station === s;
        });
        if (!workbench.active) waypoint = this.waypointFor(t);
      }
      const tip = this.contextTip(t);
      hud.setObjective({
        id: t.def.id,
        title: t.def.title,
        text: this.isPro && this.proHintUntil <= 0 ? `${t.def.employee} · ${ZONES[t.def.zone].short}` : this.stepOf(t).label,
        sub: tip,
        progress: t.step / t.def.steps.length,
        mistakes: t.mistakes,
        mode: this.mode,
        wave: this.shiftWave
      });
      const actions = [];
      const targetZone = this.zoneOfStep(t);
      const step = this.stepKey(t);
      if (showHints) {
        if (!workbench.active && targetZone && targetZone !== this.zone) {
          actions.push({ label: `🚀 ${ZONES[targetZone].short}`, cls: 'go', onClick: () => this.ctx.fastTravel(targetZone) });
        } else if (workbench.active && step === 'swap') {
          actions.push({
            label: this.zone === 'equipment' ? '↩ Exit' : '🚀 Equipment',
            cls: 'go',
            onClick: () => {
              if (this.zone === 'equipment') workbench.exit();
              else this.ctx.fastTravel('equipment');
            }
          });
        } else if (workbench.active && tip.startsWith('Switch to ')) {
          actions.push({ label: '🔄 View (V)', cls: 'go', onClick: () => workbench.cycleView() });
        }
      }
      actions.push({ label: '💬 Uncle Dags', cls: '', onClick: () => this.ctx.phone.openApp('chat') });
      if (this.ctx.training?.guide) {
        actions.push({ label: '🎓 Guide', cls: 'guide', onClick: () => this.ctx.phone.launchContextualTutorial() });
      }
      if (hud.setObjectiveActions) hud.setObjectiveActions(actions);
    } else {
      const open = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
      hud.setObjective({
        id: null,
        title: open.length ? 'No ticket tracked' : 'Shift complete!',
        text: open.length ? 'Open the Tickets app and press “Track Ticket”' : 'All tickets resolved — great work!',
        sub: open.length ? 'Phone: TAB or P' : '',
        progress: open.length ? 0 : 1,
        mistakes: t ? t.mistakes : 0,
        mode: this.mode,
        wave: this.shiftWave
      });
      if (hud.setObjectiveActions) {
        const actions = open.length
          ? [{ label: '📋 Open Tickets', cls: 'go', onClick: () => this.ctx.phone.openApp('tickets') }]
          : [
              { label: '🏆 Leaderboard', cls: '', onClick: () => hud.showLeaderboard() },
              ...(this.ctx.training?.certificate
                ? [{ label: '📜 Certificate', cls: 'go', onClick: () => this.ctx.training.certificate.open() }]
                : [])
            ];
        hud.setObjectiveActions(actions);
      }
    }
    const t101 = this.get('101');
    world.stations.A.ghost.visible = !!t101 && this.stepKey(t101) === 'mount' && this.hasItem('spareMonitor') && !t101.flags.busy;
    world.setHints(hintIds);
    world.setWaypoint(waypoint);
    world.setQueue(this.queueView());
    hud.setCarry(this.inventory.map((id) => ITEMS[id]));
    if (workbench.active) hud.updateWorkbenchTools(workbench.station);
  }

  queueView() {
    return [...this.tickets.values()].map((t) => {
      const status = t.status === 'resolved' ? 'resolved' : this.trackedId === t.def.id ? 'active' : t.started ? 'progress' : 'open';
      const statusLabel = { resolved: 'RESOLVED', active: 'TRACKING', progress: 'IN PROGRESS', open: 'OPEN' }[status];
      return { id: t.def.id, title: t.def.title, employee: t.def.employee, location: ZONES[t.def.zone].short, status, statusLabel };
    });
  }

  /** Data for the phone's Tickets app. */
  ticketsView() {
    return [...this.tickets.values()].map((t) => ({
      ...t.def,
      locationName: ZONES[t.def.zone].name,
      status: t.status,
      tracked: this.trackedId === t.def.id,
      step: t.step,
      elapsed: t.elapsed,
      mistakes: t.mistakes,
      slaLimit: t.slaLimit,
      slaBreached: t.slaBreached,
      result: t.result
    }));
  }

  /** Tooltip text for a hovered interactable. */
  describe(entry) {
    const a = entry.action;
    for (const d of this.customDescribers) {
      if (a.startsWith(d.prefix)) {
        const custom = d.fn(entry);
        if (custom) return custom;
      }
    }
    const t101 = this.get('101');
    const t102 = this.get('102');
    const t103 = this.get('103');
    const t104 = this.get('104');
    const t105 = this.get('105');
    const s1 = this.stepKey(t101);
    const s2 = this.stepKey(t102);
    const s3 = this.stepKey(t103);
    const s4 = this.stepKey(t104);
    const s5 = this.stepKey(t105);
    const A = this.ctx.world.stations.A;
    const bench = this.ctx.world.stations.bench;
    const ticketTag = (t) => (!t ? 'Nominal ✔' : t.status === 'resolved' ? 'Resolved ✔' : `Ticket #${t.def.id}`);

    switch (a) {
      case 'A:inspect': return { title: 'Jessa’s workstation', sub: `${ticketTag(t101)} · Click to open Workbench` };
      case 'B:inspect': return { title: 'Paolo’s workstation', sub: `${ticketTag(t102)} · Click to open Workbench` };
      case 'C:inspect': return { title: 'Ken’s workstation', sub: `${ticketTag(t105)} · Click to open Workbench` };
      case 'rack:inspect': return { title: 'Server rack — ALK-SW01', sub: `${ticketTag(t103)} · Click to open Workbench` };
      case 'bench:inspect': return { title: 'ESD Repair Bench — Mika’s PC', sub: `${ticketTag(t104)} · Click to open Workbench` };
      case 'A:monitor':
        if (s1 === 'unplug') return { title: 'Faulty monitor', sub: 'Remove monitor (unplug cables first!)', tone: 'warn' };
        if (s1 === 'remove') return { title: 'Faulty monitor', sub: 'Click to remove it from the stand' };
        return { title: s1 === 'done' || s1 === 'power' || s1 === 'reconnect' ? 'New 24" monitor' : 'Faulty monitor', sub: 'Monitor' };
      case 'A:hdmi':
      case 'A:power-cable': {
        const name = a === 'A:hdmi' ? 'hdmi' : 'power';
        const label = name === 'hdmi' ? 'HDMI cable' : 'Power cable';
        if (A.cableState[name] === 'plugged') return { title: label, sub: s1 === 'unplug' ? 'Click to unplug' : 'Connected' };
        return { title: label, sub: s1 === 'reconnect' ? 'Click to plug into the new monitor' : 'Unplugged' };
      }
      case 'A:stand': return { title: 'Monitor desk stand', sub: s1 === 'mount' ? (this.hasItem('spareMonitor') ? 'Click to mount the spare monitor' : 'Needs the spare monitor') : 'Stand' };
      case 'A:powerbtn': return { title: 'Monitor power button', sub: s1 === 'power' ? 'Click to power on' : 'Power' };
      case 'B:badcable': return { title: 'Damaged red LAN cable', sub: 'Frayed! Click to remove', tone: 'warn' };
      case 'B:nic': return { title: 'PC RJ45 network port', sub: s2 === 'connect' ? 'Click to plug in the Cat6' : 'NIC link LED: ' + (s2 === 'done' ? 'green' : 'red') };
      case 'B:jack': return { title: 'Wall Ethernet jack (3B-14)', sub: s2 === 'connect' ? 'Click to plug in the Cat6' : 'Data jack' };
      case 'rack:power': return { title: 'Switch POWER rocker', sub: s3 === 'powerOff' ? 'Click to power OFF' : s3 === 'powerOn' ? 'Click to power ON' : 'Power' };
      case 'rack:uplink': return { title: 'Yellow uplink patch cable', sub: s3 === 'uplink' ? 'Click to grab it' : 'Loose!' };
      case 'rack:port:4': return { title: 'Port 4 (UPLINK)', sub: t103?.flags.held ? 'Click to snap the cable in' : 'Empty uplink port' };
      case 'rack:port:8': return { title: 'Port 8 (unused)', sub: 'Access port' };
      case 'bench:esd': return { title: 'ESD Grounding Strap', sub: bench.esdGrounded ? 'Grounded ✔' : 'Click to clip onto ESD mat' };
      case 'bench:panel': return { title: 'PC Side Panel', sub: s4 === 'esd' ? 'Ground ESD strap first!' : bench.panelOpen ? (s4 === 'closeCase' ? 'Click to reattach panel' : 'Removed') : 'Click to slide open', tone: s4 === 'esd' ? 'warn' : 'ok' };
      case 'bench:badram': return { title: 'Faulty 8GB DDR4 (Slot A1)', sub: 'Scorched! Click to unclip & remove', tone: 'warn' };
      case 'bench:slot': return { title: 'DIMM Slot A1', sub: s4 === 'installRam' ? (this.hasItem('spareRam') ? 'Click to seat new 8GB DDR4' : 'Needs spare DDR4 from shelf') : 'DDR4 memory slot' };
      case 'bench:power': return { title: 'PC Power Button', sub: s4 === 'bootTest' ? 'Click to run POST boot test' : 'Power switch' };
      case 'bench:monitor': return { title: 'Bench Diagnostic Monitor', sub: 'Click to replay BIOS POST beeps' };
      case 'C:screen': return { title: 'Ken’s monitor', sub: s5 === 'terminal' ? 'Click to open IT Command Prompt' : s5 === 'done' ? 'Alorika Portal Online ✔' : 'Verify Layer 1 in Back Panel first' };
      case 'C:nic': return { title: 'Ken’s PC RJ45 port', sub: s5 === 'checkLayer1' ? 'Blinking green — click to confirm Layer 1' : 'Link UP · 1 Gbps ✔' };
      case 'C:cable': return { title: 'Blue Cat6 LAN cable', sub: 'Healthy connection — do not unplug!', tone: 'warn' };
      case 'store:spare': return { title: 'Spare 24" Monitor', sub: this.ctx.world.storage.spareTaken ? 'Taken' : 'Click to pick up' };
      case 'store:cat6': {
        const made = this.ctx.training?.crimper?.stats?.made || 0;
        const sub = this.ctx.world.storage.cat6Taken
          ? 'Taken'
          : made > 0
            ? `Click to use your handmade Cat6 from RJ45 Lab (+50 bonus!)`
            : 'Click to pick up';
        return { title: made > 0 ? 'Cat6 LAN Cable (Handmade ready!)' : 'Cat6 LAN Cable (blue)', sub };
      }
      case 'store:ram': return { title: 'Spare 8GB DDR4 RAM', sub: this.ctx.world.storage.ramTaken ? 'Taken' : 'Click to pick up' };
      case 'store:bin': return { title: 'RMA / E-Waste bin', sub: this.hasItem('faultyMonitor') || this.hasItem('damagedCable') || this.hasItem('faultyRam') ? 'Click to dispose defective parts' : 'Defective parts go here' };
      case 'npc:marco': return { title: 'Sir Uncle Dags', sub: 'Senior Tech · Click for guidance' };
      case 'npc:jessa': return { title: 'Jessa Villanueva', sub: `CSR · ${ticketTag(t101)}` };
      case 'npc:paolo': return { title: 'Paolo Reyes', sub: `CSR · ${ticketTag(t102)}` };
      case 'npc:ken': return { title: 'Ken Bautista', sub: `CSR · ${ticketTag(t105)}` };
      case 'ojt:desk': return { title: 'Your OJT desk', sub: 'Click to open the Tickets app' };
      case 'deco:coffee': return { title: 'Kapeng Barako Espresso', sub: 'Click for +35% Sprint Boost (30s)' };
      case 'deco:water': return { title: 'Cold Water Dispenser', sub: this.ctx.player.jitterLeft > 0 ? 'Click to hydrate & calm caffeine jitters!' : 'Click for a refreshing sip of water' };
      case 'deco:printer':
        return this.chaos.active && this.chaos.active.type === 'printer'
          ? { title: 'Floor 3 Shared Printer (JAMMED!)', sub: 'Click to clear paper jam (+75 Shift Bonus!)', tone: 'warn' }
          : { title: 'Floor 3 Shared Printer', sub: 'Status LED blinking amber · Click to inspect', tone: 'warn' };
      case 'deco:whiteboard': return { title: 'OJT Golden Rules Whiteboard', sub: 'Click to read full cheat sheet' };
      case 'deco:crac':
        return this.chaos.active && this.chaos.active.type === 'crac'
          ? { title: 'CRAC Cooling Unit (34°C OVERHEAT!)', sub: 'Click to reset compressor (+75 Shift Bonus!)', tone: 'warn' }
          : { title: 'CRAC Cooling Unit (18°C)', sub: 'Equipment Room precision A/C · Click to check' };
      case 'deco:corkboard': return { title: 'Floor 3 Shift Notice Board', sub: 'Click to read pinned IT memos & secrets' };
      case 'deco:sofa': return { title: 'IT Hub Lounge Sofa', sub: 'Looks comfy… click to test your willpower' };
      default: return { title: entry.label, sub: 'Click to interact' };
    }
  }
}
