/**
 * tickets.js
 * Ticket state machine for the three repair jobs, Sir Marco's guided
 * dialogue, mistake tracking, inventory, scoring and result saving.
 *
 * Input:  'action' events from interactions.js (e.g. 'A:hdmi', 'rack:power')
 * Output: 3D station changes (rooms.js), chat messages, HUD/phone updates.
 */
import { ZONES } from './rooms.js';
import { saveTicketResult, computeScore } from './api.js';

export const ITEMS = {
  faultyMonitor: { name: 'Faulty 24" Monitor', desc: 'Vertical green lines — dead panel. Tag it for RMA.', icon: 'monitor-bad', bad: true },
  spareMonitor: { name: 'Spare 24" Monitor', desc: 'Tested & working. Mount it at Cubicle A.', icon: 'monitor' },
  damagedCable: { name: 'Damaged LAN Cable', desc: 'Red patch cable with a frayed end. Dispose as e-waste.', icon: 'cable-bad', bad: true },
  cat6: { name: 'Cat6 LAN Cable (3 m)', desc: 'Blue T568B patch cable for Cubicle B.', icon: 'cable' }
};

const DEFS = [
  {
    id: '101',
    title: 'Faulty Monitor',
    employee: 'Jessa Villanueva',
    role: 'CSR · Telco Care',
    zone: 'cubicleA',
    station: 'A',
    priority: 'High',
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
    priority: 'High',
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
        say: 'There it is — that red patch cable is frayed and not even seated, and the NIC link LED is red. Pull the damaged cable out (click it).',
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
  }
];

const MARCO = 'marco';

export class TicketManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.defs = DEFS;
    this.tickets = new Map(
      DEFS.map((def) => [def.id, { def, status: 'open', step: 0, elapsed: 0, mistakes: 0, flags: {}, started: false, lastProgress: 0, remindedStep: -1, result: null }])
    );
    this.trackedId = null;
    this.inventory = [];
    this.cooldowns = new Map();
    this.zone = 'hub';

    const { bus } = ctx;
    bus.on('action', ({ action }) => this.handle(action));
    bus.on('workbench:enter', ({ station }) => this.onWorkbenchEnter(station));
    bus.on('workbench:view', ({ station, view }) => this.onWorkbenchView(station, view));
    bus.on('workbench:exit', () => this.refresh());
    bus.on('zone:changed', (zone) => {
      this.zone = zone;
      this.refresh();
    });
  }

  /* ---------------- helpers ---------------- */

  get(id) {
    return this.tickets.get(id);
  }

  get tracked() {
    return this.trackedId ? this.get(this.trackedId) : null;
  }

  stepOf(t) {
    return t.def.steps[t.step] || null;
  }

  stepKey(t) {
    return t.status === 'resolved' ? 'done' : this.stepOf(t)?.key;
  }

  say(text) {
    const name = this.ctx.state.playerName || 'OJT';
    this.ctx.bus.emit('chat:message', { from: MARCO, text: text.replace(/\{name\}/g, name) });
  }

  toast(text, kind = 'info') {
    this.ctx.hud.toast(text, kind);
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

  /* ---------------- lifecycle ---------------- */

  start() {
    const name = this.ctx.state.playerName;
    this.say(`Hi **${name}**! Welcome to Alorika’s IT Support Hub. I’m **Sir Marco**, Senior Tech — I’ll be your mentor for this OJT. 👋`);
    this.say('We have **3 tickets** in today’s queue. I’ve assigned **#101** to you first — open the **Tickets** app anytime to see details or switch tickets.');
    this.say('Quick controls: **WASD** to walk, **drag the mouse** to look, **click** objects to interact, **TAB** for your phone. Kaya mo ’yan! 💪');
    this.track('101', { silent: false });
  }

  track(id, { silent = false } = {}) {
    const t = this.get(id);
    if (!t || t.status === 'resolved') return;
    const switching = this.trackedId && this.trackedId !== id;
    this.trackedId = id;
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
    if (t.status !== 'resolved' && this.trackedId !== id) this.track(id);
  }

  advance(t) {
    t.step += 1;
    t.lastProgress = t.elapsed;
    if (t.step >= t.def.steps.length) {
      this.resolve(t);
      return;
    }
    const step = this.stepOf(t);
    if (step.say) this.say(step.say);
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
    this.ctx.audio.buzz();
    this.ctx.hud.flashMistake();
    this.toast('Mistake! Sir Marco sent you a message.', 'error');
    this.say(text);
    this.changed();
  }

  update(dt) {
    if (!this.ctx.state.started || this.ctx.state.modalOpen) return;
    const t = this.tracked;
    if (!t || t.status === 'resolved') {
      this.ctx.hud.setTimer(t ? t.elapsed : 0);
      return;
    }
    t.elapsed += dt;
    this.ctx.hud.setTimer(t.elapsed);
    if (t.elapsed - t.lastProgress > 50 && t.remindedStep !== t.step && !t.flags.busy) {
      t.remindedStep = t.step;
      const step = this.stepOf(t);
      this.say(`Need a hand? ${step.hint}`);
    }
  }

  /* ---------------- dispatch ---------------- */

  handle(action) {
    if (!this.ctx.state.started || this.ctx.state.modalOpen) return;
    switch (action) {
      case 'npc:marco': this.talkToMarco(); return;
      case 'npc:jessa': this.talkToEmployee('101'); return;
      case 'npc:paolo': this.talkToEmployee('102'); return;
      case 'ojt:desk':
        this.ctx.phone.openApp('tickets');
        return;
      case 'deco:coffee':
        this.ctx.audio.pickup();
        this.toast('☕ Kapeng barako acquired. Focus +10 (but the ticket timer is still running!)', 'info');
        return;
      case 'deco:whiteboard':
        this.toast('OJT Golden Rules: unplug before removing • check Layer 1 first • OFF → wait → ON • defective parts go to RMA', 'info');
        return;
      case 'A:inspect': this.enterStation('A'); return;
      case 'B:inspect': this.enterStation('B'); return;
      case 'rack:inspect': this.enterStation('rack'); return;
      case 'store:spare': this.takeSpare(); return;
      case 'store:cat6': this.takeCat6(); return;
      case 'store:bin': this.useBin(); return;
      default: break;
    }
    if (action.startsWith('A:')) this.handle101(action);
    else if (action.startsWith('B:')) this.handle102(action);
    else if (action.startsWith('rack:')) this.handle103(action);
  }

  enterStation(key) {
    const id = { A: '101', B: '102', rack: '103' }[key];
    this.ensureTracked(id);
    this.ctx.workbench.enter(key);
  }

  onWorkbenchEnter(stationKey) {
    const id = { A: '101', B: '102', rack: '103' }[stationKey];
    const t = this.get(id);
    if (t.status !== 'resolved' && this.stepKey(t) === 'inspect') this.advance(t);
    else this.refresh();
  }

  onWorkbenchView(stationKey, view) {
    if (stationKey === 'B' && view === 'back') {
      const t = this.get('102');
      if (this.stepKey(t) === 'diagnose') {
        this.advance(t);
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
    this.say(`Ticket #${t.def.id} — ${this.stepOf(t).hint}`);
  }

  talkToEmployee(id) {
    const t = this.get(id);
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
    const step = this.stepKey(t);
    if (step !== 'swap') {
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

  takeCat6() {
    const t = this.get('102');
    const { storage } = this.ctx.world;
    if (storage.cat6Taken) return;
    if (this.stepKey(t) !== 'swap') {
      this.toast('Spare Cat6 cables — only take one when a ticket needs it.', 'info');
      return;
    }
    this.ensureTracked('102');
    this.ctx.audio.pickup();
    storage.takeCat6();
    this.addItem('cat6');
    t.flags.cat6 = true;
    this.checkSwap102(t);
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
    if (!disposed.length) {
      this.toast('RMA / E-Waste bin: defective parts go here. You’re not carrying any.', 'info');
      return;
    }
    this.ctx.audio.drop();
    for (const id of disposed) {
      const t = this.get(id);
      this.toast(id === '101' ? 'Faulty monitor tagged for RMA ✔' : 'Damaged cable disposed as e-waste ✔', 'success');
      if (id === '101') {
        t.flags.rma = true;
        this.checkSwap101(t);
      } else {
        t.flags.disposed = true;
        this.checkSwap102(t);
      }
    }
  }

  checkSwap101(t) {
    if (this.stepKey(t) !== 'swap') return;
    if (t.flags.rma && t.flags.spare) {
      this.advance(t);
    } else {
      if (t.flags.spare) this.say('Got the spare 👍 Don’t forget to drop the faulty unit in the **RMA bin** first.');
      else this.say('Logged for RMA. Now grab the **Spare 24" Monitor** from the shelf.');
      this.changed();
    }
  }

  checkSwap102(t) {
    if (this.stepKey(t) !== 'swap') return;
    if (t.flags.disposed && t.flags.cat6) {
      this.advance(t);
    } else {
      if (t.flags.cat6) this.say('Good cable. Now dispose of the damaged one in the **RMA / E-Waste bin**.');
      else this.say('Disposed properly. Now grab a blue **Cat6** cable from the shelf.');
      this.changed();
    }
  }

  /* ---------------- Ticket #101: Faulty Monitor ---------------- */

  handle101(action) {
    const t = this.get('101');
    const A = this.ctx.world.stations.A;
    const { audio } = this.ctx;
    if (t.status === 'resolved') {
      this.toast('Jessa’s new monitor is working perfectly. ✔', 'success');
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
            this.advance(t);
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
          if (A.cableState.hdmi === 'dangling' && A.cableState.power === 'dangling') this.advance(t);
          else this.changed();
          return;
        }
        if (step === 'reconnect' && state === 'dangling') {
          A.setCable(name, 'plugged');
          audio.click();
          this.toast(`${label} cable connected — click!`, 'success');
          if (A.cableState.hdmi === 'plugged' && A.cableState.power === 'plugged') this.advance(t);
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
          this.advance(t);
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
              this.advance(t);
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
    if (t.status === 'resolved') {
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
            this.advance(t);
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
          this.say(end === 'nic' ? 'Nice and snug. Now the other end into the **wall jack**.' : 'Wall side done. Now the **RJ45 port** on the PC.');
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
          this.advance(t);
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
    if (t.status === 'resolved') {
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
          this.advance(t);
          hud.showCountdown(2, () => {
            audio.tick();
            this.advance(t);
          }, (s) => audio.tick(s));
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
            this.advance(t);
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
          this.advance(t);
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

  /* ---------------- resolution & scoring ---------------- */

  resolve(t) {
    t.status = 'resolved';
    t.step = t.def.steps.length;
    const time = Math.max(1, Math.round(t.elapsed));
    const score = computeScore(t.def.id, time, t.mistakes);
    t.result = { time, mistakes: t.mistakes, score };
    this.ctx.audio.chime();
    this.say(t.def.done);
    this.toast(t.def.thanks, 'success');
    this.ctx.bus.emit('ticket:resolved', { id: t.def.id });
    this.changed();

    const save = saveTicketResult({
      playerName: this.ctx.state.playerName,
      ticketCode: t.def.id,
      ticketTitle: t.def.title,
      timeSeconds: time,
      mistakes: t.mistakes
    });

    setTimeout(() => {
      this.ctx.hud.showSummary({ def: t.def, ...t.result }, () => this.afterSummary());
      save.then((res) => {
        t.result.save = res;
        this.ctx.hud.updateSummarySave(res);
      });
    }, 1500);
  }

  afterSummary() {
    this.ctx.workbench.exit();
    const open = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
    if (!open.length) {
      this.trackedId = null;
      this.changed();
      this.say('Three for three on your first day, **{name}**! I’m proud of you. Check the leaderboard and see how you rank. 👏');
      this.ctx.hud.showFinal(this.finalStats());
      return;
    }
    const next = open[0];
    this.say(`Next up: Ticket **#${next.def.id}** — ${next.def.title}. I’ve set it as your tracked ticket.`);
    this.track(next.def.id);
  }

  finalStats() {
    const list = [...this.tickets.values()];
    return {
      name: this.ctx.state.playerName,
      tickets: list.map((t) => ({ id: t.def.id, title: t.def.title, ...t.result })),
      totalScore: list.reduce((s, t) => s + (t.result?.score.total || 0), 0),
      totalTime: list.reduce((s, t) => s + (t.result?.time || 0), 0),
      totalMistakes: list.reduce((s, t) => s + (t.result?.mistakes || 0), 0),
      rank: list.map((t) => t.result?.save?.rank).filter((r) => r != null).pop() ?? null,
      source: list.every((t) => t.result?.save?.source === 'mysql') ? 'mysql' : 'local'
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
    }
    return ids;
  }

  waypointFor(t) {
    const step = this.stepOf(t);
    if (!step) return null;
    const { poi } = this.ctx.world;
    if (step.where === 'storage101') return !t.flags.rma ? poi.bin : !t.flags.spare ? poi.spare : null;
    if (step.where === 'storage102') return !t.flags.disposed ? poi.bin : !t.flags.cat6 ? poi.cat6 : null;
    return poi[step.where] || null;
  }

  zoneOfStep(t) {
    const where = this.stepOf(t)?.where;
    if (!where) return null;
    if (where.startsWith('storage') || where === 'rack') return 'equipment';
    return where === 'A' ? 'cubicleA' : 'cubicleB';
  }

  contextTip(t) {
    const wb = this.ctx.workbench;
    const step = this.stepKey(t);
    const zone = this.zoneOfStep(t);
    if (!wb.active) {
      if (zone && zone !== this.zone) return `Go to ${ZONES[zone].name} — Phone ▸ Map to fast travel`;
      if (zone === 'equipment' && step !== 'swap') return 'Click the server rack to open the Workbench';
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
    return 'Click the glowing markers';
  }

  refresh() {
    const { world, hud, workbench } = this.ctx;
    const t = this.tracked;
    let hintIds = [];
    let waypoint = null;
    if (t && t.status !== 'resolved') {
      const stationOf = (id) => (id.startsWith('A:') ? 'A' : id.startsWith('B:') ? 'B' : id.startsWith('rack:') ? 'rack' : 'store');
      hintIds = this.hintIds(t).filter((id) => {
        const s = stationOf(id);
        return s === 'store' ? !workbench.active : workbench.active && workbench.station === s;
      });
      if (!workbench.active) waypoint = this.waypointFor(t);
      hud.setObjective({
        id: t.def.id,
        title: t.def.title,
        text: this.stepOf(t).label,
        sub: this.contextTip(t),
        progress: t.step / t.def.steps.length,
        mistakes: t.mistakes
      });
    } else {
      const open = [...this.tickets.values()].filter((x) => x.status !== 'resolved');
      hud.setObjective({
        id: null,
        title: open.length ? 'No ticket tracked' : 'Shift complete!',
        text: open.length ? 'Open the Tickets app and press “Track Ticket”' : 'All tickets resolved — great work!',
        sub: open.length ? 'Phone: TAB or P' : '',
        progress: open.length ? 0 : 1,
        mistakes: t ? t.mistakes : 0
      });
    }
    const t101 = this.get('101');
    world.stations.A.ghost.visible = this.stepKey(t101) === 'mount' && this.hasItem('spareMonitor') && !t101.flags.busy;
    world.setHints(hintIds);
    world.setWaypoint(waypoint);
    world.setQueue(this.queueView());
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
      result: t.result
    }));
  }

  /** Tooltip text for a hovered interactable. */
  describe(entry) {
    const a = entry.action;
    const t101 = this.get('101');
    const t102 = this.get('102');
    const t103 = this.get('103');
    const s1 = this.stepKey(t101);
    const s2 = this.stepKey(t102);
    const s3 = this.stepKey(t103);
    const A = this.ctx.world.stations.A;
    const ticketTag = (t) => (t.status === 'resolved' ? 'Resolved ✔' : `Ticket #${t.def.id}`);
    switch (a) {
      case 'A:inspect': return { title: 'Jessa’s workstation', sub: `${ticketTag(t101)} · Click to open Workbench` };
      case 'B:inspect': return { title: 'Paolo’s workstation', sub: `${ticketTag(t102)} · Click to open Workbench` };
      case 'rack:inspect': return { title: 'Server rack — ALK-SW01', sub: `${ticketTag(t103)} · Click to open Workbench` };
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
      case 'rack:port:4': return { title: 'Port 4 (UPLINK)', sub: t103.flags.held ? 'Click to snap the cable in' : 'Empty uplink port' };
      case 'rack:port:8': return { title: 'Port 8 (unused)', sub: 'Access port' };
      case 'store:spare': return { title: 'Spare 24" Monitor', sub: this.ctx.world.storage.spareTaken ? 'Taken' : 'Click to pick up' };
      case 'store:cat6': return { title: 'Cat6 LAN Cable (blue)', sub: 'Click to pick up' };
      case 'store:bin': return { title: 'RMA / E-Waste bin', sub: this.hasItem('faultyMonitor') || this.hasItem('damagedCable') ? 'Click to dispose defective parts' : 'Defective parts go here' };
      case 'npc:marco': return { title: 'Sir Marco', sub: 'Senior Tech · Click for a hint' };
      case 'npc:jessa': return { title: 'Jessa Villanueva', sub: 'CSR · Ticket #101' };
      case 'npc:paolo': return { title: 'Paolo Reyes', sub: 'CSR · Ticket #102' };
      case 'ojt:desk': return { title: 'Your OJT desk', sub: 'Click to open the Tickets app' };
      default: return { title: entry.label, sub: 'Click to interact' };
    }
  }
}
