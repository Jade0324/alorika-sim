/**
 * pcBuilder.js — PC Parts Lab (Equipment Room, south wall, under Gemini's PC-anatomy poster).
 *
 * A procedural training PC + monitor you can inspect, tear down in a safe order and rebuild
 * properly: I/O shield before the board, the golden triangle on the CPU, a pea-sized dot of
 * thermal paste, RAM in A2 + B2, GPU in the top x16 slot with its PCIe power, every cable home.
 * Then press power: debug LEDs, BIOS beeps and an OS that lists exactly what it detected.
 * Modes: Work (remove / install), Inspect (learn each part), Exploded view, Watch Sir Uncle Dags.
 */
import * as THREE from 'three';
import {
  V, box, cyl, plane, torus, roundedBox, mats, std, makeCanvas, canvasTex, labelMat, register, addStation, addCollider,
  mergeStatic, hitProxy, Tube, Led, Ring, LabPanel, richText, escapeHtml, fmtTime, clamp, keep, ease, roundRect, MONO, badgeSprite
} from './stationKit.js';

const STORE = 'alorika_sim_pclab';
const POS = { x: 3.0, z: -2.5 }; // Gemini-reserved spot (COLLAB.md); bench back touches the wall
const TOP = 0.925;
const CASE_AT = V(0, TOP, -0.1);
const FONT = '"Segoe UI", Arial, sans-serif';

// motherboard placement inside the case (ATX 305 × 244 mm, standing on the tray)
const MB = { x0: -0.205, y0: 0.455, z: -0.0888, w: 0.305, h: 0.244 };
const MB_ORIGIN = V(MB.x0 + MB.w / 2, MB.y0 - MB.h / 2, MB.z);
const BU = (u, v, h = 0) => V(MB.x0 + u, MB.y0 - v, MB.z + 0.0008 + h); // case coords of a board feature
const BL = (u, v, h = 0) => BU(u, v, h).sub(MB_ORIGIN); // same, local to the board group
const DIMM_U = { A1: 0.183, A2: 0.194, B1: 0.207, B2: 0.218 };
const PCIE_V = { PCIE1: 0.155, PCIE2: 0.215 };

/* ------------------------------------------------------------------ */
/* Knowledge base (Inspect mode)                                       */
/* ------------------------------------------------------------------ */

const INFO = {
  panel: { icon: '🪟', name: 'Tempered-glass side panel', what: 'Protects the components, guides airflow and shows off the build. Held on by four thumbscrews.', specs: '4 mm tempered glass · tool-less thumbscrews', tip: 'Lift it off with both hands and set it down flat. Glass + concrete floor = expensive sound.', fun: 'Tempered glass is about 4× stronger than normal glass, but the edges are its weak spot.' },
  gpu: { icon: '🎮', name: 'Graphics card (GPU)', what: 'Draws everything you see: windows, video, 3D. It plugs into the PCIe x16 slot and needs its own power cable.', specs: 'ALK Graphics 8 GB GDDR6 · PCIe 4.0 x16 · 1× 8-pin power · HDMI + DisplayPort', tip: 'Unplug the PCIe power and the monitor cable, unscrew the bracket, press the slot latch, then lift.', fun: 'This one card has thousands of tiny cores. Your CPU has six.' },
  ram1: { icon: '🧠', name: 'Memory (RAM) stick #1', what: 'Short-term working memory. Running programs live here; everything is wiped when the power goes off.', specs: '8 GB DDR4-3200 · slot A2', tip: 'Push both latches open. The notch only fits one way: line it up and press until both clips click.', fun: 'Two sticks in A2 + B2 = dual channel: two lanes on the memory highway.' },
  ram2: { icon: '🧠', name: 'Memory (RAM) stick #2', what: 'The second half of the dual-channel pair. Matching sticks work best together.', specs: '8 GB DDR4-3200 · slot B2', tip: 'Use slots A2 and B2 for two sticks: check the board manual, it is printed on the board too.', fun: '16 GB total: room for about 400 browser tabs. Please do not test that.' },
  cooler: { icon: '🌀', name: 'CPU cooler', what: 'Pulls heat off the CPU through a copper base and aluminium fins; the fan blows it away.', specs: 'Top-down cooler · 92 mm RGB fan · 4-pin PWM (CPU_FAN)', tip: 'Unplug CPU_FAN first, loosen the screws a little at a time in an X pattern.', fun: 'Without it, a modern CPU hits its thermal limit in seconds.' },
  cpu: { icon: '🔲', name: 'Processor (CPU)', what: 'The brain of the PC: it runs every program instruction, billions of times per second.', specs: '6 cores / 12 threads · 3.9 GHz · socket OJT-1', tip: 'Lift the retention arm, then line up the golden triangle with the socket marker. Never touch the pins!', fun: 'Thinner than a coin, about 10 billion transistors.' },
  m2: { icon: '💾', name: 'NVMe M.2 SSD (boot drive)', what: 'Super-fast storage that plugs straight into the board. Windows… er, AlorikaOS lives here.', specs: '1 TB NVMe · PCIe 4.0 x4 · ~5,000 MB/s', tip: 'Insert at about 30°, press down and fix it with the tiny standoff screw.', fun: 'About 10× faster than the SATA SSD, and the size of a stick of gum.' },
  ssd: { icon: '💽', name: '2.5" SATA SSD', what: 'Solid-state storage for files and apps. Needs a SATA data cable AND a SATA power cable.', specs: '512 GB · SATA III 6 Gb/s · ~550 MB/s', tip: 'Data cable (red, thin) goes to the motherboard; power cable (black, flat) comes from the PSU.', fun: 'No moving parts, so it does not care if you bump the desk.' },
  hdd: { icon: '📀', name: '3.5" hard disk drive (HDD)', what: 'Spinning magnetic platters: slow but cheap, great for big archives and backups.', specs: '2 TB · 7200 RPM · SATA', tip: 'Never move a PC while the HDD is spinning. The read head floats nanometres above the platter.', fun: 'The head flies closer to the platter than the width of a fingerprint ridge.' },
  mobo: { icon: '🟩', name: 'Motherboard', what: 'The main circuit board that connects everything: CPU, RAM, storage, graphics and power.', specs: 'ATX · OJT-B550 chipset · 4× DDR4 · 2× M.2 · 4× SATA · debug LEDs', tip: 'I/O shield first, then line the board up with the standoffs and screw it in. Snug, not gorilla-tight.', fun: 'The four little debug LEDs (CPU · DRAM · VGA · BOOT) tell you where a dead PC is stuck.' },
  psu: { icon: '🔌', name: 'Power supply (PSU)', what: 'Turns wall AC power into the steady DC voltages (12 V, 5 V, 3.3 V) the parts need.', specs: '650 W · 80+ Gold · fully modular', tip: 'Never open a PSU: its capacitors can hold a dangerous charge even when unplugged.', fun: '“Modular” means you only plug in the cables you need. Fewer cables, better airflow.' },
  ioshield: { icon: '🛡️', name: 'I/O shield', what: 'The metal plate around the rear ports. Grounds the board and keeps dust out.', specs: 'Pre-cut for this board’s USB, LAN, audio and HDMI ports', tip: 'Snap it into the case from the inside BEFORE the motherboard goes in.', fun: 'Officially the most-forgotten part in PC-building history.' },
  fans: { icon: '💨', name: 'Case fans (RGB)', what: 'Front fans pull cool air in, the rear fan pushes hot air out: front-to-back airflow.', specs: '3× 120 mm · ARGB', tip: 'Arrows on the fan frame show which way the air flows.', fun: 'RGB adds 10% performance. (It does not. But it looks like it.)' },
  chipset: { icon: '🧩', name: 'Chipset (under the heatsink)', what: 'The board’s traffic controller for USB, SATA and the extra PCIe lanes.', specs: 'OJT-B550', tip: 'Usually hidden under the graphics card.', fun: 'It once was two chips: the northbridge and the southbridge.' },
  cmos: { icon: '🔋', name: 'CMOS battery', what: 'A coin cell that keeps the BIOS clock and settings alive while the PC is unplugged.', specs: 'CR2032 · 3 V', tip: 'PC forgets the date after every power cut? Replace this battery.', fun: 'Pulling it out for a minute resets the BIOS: the classic “clear CMOS”.' },
  esd: { icon: '🔗', name: 'ESD wrist strap', what: 'Puts you and the PC on the same ground, so static drains away instead of zapping the parts.', specs: '1 MΩ safety resistor · clips to the ESD mat', tip: 'Strap on BEFORE you touch anything inside the case.', fun: 'You can carry 3,000 V of static without feeling it. RAM can die from about 100 V.' },
  paste: { icon: '🧴', name: 'Thermal paste', what: 'Fills microscopic air gaps between the CPU and the cooler so heat flows into the heatsink.', specs: 'Non-conductive ceramic compound', tip: 'One pea-sized dot in the middle: the cooler’s pressure spreads it.', fun: 'More paste does not cool better. It just makes a mess (and memes).' }
};

const CABLE_INFO = {
  ac: { name: 'AC power cord', short: 'AC cord', what: 'Wall power into the PSU. Unplug it before you touch anything inside!' },
  display: { name: 'HDMI display cable', short: 'HDMI', what: 'Monitor cable. It belongs in the graphics card, NOT the motherboard’s HDMI (this CPU has no built-in graphics).' },
  pcie: { name: 'PCIe 8-pin (GPU power)', short: 'PCIe 8-pin', what: 'Extra 150 W for the graphics card. Forget it and the card refuses to show a picture.' },
  eps: { name: 'EPS 8-pin (CPU power)', short: 'EPS 8-pin', what: 'Top-left of the board: power for the CPU. Forgetting it = no POST at all.' },
  atx24: { name: '24-pin ATX (board power)', short: '24-pin ATX', what: 'The big one. Main power for the motherboard.' },
  cpufan: { name: 'CPU_FAN cable', short: 'CPU_FAN', what: '4-pin fan header. Without it the BIOS shouts “CPU Fan Error!”.' },
  fpanel: { name: 'Front-panel connector', short: 'Front panel', what: 'Four tiny plugs (POWER SW, RESET SW, HDD LED, POWER LED) wire the case buttons and lights to the board header. No connector, no power button! LED plugs have a + side.' },
  sataData1: { name: 'SATA data cable (SSD)', short: 'SATA data · SSD', what: 'Thin red cable: SSD ↔ motherboard SATA port.' },
  sataPower1: { name: 'SATA power cable (SSD)', short: 'SATA power · SSD', what: 'Flat black cable: PSU → SSD.' },
  sataData2: { name: 'SATA data cable (HDD)', short: 'SATA data · HDD', what: 'Thin red cable: HDD ↔ motherboard SATA port.' },
  sataPower2: { name: 'SATA power cable (HDD)', short: 'SATA power · HDD', what: 'Flat black cable: PSU → HDD.' }
};

const PART_IDS = ['panel', 'gpu', 'ram1', 'ram2', 'cooler', 'cpu', 'm2', 'ssd', 'hdd', 'mobo', 'ioshield', 'psu'];
const INTERNAL_CABLES = ['pcie', 'eps', 'atx24', 'cpufan', 'fpanel', 'sataData1', 'sataPower1', 'sataData2', 'sataPower2'];

// which installed parts each cable joins (both must be in place to plug it)
const CABLE_NEEDS = {
  ac: ['psu'], display: [], pcie: ['psu', 'gpu'], eps: ['psu', 'mobo'], atx24: ['psu', 'mobo'], cpufan: ['cooler', 'mobo'],
  fpanel: ['mobo'], sataData1: ['ssd', 'mobo'], sataPower1: ['ssd', 'psu'], sataData2: ['hdd', 'mobo'], sataPower2: ['hdd', 'psu']
};
// cables that must be out before a part can come out
const PART_CABLES = {
  gpu: ['pcie', 'display'], cooler: ['cpufan'], ssd: ['sataData1', 'sataPower1'], hdd: ['sataData2', 'sataPower2'],
  mobo: ['atx24', 'eps', 'fpanel', 'sataData1', 'sataData2', 'cpufan'], psu: ['atx24', 'eps', 'pcie', 'sataPower1', 'sataPower2', 'ac']
};
// parts that must be out before a part can come out
const PART_BLOCKERS = { cpu: ['cooler'], mobo: ['gpu', 'ram1', 'ram2', 'cooler', 'cpu', 'm2'], ioshield: ['mobo'] };
// parts that must be in before a part can go in
const PART_NEEDS = { cpu: ['mobo'], cooler: ['cpu'], ram1: ['mobo'], ram2: ['mobo'], m2: ['mobo'], gpu: ['mobo'], mobo: ['ioshield'] };

// spread up/down/sideways as well as outwards, so the labels do not stack on top of each other
const EXPLODE = {
  panel: V(0, 0, 0.34), cooler: V(0.0, 0.13, 0.22), cpu: V(-0.06, 0.07, 0.15), ram1: V(0.1, 0.15, 0.12), ram2: V(0.17, 0.12, 0.12),
  gpu: V(0.02, -0.08, 0.26), m2: V(-0.13, 0.02, 0.18), ssd: V(0.06, -0.11, 0.22), hdd: V(0.2, 0.0, 0.2), psu: V(-0.2, 0.0, 0.2),
  mobo: V(0, 0.02, 0.07), ioshield: V(-0.21, 0.11, 0.04)
};

const TEARDOWN_PLAN = [
  ['shutdown', 'First, shut down the OS properly. Never just pull the plug.'],
  ['cable:ac', 'Switch off and unplug the AC cord. No power, no surprises.'],
  ['drain', 'Press the power button once to drain the leftover charge.'],
  ['esd', 'ESD strap on. Static electricity loves expensive parts.'],
  ['part:panel', 'Thumbscrews out, glass panel off. Gently!'],
  ['cable:display', 'Monitor cable off the graphics card…'],
  ['cable:pcie', '…and the PCIe power from the GPU.'],
  ['part:gpu', 'Press the slot latch, lift the GPU straight up.'],
  ['part:ram1', 'RAM: push the latches, the stick pops up.'],
  ['part:ram2', 'And the second stick.'],
  ['cable:cpufan', 'Unplug the CPU fan header…'],
  ['part:cooler', '…loosen the cooler in an X pattern and lift.'],
  ['part:cpu', 'Lift the retention arm, then the CPU. Touch only the edges!'],
  ['part:m2', 'One tiny screw and the M.2 SSD slides out.'],
  ['cable:sataData1', 'SATA data off the SSD…'],
  ['cable:sataPower1', '…and its power.'],
  ['part:ssd', 'SSD out.'],
  ['cable:sataData2', 'Same for the hard drive: data…'],
  ['cable:sataPower2', '…and power.'],
  ['part:hdd', 'HDD out of the cage. Hard drives hate being dropped.'],
  ['cable:atx24', 'The big 24-pin: squeeze the clip and wiggle it out.'],
  ['cable:eps', 'CPU power, top left.'],
  ['cable:fpanel', 'Front-panel wires off the header.'],
  ['part:mobo', 'Screws out, motherboard out.'],
  ['part:ioshield', 'Pop out the I/O shield.'],
  ['part:psu', 'And finally the PSU slides out the back. Fully stripped!']
];
const BUILD_PLAN = [
  ['part:psu', 'Building it back! PSU first, fan facing down.'],
  ['part:ioshield', 'I/O shield BEFORE the board. Everybody forgets it once.'],
  ['part:mobo', 'Motherboard onto the standoffs.'],
  ['part:cpu@0', 'Golden triangle to the socket marker, drop it in, arm down.'],
  ['paste:pea', 'Pea-sized dot of thermal paste. Not a smiley face.'],
  ['part:cooler', 'Cooler on, screws in an X pattern.'],
  ['cable:cpufan', 'CPU_FAN plugged in, or the BIOS will complain.'],
  ['part:ram1@A2', 'RAM in A2…'],
  ['part:ram2@B2', '…and B2 for dual channel.'],
  ['part:m2', 'M.2 drive in at an angle, then screw it down.'],
  ['part:gpu@PCIE1', 'Graphics card in the top x16 slot. Click!'],
  ['cable:pcie', 'PCIe power to the GPU.'],
  ['part:ssd', 'SSD on the shroud…'],
  ['cable:sataData1', 'Data cable…'],
  ['cable:sataPower1', 'Power cable.'],
  ['part:hdd', 'Hard drive back in the cage…'],
  ['cable:sataData2', 'Data…'],
  ['cable:sataPower2', 'Power.'],
  ['cable:atx24', '24-pin ATX, click.'],
  ['cable:eps', 'EPS 8-pin. Forget this and nothing POSTs.'],
  ['cable:fpanel', 'Front-panel header: **PW** for the power switch, **RS** for reset, LEDs **+** to **+**.'],
  ['part:panel', 'Glass panel back on.'],
  ['cable:display@gpu', 'Monitor cable into the GRAPHICS CARD, not the motherboard.'],
  ['cable:ac', 'AC cord in.'],
  ['power', 'Moment of truth… power on!']
];

// Fault Hunt: Sir Uncle Dags quietly breaks one thing, you diagnose it from the symptoms.
const FAULTS = [
  { id: 'eps', story: 'Ken’s PC will not boot after Facilities “tidied the cables”.', fix: 'The **EPS 8-pin CPU power** cable was unplugged.', apply: (pc) => pc.forceCable('eps', false) },
  { id: 'pcie', story: 'Mika says her PC turns on but shows a weird message.', fix: 'The **PCIe power** cable to the graphics card was unplugged.', apply: (pc) => pc.forceCable('pcie', false) },
  { id: 'atx24', story: 'Leo’s PC is completely dead since it moved to a new desk.', fix: 'The **24-pin ATX** main power cable was unplugged.', apply: (pc) => pc.forceCable('atx24', false) },
  { id: 'cpufan', story: 'Rhea’s PC stops at a BIOS error every single morning.', fix: 'The cooler fan was not plugged into **CPU_FAN**.', apply: (pc) => pc.forceCable('cpufan', false) },
  { id: 'fpanel', story: 'Paolo swears he pressed the power button. Many, many times.', fix: 'The **front-panel** connector (the power button wires) was off the header.', apply: (pc) => pc.forceCable('fpanel', false) },
  { id: 'display', story: 'A new hire plugged the monitor in “wherever it fit”.', fix: 'The **HDMI** was in the motherboard port instead of the graphics card.', apply: (pc) => pc.forceCable('display', true, 'mobo') },
  { id: 'ram', story: 'This PC came back from a courier. It beeps at everyone.', fix: 'Both **RAM sticks** had worked loose: they needed reseating.', apply: (pc) => pc.loosen('ram') },
  { id: 'm2', story: 'Someone “upgraded” this PC over the weekend. Now it cannot find the OS.', fix: 'The **M.2 SSD** had popped out of its slot.', apply: (pc) => pc.loosen('m2') },
  { id: 'fpswap', story: 'Paolo “tidied up the wires” inside this PC. Now the power button does nothing.', fix: 'The **POWER SW** and **RESET SW** plugs were swapped on the front-panel header.', apply: (pc) => Object.assign(pc.state.fp, { PWR: 'RESET', RESET: 'PWR' }) }
];

// Front-panel header (Intel layout). Slots are pin pairs; the silkscreen is what the board prints.
const FP_SLOTS = {
  HDD: { row: 0, col: 0, pins: '1 + 3', silk: ['HD+', 'HD−'] },
  RESET: { row: 0, col: 2, pins: '5 + 7', silk: ['RS−', 'RS+'] },
  PLED: { row: 1, col: 0, pins: '2 + 4', silk: ['PL+', 'PL−'] },
  PWR: { row: 1, col: 2, pins: '6 + 8', silk: ['PW+', 'PW−'] }
};
const FP_PLUGS = {
  PWR: { label: 'POWER SW', color: '#e8eef7', led: false, what: 'the power switch', code: 'PW' },
  RESET: { label: 'RESET SW', color: '#5aa2ff', led: false, what: 'the reset switch', code: 'RS' },
  HDD: { label: 'H.D.D. LED', color: '#ff6b6b', led: true, what: 'the drive-activity LED', code: 'HD' },
  PLED: { label: 'POWER LED', color: '#2ee87a', led: true, what: 'the power LED', code: 'PL' }
};
const FP_OK = { PWR: 'PWR', RESET: 'RESET', HDD: 'HDD', PLED: 'PLED', hddRev: false, pledRev: false };

/* ------------------------------------------------------------------ */
/* The lab                                                             */
/* ------------------------------------------------------------------ */

export class PcBuilder {
  constructor(ctx, center) {
    this.ctx = ctx;
    this.center = center;
    this.tweens = center.tweens;
    this.sfx = center.sfx;
    this.call = center.call;
    this.time = 0;
    this.active = false;
    this.tab = 'work';
    this.exploded = false;
    this.busy = false;
    this.held = null;
    this.selectedInfo = null;
    this.demoToken = 0;
    this.labels = [];
    this.stats = this.loadStats();
    this.parts = {};
    this.cables = {};
    this.state = { os: 'desktop', ac: true, esd: false, drained: false, paste: 'pea', cpuRot: 0, gpuSlot: 'PCIE1', display: 'gpu', ramSlots: { ram1: 'A2', ram2: 'B2' }, ramLoose: {}, m2Loose: false, fp: { ...FP_OK } };
    this.session = null; // { phase, start, mistakes, hints, demo }
    this.rgbMats = [];

    this.build3D();
    this.buildCoach();
    this.panel = new LabPanel({
      key: 'pcbuild',
      icon: '🖥️',
      kicker: 'Training station · Equipment Room',
      title: 'PC Parts Lab',
      onAction: (act, el) => this.onAction(act, el)
    });
    this.bindEvents();
    this.screen.draw('desktop', this.osInfo());
    this.updateRings();
    this.render();
  }

  loadStats() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || '{}');
      return { teardown: s.teardown || 0, build: s.build || 0, builds: s.builds || 0, teardowns: s.teardowns || 0, faults: s.faults || 0, fault: s.fault || 0 };
    } catch {
      return { teardown: 0, build: 0, builds: 0, teardowns: 0, faults: 0, fault: 0 };
    }
  }

  saveStats() {
    localStorage.setItem(STORE, JSON.stringify(this.stats));
  }

  /* ================================================================ */
  /* 3D                                                               */
  /* ================================================================ */

  build3D() {
    const M = mats();
    const g = new THREE.Group();
    g.name = 'pc-lab';
    g.position.set(POS.x, 0, POS.z);
    g.rotation.y = Math.PI; // front (+z local) faces north, into the room
    this.ctx.world.root.add(g);
    this.group = g;

    // bench
    box(g, 2.4, 0.05, 0.8, M.benchTop, 0, TOP - 0.025, 0);
    box(g, 2.42, 0.012, 0.82, M.metalDark, 0, TOP - 0.056, 0);
    for (const sx of [-1.15, 1.15]) for (const sz of [-0.35, 0.35]) box(g, 0.045, TOP - 0.05, 0.045, M.metal, sx, (TOP - 0.05) / 2, sz);
    box(g, 2.3, 0.025, 0.7, M.metalDark, 0, 0.25, 0);
    // drawers under the bench (left)
    for (let i = 0; i < 3; i++) {
      box(g, 0.5, 0.17, 0.66, std(0x26303d, 0.6, 0.2), -0.85, 0.36 + i * 0.18, 0);
      box(g, 0.16, 0.02, 0.02, M.steel, -0.85, 0.4 + i * 0.18, 0.335);
    }
    plane(g, 1.6, 0.07, labelMat('PC PARTS LAB  ·  TEAR IT DOWN  ·  BUILD IT BACK  ·  MAKE IT POST', { width: 1024, height: 46, bg: '#0b1730', fg: '#35e0ff', size: 26 }), 0, TOP - 0.08, 0.411);
    // ESD mat with a printed parts map
    plane(g, 2.3, 0.72, M.esd, 0, TOP + 0.0012, 0).rotation.x = -Math.PI / 2;
    const map = this.partsMapTexture();
    plane(g, 0.88, 0.68, new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), 0.74, TOP + 0.0022, -0.02).rotation.x = -Math.PI / 2;

    this.case = this.buildCase(g);
    this.buildParts();
    this.buildCables();
    this.monitor = this.buildMonitor(g);
    this.buildDesk(g);

    // explore click target + collider (top just below the case top, so the duck up there stays clickable)
    const hit = hitProxy(g, 2.46, 1.38, 0.86, 0, 0.69, 0);
    register(this.ctx, hit, 'pcbuild:bench', 'PC Parts Lab', {
      range: 3.8,
      describe: () => ({ title: 'PC Parts Lab 🖥️', sub: 'Tear down & rebuild a real PC · Click to open the bench' })
    });
    addCollider(this.ctx, { minX: POS.x - 1.24, maxX: POS.x + 1.24, minZ: POS.z - 0.42, maxZ: POS.z + 0.42 });

    this.station = addStation(this.ctx, 'pcbuild', {
      title: 'Equipment Room — PC Parts Lab',
      zone: 'equipment',
      group: g,
      // framed so the subject sits right of the coaching panel (which covers the left third)
      viewDefs: {
        bench: { label: 'Bench', pos: V(-0.42, 1.62, 1.2), target: V(-0.42, 1.0, -0.1) },
        inside: { label: 'Inside the Case', pos: V(-0.15, 1.24, 0.5), target: V(-0.19, 1.15, -0.12) },
        board: { label: 'CPU & RAM', pos: V(-0.13, 1.36, 0.16), target: V(-0.16, 1.3, -0.19) },
        tray: { label: 'Parts Mat', pos: V(0.5, 1.5, 0.58), target: V(0.5, TOP, -0.03) },
        exploded: { label: 'Exploded View', pos: V(-0.34, 1.47, 1.08), target: V(-0.12, 1.2, -0.02) }
      },
      defaultView: 'bench'
    });

    mergeStatic(g);
    this.badge = badgeSprite('🖥️ Take a PC apart!', { bg: '#19c2b5', fg: '#062a28' });
    this.badge.position.set(0, 1.62, 0.05);
    this.badge.visible = !localStorage.getItem('alorika_sim_pclab_seen');
    g.add(this.badge);
  }

  partsMapTexture() {
    const c = makeCanvas(880, 680);
    const g = c.getContext('2d');
    g.fillStyle = '#2d6e58';
    g.fillRect(0, 0, 880, 680);
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < 880; x += 40) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 680);
      g.stroke();
    }
    for (let y = 0; y < 680; y += 40) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(880, y);
      g.stroke();
    }
    g.font = `800 26px ${FONT}`;
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillText('PARTS MAP · keep every part in its outline', 24, 40);
    // outlines are drawn from the tray layout (mat-local: x -0.44…0.44 → 0…880, z -0.34…0.34 → 0…680)
    this.trayLayout().filter((t) => t.w > 0).forEach(({ label, x, z, w, d }) => {
      const px = (x - 0.74 + 0.44) * 1000;
      const pz = (z + 0.02 + 0.34) * 1000;
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.setLineDash([10, 7]);
      g.lineWidth = 3;
      roundRect(g, px - (w * 1000) / 2, pz - (d * 1000) / 2, w * 1000, d * 1000, 10);
      g.stroke();
      g.setLineDash([]);
      g.font = `700 17px ${FONT}`;
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillText(label, px - (w * 1000) / 2 + 6, pz + (d * 1000) / 2 + 18);
    });
    return canvasTex(c);
  }

  /** Where each part lies on the mat (bench-local x/z, footprint w × d, rotation). */
  trayLayout() {
    return [
      { id: 'mobo', label: 'MOTHERBOARD', x: 0.54, z: -0.2, w: 0.33, d: 0.27, rot: [-Math.PI / 2, 0, 0], y: 0.004 },
      { id: 'psu', label: 'PSU', x: 0.9, z: -0.24, w: 0.17, d: 0.17, rot: [0, Math.PI / 2, 0], y: 0.043 },
      { id: 'ioshield', label: 'I/O SHIELD', x: 1.08, z: -0.29, w: 0.07, d: 0.18, rot: [0, 0, Math.PI / 2], y: 0.004 },
      { id: 'cooler', label: 'COOLER', x: 1.08, z: -0.12, w: 0.11, d: 0.11, rot: [-Math.PI / 2, 0, 0], y: 0.045 },
      { id: 'gpu', label: 'GRAPHICS CARD', x: 0.54, z: 0.07, w: 0.3, d: 0.15, rot: [0, 0, 0], y: 0.019 },
      { id: 'hdd', label: 'HDD', x: 0.86, z: -0.03, w: 0.16, d: 0.12, rot: [0, Math.PI / 2, 0], y: 0.014 },
      { id: 'ssd', label: 'SSD', x: 1.07, z: 0.03, w: 0.11, d: 0.08, rot: [0, 0, 0], y: 0.004 },
      { id: 'ram1', label: 'RAM', x: 0.47, z: 0.22, w: 0.15, d: 0.045, rot: [0, 0, Math.PI / 2], y: 0.002 },
      { id: 'ram2', label: 'RAM', x: 0.47, z: 0.275, w: 0.15, d: 0.045, rot: [0, 0, Math.PI / 2], y: 0.002 },
      { id: 'm2', label: 'M.2', x: 0.66, z: 0.25, w: 0.095, d: 0.04, rot: [-Math.PI / 2, 0, 0], y: 0.002 },
      { id: 'cpu', label: 'CPU', x: 0.81, z: 0.2, w: 0.06, d: 0.06, rot: [-Math.PI / 2, 0, 0], y: 0.002 },
      { id: 'panel', label: 'GLASS PANEL (lean on wall)', x: 0.78, z: 0.29, w: 0.0, d: 0.0, rot: [0, 0, 0], y: 0 }
    ];
  }

  /* ---------------- case ---------------- */

  buildCase(g) {
    const M = mats();
    const c = keep(new THREE.Group());
    c.position.copy(CASE_AT);
    g.add(c);
    const shell = M.caseBlack;
    box(c, 0.46, 0.012, 0.22, shell, 0, 0.006, 0);
    const meshTex = (() => {
      const cv = makeCanvas(64, 64);
      const x = cv.getContext('2d');
      x.fillStyle = '#121519';
      x.fillRect(0, 0, 64, 64);
      x.fillStyle = '#05070a';
      for (let i = 0; i < 64; i += 8) for (let j = 0; j < 64; j += 8) {
        x.beginPath();
        x.arc(i + 4 + ((j / 8) % 2) * 4, j + 4, 2.6, 0, Math.PI * 2);
        x.fill();
      }
      return canvasTex(cv, { repeat: [8, 4] });
    })();
    const meshMat = std(0xffffff, 0.6, 0.3, { map: meshTex });
    box(c, 0.46, 0.012, 0.22, meshMat, 0, 0.474, 0);
    box(c, 0.012, 0.48, 0.22, meshMat, 0.224, 0.24, 0);
    box(c, 0.006, 0.48, 0.22, shell, -0.227, 0.24, 0);
    box(c, 0.46, 0.48, 0.006, shell, 0, 0.24, -0.108); // back side panel / motherboard tray
    for (const fx of [-0.2, 0.2]) for (const fz of [-0.09, 0.09]) cyl(c, 0.012, 0.014, 0.01, M.rubber, fx, -0.004, fz, 10);
    // front-top I/O + power button
    box(c, 0.08, 0.004, 0.09, M.plasticDark, 0.165, 0.481, 0.035);
    for (let i = 0; i < 2; i++) box(c, 0.012, 0.004, 0.006, M.portBlack, 0.15 + i * 0.018, 0.484, 0.035);
    // rear: expansion covers + exhaust vents + PSU opening
    for (let i = 0; i < 7; i++) box(c, 0.003, 0.012, 0.11, M.steel, -0.231, 0.12 + i * 0.02, 0.0);
    // PSU shroud (with a window onto the PSU label)
    box(c, 0.31, 0.004, 0.2, shell, -0.07, 0.153, 0.0);
    box(c, 0.004, 0.153, 0.2, shell, 0.083, 0.0765, 0.0);
    box(c, 0.31, 0.04, 0.004, shell, -0.07, 0.133, 0.102);
    box(c, 0.31, 0.03, 0.004, shell, -0.07, 0.015, 0.102);
    box(c, 0.05, 0.08, 0.004, shell, -0.2, 0.07, 0.102);
    box(c, 0.05, 0.08, 0.004, shell, 0.06, 0.07, 0.102);
    plane(c, 0.09, 0.018, labelMat('ALORIKA', { width: 256, height: 52, bg: '#121519', fg: '#35e0ff', size: 34 }), 0.02, 0.135, 0.1045);
    // HDD cage: solid wall at the back, an open frame at the front so you can see (and grab) the drive
    box(c, 0.12, 0.13, 0.004, M.steel, 0.15, 0.08, -0.085);
    for (const cy of [0.02, 0.14]) box(c, 0.12, 0.01, 0.004, M.steel, 0.15, cy, 0.085);
    for (const cx of [0.093, 0.207]) box(c, 0.006, 0.13, 0.004, M.steel, cx, 0.08, 0.085);
    box(c, 0.12, 0.004, 0.17, M.steel, 0.15, 0.015, 0);
    // fans (front ×2, rear ×1) with RGB rings
    this.fans = [];
    const rgb = this.makeRgbMat(0);
    for (const [fx, fy, fz, dir] of [[0.205, 0.255, 0, -1], [0.205, 0.385, 0, -1], [-0.212, 0.39, 0.035, 1]]) this.fans.push(this.buildFan(c, V(fx, fy, fz), dir, rgb));
    register(this.ctx, this.fans.map((f) => f.group), 'pcbuild:info:fans', 'Case fans', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('info', 'fans') });
    // power button (front top)
    const btn = keep(new THREE.Group());
    btn.position.set(0.195, 0.482, 0.06);
    c.add(btn);
    cyl(btn, 0.012, 0.012, 0.006, M.metal, 0, 0, 0, 18);
    this.powerRing = torus(btn, 0.013, 0.0016, new THREE.MeshBasicMaterial({ color: 0x35e0ff, toneMapped: false }), 0, 0.003, 0, 6, 24);
    this.powerRing.rotation.x = Math.PI / 2;
    keep(this.powerRing);
    hitProxy(btn, 0.05, 0.03, 0.05);
    register(this.ctx, btn, 'pcbuild:power', 'Power button', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('power') });
    mergeStatic(btn);
    this.powerBtn = btn;
    // reset button + drive-activity LED, on the front-top I/O panel. The reset sits beside the power
    // button on the camera side (-x): behind it, the power button's big hit box covered it, and the
    // shallow bench camera only saw it edge-on. Its hit box stands proud of the panel so it can be clicked.
    const rbtn = keep(new THREE.Group());
    rbtn.position.set(0.152, 0.4834, 0.06);
    c.add(rbtn);
    cyl(rbtn, 0.0045, 0.0045, 0.003, std(0x8a1f1f, 0.5), 0, 0, 0, 12);
    hitProxy(rbtn, 0.024, 0.024, 0.026, 0, 0.007, 0);
    register(this.ctx, rbtn, 'pcbuild:resetbtn', 'Reset button', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('resetbtn') });
    mergeStatic(rbtn);
    this.hddLed = new Led(c, V(0.205, 0.4834, 0.004), { size: 0.0022, color: 'off', normal: V(0, 1, 0) });
    mergeStatic(c);
    return c;
  }

  makeRgbMat(phase) {
    const m = new THREE.MeshBasicMaterial({ color: 0xff00ff, toneMapped: false });
    m.userData.phase = phase;
    this.rgbMats.push(m);
    return m;
  }

  buildFan(parent, pos, dir, rgb) {
    const M = mats();
    const f = keep(new THREE.Group());
    f.position.copy(pos);
    f.rotation.y = Math.PI / 2; // face along x
    parent.add(f);
    const frame = std(0x15181d, 0.6);
    for (const [w, h, x, y] of [[0.12, 0.008, 0, 0.056], [0.12, 0.008, 0, -0.056], [0.008, 0.12, 0.056, 0], [0.008, 0.12, -0.056, 0]]) box(f, w, h, 0.02, frame, x, y, 0);
    const ring = torus(f, 0.055, 0.0028, rgb, 0, 0, 0.011 * dir, 6, 36);
    keep(ring);
    const blades = keep(new THREE.Group());
    f.add(blades);
    cyl(blades, 0.018, 0.018, 0.016, M.plasticDark, 0, 0, 0, 14).rotation.x = Math.PI / 2;
    const bladeMat = std(0xc9d3de, 0.45);
    for (let i = 0; i < 7; i++) {
      const b = box(blades, 0.044, 0.016, 0.002, bladeMat, 0, 0, 0);
      const a = (i / 7) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0);
      b.rotation.set(0.35, 0, a);
    }
    mergeStatic(blades);
    mergeStatic(f);
    return { group: f, blades };
  }

  /* ---------------- parts ---------------- */

  addPart(id, group, homePos, opts = {}) {
    group.position.copy(homePos);
    if (opts.rot) group.rotation.set(...opts.rot);
    keep(group);
    this.case.add(group);
    const part = {
      id,
      group,
      home: { pos: group.position.clone(), quat: group.quaternion.clone() },
      installed: true,
      animKeep: opts.animKeep || []
    };
    this.parts[id] = part;
    mergeStatic(group);
    register(this.ctx, group, `pcbuild:part:${id}`, INFO[id].name, { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('part', id) });
    return part;
  }

  buildParts() {
    const M = mats();
    const C = this.case;
    this.slotProxies = [];

    /* motherboard */
    const mb = new THREE.Group();
    const pcbTex = this.boardTexture();
    box(mb, MB.w, MB.h, 0.0016, std(0xffffff, 0.55, 0.15, { map: pcbTex }), 0, 0, 0);
    // socket + lever + triangle
    const sock = BL(0.12, 0.075, 0.002);
    box(mb, 0.046, 0.046, 0.004, std(0x2b2f36, 0.5, 0.2), sock.x, sock.y, sock.z);
    box(mb, 0.038, 0.038, 0.0042, std(0xc9b48a, 0.4, 0.6), sock.x, sock.y, sock.z + 0.0002);
    cyl(mb, 0.0012, 0.0012, 0.05, M.steel, sock.x + 0.027, sock.y, sock.z + 0.003, 6);
    const tri = new THREE.Mesh(new THREE.CircleGeometry(0.004, 3), new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
    tri.position.set(sock.x - 0.02, sock.y - 0.02, sock.z + 0.0025);
    tri.rotation.z = Math.PI / 4 + Math.PI;
    mb.add(tri);
    // VRM heatsinks, rear I/O cover, chipset, M.2 heatsink pad, battery, caps
    const vrm = std(0x3a4250, 0.35, 0.7);
    const p1 = BL(0.118, 0.0175, 0.011);
    box(mb, 0.115, 0.025, 0.022, vrm, p1.x, p1.y, p1.z);
    const p2 = BL(0.0475, 0.0825, 0.011);
    box(mb, 0.025, 0.095, 0.022, vrm, p2.x, p2.y, p2.z);
    const io = BL(0.0175, 0.075, 0.016);
    box(mb, 0.035, 0.15, 0.032, std(0x1b1f26, 0.4, 0.4), io.x, io.y, io.z);
    plane(mb, 0.12, 0.022, labelMat('ALORIKA', { width: 320, height: 60, bg: '#1b1f26', fg: '#35e0ff', size: 40 }), io.x, io.y, io.z + 0.0165).rotation.z = Math.PI / 2;
    const cs = BL(0.205, 0.19, 0.006);
    box(mb, 0.042, 0.042, 0.01, std(0xa9b4c2, 0.3, 0.8), cs.x, cs.y, cs.z);
    const bat = BL(0.155, 0.2, 0.002);
    cyl(mb, 0.01, 0.01, 0.003, std(0xd9dde3, 0.25, 0.9), bat.x, bat.y, bat.z, 18).rotation.x = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const cp = BL(0.07 + (i % 4) * 0.012, 0.035 + Math.floor(i / 4) * 0.012, 0.004);
      cyl(mb, 0.0028, 0.0028, 0.008, std(0x1a1d22, 0.4, 0.3), cp.x, cp.y, cp.z, 8).rotation.x = Math.PI / 2;
    }
    // DIMM slots (+ latches)
    for (const [k, u] of Object.entries(DIMM_U)) {
      const p = BL(u, 0.0785, 0.004);
      box(mb, 0.006, 0.133, 0.008, k.endsWith('2') ? std(0x6b7787, 0.5) : std(0x23272e, 0.5), p.x, p.y, p.z);
      box(mb, 0.007, 0.006, 0.012, M.plasticLight, p.x, p.y + 0.069, p.z + 0.002);
      box(mb, 0.007, 0.006, 0.012, M.plasticLight, p.x, p.y - 0.069, p.z + 0.002);
    }
    // PCIe slots
    for (const [k, v] of Object.entries(PCIE_V)) {
      const p = BL(0.0645, v, 0.005);
      box(mb, 0.089, 0.006, 0.01, k === 'PCIE1' ? std(0xaab3bd, 0.3, 0.8) : std(0x23272e, 0.5), p.x, p.y, p.z);
    }
    const x1 = BL(0.04, 0.185, 0.005);
    box(mb, 0.025, 0.006, 0.01, std(0x23272e, 0.5), x1.x, x1.y, x1.z);
    // M.2 connector + standoff
    const m2c = BL(0.035, 0.133, 0.003);
    box(mb, 0.006, 0.024, 0.005, std(0x23272e, 0.5), m2c.x, m2c.y, m2c.z);
    const m2s = BL(0.115, 0.133, 0.002);
    cyl(mb, 0.0025, 0.0025, 0.004, M.gold, m2s.x, m2s.y, m2s.z, 8).rotation.x = Math.PI / 2;
    // power headers, SATA, fan header, front panel
    const p24 = BL(0.293, 0.09, 0.006);
    box(mb, 0.009, 0.054, 0.012, std(0x23272e, 0.5), p24.x, p24.y, p24.z);
    const peps = BL(0.048, 0.01, 0.005);
    box(mb, 0.02, 0.01, 0.01, std(0x23272e, 0.5), peps.x, peps.y, peps.z);
    for (let i = 0; i < 4; i++) {
      const ps = BL(0.293, 0.2 + i * 0.012, 0.004);
      box(mb, 0.008, 0.009, 0.008, std(0x2b2f36, 0.5), ps.x, ps.y, ps.z);
    }
    const pf = BL(0.185, 0.006, 0.003);
    box(mb, 0.01, 0.004, 0.006, std(0xf0f0f0, 0.5), pf.x, pf.y, pf.z);
    const fp = BL(0.255, 0.236, 0.003);
    box(mb, 0.014, 0.005, 0.006, std(0x23272e, 0.5), fp.x, fp.y, fp.z);
    // standoff screws
    for (const [u, v] of [[0.01, 0.01], [0.16, 0.01], [0.295, 0.01], [0.01, 0.235], [0.16, 0.235], [0.295, 0.235]]) {
      const s = BL(u, v, 0.001);
      cyl(mb, 0.0035, 0.0035, 0.002, M.gold, s.x, s.y, s.z, 10).rotation.x = Math.PI / 2;
    }
    // debug LEDs (CPU · DRAM · VGA · BOOT)
    this.debugLeds = {};
    ['CPU', 'DRAM', 'VGA', 'BOOT'].forEach((k, i) => {
      const p = BL(0.276, 0.132 + i * 0.008, 0.002);
      this.debugLeds[k] = new Led(mb, p, { size: 0.0035, color: 'off' });
    });
    const mobo = this.addPart('mobo', mb, MB_ORIGIN.clone());
    register(this.ctx, hitProxy(mb, 0.045, 0.045, 0.02, cs.x, cs.y, cs.z), 'pcbuild:info:chipset', 'Chipset', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('info', 'chipset') });
    register(this.ctx, hitProxy(mb, 0.024, 0.024, 0.012, bat.x, bat.y, bat.z), 'pcbuild:info:cmos', 'CMOS battery', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('info', 'cmos') });
    mobo.slotWorld = (k) => BU(DIMM_U[k], 0.0785, 0.004);

    /* I/O shield */
    const ios = new THREE.Group();
    const iosTex = (() => {
      const cv = makeCanvas(64, 256);
      const x = cv.getContext('2d');
      x.fillStyle = '#b8c0c9';
      x.fillRect(0, 0, 64, 256);
      x.fillStyle = '#20252c';
      [[8, 14, 22, 12], [34, 14, 22, 12], [8, 34, 22, 12], [34, 34, 22, 12], [14, 64, 36, 30], [10, 108, 44, 18], [16, 140, 10, 10], [32, 140, 10, 10], [48, 140, 10, 10], [16, 160, 10, 10], [32, 160, 10, 10], [10, 190, 44, 28]].forEach(([a, b, w, h]) => x.fillRect(a, b, w, h));
      return canvasTex(cv);
    })();
    box(ios, 0.0015, 0.152, 0.042, std(0xffffff, 0.4, 0.7, { map: iosTex }), 0, 0, 0);
    this.addPart('ioshield', ios, V(-0.2232, 0.38, -0.068));
    // From the side the rear fan hides the shield, so give it a reach-in grab area just inside the
    // fan. It only exists while the board is out (otherwise it would sit over the board's rear I/O).
    const iosEntry = ios.userData.entry;
    if (iosEntry) {
      this.iosProxy = hitProxy(C, 0.03, 0.16, 0.05, -0.19, 0.38, -0.068);
      this.iosProxy.userData.keep = true;
      this.iosProxy.userData.entry = iosEntry;
      this.iosProxy.visible = false;
      iosEntry.objects.push(this.iosProxy);
    }

    /* CPU */
    const cpu = new THREE.Group();
    box(cpu, 0.04, 0.04, 0.0022, std(0x1f6b3a, 0.5, 0.2), 0, 0, 0);
    const ihsTex = (() => {
      const cv = makeCanvas(128, 128);
      const x = cv.getContext('2d');
      const grd = x.createLinearGradient(0, 0, 128, 128);
      grd.addColorStop(0, '#d9dde3');
      grd.addColorStop(1, '#9aa3ad');
      x.fillStyle = grd;
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = '#2a3039';
      x.font = `800 15px ${FONT}`;
      x.textAlign = 'center';
      x.fillText('ALORIKA', 64, 52);
      x.font = `700 12px ${FONT}`;
      x.fillText('OJT-6 3.9GHz', 64, 72);
      x.fillText('6C / 12T', 64, 88);
      return canvasTex(cv);
    })();
    box(cpu, 0.033, 0.033, 0.003, std(0xffffff, 0.3, 0.75, { map: ihsTex }), 0, 0, 0.0025);
    const cpuTri = new THREE.Mesh(new THREE.CircleGeometry(0.0035, 3), new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
    cpuTri.position.set(-0.0175, -0.0175, 0.0012);
    cpuTri.rotation.z = Math.PI / 4 + Math.PI;
    cpu.add(cpuTri);
    // thermal paste blob (size set later)
    this.pasteBlob = new THREE.Mesh(new THREE.SphereGeometry(0.006, 14, 8), std(0xd9dde3, 0.35, 0.2));
    this.pasteBlob.position.set(0, 0, 0.0045);
    this.pasteBlob.scale.set(1, 1, 0.4);
    keep(this.pasteBlob);
    cpu.add(this.pasteBlob);
    const cpuHome = BU(0.12, 0.075, 0.0055);
    this.addPart('cpu', cpu, cpuHome);
    const sockProxy = hitProxy(C, 0.05, 0.05, 0.02, cpuHome.x, cpuHome.y, cpuHome.z);
    this.slotProxies.push(sockProxy);
    register(this.ctx, sockProxy, 'pcbuild:slot:socket', 'CPU socket', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('slot', 'socket') });

    /* CPU cooler */
    const cool = new THREE.Group();
    box(cool, 0.044, 0.044, 0.006, M.copper, 0, 0, 0.003);
    for (let i = 0; i < 4; i++) cyl(cool, 0.003, 0.003, 0.085, M.copper, 0, -0.024 + i * 0.016, 0.009, 8).rotation.z = Math.PI / 2;
    const fins = std(0xc9d0d8, 0.3, 0.85);
    for (let i = 0; i < 13; i++) box(cool, 0.09, 0.0012, 0.03, fins, 0, -0.042 + i * 0.007, 0.024);
    box(cool, 0.092, 0.092, 0.003, std(0x15181d, 0.6), 0, 0, 0.04);
    const coolFan = keep(new THREE.Group());
    coolFan.position.set(0, 0, 0.047);
    cool.add(coolFan);
    cyl(coolFan, 0.014, 0.014, 0.006, std(0x15181d, 0.5), 0, 0, 0, 14).rotation.x = Math.PI / 2;
    plane(coolFan, 0.024, 0.024, labelMat('◆', { width: 64, height: 64, bg: '#15181d', fg: '#35e0ff', size: 40, radius: 32 }), 0, 0, 0.0035);
    const cBlade = std(0x2a3039, 0.5);
    for (let i = 0; i < 9; i++) {
      const b = box(coolFan, 0.03, 0.012, 0.0015, cBlade, 0, 0, 0);
      const a = (i / 9) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0);
      b.rotation.set(0.4, 0, a);
    }
    mergeStatic(coolFan);
    const coolRing = torus(cool, 0.043, 0.0025, this.makeRgbMat(0.33), 0, 0, 0.043, 6, 36);
    keep(coolRing);
    this.coolFan = coolFan;
    this.addPart('cooler', cool, BU(0.12, 0.075, 0.009));

    /* RAM */
    const makeRam = (phase) => {
      const r = new THREE.Group();
      box(r, 0.0012, 0.133, 0.031, std(0x1f6b3a, 0.5, 0.2), 0, 0, 0);
      const spread = std(0x2a3039, 0.35, 0.6);
      for (const sx of [-0.0016, 0.0016]) box(r, 0.0016, 0.13, 0.032, spread, sx, 0, 0.002);
      plane(r, 0.09, 0.012, labelMat('ALORIKA DDR4', { width: 384, height: 52, bg: '#2a3039', fg: '#ffffff', size: 30 }), 0.0025, 0, 0.004, Math.PI / 2).rotation.z = Math.PI / 2;
      box(r, 0.0028, 0.128, 0.004, std(0xe6b84c, 0.3, 0.85), 0, 0, -0.0165);
      const bar = box(r, 0.004, 0.124, 0.005, this.makeRgbMat(phase), 0, 0, 0.0185);
      keep(bar);
      return r;
    };
    const ramHome = (slot) => BU(DIMM_U[slot], 0.0785, 0.0215);
    this.addPart('ram1', makeRam(0.55), ramHome('A2'));
    this.addPart('ram2', makeRam(0.7), ramHome('B2'));
    this.ramHome = ramHome;
    // slot click targets only exist while a part is held (so they never block clicks on installed parts)
    for (const k of Object.keys(DIMM_U)) {
      const p = BU(DIMM_U[k], 0.0785, 0.008);
      const px = hitProxy(C, 0.009, 0.14, 0.02, p.x, p.y, p.z);
      this.slotProxies.push(px);
      register(this.ctx, px, `pcbuild:slot:${k}`, `DIMM slot ${k}`, { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('slot', k) });
    }

    /* M.2 */
    const m2 = new THREE.Group();
    box(m2, 0.08, 0.022, 0.0012, std(0x14181e, 0.5, 0.2), 0, 0, 0);
    box(m2, 0.022, 0.016, 0.0016, M.black, -0.018, 0, 0.0012);
    box(m2, 0.012, 0.012, 0.0016, M.black, 0.012, 0, 0.0012);
    plane(m2, 0.05, 0.018, labelMat('NVMe 1TB', { width: 256, height: 92, bg: '#e9eef5', fg: '#0b1730', size: 40 }), 0.008, 0, 0.0022);
    this.addPart('m2', m2, BU(0.075, 0.133, 0.004));

    /* GPU */
    const gpu = new THREE.Group();
    const L = 0.26;
    box(gpu, L, 0.0015, 0.12, std(0x14181e, 0.5, 0.2), 0, 0.021, 0); // PCB (horizontal)
    box(gpu, L, 0.004, 0.12, std(0x2a3039, 0.35, 0.65), 0, 0.0245, 0); // backplate
    plane(gpu, 0.14, 0.03, labelMat('ALORIKA GRAPHICS', { width: 512, height: 100, bg: '#2a3039', fg: '#9fb0d0', size: 44 }), 0.02, 0.0268, 0).rotation.x = -Math.PI / 2;
    roundedBox(gpu, L, 0.036, 0.118, 0.008, std(0x1b1f26, 0.4, 0.3), 0, 0.0005, 0);
    const shroudTop = box(gpu, L - 0.02, 0.012, 0.004, this.makeRgbMat(0.15), 0, 0.003, 0.0605);
    keep(shroudTop);
    plane(gpu, 0.09, 0.012, labelMat('ALK 8GB', { width: 256, height: 40, bg: '#1b1f26', fg: '#ffffff', size: 28 }), -0.06, 0.012, 0.0602);
    this.gpuFans = [];
    for (const fx of [-0.055, 0.06]) {
      const fan = keep(new THREE.Group());
      fan.position.set(fx, -0.0185, -0.004);
      fan.rotation.x = Math.PI / 2;
      gpu.add(fan);
      cyl(fan, 0.012, 0.012, 0.004, M.plasticDark, 0, 0, 0, 12).rotation.x = Math.PI / 2;
      for (let i = 0; i < 9; i++) {
        const b = box(fan, 0.034, 0.012, 0.0015, std(0x23272e, 0.5), 0, 0, 0);
        const a = (i / 9) * Math.PI * 2;
        b.position.set(Math.cos(a) * 0.024, Math.sin(a) * 0.024, 0);
        b.rotation.set(0.4, 0, a);
      }
      mergeStatic(fan);
      this.gpuFans.push(fan);
    }
    // bracket with ports (rear, -x)
    box(gpu, 0.002, 0.05, 0.12, M.steel, -L / 2 - 0.004, 0.005, 0.0);
    for (let i = 0; i < 3; i++) box(gpu, 0.003, 0.008, 0.014, M.portBlack, -L / 2 - 0.006, 0.012, -0.03 + i * 0.022);
    box(gpu, 0.012, 0.01, 0.014, std(0x1b1f26, 0.5), 0.1, 0.03, 0.06); // PCIe power socket on the top edge
    // the bracket sits against the rear panel; the card's PCB lines up with the slot
    const gpuHome = (slot) => {
      const y = MB.y0 - PCIE_V[slot];
      return V(-0.218 + L / 2, y - 0.024, -0.023);
    };
    this.gpuHome = gpuHome;
    this.addPart('gpu', gpu, gpuHome('PCIE1'));
    for (const k of Object.keys(PCIE_V)) {
      const p = BU(0.0645, PCIE_V[k], 0.008);
      const px = hitProxy(C, 0.095, 0.012, 0.02, p.x, p.y, p.z);
      this.slotProxies.push(px);
      register(this.ctx, px, `pcbuild:slot:${k}`, k === 'PCIE1' ? 'PCIe x16 slot (top)' : 'PCIe x16 slot (bottom, x4 speed)', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('slot', k) });
    }

    /* PSU */
    const psu = new THREE.Group();
    box(psu, 0.15, 0.086, 0.14, std(0x15181d, 0.45, 0.4), 0, 0, 0);
    plane(psu, 0.1, 0.05, labelMat('650W GOLD', { width: 256, height: 128, bg: '#15181d', fg: '#ffd27a', size: 44, sub: 'FULLY MODULAR', subColor: '#9fb0d0' }), 0.0, 0.0, 0.0705);
    box(psu, 0.002, 0.07, 0.12, std(0x23272e, 0.5), -0.076, 0, 0); // rear vents plate
    box(psu, 0.003, 0.02, 0.028, M.portBlack, -0.0775, 0.02, 0.035); // AC inlet
    box(psu, 0.003, 0.012, 0.008, M.red, -0.0775, -0.012, 0.035); // switch
    for (let i = 0; i < 4; i++) box(psu, 0.003, 0.014, 0.02, M.portBlack, 0.0765, 0.022 - i * 0.017, 0.035);
    this.addPart('psu', psu, V(-0.147, 0.055, -0.015));

    /* 2.5" SSD on the shroud */
    const ssd = new THREE.Group();
    box(ssd, 0.1, 0.007, 0.07, std(0x2a3039, 0.4, 0.5), 0, 0, 0);
    plane(ssd, 0.08, 0.05, labelMat('SSD 512GB', { width: 256, height: 160, bg: '#e9eef5', fg: '#0b1730', size: 44, sub: 'SATA III', subColor: '#1450d8' }), 0, 0.0036, 0).rotation.x = -Math.PI / 2;
    this.addPart('ssd', ssd, V(0.015, 0.159, 0.0));

    /* 3.5" HDD in the cage */
    const hdd = new THREE.Group();
    box(hdd, 0.102, 0.026, 0.147, std(0x9aa3ad, 0.35, 0.75), 0, 0, 0);
    plane(hdd, 0.08, 0.1, labelMat('2TB HDD', { width: 192, height: 240, bg: '#d9dde3', fg: '#0b1730', size: 34, sub: '7200 RPM', subColor: '#1450d8' }), 0, 0.0131, 0).rotation.x = -Math.PI / 2;
    this.addPart('hdd', hdd, V(0.15, 0.043, 0.0));

    /* glass side panel */
    const panel = new THREE.Group();
    const glass = box(panel, 0.452, 0.472, 0.004, M.glass, 0, 0, 0);
    glass.renderOrder = 6;
    const trim = M.caseBlack;
    box(panel, 0.46, 0.012, 0.005, trim, 0, 0.236, 0);
    box(panel, 0.46, 0.012, 0.005, trim, 0, -0.236, 0);
    box(panel, 0.012, 0.48, 0.005, trim, 0.226, 0, 0);
    box(panel, 0.012, 0.48, 0.005, trim, -0.226, 0, 0);
    for (const [sx, sy] of [[-0.215, 0.225], [-0.215, -0.225], [0.215, 0.225], [0.215, -0.225]]) cyl(panel, 0.007, 0.007, 0.008, M.metal, sx, sy, 0.004, 10).rotation.x = Math.PI / 2;
    this.addPart('panel', panel, V(0, 0.24, 0.112));

    // tray targets for every part (bench-local)
    for (const t of this.trayLayout()) {
      const part = this.parts[t.id];
      if (!part) continue;
      if (t.id === 'panel') {
        part.tray = { pos: V(0.8, TOP + 0.24, -0.335), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0)) };
      } else {
        part.tray = { pos: V(t.x, TOP + 0.0022 + t.y, t.z), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.rot)) };
      }
    }

    // pulsing target rings (where a held part can go)
    this.rings = {};
    const ringAt = (key, pos, r, normal = V(0, 0, 1)) => {
      this.rings[key] = new Ring(C, pos, r, normal);
    };
    for (const k of Object.keys(DIMM_U)) ringAt(k, BU(DIMM_U[k], 0.0785, 0.03), 0.02);
    ringAt('socket', BU(0.12, 0.075, 0.012), 0.03);
    ringAt('PCIE1', BU(0.0645, PCIE_V.PCIE1, 0.02), 0.025);
    ringAt('PCIE2', BU(0.0645, PCIE_V.PCIE2, 0.02), 0.025);
  }

  boardTexture() {
    const W = 1024;
    const H = 819;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const s = W / MB.w; // px per metre
    g.fillStyle = '#141a22';
    g.fillRect(0, 0, W, H);
    // traces
    g.strokeStyle = 'rgba(70,110,150,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const x = (i * 97) % W;
      const y = (i * 53) % H;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 60 + (i % 5) * 20, y);
      g.lineTo(x + 90 + (i % 5) * 20, y + 30);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.86)';
    g.font = `800 34px ${FONT}`;
    g.fillText('ALORIKA  OJT-B550', 0.115 * s, 0.24 * s - 0.006 * s);
    g.font = `700 18px ${MONO}`;
    const lab = (t, u, v) => g.fillText(t, u * s, v * s);
    lab('CPU_PWR', 0.035, 0.03);
    lab('CPU_FAN', 0.172, 0.025);
    lab('DIMM_A1 A2 B1 B2', 0.168, 0.157);
    lab('ATX_PWR', 0.255, 0.035);
    lab('PCIE_X16_1', 0.022, 0.148);
    lab('PCIE_X16_2 (x4)', 0.022, 0.208);
    lab('M.2_1', 0.04, 0.127);
    lab('SATA6G', 0.262, 0.248 - 0.012);
    lab('F_PANEL', 0.232, 0.243 - 0.002);
    lab('CPU DRAM VGA BOOT', 0.205, 0.128);
    // gold mounting rings
    g.strokeStyle = '#c9a54a';
    g.lineWidth = 5;
    for (const [u, v] of [[0.01, 0.01], [0.16, 0.01], [0.295, 0.01], [0.01, 0.235], [0.16, 0.235], [0.295, 0.235]]) {
      g.beginPath();
      g.arc(u * s, v * s, 12, 0, Math.PI * 2);
      g.stroke();
    }
    return canvasTex(c, { anisotropy: 8 });
  }

  /* ---------------- cables ---------------- */

  buildCables() {
    const C = this.case;
    const M = mats();
    const black = M.cableBlack;
    const red = M.sataRed;
    // routes in case coords: [plugged points], [parked points] (same length), radius, material, connector size
    const R = {
      atx24: { mat: black, r: 0.0065, head: [0.012, 0.054, 0.016],
        on: [V(-0.07, 0.07, 0.03), V(0.0, 0.12, 0.07), V(0.04, 0.162, 0.07), V(0.1, 0.25, 0.04), V(0.088, 0.365, -0.03), V(0.088, 0.365, -0.07)],
        off: [V(-0.07, 0.07, 0.03), V(0.0, 0.12, 0.07), V(0.04, 0.162, 0.07), V(0.06, 0.19, 0.075), V(0.07, 0.205, 0.08), V(0.075, 0.21, 0.082)] },
      eps: { mat: black, r: 0.0035, head: [0.02, 0.01, 0.012],
        on: [V(-0.12, 0.08, -0.1), V(-0.13, 0.3, -0.102), V(-0.15, 0.462, -0.1), V(-0.157, 0.47, -0.085), V(-0.157, 0.445, -0.07)],
        off: [V(-0.12, 0.08, -0.1), V(-0.13, 0.3, -0.102), V(-0.15, 0.462, -0.1), V(-0.157, 0.47, -0.085), V(-0.14, 0.45, -0.05)] },
      pcie: { mat: black, r: 0.004, head: [0.012, 0.01, 0.014],
        on: [V(-0.07, 0.06, 0.05), V(-0.02, 0.12, 0.085), V(0.0, 0.162, 0.085), V(0.01, 0.24, 0.085), V(0.012, 0.3, 0.07), V(0.012, 0.306, 0.05)],
        off: [V(-0.07, 0.06, 0.05), V(-0.02, 0.12, 0.085), V(0.0, 0.162, 0.085), V(0.02, 0.18, 0.09), V(0.035, 0.19, 0.095), V(0.045, 0.195, 0.097)] },
      cpufan: { mat: black, r: 0.0012, head: [0.008, 0.004, 0.006],
        on: [V(-0.045, 0.39, -0.03), V(-0.035, 0.425, -0.035), V(-0.022, 0.452, -0.06), V(-0.02, 0.449, -0.075)],
        off: [V(-0.045, 0.39, -0.03), V(-0.035, 0.405, -0.02), V(-0.03, 0.41, -0.01), V(-0.028, 0.405, -0.005)] },
      fpanel: { mat: std(0x6b7787, 0.5), r: 0.0018, head: [0.012, 0.005, 0.006],
        on: [V(0.2, 0.16, 0.0), V(0.12, 0.175, 0.02), V(0.07, 0.205, -0.03), V(0.05, 0.219, -0.07)],
        off: [V(0.2, 0.16, 0.0), V(0.15, 0.17, 0.04), V(0.13, 0.172, 0.06), V(0.12, 0.17, 0.07)] },
      sataData1: { mat: red, r: 0.0022, head: [0.008, 0.01, 0.008],
        on: [V(0.066, 0.16, 0.01), V(0.09, 0.18, 0.04), V(0.11, 0.24, 0.0), V(0.088, 0.255, -0.06), V(0.088, 0.255, -0.075)],
        off: [V(0.066, 0.16, 0.01), V(0.09, 0.18, 0.04), V(0.1, 0.185, 0.06), V(0.105, 0.186, 0.07), V(0.106, 0.185, 0.075)] },
      sataPower1: { mat: black, r: 0.0025, head: [0.01, 0.008, 0.012],
        on: [V(-0.02, 0.15, -0.06), V(0.04, 0.165, -0.05), V(0.068, 0.162, -0.02), V(0.066, 0.159, -0.012)],
        off: [V(-0.02, 0.15, -0.06), V(0.02, 0.165, -0.06), V(0.03, 0.172, -0.07), V(0.032, 0.172, -0.075)] },
      // the HDD's SATA ports face the glass side (the drive's front end), so you can see what you plug in:
      // tucked between the drive and the PSU shroud they were invisible from every angle
      sataData2: { mat: red, r: 0.0022, head: [0.008, 0.01, 0.008],
        on: [V(0.118, 0.043, 0.0755), V(0.118, 0.046, 0.092), V(0.112, 0.08, 0.1), V(0.105, 0.18, 0.07), V(0.088, 0.243, -0.06), V(0.088, 0.243, -0.075)],
        off: [V(0.118, 0.043, 0.0755), V(0.118, 0.046, 0.092), V(0.112, 0.08, 0.1), V(0.12, 0.14, 0.095), V(0.135, 0.158, 0.08), V(0.14, 0.158, 0.075)] },
      sataPower2: { mat: black, r: 0.0025, head: [0.01, 0.008, 0.012],
        on: [V(0.08, 0.1, -0.08), V(0.096, 0.155, -0.02), V(0.14, 0.13, 0.097), V(0.14, 0.065, 0.1), V(0.14, 0.046, 0.092), V(0.14, 0.044, 0.0755)],
        off: [V(0.08, 0.1, -0.08), V(0.096, 0.155, -0.02), V(0.15, 0.17, 0.04), V(0.175, 0.168, 0.055), V(0.182, 0.163, 0.06), V(0.185, 0.16, 0.062)] }
    };
    for (const [id, def] of Object.entries(R)) this.addCable(id, C, def);

    // external cables live in bench space: AC cord (PSU → power strip) and HDMI (GPU → monitor)
    const g = this.group;
    const toBench = (p) => g.worldToLocal(C.localToWorld(p.clone()));
    g.updateMatrixWorld(true);
    const psuInlet = toBench(V(-0.226, 0.075, 0.02));
    const gpuPortFor = (slot) => toBench(V(-0.226, MB.y0 - PCIE_V[slot] - 0.012, -0.031));
    const gpuPort = gpuPortFor('PCIE1');
    const moboPort = toBench(V(-0.226, 0.42, -0.07));
    this.addCable('ac', g, {
      mat: black, r: 0.0045, head: [0.03, 0.022, 0.03],
      on: [V(-0.98, TOP + 0.02, -0.3), V(-0.7, TOP + 0.006, -0.32), V(-0.4, TOP + 0.006, -0.3), V(psuInlet.x - 0.07, psuInlet.y, psuInlet.z), V(psuInlet.x - 0.02, psuInlet.y, psuInlet.z), V(psuInlet.x, psuInlet.y, psuInlet.z)],
      off: [V(-0.98, TOP + 0.02, -0.3), V(-0.7, TOP + 0.006, -0.32), V(-0.4, TOP + 0.006, -0.3), V(-0.33, TOP + 0.008, -0.27), V(-0.3, TOP + 0.01, -0.25), V(-0.29, TOP + 0.012, -0.235)]
    });
    const disp = (to) => [V(-0.74, TOP + 0.12, -0.27), V(-0.6, TOP + 0.01, -0.3), V(-0.42, TOP + 0.01, -0.28), V(to.x - 0.08, to.y, to.z - 0.01), V(to.x - 0.025, to.y, to.z), V(to.x, to.y, to.z)];
    this.addCable('display', g, {
      mat: std(0x23272e, 0.5), r: 0.0035, head: [0.022, 0.012, 0.03],
      on: disp(gpuPort),
      off: [V(-0.74, TOP + 0.12, -0.27), V(-0.6, TOP + 0.01, -0.3), V(-0.42, TOP + 0.01, -0.28), V(-0.36, TOP + 0.01, -0.22), V(-0.33, TOP + 0.012, -0.2), V(-0.32, TOP + 0.013, -0.19)],
      alt: disp(moboPort)
    });
    this.displayPoints = (target) => (target === 'mobo' ? disp(moboPort) : disp(gpuPortFor(this.state.gpuSlot)));
  }

  addCable(id, parent, def) {
    const tube = new Tube(parent, { mat: def.mat, radius: def.r, radial: 7, segments: 40 });
    const head = keep(new THREE.Mesh(new THREE.BoxGeometry(...def.head), std(0x101216, 0.5)));
    parent.add(head);
    const cable = { id, tube, head, def, plugged: true, target: 'gpu' };
    this.cables[id] = cable;
    this.setCablePoints(cable, def.on);
    const proxy = keep(new THREE.Mesh(new THREE.BoxGeometry(def.head[0] + 0.03, def.head[1] + 0.03, def.head[2] + 0.03), mats().proxy));
    head.add(proxy);
    register(this.ctx, [tube.mesh, head], `pcbuild:cable:${id}`, CABLE_INFO[id].name, { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('cable', id) });
    return cable;
  }

  setCablePoints(cable, pts) {
    cable.tube.setPoints(pts);
    const n = pts.length;
    const end = pts[n - 1];
    const dir = end.clone().sub(pts[n - 2]).normalize();
    cable.head.position.copy(end).addScaledVector(dir, -cable.def.head[2] / 2 + 0.002);
    cable.head.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
  }

  async morphCable(cable, to) {
    const from = cable.tube.points.map((p) => p.clone());
    const tmp = to.map((p) => p.clone());
    await this.tweens.play(0.35, (k) => {
      const e = ease.inOut(k);
      for (let i = 0; i < tmp.length; i++) tmp[i].lerpVectors(from[i], to[i], e);
      this.setCablePoints(cable, tmp);
    });
  }

  /* ---------------- monitor, desk props ---------------- */

  buildMonitor(g) {
    const M = mats();
    const mon = keep(new THREE.Group());
    mon.position.set(-0.75, TOP, -0.2);
    mon.rotation.y = 0.3;
    g.add(mon);
    box(mon, 0.24, 0.012, 0.18, M.plasticDark, 0, 0.006, 0);
    box(mon, 0.05, 0.3, 0.025, M.plasticMid, 0, 0.16, -0.04);
    roundedBox(mon, 0.6, 0.355, 0.03, 0.01, M.plasticDark, 0, 0.42, -0.02);
    const screen = new PcScreen();
    const scr = plane(mon, 0.575, 0.323, new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }), 0, 0.425, -0.0045);
    keep(scr);
    this.screen = screen;
    this.monLed = new Led(mon, V(0.27, 0.252, -0.004), { size: 0.004, color: 'blue' });
    register(this.ctx, [mon], 'pcbuild:monitor', 'Lab monitor', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('monitor') });
    mergeStatic(mon);
    return mon;
  }

  buildDesk(g) {
    const M = mats();
    // keyboard + mouse
    const kb = new THREE.Group();
    kb.position.set(-0.72, TOP, 0.14);
    kb.rotation.y = 0.15;
    g.add(kb);
    box(kb, 0.42, 0.018, 0.13, M.plasticDark, 0, 0.009, 0);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) box(kb, 0.026, 0.006, 0.022, std(0x2c323c, 0.6), -0.18 + k * 0.03, 0.021, -0.045 + r * 0.03);
    box(g, 0.06, 0.022, 0.1, M.plasticDark, -0.42, TOP + 0.011, 0.17);
    // power strip
    const strip = new THREE.Group();
    strip.position.set(-1.0, TOP, -0.3);
    g.add(strip);
    box(strip, 0.3, 0.035, 0.07, M.plasticLight, 0, 0.0175, 0);
    for (let i = 0; i < 4; i++) box(strip, 0.03, 0.003, 0.03, M.plasticMid, -0.09 + i * 0.06, 0.036, 0);
    box(strip, 0.02, 0.012, 0.025, M.red, 0.13, 0.038, 0);
    // ESD wrist strap (clickable)
    const esd = keep(new THREE.Group());
    esd.position.set(-0.33, TOP, 0.25);
    g.add(esd);
    const band = torus(esd, 0.03, 0.007, std(0x1450d8, 0.55), 0, 0.007, 0, 8, 24);
    band.rotation.x = Math.PI / 2;
    box(esd, 0.02, 0.012, 0.03, M.metal, 0.035, 0.006, 0);
    this.esdCord = new Tube(g, { mat: std(0x19c2b5, 0.5), radius: 0.0022, radial: 6, segments: 24 });
    this.esdCord.setPoints([V(-0.3, TOP + 0.006, 0.25), V(-0.22, TOP + 0.004, 0.2), V(-0.12, TOP + 0.003, 0.12), V(0.03, TOP + 0.005, 0.24)]);
    hitProxy(esd, 0.1, 0.04, 0.09, 0, 0.01, 0);
    this.esdLed = new Led(esd, V(0.035, 0.014, 0.013), { size: 0.004, color: 'amber' });
    this.esdStrap = esd;
    register(this.ctx, esd, 'pcbuild:esd', 'ESD wrist strap', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('esd') });
    mergeStatic(esd);
    // thermal paste tube (clickable)
    const paste = keep(new THREE.Group());
    paste.position.set(0.33, TOP + 0.009, 0.3);
    paste.rotation.y = -0.5;
    g.add(paste);
    const tubeBody = cyl(paste, 0.009, 0.009, 0.07, std(0xe9eef5, 0.4, 0.2), 0, 0, 0, 12);
    tubeBody.rotation.z = Math.PI / 2;
    const nozzle = cyl(paste, 0.003, 0.006, 0.02, M.plasticDark, -0.045, 0, 0, 10);
    nozzle.rotation.z = Math.PI / 2;
    hitProxy(paste, 0.11, 0.04, 0.05);
    register(this.ctx, paste, 'pcbuild:paste', 'Thermal paste', { station: 'pcbuild', mode: 'workbench', describe: () => this.describe('paste') });
    mergeStatic(paste);
    // screwdriver
    const sd = new THREE.Group();
    sd.position.set(0.18, TOP + 0.01, 0.31);
    sd.rotation.y = 0.3;
    g.add(sd);
    cyl(sd, 0.011, 0.011, 0.08, M.orange, 0, 0, 0, 10).rotation.z = Math.PI / 2;
    cyl(sd, 0.0025, 0.0025, 0.09, M.steel, 0.085, 0, 0, 8).rotation.z = Math.PI / 2;
  }

  /* ================================================================ */
  /* Rules                                                            */
  /* ================================================================ */

  installed(id) {
    return !!(this.parts[id] && this.parts[id].installed);
  }

  plugged(id) {
    return !!(this.cables[id] && this.cables[id].plugged);
  }

  get open() {
    return !this.installed('panel');
  }

  /** Returns null if allowed, otherwise { why, blockers } explaining the proper order. */
  removeBlock(id) {
    const st = this.state;
    if (id === 'panel') {
      if (st.os === 'desktop' || st.os === 'booting') return { why: 'Shut the PC down first (click the monitor). Never open a running PC!', blockers: ['monitor'] };
      if (this.plugged('ac')) return { why: 'Unplug the AC power cord before opening the case.', blockers: ['cable:ac'] };
      return null;
    }
    if (!this.open) return { why: 'Take the glass side panel off first.', blockers: ['part:panel'] };
    if (this.plugged('ac')) return { why: 'The PC is still plugged into the wall! Unplug the AC cord first. Safety!', blockers: ['cable:ac'] };
    if (!st.esd) return { why: 'Put on the ESD wrist strap before touching components. Static kills RAM!', blockers: ['esd'] };
    const cables = (PART_CABLES[id] || []).filter((c) => this.plugged(c));
    if (cables.length) return { why: `Unplug ${cables.map((c) => `the **${CABLE_INFO[c].short}**`).join(' and ')} first.`, blockers: cables.map((c) => `cable:${c}`) };
    const parts = (PART_BLOCKERS[id] || []).filter((p) => this.installed(p));
    if (parts.length) return { why: `Remove ${parts.map((p) => `the **${INFO[p].name.toLowerCase()}**`).join(', ')} first.`, blockers: parts.map((p) => `part:${p}`) };
    return null;
  }

  installBlock(id) {
    const st = this.state;
    if (id === 'panel') return null;
    if (!this.open) return { why: 'The side panel is on: take it off to work inside.', blockers: ['part:panel'] };
    if (this.plugged('ac')) return { why: 'Unplug the AC cord while you work inside the case.', blockers: ['cable:ac'] };
    if (!st.esd) return { why: 'ESD strap first, then touch the parts.', blockers: ['esd'] };
    const need = (PART_NEEDS[id] || []).filter((p) => !this.installed(p));
    if (need.length) {
      if (id === 'mobo' && need.includes('ioshield')) return { why: 'Ay! The **I/O shield** goes in BEFORE the motherboard. Everybody forgets it once!', blockers: ['part:ioshield'], shield: true };
      return { why: `Install ${need.map((p) => `the **${INFO[p].name.toLowerCase()}**`).join(' and ')} first.`, blockers: need.map((p) => `part:${p}`) };
    }
    if (id === 'cooler' && !['pea', 'x', 'spread', 'tube'].includes(st.paste)) {
      return { why: st.paste === 'old' ? 'That old, dried paste has to go: wipe it off and apply a fresh pea-sized dot (click the paste tube).' : 'No thermal paste on the CPU! Apply a pea-sized dot first (click the paste tube).', blockers: ['paste'] };
    }
    if (id === 'ioshield' && this.installed('mobo')) return { why: 'The board is in the way: the shield goes in before the motherboard.', blockers: ['part:mobo'] };
    return null;
  }

  cableBlock(id, plugging) {
    if (id === 'ac') {
      if (!plugging && (this.state.os === 'desktop' || this.state.os === 'booting')) return { why: 'Never yank the power on a running PC! Shut down the OS first.', blockers: ['monitor'] };
      if (plugging && !this.installed('psu')) return { why: 'There is no PSU to plug into!', blockers: ['part:psu'] };
      return null;
    }
    if (id === 'display') return null;
    if (!this.open) return { why: 'Take the side panel off to reach the cables inside.', blockers: ['part:panel'] };
    if (this.plugged('ac')) return { why: 'Unplug the AC cord before working inside.', blockers: ['cable:ac'] };
    if (!this.state.esd) return { why: 'ESD strap on first.', blockers: ['esd'] };
    if (plugging) {
      const need = CABLE_NEEDS[id].filter((p) => !this.installed(p));
      if (need.length) return { why: `This cable connects to the ${need.map((p) => INFO[p].name.toLowerCase()).join(' and ')}. Install ${need.length > 1 ? 'them' : 'it'} first.`, blockers: need.map((p) => `part:${p}`) };
    }
    return null;
  }

  /* ================================================================ */
  /* Actions                                                          */
  /* ================================================================ */

  mistake(text, clip = null) {
    if (this.session && !this.session.demo) this.session.mistakes++;
    try {
      this.ctx.hud.flashMistake();
    } catch {
      // optional
    }
    this.sfx.error();
    this.say(text, clip);
    this.render();
  }

  say(text, clip = null) {
    if (this.active) this.call.say(text, { clip });
  }

  /** A timed session starts with the first real action and runs until that phase is complete. */
  startPhase(phase) {
    if (this.session && !this.session.done) return; // keep the running session (corrections are allowed)
    this.session = { phase, start: this.time, mistakes: 0, done: false, demo: false };
  }

  /** The player clicked a part (3D or panel). */
  async clickPart(id) {
    const part = this.parts[id];
    if (!part || this.busy) return;
    if (this.tab === 'inspect' || this.exploded) {
      this.showInfo('part', id);
      return;
    }
    if (part.installed) {
      const block = this.removeBlock(id);
      if (block) {
        this.flagBlockers(block.blockers);
        return this.mistake(block.why);
      }
      this.startPhase('teardown');
      await this.removePart(id);
    } else {
      // picking a part off the mat
      if (this.held === id) {
        this.held = null;
        this.updateRings();
        this.render();
        return;
      }
      const block = this.installBlock(id);
      if (block) {
        this.flagBlockers(block.blockers);
        if (block.shield) this.ctx.bus.emit('training:pc', { phase: 'shield' });
        return this.mistake(block.why, block.shield ? 'pc_shield' : null);
      }
      this.startPhase('build');
      if (id === 'ram1' || id === 'ram2' || id === 'gpu' || id === 'cpu') {
        this.held = id;
        this.sfx.pickup();
        this.updateRings();
        this.render();
        this.say({
          ram1: 'Which slot? For two sticks, the manual says **A2** and **B2** (2nd and 4th from the CPU).',
          ram2: 'Second stick: the other recommended slot for dual channel.',
          gpu: 'Top **PCIe x16** slot: the bottom one only runs at x4 speed.',
          cpu: 'Rotate it until the **golden triangle** matches the socket corner, then click the socket.'
        }[id]);
        return;
      }
      await this.installPart(id);
    }
  }

  async removePart(id) {
    const part = this.parts[id];
    this.busy = true;
    this.held = null;
    if (id === 'ram1' || id === 'ram2') delete this.state.ramLoose[id];
    if (id === 'm2') this.state.m2Loose = false;
    if (id === 'cooler' && this.state.paste) {
      this.state.paste = 'old'; // squashed, dried paste stays on the CPU
      this.pasteBlob.scale.set(2.6, 2.6, 0.06);
    }
    if (id === 'cpu') this.pasteBlob.visible = this.state.paste === 'old'; // the old paste travels with the CPU
    this.sfx.call(id === 'ram1' || id === 'ram2' ? 'ramClick' : id === 'panel' || id === 'mobo' || id === 'psu' ? 'screw' : 'unplug');
    const g = part.group;
    // lift out along the part's natural direction, then fly to the mat
    const out = id === 'psu' ? V(-0.12, 0, 0) : id === 'hdd' ? V(0, 0, 0.12) : id === 'ioshield' ? V(0, 0, 0.12) : V(0, 0, 0.09);
    const p0 = g.position.clone();
    await this.tweens.play(0.25, (k) => g.position.copy(p0).addScaledVector(out, ease.out(k)));
    this.group.attach(g);
    const tray = part.tray;
    const s0 = g.position.clone();
    const q0 = g.quaternion.clone();
    await this.tweens.play(0.55, (k) => {
      const e = ease.inOut(k);
      g.position.lerpVectors(s0, tray.pos, e);
      g.position.y += Math.sin(Math.PI * e) * 0.12;
      g.quaternion.slerpQuaternions(q0, tray.quat, e);
    });
    this.sfx.drop();
    part.installed = false;
    this.busy = false;
    this.afterChange();
  }

  async installPart(id, opts = {}) {
    const part = this.parts[id];
    this.busy = true;
    this.held = null;
    this.updateRings();
    const g = part.group;
    let home = part.home;
    if (id === 'ram1' || id === 'ram2') {
      const slot = opts.slot || this.state.ramSlots[id];
      this.state.ramSlots[id] = slot;
      home = { pos: this.ramHome(slot), quat: part.home.quat };
    } else if (id === 'gpu') {
      const slot = opts.slot || this.state.gpuSlot;
      this.state.gpuSlot = slot;
      home = { pos: this.gpuHome(slot), quat: part.home.quat };
    }
    const quat = home.quat.clone();
    if (id === 'cpu') quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (this.state.cpuRot * Math.PI) / 2));
    // fly from the mat into the case (computed in bench space)
    const caseQ = new THREE.Quaternion();
    this.case.getWorldQuaternion(caseQ);
    const benchQ = new THREE.Quaternion();
    this.group.getWorldQuaternion(benchQ);
    const targetBench = this.group.worldToLocal(this.case.localToWorld(home.pos.clone()));
    const approach = id === 'psu' ? V(-0.12, 0, 0) : V(0, 0, 0.09);
    const approachBench = this.group.worldToLocal(this.case.localToWorld(home.pos.clone().add(approach)));
    const qTarget = benchQ.clone().invert().multiply(caseQ).multiply(quat);
    const s0 = g.position.clone();
    const q0 = g.quaternion.clone();
    this.sfx.pickup();
    await this.tweens.play(0.55, (k) => {
      const e = ease.inOut(k);
      g.position.lerpVectors(s0, approachBench, e);
      g.position.y += Math.sin(Math.PI * e) * 0.12;
      g.quaternion.slerpQuaternions(q0, qTarget, e);
    });
    const a0 = g.position.clone();
    await this.tweens.play(0.22, (k) => g.position.lerpVectors(a0, targetBench, ease.out(k)));
    this.case.attach(g);
    g.position.copy(home.pos);
    g.quaternion.copy(quat);
    this.sfx.call(id === 'ram1' || id === 'ram2' ? 'ramClick' : id === 'panel' || id === 'mobo' || id === 'psu' || id === 'cooler' ? 'screw' : 'click');
    part.installed = true;
    this.busy = false;
    // gentle coaching about sub-optimal (but working) choices
    if ((id === 'ram1' || id === 'ram2') && !['A2', 'B2'].includes(this.state.ramSlots[id])) this.say(`Slot **${this.state.ramSlots[id]}** works, but for two sticks use **A2 + B2** for dual channel. Free speed!`);
    if (id === 'gpu' && this.state.gpuSlot === 'PCIE2') this.say('That bottom slot only runs at **x4** speed. The GPU belongs in the top x16 slot.');
    this.afterChange();
  }

  async clickCable(id) {
    const cable = this.cables[id];
    if (!cable || this.busy) return;
    if (this.tab === 'inspect' || this.exploded) return this.showInfo('cable', id);
    const plugging = !cable.plugged;
    const block = this.cableBlock(id, plugging);
    if (block) {
      this.flagBlockers(block.blockers);
      return this.mistake(block.why);
    }
    if (id === 'fpanel' && plugging) {
      this.startPhase('build');
      this.openHeader();
      return;
    }
    if (id === 'display' && plugging) {
      this.held = 'display';
      this.updateRings();
      this.render();
      this.say('Which port? The **graphics card** HDMI (lower, on the GPU bracket) or the **motherboard** HDMI (top, rear I/O)?');
      return;
    }
    this.startPhase(plugging ? 'build' : 'teardown');
    await this.setCable(id, plugging);
  }

  async setCable(id, plugging, target = null) {
    const cable = this.cables[id];
    this.busy = true;
    this.held = null;
    this.updateRings();
    if (id === 'display' && plugging) cable.target = target || 'gpu';
    const pts = plugging ? (id === 'display' ? this.displayPoints(cable.target) : cable.def.on) : cable.def.off;
    this.sfx.call(plugging ? 'click' : 'unplug');
    await this.morphCable(cable, pts);
    cable.plugged = plugging;
    if (id === 'ac') {
      this.state.drained = false;
      if (!plugging) this.state.os = 'off';
    }
    this.busy = false;
    this.afterChange();
  }

  async clickSlot(key) {
    if (this.busy) return;
    const held = this.held;
    if (this.tab === 'inspect') return this.showInfo('slot', key);
    if (held === 'fpanel') return this.say('Finish the front-panel header in the panel first (or put the cable down).');
    if (!held) {
      this.say(key === 'socket' ? 'That is the CPU socket. Pick the CPU up from the mat to install it.' : key.startsWith('PCIE') ? 'PCIe slot. Pick up the graphics card first.' : `DIMM slot ${key}. Pick up a RAM stick first.`);
      return;
    }
    if ((held === 'ram1' || held === 'ram2') && DIMM_U[key]) {
      const other = held === 'ram1' ? 'ram2' : 'ram1';
      if (this.installed(other) && this.state.ramSlots[other] === key) return this.mistake(`Slot ${key} already has a stick in it!`);
      return this.installPart(held, { slot: key });
    }
    if (held === 'gpu' && PCIE_V[key]) return this.installPart('gpu', { slot: key });
    if (held === 'cpu' && key === 'socket') {
      if (this.state.cpuRot % 4 !== 0) {
        return this.mistake('It does not drop in. **Do not force it!** That is how pins bend. Line up the golden triangle with the socket marker.');
      }
      return this.installPart('cpu');
    }
    this.mistake(`The ${held === 'cpu' ? 'CPU' : held === 'gpu' ? 'graphics card' : 'RAM'} does not go there.`);
  }

  async clickPort(port) {
    if (this.held !== 'display') return;
    await this.setCable('display', true, port);
    if (port === 'mobo') this.say('Hmm, are you sure? This CPU has **no built-in graphics**, so that port gives no picture…');
  }

  rotateCpu() {
    this.state.cpuRot = (this.state.cpuRot + 1) % 4;
    this.sfx.tap();
    const cpu = this.parts.cpu;
    const q = cpu.tray.quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (this.state.cpuRot * Math.PI) / 2));
    const q0 = cpu.group.quaternion.clone();
    this.tweens.play(0.2, (k) => cpu.group.quaternion.slerpQuaternions(q0, q, ease.out(k)));
    this.render();
  }

  async applyPaste(kind) {
    if (!this.installed('cpu') || this.installed('cooler')) return;
    this.state.paste = kind;
    const scale = { pea: [1, 1, 0.45], x: [1.4, 1.4, 0.3], spread: [2.4, 2.4, 0.08], tube: [3.4, 3.4, 1.0] }[kind];
    this.pasteBlob.visible = true;
    const s0 = this.pasteBlob.scale.clone();
    this.sfx.call('tap');
    await this.tweens.play(0.4, (k) => this.pasteBlob.scale.set(s0.x + (scale[0] - s0.x) * k, s0.y + (scale[1] - s0.y) * k, s0.z + (scale[2] - s0.z) * k));
    if (kind === 'tube') {
      this.mistake('The ENTIRE tube?! 😱 It is oozing onto the socket. One pea-sized dot. Not a whole sandwich.', 'pc_paste');
      this.ctx.bus.emit('training:pc', { phase: 'paste', paste: 'tube' });
    } else if (kind === 'pea' || kind === 'x') {
      this.say(kind === 'pea' ? 'Pea-sized dot: chef’s kiss. 👌' : 'An X works too. Good coverage.');
    } else {
      this.say('Spreading works, but it can trap air bubbles. A pea-sized dot is easier.');
    }
    this.pasteChoosing = false;
    this.render();
  }

  async esdToggle() {
    if (this.busy) return;
    this.state.esd = !this.state.esd;
    this.esdLed.set(this.state.esd ? 'green' : 'amber');
    this.sfx.click();
    const s = this.esdStrap;
    const to = this.state.esd ? V(-0.28, TOP + 0.03, 0.34) : V(-0.33, TOP, 0.25);
    const from = s.position.clone();
    await this.tweens.play(0.3, (k) => s.position.lerpVectors(from, to, ease.inOut(k)));
    this.esdCord.setPoints([to.clone().add(V(0.03, 0.006, 0)), V(-0.22, TOP + 0.004, 0.2), V(-0.12, TOP + 0.003, 0.12), V(0.03, TOP + 0.005, 0.24)]);
    if (this.state.esd) this.say('Strapped in. Now you and the PC share the same ground. ⚡');
    this.afterChange();
  }

  async shutdown() {
    if (this.state.os !== 'desktop' || this.busy) return;
    this.busy = true;
    this.startPhase('teardown');
    this.state.os = 'shutting';
    this.render();
    this.screen.draw('shutdown');
    await this.tweens.wait(1.6);
    this.state.os = 'off';
    this.screen.draw('off');
    this.monLed.set('amber');
    this.busy = false;
    this.say('Clean shutdown. Now unplug the AC cord.');
    this.afterChange();
  }

  async pressPower() {
    if (this.busy || this.exploded) return;
    const st = this.state;
    if (this.tab === 'inspect') return this.showInfo('info', 'fans');
    this.sfx.click();
    if (st.os === 'desktop') {
      this.say('It is already on. Use the monitor to shut it down properly.');
      return;
    }
    if (!this.plugged('ac') || !this.installed('psu')) {
      if (!st.drained && st.os === 'off' && !this.plugged('ac')) {
        st.drained = true;
        this.twitchUntil = this.time + 0.7;
        this.say('Fans twitched: leftover charge drained. Safe to work. 👍');
        this.afterChange();
        return;
      }
      this.say('Nothing happens: there is no power. Is the AC cord plugged in?');
      return;
    }
    if (!this.plugged('fpanel') || !this.installed('mobo')) {
      if (this.session && this.session.phase === 'fault' && !this.session.done) {
        this.observe('You press the power button… nothing. Not even a fan twitch.', 'The case power button is not connected: the **front-panel** cable is off the motherboard header.');
        return;
      }
      this.mistake('Nothing! The case power button is not connected: plug the **front-panel** cable into the board.');
      return;
    }
    if (st.fp.PWR !== 'PWR') {
      // the case power-switch wires sit on the reset pins: pressing "power" only resets a PC that is off
      if (this.session && this.session.phase === 'fault' && !this.session.done) {
        this.observe('You press the power button… nothing. Yet the front-panel cable **is** plugged in. 🤔', 'The **POWER SW** and **RESET SW** plugs are swapped on the front-panel header (**PW** ↔ **RS**). Bonus: try the little red **reset** button!');
        return;
      }
      this.mistake('Nothing! The **POWER SW** plug is not on the **PW** pins of the front-panel header.');
      return;
    }
    await this.post();
  }

  /** The small red reset button. With the plugs swapped, it is the one that turns the PC on. */
  async pressReset() {
    if (this.busy) return;
    const st = this.state;
    this.sfx.click();
    const wired = this.plugged('fpanel') && this.installed('mobo');
    if (!this.plugged('ac') || !this.installed('psu')) return this.say('Nothing happens: there is no power.');
    if (st.os === 'desktop' || st.os === 'fault') {
      if (wired && st.fp.RESET === 'RESET') {
        this.say(st.os === 'fault' ? 'Reset! It tries the POST again…' : 'Reset! The PC restarts without shutting down. (Only for a frozen PC: unsaved work is gone.)');
        return this.post();
      }
      return this.say('The reset button does nothing here: it is not wired to the **RS** pins.');
    }
    if (wired && st.fp.RESET === 'PWR') {
      const hunting = this.session && this.session.phase === 'fault' && !this.session.done;
      if (hunting) {
        const s = this.session;
        const sym = 'The **reset** button turns the PC **on**, but the power button does nothing.';
        s.symptoms = s.symptoms || [];
        if (!s.symptoms.includes(sym)) s.symptoms.push(sym);
        this.lastDiagnosis = 'The **POWER SW** and **RESET SW** plugs are swapped on the front-panel header (**PW** ↔ **RS**).';
      }
      this.say('Wait… the **reset** button turned it **on**?! 🤯 Something is wired backwards in there.');
      return this.post();
    }
    this.say('Reset only restarts a PC that is already on.');
  }

  /* ---------------- front-panel header mini-puzzle ---------------- */

  openHeader() {
    this.held = 'fpanel';
    // the LED plugs come out of the cable tie any which way round
    this.fpWork = { placed: {}, sel: null, rev: { HDD: Math.random() < 0.5, PLED: Math.random() < 0.5 } };
    this.updateRings();
    this.render();
    this.say('The **front-panel header**: four tiny plugs, ten tiny pins. Read the silkscreen: **PW**, **RS**, **HD**, **PL**. LED plugs have a **+** side!');
  }

  fpAction(cmd) {
    const w = this.fpWork;
    if (this.held !== 'fpanel' || !w || this.busy) return;
    const [verb, key] = cmd.split(':');
    if (verb === 'pick' && FP_PLUGS[key]) {
      w.sel = w.sel === key ? null : key;
      this.sfx.tap();
    } else if (verb === 'flip' && FP_PLUGS[key] && FP_PLUGS[key].led) {
      w.rev[key] = !w.rev[key];
      this.sfx.tap();
    } else if (verb === 'slot' && FP_SLOTS[key]) {
      const here = Object.keys(w.placed).find((p) => w.placed[p] === key);
      if (!w.sel) {
        if (here) {
          delete w.placed[here]; // pull it off again
          this.sfx.call('unplug');
        }
      } else if (key !== w.sel) {
        const want = FP_PLUGS[w.sel];
        return this.mistake(`Those pins say **${FP_PLUGS[key].code}**: that is ${FP_PLUGS[key].what}. The **${want.label}** plug goes on **${want.code}** (${want.what}).`);
      } else {
        w.placed[w.sel] = key;
        w.sel = null;
        this.sfx.call('click');
      }
    } else if (verb === 'done') {
      if (Object.keys(w.placed).length < 4) return this.say('Four plugs, four spots. Not done yet!');
      return this.finishHeader(false);
    } else if (verb === 'help') {
      if (this.session && !this.session.demo) this.session.hints = (this.session.hints || 0) + 1;
      return this.finishHeader(true);
    }
    this.render();
  }

  async finishHeader(byMarco) {
    const rev = byMarco ? { HDD: false, PLED: false } : this.fpWork.rev;
    this.state.fp = { ...FP_OK, hddRev: !!rev.HDD, pledRev: !!rev.PLED };
    this.fpWork = null;
    if (byMarco) this.say('Like this: **PW** for the power switch, **RS** for reset, and each LED **+** on its **+** pin. (Help costs a little score. 😉)');
    else if (rev.HDD || rev.PLED) this.say('All four plugged in. Let us see if everything lights up when it runs…');
    else this.say('All four on the right pins, LEDs the right way round. Neat! 👌');
    await this.setCable('fpanel', true);
  }

  headerHtml() {
    const w = this.fpWork || { placed: {}, sel: null, rev: {} };
    const at = {};
    for (const [plug, slot] of Object.entries(w.placed)) at[slot] = plug;
    const pol = (p) => (FP_PLUGS[p].led ? `<i class="fp-pol">${w.rev[p] ? '− +' : '+ −'}</i>` : '');
    const slot = (k) => {
      const S = FP_SLOTS[k];
      const p = at[k];
      const inner = p ? `<span class="fp-plug" style="--c:${FP_PLUGS[p].color}"><b>${FP_PLUGS[p].label}</b>${pol(p)}</span>` : '<i class="fp-pin"></i><i class="fp-pin"></i>';
      return `<button type="button" class="fp-slot ${p ? 'filled' : ''} ${w.sel && !p ? 'target' : ''}" data-act="fp:slot:${k}" style="grid-row:${S.row + 1};grid-column:${S.col + 1} / span 2" title="pins ${S.pins}">${inner}</button>`;
    };
    const pool = Object.keys(FP_PLUGS).filter((p) => !w.placed[p]).map((p) => {
      const P = FP_PLUGS[p];
      return `<span class="fp-pick"><button type="button" class="fp-plug btn ${w.sel === p ? 'sel' : ''}" style="--c:${P.color}" data-act="fp:pick:${p}"><b>${P.label}</b>${pol(p)}</button>${P.led ? `<button type="button" class="fp-flip" data-act="fp:flip:${p}" title="Flip the plug">⇄</button>` : ''}</span>`;
    }).join('');
    const done = Object.keys(w.placed).length === 4;
    return `<p class="lp-lead">🧷 <b>Front-panel header.</b> ${w.sel ? `Now click the pins for <b>${FP_PLUGS[w.sel].label}</b>.` : 'Pick a plug, then click its pins.'}</p>
      <div class="fp-header">
        <div class="fp-silk"><span>HD+</span><span>HD−</span><span>RS−</span><span>RS+</span><span>NC</span></div>
        <div class="fp-grid">${slot('HDD')}${slot('RESET')}<span class="fp-cell" style="grid-row:1;grid-column:5"><i class="fp-pin"></i></span>${slot('PLED')}${slot('PWR')}<span class="fp-cell key" style="grid-row:2;grid-column:5" title="no pin (key)"></span></div>
        <div class="fp-silk"><span>PL+</span><span>PL−</span><span>PW+</span><span>PW−</span><span></span></div>
      </div>
      <div class="fp-pool">${pool || '<span class="lp-note good">All four plugs are on the header.</span>'}</div>
      <p class="lp-note">LED plugs have a <b>+</b> side (the coloured wire): <b>+</b> goes on the <b>+</b> pin. Switches work either way round. Click a plug on the header to pull it off again.</p>
      <div class="lp-row"><button class="lp-btn accent" data-act="fp:done" ${done ? '' : 'disabled'}>✔ Done</button><button class="lp-btn ghost small" data-act="fp:help">🤝 Ask Sir Uncle Dags (−15)</button><button class="lp-btn ghost small" data-act="drop" style="margin-left:auto">Put it down</button></div>`;
  }

  /** Power-on self test: what a real board would do with this exact build. */
  async post() {
    const st = this.state;
    const L = this.debugLeds;
    Object.values(L).forEach((l) => l.set('off'));
    this.busy = true;
    st.os = 'booting';
    this.render();
    // In Fault Hunt the PC only shows *symptoms*; the exact diagnosis is kept for the Hint button.
    const hunting = this.session && this.session.phase === 'fault' && !this.session.done;
    const fail = async (led, screen, text, beeps = null, symptom = null) => {
      if (led) L[led].set('red', 'blink', 3);
      if (beeps) this.beeps(beeps);
      this.screen.draw(screen.mode, screen);
      this.monLed.set(screen.mode === 'nosignal' || screen.mode === 'off' ? 'amber' : 'blue');
      await this.tweens.wait(0.6);
      this.busy = false;
      st.os = 'fault';
      if (hunting) this.observe(symptom || text, text);
      else this.mistake(text, 'pc_fail');
      this.afterChange();
    };
    if (!this.plugged('atx24')) {
      this.busy = false;
      st.os = 'off';
      if (hunting) return this.observe('Nothing at all: no fans, no lights, no beep.', 'The motherboard gets no power: the **24-pin ATX** cable is unplugged.');
      return this.mistake('Dead silence. The motherboard gets no power: connect the **24-pin ATX** cable.', 'pc_fail');
    }
    await this.tweens.wait(0.5);
    const ramOk = ['ram1', 'ram2'].some((r) => this.installed(r) && !st.ramLoose[r]);
    if (!this.plugged('eps')) return fail('CPU', { mode: 'nosignal' }, 'Fans spin, but the **CPU** debug LED is red: no CPU power. Plug in the **EPS 8-pin**!', null, 'Fans spin, no picture, and the **CPU** debug LED is red.');
    if (!this.installed('cpu')) return fail('CPU', { mode: 'nosignal' }, 'CPU LED red: there is no processor in the socket!');
    if (!ramOk) return fail('DRAM', { mode: 'nosignal' }, this.installed('ram1') || this.installed('ram2') ? '**DRAM** LED + long beeps: the RAM is not seated properly. Reseat each stick (remove and install it) until both clips click.' : '**DRAM** LED + long beeps: no memory installed.', 'long', 'Fans spin, long beeps, and the **DRAM** debug LED is red.');
    if (!this.installed('gpu')) return fail('VGA', { mode: 'nosignal' }, '**VGA** LED: no graphics card, and this CPU has no built-in graphics.');
    if (!this.plugged('pcie')) return fail('VGA', { mode: 'error', title: 'GPU', lines: ['Please power down and connect the', 'PCIe power cable(s) for this graphics card.'] }, 'The graphics card is not getting its **PCIe power**. Connect the 8-pin!', null, 'The **VGA** LED is red and the monitor shows a message from the graphics card. Read it!');
    if (!this.plugged('display')) return fail(null, { mode: 'nosignal' }, 'The PC is running, but the monitor shows **No Signal**: the HDMI cable is not plugged in.', null, 'Fans spin, the debug LEDs are clear… but the monitor says **No Signal**.');
    if (this.cables.display.target === 'mobo') return fail(null, { mode: 'nosignal' }, '**No Signal**: the HDMI is in the motherboard port, but this CPU has no graphics. Move it to the **graphics card**!', null, 'Fans spin, the debug LEDs are clear… but the monitor says **No Signal**.');
    // we have a picture: BIOS POST screen
    this.monLed.set('blue');
    this.screen.draw('bios', this.osInfo());
    this.beeps('ok');
    await this.tweens.wait(1.6);
    if (!this.installed('cooler')) return fail('CPU', { mode: 'error', title: 'BIOS', lines: ['CPU over temperature error!', 'System halted to protect the processor.'] }, 'CPU overheating! There is no cooler on it.');
    if (!this.plugged('cpufan')) return fail(null, { mode: 'error', title: 'BIOS', lines: ['CPU Fan Error!', 'Press F1 to Run SETUP'] }, '“CPU Fan Error!” The cooler’s fan is not plugged into **CPU_FAN**.', null, 'The BIOS stops with an error message. Read the screen!');
    if (!this.installed('m2') || st.m2Loose) return fail('BOOT', { mode: 'error', title: 'BOOT', lines: ['Reboot and Select proper Boot device', 'or Insert Boot Media in selected Boot device'] }, this.installed('m2') ? '**BOOT** LED: the **M.2 NVMe** drive (where the OS lives) is not seated. Reseat it: remove it and install it again.' : '**BOOT** LED: the OS lives on the **M.2 NVMe** drive, and it is missing!', null, 'BIOS works, then the **BOOT** LED turns red and the screen asks for a boot device.');
    // success
    this.screen.draw('boot', this.osInfo());
    await this.tweens.wait(1.6);
    st.os = 'desktop';
    this.screen.draw('desktop', this.osInfo());
    this.busy = false;
    const notes = [];
    const ram = ['ram1', 'ram2'].filter((r) => this.installed(r));
    if (ram.length === 2 && !(ram.every((r) => ['A2', 'B2'].includes(st.ramSlots[r])) && st.ramSlots.ram1 !== st.ramSlots.ram2)) notes.push('RAM is running in single channel (use A2 + B2)');
    if (ram.length === 1) notes.push('Only one RAM stick (8 GB)');
    if (st.gpuSlot === 'PCIE2') notes.push('GPU in the x4 slot');
    if (!this.installed('ssd') || !this.plugged('sataData1') || !this.plugged('sataPower1')) notes.push('SSD (D:) not detected');
    if (!this.installed('hdd') || !this.plugged('sataData2') || !this.plugged('sataPower2')) notes.push('HDD (E:) not detected');
    if (this.open) notes.push('Side panel is off (close it for airflow & safety)');
    if (st.fp.pledRev) notes.push('the case power LED stays dark (its + side is on PL−)');
    if (st.fp.hddRev) notes.push('the drive-activity LED never blinks (its + side is on HD−)');
    if (st.fp.PWR !== 'PWR') {
      // it started from the reset button: works, but the power button still does not
      this.lastNotes = notes;
      this.say('It booted… from the **reset** button. That is not a fix: the **power** button still does nothing!');
      this.afterChange();
      return;
    }
    this.lastNotes = notes;
    this.say(notes.length ? `It POSTs! 🎉 But AlorikaOS noticed: ${notes.join('; ')}.` : 'It POSTs! Listen to that beautiful single beep. Build complete! 🎉', 'pc_post');
    if (this.session && (this.session.phase === 'build' || this.session.phase === 'fault') && !this.session.done) this.completePhase(this.session.phase, notes);
    this.afterChange();
  }

  /* ---------------- Fault Hunt ---------------- */

  /** A symptom the player saw (fault hunt): logged, explained only on request (Hint). */
  observe(symptom, diagnosis) {
    const s = this.session;
    this.lastDiagnosis = diagnosis;
    s.symptoms = s.symptoms || [];
    if (!s.symptoms.includes(symptom)) s.symptoms.push(symptom);
    this.sfx.error();
    this.say(`🤔 ${symptom}`);
    this.render();
  }

  /** Sir Uncle Dags quietly breaks one thing; you diagnose it from the symptoms and fix it. */
  startFaultHunt(forceId = null) {
    this.resetRig();
    const pool = FAULTS.filter((f) => f.id !== this.lastFault);
    const fault = FAULTS.find((f) => f.id === forceId) || pool[Math.floor(Math.random() * pool.length)];
    this.lastFault = fault.id;
    fault.apply(this);
    const st = this.state;
    st.os = 'off';
    st.drained = false;
    this.screen.draw('off');
    this.monLed.set('amber');
    this.session = { phase: 'fault', fault: fault.id, start: this.time, mistakes: 0, hints: 0, done: false, demo: false, symptoms: [] };
    this.lastDiagnosis = null;
    this.tab = 'work';
    this.say(`${fault.story} Press the **power button** and read the symptoms. 🕵️`);
    this.ctx.workbench.setView('bench');
    this.render();
  }

  forceCable(id, plugged, target = 'gpu') {
    const c = this.cables[id];
    c.plugged = plugged;
    c.target = target;
    this.setCablePoints(c, plugged ? (id === 'display' ? this.displayPoints(target) : c.def.on) : c.def.off);
  }

  loosen(what) {
    const st = this.state;
    if (what === 'ram') {
      for (const r of ['ram1', 'ram2']) {
        st.ramLoose[r] = true;
        this.parts[r].group.position.z += 0.005; // sitting a little proud of the slot
        this.parts[r].group.rotation.y = 0.06;
      }
    } else if (what === 'm2') {
      st.m2Loose = true;
      const g = this.parts.m2.group;
      g.rotation.y = -0.28; // screw end popped up
      g.position.z += 0.011;
    }
  }

  hint() {
    const s = this.session;
    if (!s || s.phase !== 'fault' || s.done) return;
    s.hints = (s.hints || 0) + 1;
    this.say(this.lastDiagnosis ? `💡 ${this.lastDiagnosis}` : '💡 First press the power button and watch the **debug LEDs**, the **beeps** and the **screen**. They tell you where it is stuck.');
    this.render();
  }

  beeps(kind) {
    const a = this.ctx.audio;
    if (!a || !a.ctx) return;
    if (kind === 'ok') return this.sfx.beepTone(1046, 0.18, 0.08);
    if (kind === 'long') for (let i = 0; i < 3; i++) this.sfx.tone({ type: 'square', freq: 880, start: i * 0.8, dur: 0.6, gain: 0.07, filter: { freq: 2600 } });
  }

  osInfo() {
    const st = this.state;
    const ram = ['ram1', 'ram2'].filter((r) => this.installed(r));
    const dual = ram.length === 2 && st.ramSlots.ram1 !== st.ramSlots.ram2 && ram.every((r) => ['A2', 'B2'].includes(st.ramSlots[r]));
    return {
      cpu: this.installed('cpu') ? 'ALORIKA OJT-6 @ 3.9 GHz (6C/12T)' : '—',
      ram: ram.length ? `${ram.length * 8} GB DDR4-3200 (${dual ? 'dual' : 'single'} channel)` : 'not detected',
      gpu: this.installed('gpu') ? `ALK Graphics 8 GB (${st.gpuSlot === 'PCIE1' ? 'PCIe x16' : 'PCIe x4'})` : 'not detected',
      nvme: this.installed('m2') ? '1 TB NVMe (C:)' : 'not detected',
      ssd: this.installed('ssd') && this.plugged('sataData1') && this.plugged('sataPower1') ? '512 GB SATA SSD (D:)' : 'not detected',
      hdd: this.installed('hdd') && this.plugged('sataData2') && this.plugged('sataPower2') ? '2 TB HDD (E:)' : 'not detected',
      user: this.ctx.state.playerName || 'OJT'
    };
  }

  /* ---------------- phase tracking ---------------- */

  /** Called after every change: re-render, rings, completion checks. */
  afterChange() {
    this.updateRings();
    const s = this.session;
    if (s && !s.done && !s.demo && s.phase === 'teardown' && PART_IDS.every((p) => !this.installed(p))) this.completePhase('teardown');
    this.render();
  }

  completePhase(phase, notes = []) {
    const s = this.session;
    s.done = true;
    this.selectedInfo = null; // show the result card
    this.coachQuietUntil = this.time + 5;
    s.seconds = Math.round(this.time - s.start);
    const par = phase === 'teardown' ? 240 : phase === 'fault' ? 180 : 360;
    let score = 100 - s.mistakes * 10 - (s.hints || 0) * 15 - Math.max(0, (s.seconds - par) / 6) - notes.length * 4;
    score = Math.max(0, Math.round(score));
    s.grade = score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
    s.score = score;
    s.notes = notes;
    if (phase === 'fault') {
      this.stats.faults++;
      if (!this.stats.fault || s.seconds < this.stats.fault) this.stats.fault = s.seconds;
      const f = FAULTS.find((x) => x.id === s.fault);
      s.fixText = f ? f.fix : '';
      this.say(`Fixed! ${s.fixText} Nice detective work. 🕵️`);
    } else if (phase === 'teardown') {
      this.stats.teardowns++;
      if (!this.stats.teardown || s.seconds < this.stats.teardown) this.stats.teardown = s.seconds;
      this.say('Fully stripped! Every part on the mat. Now build it back, and no leftover screws. 😄', 'pc_teardown');
    } else {
      this.stats.builds++;
      if (!this.stats.build || s.seconds < this.stats.build) this.stats.build = s.seconds;
      if (this.ctx.world.spawnConfetti) {
        try {
          this.ctx.world.spawnConfetti(this.group.localToWorld(V(0, TOP + 0.6, 0)));
        } catch {
          // optional
        }
      }
    }
    this.saveStats();
    this.sfx.success();
    this.ctx.bus.emit('training:pc', { phase, grade: s.grade, seconds: s.seconds, mistakes: s.mistakes, notes: notes.length });
  }

  /* ---------------- guidance ---------------- */

  /** Which checklist applies right now: the running session's phase, else the natural next one. */
  checklistMode() {
    const s = this.session;
    if (s && !s.demo) return s.done ? (s.phase === 'teardown' ? 'build' : 'teardown') : s.phase;
    const inside = PART_IDS.filter((p) => this.installed(p)).length;
    if (inside === PART_IDS.length) return this.state.os === 'desktop' || this.state.os === 'shutting' || this.plugged('ac') && !this.open ? 'teardown' : 'build';
    return inside >= PART_IDS.length / 2 ? 'teardown' : 'build';
  }

  checklist() {
    const st = this.state;
    if (this.checklistMode() === 'teardown') {
      return [
        { k: 'monitor', label: 'Shut down AlorikaOS', done: st.os !== 'desktop' && st.os !== 'booting' },
        { k: 'cable:ac', label: 'Unplug the AC cord', done: !this.plugged('ac') },
        { k: 'power', label: 'Press power to drain leftover charge', done: st.drained || !this.installed('psu') },
        { k: 'esd', label: 'Wear the ESD strap', done: st.esd },
        { k: 'part:panel', label: 'Remove the glass side panel', done: !this.installed('panel') },
        { k: 'part:gpu', label: 'Unplug HDMI + PCIe power, remove the GPU', done: !this.installed('gpu') },
        { k: 'part:ram1', label: 'Remove both RAM sticks', done: !this.installed('ram1') && !this.installed('ram2') },
        { k: 'part:cooler', label: 'Unplug CPU_FAN, remove the cooler', done: !this.installed('cooler') },
        { k: 'part:cpu', label: 'Lift out the CPU', done: !this.installed('cpu') },
        { k: 'part:m2', label: 'Remove the M.2 SSD', done: !this.installed('m2') },
        { k: 'part:ssd', label: 'Unplug SATA, remove SSD + HDD', done: !this.installed('ssd') && !this.installed('hdd') },
        { k: 'part:mobo', label: 'Unplug 24-pin, EPS, front panel → board out', done: !this.installed('mobo') },
        { k: 'part:ioshield', label: 'Pop out the I/O shield', done: !this.installed('ioshield') },
        { k: 'part:psu', label: 'Slide out the PSU', done: !this.installed('psu') }
      ];
    }
    const ramOk = this.installed('ram1') && this.installed('ram2');
    return [
      { k: 'part:psu', label: 'Install the PSU', done: this.installed('psu') },
      { k: 'part:ioshield', label: 'Snap in the I/O shield', done: this.installed('ioshield') },
      { k: 'part:mobo', label: 'Mount the motherboard', done: this.installed('mobo') },
      { k: 'part:cpu', label: 'CPU in (match the golden triangle)', done: this.installed('cpu') },
      { k: 'paste', label: 'Thermal paste: pea-sized dot', done: !!st.paste && st.paste !== 'old' || this.installed('cooler') },
      { k: 'part:cooler', label: 'Cooler on + CPU_FAN plugged', done: this.installed('cooler') && this.plugged('cpufan') },
      { k: 'part:ram1', label: 'RAM in A2 + B2', done: ramOk },
      { k: 'part:m2', label: 'M.2 SSD in', done: this.installed('m2') },
      { k: 'part:gpu', label: 'GPU in top x16 + PCIe power', done: this.installed('gpu') && this.plugged('pcie') },
      { k: 'part:ssd', label: 'SSD + HDD in, SATA data + power', done: this.installed('ssd') && this.installed('hdd') && ['sataData1', 'sataPower1', 'sataData2', 'sataPower2'].every((c) => this.plugged(c)) },
      { k: 'cable:atx24', label: '24-pin, EPS 8-pin, front panel', done: ['atx24', 'eps', 'fpanel'].every((c) => this.plugged(c)) },
      { k: 'part:panel', label: 'Close the side panel', done: this.installed('panel') },
      { k: 'cable:display', label: 'HDMI into the GPU + AC cord', done: this.plugged('display') && this.plugged('ac') },
      { k: 'power', label: 'Power on → POST!', done: st.os === 'desktop' }
    ];
  }

  /* ---------------- step coach: "what do I do next?" ---------------- */

  buildCoach() {
    this.coachArrow = localStorage.getItem('alorika_sim_pclab_arrow') !== '0';
    this.coachKey = null;
    this.coachSince = 0;
    this.coachSaid = true;
    this.coachQuietUntil = 0;
    this.coachBox = new THREE.Box3();
    // a bobbing orange arrow over whatever to click next; drawn on top so it shows through the case
    const cv = makeCanvas(128, 160);
    const g = cv.getContext('2d');
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 10;
    g.fillStyle = '#ffb020';
    g.strokeStyle = '#3a2000';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(40, 12); g.lineTo(88, 12); g.lineTo(88, 82); g.lineTo(116, 82); g.lineTo(64, 148); g.lineTo(12, 82); g.lineTo(40, 82);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    g.stroke();
    const mat = new THREE.SpriteMaterial({ map: canvasTex(cv), depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
    this.coachMarker = keep(new THREE.Sprite(mat));
    this.coachMarker.center.set(0.5, 0); // anchored at the arrow tip
    this.coachMarker.renderOrder = 999;
    this.coachMarker.raycast = () => {}; // never blocks a click
    this.coachMarker.visible = false;
    this.coachMarker.userData.noCull = true;
    this.group.add(this.coachMarker);
  }

  /** The next step of the teardown / rebuild plan (null in a demo, a Fault Hunt, or when nothing is left). */
  coachInfo() {
    const s = this.session;
    if (s && (s.demo || (s.phase === 'fault' && !s.done))) return null;
    const mode = this.checklistMode();
    if (mode !== 'teardown' && mode !== 'build') return null;
    const plan = mode === 'build' ? BUILD_PLAN : TEARDOWN_PLAN;
    const dir = mode === 'build' ? 'in' : 'out';
    let index = -1;
    let done = 0;
    plan.forEach(([step], i) => {
      if (this.stepDone(step, dir)) done++;
      else if (index < 0) index = i;
    });
    if (index < 0) return null;
    const [step, line] = plan[index];
    return { mode, step, line, index, done, total: plan.length, key: `${mode}:${step}` };
  }

  /** What to click for a plan step (an action without the "pcbuild:" prefix), or null when the panel handles it. */
  coachTarget(step) {
    const [kind, rest] = step.split(':');
    const id = rest ? rest.split('@')[0] : null;
    if (kind === 'shutdown') return 'monitor';
    if (kind === 'drain' || kind === 'power') return 'power';
    if (kind === 'esd') return 'esd';
    if (kind === 'paste') return 'paste';
    if (kind === 'part') {
      if (this.held === id) return { cpu: 'slot:socket', ram1: 'slot:A2', ram2: 'slot:B2', gpu: 'slot:PCIE1' }[id] || null;
      return `part:${id}`;
    }
    if (kind === 'cable') return this.held === id ? null : `cable:${id}`;
    return null;
  }

  /** World-space box of a coach target. */
  coachBounds(target) {
    const b = this.coachBox.makeEmpty();
    const [kind, ...restParts] = target.split(':');
    const id = restParts.join(':');
    let objs = null;
    if (kind === 'cable' && this.cables[id]) {
      // the plug itself (its child hit proxy is 3 cm bigger and would lift the arrow off it)
      const head = this.cables[id].head;
      const r = Math.max(...this.cables[id].def.head) / 2;
      return b.setFromCenterAndSize(head.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(r * 2, r * 2, r * 2));
    }
    if (kind === 'part' && this.parts[id]) objs = [this.parts[id].group];
    else {
      const entry = this.ctx.world.interactables.find((e) => e.action === `pcbuild:${target}`);
      objs = entry ? entry.objects : [];
    }
    for (const o of objs) b.expandByObject(o);
    return b.isEmpty() ? null : b;
  }

  coachHtml() {
    const c = this.coachInfo();
    if (!c) return '';
    const pct = Math.round((c.done / c.total) * 100);
    return `<div class="pc-coach">
        <div class="pc-coach-top"><span>🎓 ${c.mode === 'build' ? 'Rebuild' : 'Teardown'} · step ${c.index + 1} of ${c.total}</span><span>${pct}%</span></div>
        <div class="pc-coach-bar"><i style="width:${pct}%"></i></div>
        <p>${richText(c.line)}</p>
        <div class="lp-row"><button class="lp-btn small accent" data-act="coach:show">🎯 Show me</button><button class="lp-btn small ghost" data-act="coach:arrow">${this.coachArrow ? '🙈 Hide arrow' : '👉 Show arrow'}</button></div>
      </div>`;
  }

  /** "Show me": the right preset view, then the camera swings onto the exact part, slot or plug. */
  coachShow() {
    const c = this.coachInfo();
    const target = c && this.coachTarget(c.step);
    if (!target) return;
    if (this.exploded) this.toggleExploded(false, { camera: false });
    if (this.tab !== 'work') {
      this.tab = 'work';
      this.render();
    }
    const [kind, id] = target.split(':');
    let view;
    if (kind === 'part' && this.parts[id] && !this.parts[id].installed) view = 'tray';
    else if (kind === 'slot') view = id === 'PCIE1' ? 'inside' : 'board';
    if (view) {
      this.ctx.workbench.setView(view);
      this.flagBlockers([target]);
    } else this.highlight(target);
    const box = this.coachBounds(target);
    const cam = this.center.benchCam;
    if (box && cam) {
      const size = box.getSize(new THREE.Vector3()).length();
      cam.focus(box.getCenter(new THREE.Vector3()), THREE.MathUtils.clamp(size * 2.2, 0.26, 0.75));
    }
    this.coachSaid = false; // say the step again
    this.coachSince = 99;
    this.coachQuietUntil = 0;
  }

  /** Building it back: leave the teardown result card and start coaching the rebuild. */
  startRebuild() {
    if (this.session && this.session.done) this.session = null;
    this.tab = 'work';
    this.selectedInfo = null;
    if (this.exploded) this.toggleExploded(false, { camera: false });
    this.ctx.workbench.setView('tray');
    this.coachQuietUntil = 0;
    this.render();
    if (this.center.guide) this.center.guide.trigger('pcrebuild');
  }

  updateCoach(dt) {
    const s = this.session;
    const info = this.active ? this.coachInfo() : null;
    const key = info ? info.key : null;
    if (key !== this.coachKey) {
      this.coachKey = key;
      this.coachSince = 0;
      this.coachSaid = false;
    } else this.coachSince += dt;
    const onWork = this.active && this.tab === 'work' && !this.exploded && !this.pasteChoosing && !(s && s.done && !this.selectedInfo);
    // say each new step once things settle (never over a result card, a held-part hint or the greeting)
    if (info && !this.coachSaid && onWork && !this.held && !this.busy && this.coachSince > 1.4 && this.time > this.coachQuietUntil) {
      this.coachSaid = true;
      this.call.say(info.line);
      if (this.center.guide && this.center.guide.sayAloud) this.center.guide.sayAloud(info.line);
    }
    const target = info && this.coachArrow && onWork ? this.coachTarget(info.step) : null;
    const box = target ? this.coachBounds(target) : null;
    const m = this.coachMarker;
    m.visible = !!box;
    if (!box) return;
    const top = box.getCenter(new THREE.Vector3());
    top.y = box.max.y;
    const dist = this.ctx.camera.position.distanceTo(top);
    const bob = THREE.MathUtils.clamp(dist * 0.012, 0.003, 0.012);
    top.y += bob + (this.center.reduceMotion ? 0 : (Math.sin(this.time * 5) * 0.5 + 0.5) * bob);
    m.position.copy(this.group.worldToLocal(top));
    const h = THREE.MathUtils.clamp(dist * 0.06, 0.008, 0.09); // ~6% of the view height at any distance
    m.scale.set(h * 0.8, h, 1);
  }

  flagBlockers(list) {
    this.flagged = { keys: list || [], until: this.time + 3 };
  }

  /** Cyan rings: valid slots for a held part. */
  updateRings() {
    const held = this.held;
    for (const px of this.slotProxies || []) px.visible = !!held && held !== 'display' && held !== 'fpanel';
    for (const [k, r] of Object.entries(this.rings)) {
      let on = false;
      if ((held === 'ram1' || held === 'ram2') && DIMM_U[k]) {
        const other = held === 'ram1' ? 'ram2' : 'ram1';
        on = !(this.installed(other) && this.state.ramSlots[other] === k);
        r.setColor(['A2', 'B2'].includes(k) ? 0x2ee87a : 0x35e0ff);
      } else if (held === 'gpu' && PCIE_V[k]) {
        on = true;
        r.setColor(k === 'PCIE1' ? 0x2ee87a : 0x35e0ff);
      } else if (held === 'cpu' && k === 'socket') {
        on = true;
        r.setColor(this.state.cpuRot % 4 === 0 ? 0x2ee87a : 0xffb020);
      }
      r.group.visible = on;
    }
    if (held && this.parts[held] && !this.parts[held].installed) {
      // lift the held part off the mat a little
      const part = this.parts[held];
      part.group.position.y = part.tray.pos.y + 0.03;
    }
    for (const id of PART_IDS) {
      const p = this.parts[id];
      if (!p.installed && id !== held && !this.busy) p.group.position.y = p.tray.pos.y;
    }
  }

  /* ================================================================ */
  /* Exploded view                                                    */
  /* ================================================================ */

  async toggleExploded(on = !this.exploded, { camera = true } = {}) {
    if (this.busy || on === this.exploded) return;
    this.busy = true;
    this.held = null;
    this.updateRings();
    this.exploded = on;
    for (const c of Object.values(this.cables)) if (c.tube.mesh.parent === this.case) {
      c.tube.mesh.visible = !on;
      c.head.visible = !on;
    }
    const moves = PART_IDS.filter((id) => this.installed(id)).map((id) => {
      const g = this.parts[id].group;
      const from = g.position.clone();
      const base = on ? from : from.clone().sub(EXPLODE[id]);
      const to = on ? from.clone().add(EXPLODE[id]) : base;
      return { g, from, to };
    });
    this.sfx.whoosh();
    if (camera) this.ctx.workbench.setView(on ? 'exploded' : 'inside');
    await this.tweens.play(0.8, (k) => {
      const e = ease.inOut(k);
      for (const m of moves) m.g.position.lerpVectors(m.from, m.to, e);
    });
    this.busy = false;
    this.buildLabels(on);
    if (on) this.say('Exploded view! Every part floats out with its name. Click any label to learn what it does.');
    this.render();
  }

  buildLabels(on) {
    this.labels.forEach((l) => l.el.remove());
    this.labels = [];
    if (!on) return;
    for (const id of PART_IDS) {
      if (!this.installed(id)) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pc-label';
      el.innerHTML = `<i></i>${INFO[id].icon} ${escapeHtml(INFO[id].name.replace(/ \(.*\)$/, ''))}`;
      el.addEventListener('click', () => this.showInfo('part', id));
      document.body.appendChild(el);
      this.labels.push({ id, el });
    }
  }

  updateLabels() {
    if (!this.labels.length) return;
    const cam = this.ctx.camera;
    const v = new THREE.Vector3();
    // labels that would sit under the coaching panel are hidden (they could not be clicked anyway)
    const pr = this.panel.visible ? this.panel.el.getBoundingClientRect() : null;
    const placed = [];
    for (const l of this.labels) {
      const g = this.parts[l.id].group;
      g.getWorldPosition(v);
      v.project(cam);
      const x = ((v.x + 1) / 2) * window.innerWidth;
      const y = ((1 - v.y) / 2) * window.innerHeight;
      const underPanel = pr && x > pr.left - 10 && x < pr.right - 4 && y > pr.top && y < pr.bottom;
      const show = v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.95 && this.active && !underPanel;
      const display = show ? '' : 'none';
      if (l.el.style.display !== display) l.el.style.display = display;
      if (show) placed.push({ l, x, y, w: l.el.offsetWidth || 150 });
    }
    // simple de-overlap: walk top to bottom, nudge a label down when it collides with one above
    placed.sort((a, b) => a.y - b.y);
    const H = 28;
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      for (let j = 0; j < i; j++) {
        const b = placed[j];
        const overlapX = a.x < b.x + b.w + 12 && b.x < a.x + a.w + 12;
        if (overlapX && Math.abs(a.y - b.y) < H) a.y = b.y + H;
      }
      const tr = `translate(${Math.round(a.x)}px, ${Math.round(a.y)}px)`;
      if (a.l.el.style.transform !== tr) a.l.el.style.transform = tr;
    }
  }

  /* ================================================================ */
  /* Demo: Sir Uncle Dags does a full teardown + rebuild                    */
  /* ================================================================ */

  async runDemo() {
    const token = ++this.demoToken;
    const live = () => token === this.demoToken && this.active;
    if (this.exploded) await this.toggleExploded(false);
    // Uncle Dags always starts from a healthy, running PC
    if (!PART_IDS.every((p) => this.installed(p)) || this.state.os !== 'desktop') this.resetRig();
    this.demoToken = token;
    this.tab = 'work';
    this.session = { phase: 'demo', start: this.time, mistakes: 0, done: false, demo: true };
    this.render();
    this.call.say('Watch closely: a full **teardown**, then a full **rebuild**. Safety first, always.', { clip: 'pc_intro' });
    await this.tweens.wait(3);
    for (const [plan, dir] of [[TEARDOWN_PLAN, 'out'], [BUILD_PLAN, 'in']]) {
      for (const [step, line] of plan) {
        if (!live()) return;
        if (this.stepDone(step, dir)) continue;
        this.demoStep = step;
        this.call.say(line);
        this.render();
        await this.tweens.wait(0.7);
        if (!live()) return;
        await this.performStep(step, dir);
        await this.tweens.wait(0.55);
      }
    }
    if (!live()) return;
    this.demoStep = null;
    this.session = null;
    this.call.say('And that is a healthy PC! Your turn: try a teardown yourself. 😎');
    this.render();
  }

  stepDone(step, dir) {
    const [kind, rest] = step.split(':');
    const id = rest ? rest.split('@')[0] : null;
    if (kind === 'shutdown') return this.state.os !== 'desktop';
    if (kind === 'drain') return this.state.drained || this.plugged('ac');
    if (kind === 'esd') return this.state.esd;
    if (kind === 'power') return this.state.os === 'desktop';
    if (kind === 'paste') return this.installed('cooler') || this.state.paste === 'pea';
    if (kind === 'part') return dir === 'in' ? this.installed(id) : !this.installed(id);
    if (kind === 'cable') return dir === 'in' ? this.plugged(id) : !this.plugged(id);
    return false;
  }

  async performStep(step, dir) {
    const [kind, rest] = step.split(':');
    const [id, opt] = rest ? rest.split('@') : [null, null];
    if (kind === 'shutdown') return this.shutdown();
    if (kind === 'drain' || kind === 'power') return this.pressPower();
    if (kind === 'esd') return this.esdToggle();
    if (kind === 'paste') return this.applyPaste('pea');
    if (kind === 'part') {
      if (dir === 'out') return this.removePart(id);
      if (id === 'cpu') this.state.cpuRot = Number(opt || 0);
      return this.installPart(id, opt && id !== 'cpu' ? { slot: opt } : {});
    }
    if (kind === 'cable') return this.setCable(id, dir === 'in', opt || null);
    return null;
  }

  /* ================================================================ */
  /* Panel                                                            */
  /* ================================================================ */

  describe(kind, id) {
    const st = this.state;
    if (kind === 'part') {
      const p = this.parts[id];
      if (this.tab === 'inspect' || this.exploded) return { title: `${INFO[id].icon} ${INFO[id].name}`, sub: 'Click to learn about it' };
      if (p.installed) {
        const block = this.removeBlock(id);
        return { title: INFO[id].name, sub: block ? `🔒 ${block.why.replace(/\*\*/g, '')}` : 'Click to remove', tone: block ? 'warn' : 'ok' };
      }
      const block = this.installBlock(id);
      return { title: `${INFO[id].name} (on the mat)`, sub: this.held === id ? 'Holding it: click a highlighted slot (or click again to put down)' : block ? `🔒 ${block.why.replace(/\*\*/g, '')}` : 'Click to install', tone: block ? 'warn' : 'ok' };
    }
    if (kind === 'cable') {
      const c = this.cables[id];
      const block = this.cableBlock(id, !c.plugged);
      return { title: CABLE_INFO[id].name, sub: block ? `🔒 ${block.why.replace(/\*\*/g, '')}` : c.plugged ? 'Click to unplug' : 'Click to plug in', tone: block ? 'warn' : 'ok' };
    }
    if (kind === 'slot') {
      if (id === 'socket') return { title: 'CPU socket', sub: this.held === 'cpu' ? (st.cpuRot % 4 === 0 ? 'Triangle lined up: click to drop the CPU in' : 'Triangle NOT lined up: rotate first!') : 'Golden triangle marker: bottom-left corner' };
      if (PCIE_V[id]) return { title: id === 'PCIE1' ? 'PCIe x16 slot (top, full speed)' : 'PCIe x16 slot (bottom, x4 speed)', sub: this.held === 'gpu' ? 'Click to seat the graphics card' : 'Graphics card slot' };
      return { title: `DIMM slot ${id}`, sub: this.held === 'ram1' || this.held === 'ram2' ? (['A2', 'B2'].includes(id) ? 'Recommended for 2 sticks: click to seat' : 'Works, but single channel') : 'DDR4 memory slot' };
    }
    if (kind === 'info') return { title: `${INFO[id].icon} ${INFO[id].name}`, sub: 'Click to learn about it' };
    if (kind === 'resetbtn') return { title: 'Case reset button', sub: st.os === 'desktop' ? 'Restarts the PC (only for a frozen PC!)' : 'Only restarts a running PC… normally' };
    if (kind === 'power') return { title: 'Case power button', sub: st.os === 'desktop' ? 'PC is running' : !this.plugged('ac') ? (st.drained ? 'No power (AC unplugged)' : 'Press to drain leftover charge') : 'Press to power on' };
    if (kind === 'monitor') return { title: 'Lab monitor', sub: st.os === 'desktop' ? 'Click to shut down AlorikaOS' : 'Shows BIOS / errors / OS' };
    if (kind === 'esd') return { title: 'ESD wrist strap', sub: st.esd ? 'Wearing it ✓ (click to take off)' : 'Click to wear it before touching parts' };
    if (kind === 'paste') return { title: 'Thermal paste', sub: this.installed('cpu') && !this.installed('cooler') ? 'Click to apply on the CPU' : 'Goes between the CPU and the cooler' };
    return { title: 'PC Parts Lab', sub: '' };
  }

  showInfo(kind, id) {
    this.selectedInfo = { kind, id };
    this.sfx.tap();
    if (this.tab !== 'inspect') this.tab = 'inspect';
    this.render();
  }

  bindEvents() {
    const { bus } = this.ctx;
    bus.on('action', ({ action }) => {
      if (!action.startsWith('pcbuild:')) return;
      const rest = action.slice(8);
      if (rest === 'bench') {
        this.ctx.workbench.enter('pcbuild', 'bench');
        return;
      }
      if (!this.active) return;
      if (this.session && this.session.demo) {
        this.say('Watch first: I am demonstrating! Press **Stop demo** if you want to take over.');
        return;
      }
      if (rest.startsWith('part:')) this.clickPart(rest.slice(5));
      else if (rest.startsWith('cable:')) this.clickCable(rest.slice(6));
      else if (rest.startsWith('slot:')) this.clickSlot(rest.slice(5));
      else if (rest.startsWith('info:')) this.showInfo('info', rest.slice(5));
      else if (rest === 'power') this.pressPower();
      else if (rest === 'resetbtn') this.pressReset();
      else if (rest === 'esd') this.tab === 'inspect' ? this.showInfo('info', 'esd') : this.esdToggle();
      else if (rest === 'monitor') this.shutdown();
      else if (rest === 'paste') this.openPaste();
    });
    bus.on('workbench:enter', ({ station }) => {
      if (station === 'pcbuild') this.openPanel();
    });
    bus.on('workbench:exit', ({ station }) => {
      if (station === 'pcbuild') this.closePanel();
    });
    // the "Exploded View" camera preset explodes the PC; any other preset puts it back together
    bus.on('workbench:view', ({ station, view }) => {
      if (station !== 'pcbuild' || !this.active || this.busy) return;
      if (view === 'exploded' && !this.exploded) this.toggleExploded(true, { camera: false });
      else if (view !== 'exploded' && this.exploded) this.toggleExploded(false, { camera: false });
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyR' && this.held === 'cpu') this.rotateCpu();
      if (e.code === 'KeyX' && !e.repeat) this.toggleExploded();
    });
  }

  openPaste() {
    if (this.tab === 'inspect') return this.showInfo('info', 'paste');
    if (!this.installed('cpu')) return this.say('Thermal paste goes on the CPU, so install the CPU first.');
    if (this.installed('cooler')) return this.say('The cooler is already on. Paste goes on before the cooler.');
    if (this.open && !this.state.esd) return this.mistake('ESD strap first, then touch the parts.');
    this.pasteChoosing = true;
    this.render();
    this.say('How much paste? Choose wisely… I am watching. 👀');
  }

  openPanel() {
    this.active = true;
    localStorage.setItem('alorika_sim_pclab_seen', '1');
    this.badge.visible = false;
    this.panel.show();
    this.call.attach(this.panel.callSlot);
    const first = !this.greeted;
    this.greeted = true;
    this.coachQuietUntil = this.time + 4; // let the greeting finish before the step coach talks
    this.call.start(first ? 'This is our training rig. Take it apart, put it back, and please… **no leftover screws**. 😄' : null);
    if (first) setTimeout(() => this.ctx.bus.emit('voice:play', { id: 'pc_intro', priority: 2 }), 1150);
    this.buildLabels(this.exploded);
    this.render();
  }

  closePanel() {
    this.active = false;
    this.demoToken++;
    if (this.session && this.session.demo) this.session = null;
    this.busy = false;
    this.held = null;
    this.pasteChoosing = false;
    this.updateRings();
    this.panel.hide();
    this.call.end();
    this.buildLabels(false);
  }

  onAction(act) {
    if (act.startsWith('tab:')) {
      const tab = act.slice(4);
      if (tab === 'exploded') {
        this.toggleExploded();
        return;
      }
      this.tab = tab;
      this.selectedInfo = null;
      this.render();
    } else if (act === 'rebuild') this.startRebuild();
    else if (act === 'coach:show') this.coachShow();
    else if (act === 'coach:arrow') {
      this.coachArrow = !this.coachArrow;
      localStorage.setItem('alorika_sim_pclab_arrow', this.coachArrow ? '1' : '0');
      this.render();
    } else if (act === 'demo') this.runDemo();
    else if (act === 'stopdemo') {
      this.demoToken++;
      this.session = null;
      this.busy = false;
      this.render();
    } else if (act === 'rotate') this.rotateCpu();
    else if (act === 'drop') {
      this.held = null;
      this.updateRings();
      this.render();
    } else if (act.startsWith('port:')) this.clickPort(act.slice(5));
    else if (act.startsWith('fp:')) this.fpAction(act.slice(3));
    else if (act.startsWith('paste:')) this.applyPaste(act.slice(6));
    else if (act === 'paste') this.openPaste();
    else if (act === 'shutdown') this.shutdown();
    else if (act === 'power') this.pressPower();
    else if (act === 'esd') this.esdToggle();
    else if (act.startsWith('goto:')) this.highlight(act.slice(5));
    else if (act.startsWith('info:')) {
      const [kind, id] = act.slice(5).split('/');
      this.selectedInfo = { kind, id };
      this.render();
    } else if (act === 'closeinfo') {
      this.selectedInfo = null;
      this.render();
    } else if (act === 'reset') this.resetRig();
    else if (act === 'faulthunt') this.startFaultHunt();
    else if (act === 'hint') this.hint();
    else if (act === 'exit') this.ctx.workbench.exit();
    else if (act.startsWith('view:')) this.ctx.workbench.setView(act.slice(5));
  }

  highlight(key) {
    const [kind, id] = key.split(':');
    const views = { part: { panel: 'bench', psu: 'inside', ioshield: 'inside', mobo: 'inside', gpu: 'inside', ssd: 'inside', hdd: 'inside', cpu: 'board', cooler: 'board', ram1: 'board', ram2: 'board', m2: 'board' }, cable: { ac: 'bench', display: 'bench' } };
    const view = (views[kind] && views[kind][id]) || (kind === 'cable' ? 'inside' : 'bench');
    this.ctx.workbench.setView(view);
    this.flagBlockers([key]);
  }

  /** Snap everything back to a fresh, running PC (no animation). */
  resetRig() {
    this.demoToken++;
    if (this.exploded) {
      this.exploded = false;
      this.buildLabels(false);
    }
    for (const id of PART_IDS) {
      const p = this.parts[id];
      this.case.attach(p.group);
      if (id === 'ram1' || id === 'ram2') p.group.position.copy(this.ramHome(id === 'ram1' ? 'A2' : 'B2'));
      else if (id === 'gpu') p.group.position.copy(this.gpuHome('PCIE1'));
      else p.group.position.copy(p.home.pos);
      p.group.quaternion.copy(p.home.quat);
      p.installed = true;
    }
    for (const c of Object.values(this.cables)) {
      c.plugged = true;
      c.target = 'gpu';
      this.setCablePoints(c, c.def.on);
      c.tube.mesh.visible = true;
      c.head.visible = true;
    }
    Object.assign(this.state, { os: 'desktop', ac: true, esd: false, drained: false, paste: 'pea', cpuRot: 0, gpuSlot: 'PCIE1', display: 'gpu', ramSlots: { ram1: 'A2', ram2: 'B2' }, ramLoose: {}, m2Loose: false, fp: { ...FP_OK } });
    this.fpWork = null;
    this.pasteBlob.scale.set(1, 1, 0.45);
    this.esdLed.set('amber');
    this.esdStrap.position.set(-0.33, TOP, 0.25);
    this.esdCord.setPoints([V(-0.3, TOP + 0.006, 0.25), V(-0.22, TOP + 0.004, 0.2), V(-0.12, TOP + 0.003, 0.12), V(0.03, TOP + 0.005, 0.24)]);
    Object.values(this.debugLeds).forEach((l) => l.set('off'));
    this.monLed.set('blue');
    this.screen.draw('desktop', this.osInfo());
    this.session = null;
    this.held = null;
    this.busy = false;
    this.pasteChoosing = false;
    this.selectedInfo = null;
    this.updateRings();
    this.render();
  }

  render() {
    if (!this.panel) return;
    const st = this.stats;
    const s = this.session;
    if (s && !s.done && !s.demo) {
      this.panel.setStats(`⏱ <b class="pc-time">${fmtTime(this.time - s.start)}</b><br>✖ <b class="${s.mistakes ? 'bad' : ''}">${s.mistakes}</b>`);
    } else {
      this.panel.setStats(`🛠 <b>${st.teardowns}</b> · 🧩 <b>${st.builds}</b> · 🕵️ <b>${st.faults}</b><br>${st.build ? `best build <b>${fmtTime(st.build)}</b>` : 'no builds yet'}`);
    }
    const tabs = ['work', 'inspect', 'exploded'].map((t) => `<button type="button" class="lp-tab ${t === 'exploded' ? (this.exploded ? 'active' : '') : this.tab === t && !this.exploded ? 'active' : ''}" data-act="tab:${t}">${{ work: '🔧 Work', inspect: '🔍 Inspect', exploded: '💥 Exploded <kbd>X</kbd>' }[t]}</button>`).join('');
    let body = '';
    if (s && s.demo) {
      // during the demo only the progress bar changes: keep the Stop button stable under the cursor
      const fill = this.panel.body.querySelector('.pc-demo .cr-hold-fill');
      if (fill) {
        fill.style.width = `${this.demoProgress()}%`;
        return;
      }
      body = this.demoHtml();
    }
    else if (s && s.done && !this.selectedInfo) body = this.resultHtml(); // a label/part you clicked wins; Work tab returns here
    else if (this.pasteChoosing) body = this.pasteHtml();
    else if (this.held) body = this.heldHtml();
    else if (this.tab === 'inspect' || this.exploded) body = this.inspectHtml();
    else body = this.workHtml();
    this.panel.set(`<div class="lp-tabs">${tabs}</div>${body}`);
  }

  faultHtml() {
    const s = this.session;
    const story = (FAULTS.find((f) => f.id === s.fault) || {}).story || '';
    const log = (s.symptoms || []).map((x) => `<li>${richText(x)}</li>`).join('');
    return `<div class="pc-fault"><div class="pc-fault-head">🕵️ <b>Fault Hunt</b><span>${escapeHtml(story)}</span></div>
        <ol class="pc-fault-steps">
          <li>Press the <b>power button</b>: watch the debug LEDs, listen for beeps, read the screen.</li>
          <li>Make it safe: <b>unplug the AC</b>, wear the <b>ESD strap</b>, open the side panel.</li>
          <li>Find and fix the fault (cables, seating, ports…).</li>
          <li>Close up, plug in, <b>power on</b>. It must POST!</li>
        </ol>
        ${log ? `<div class="lp-h">Symptoms you saw</div><ul class="pc-notes">${log}</ul>` : ''}
      </div>
      <div class="lp-row"><button class="lp-btn small accent" data-act="power">⏻ Press power</button><button class="lp-btn small ${this.state.esd ? 'good' : 'ghost'}" data-act="esd">${this.state.esd ? '✓ ESD strap on' : '🔗 Wear ESD strap'}</button><button class="lp-btn small ghost" data-act="hint">💡 Hint (−15)</button></div>
      <div class="lp-row"><button class="lp-btn ghost small" data-act="reset">✕ Give up</button><button class="lp-btn ghost small" data-act="exit" style="margin-left:auto">Exit bench <kbd>Esc</kbd></button></div>
      <p class="lp-note">Pressing power while hunting is free: it is how you read the symptoms. Mistakes (unsafe or wrong-order actions) still count.</p>`;
  }

  workHtml() {
    if (this.session && this.session.phase === 'fault' && !this.session.done) return this.faultHtml();
    const list = this.checklist();
    const next = list.find((i) => !i.done);
    const building = list[0] && list[0].k === 'part:psu';
    const items = list.map((i) => `<button type="button" class="pc-check ${i.done ? 'done' : i === next ? 'next' : ''}" data-act="goto:${i.k}"><span>${i.done ? '✓' : i === next ? '➜' : '○'}</span>${escapeHtml(i.label)}</button>`).join('');
    const os = this.state.os;
    const quick = [
      os === 'desktop' ? '<button class="lp-btn small" data-act="shutdown">⏻ Shut down OS</button>' : '',
      `<button class="lp-btn small ${this.state.esd ? 'good' : 'ghost'}" data-act="esd">${this.state.esd ? '✓ ESD strap on' : '🔗 Wear ESD strap'}</button>`,
      this.installed('cpu') && !this.installed('cooler') ? '<button class="lp-btn small accent" data-act="paste">🧴 Thermal paste</button>' : '',
      os !== 'desktop' ? '<button class="lp-btn small ghost" data-act="power">⏻ Press power</button>' : ''
    ].join('');
    return `${this.coachHtml()}<p class="lp-lead">${building ? '🧩 <b>Build it back.</b> Click a part on the mat to install it, then plug its cables in.' : '🔧 <b>Tear it down safely.</b> Click parts and cables on the PC to remove them, in a proper order.'}</p>
      <div class="lp-row">${quick}</div>
      <div class="lp-h" style="margin-top:12px">${building ? 'Build checklist' : 'Teardown checklist'}</div>
      <div class="pc-checks">${items}</div>
      <div class="lp-row stretch" style="margin-top:12px"><button class="lp-btn accent" data-act="demo">👀 Watch Sir Uncle Dags do it</button></div>
      <div class="lp-row stretch"><button class="lp-btn danger" data-act="faulthunt">🕵️ Fault Hunt: Uncle Dags breaks it, you fix it</button></div>
      <div class="lp-row"><button class="lp-btn ghost small" data-act="reset">↺ Reset the rig</button><button class="lp-btn ghost small" data-act="exit" style="margin-left:auto">Exit bench <kbd>Esc</kbd></button></div>
      <p class="lp-note">Tip: hover anything to see if it can come out yet (🔒 tells you what is in the way). <kbd>X</kbd> toggles the exploded view.</p>`;
  }

  heldHtml() {
    const h = this.held;
    if (h === 'fpanel') return this.headerHtml();
    if (h === 'display') {
      return `<p class="lp-lead">🔌 <b>Holding the HDMI cable.</b> Which port?</p>
        <div class="pc-choice"><button class="lp-card pick" data-act="port:gpu"><b>🎮 Graphics card HDMI</b><small>Lower port, on the GPU bracket</small></button>
        <button class="lp-card pick" data-act="port:mobo"><b>🟩 Motherboard HDMI</b><small>Top, on the rear I/O panel</small></button></div>
        <div class="lp-row"><button class="lp-btn ghost small" data-act="drop">Put it down</button></div>`;
    }
    const name = INFO[h].name;
    let extra = '';
    if (h === 'cpu') {
      const ok = this.state.cpuRot % 4 === 0;
      extra = `<div class="pc-cpu">
          <div class="pc-cpu-chip" style="transform:rotate(${this.state.cpuRot * 90}deg)"><i></i>CPU</div>
          <div class="pc-cpu-sock"><i></i>SOCKET</div>
        </div>
        <p class="lp-note ${ok ? 'good' : 'warn'}">${ok ? '✓ Triangles line up: click the socket (or the ring) to drop it in.' : '✗ Not lined up yet. Rotate until both golden triangles are bottom-left.'}</p>
        <div class="lp-row stretch"><button class="lp-btn accent" data-act="rotate">↻ Rotate 90° <kbd>R</kbd></button></div>`;
    } else if (h === 'gpu') {
      extra = '<p class="lp-note">Green ring = recommended: the <b>top x16</b> slot (full speed).</p>';
    } else {
      extra = '<p class="lp-note">Green rings = recommended: <b>A2</b> and <b>B2</b> (dual channel). Blue = works, but slower.</p>';
    }
    return `<p class="lp-lead">✋ <b>Holding: ${escapeHtml(name)}.</b> Click a highlighted slot on the motherboard.</p>${extra}
      <div class="lp-row"><button class="lp-btn ghost small" data-act="view:board">🔎 CPU & RAM view</button><button class="lp-btn ghost small" data-act="view:inside">Inside view</button><button class="lp-btn ghost small" data-act="drop" style="margin-left:auto">Put it down</button></div>`;
  }

  pasteHtml() {
    const opt = (k, t, sub) => `<button type="button" class="lp-card pick" data-act="paste:${k}"><b>${t}</b><small>${sub}</small></button>`;
    return `<p class="lp-lead">🧴 <b>Thermal paste</b> fills microscopic gaps between the CPU and the cooler. How much?</p>
      ${opt('pea', '🟢 A pea-sized dot', 'In the middle. The cooler’s pressure spreads it.')}
      ${opt('x', '✖ A thin X', 'Good coverage on bigger chips.')}
      ${opt('spread', '💳 Spread thin with a card', 'Works, but may trap air bubbles.')}
      ${opt('tube', '😱 The entire tube', 'More paste = more cooling… right?')}`;
  }

  inspectHtml() {
    const sel = this.selectedInfo;
    if (sel) {
      const d = sel.kind === 'cable' ? { icon: '🔌', name: CABLE_INFO[sel.id].name, what: CABLE_INFO[sel.id].what } : INFO[sel.id] || { icon: '❔', name: sel.id, what: '' };
      return `<div class="pc-info">
          <div class="pc-info-head"><span>${d.icon}</span><h3>${escapeHtml(d.name)}</h3></div>
          <p class="lp-lead">${escapeHtml(d.what)}</p>
          ${d.specs ? `<div class="pc-kv"><b>On this rig</b><span>${escapeHtml(d.specs)}</span></div>` : ''}
          ${d.tip ? `<div class="pc-kv tip"><b>Handle with care</b><span>${escapeHtml(d.tip)}</span></div>` : ''}
          ${d.fun ? `<div class="pc-kv fun"><b>Fun fact</b><span>${escapeHtml(d.fun)}</span></div>` : ''}
        </div>
        <div class="lp-row"><button class="lp-btn ghost small" data-act="closeinfo">← All parts</button></div>`;
    }
    const chips = PART_IDS.map((id) => `<button type="button" class="pc-chip ${this.installed(id) ? '' : 'out'}" data-act="info:part/${id}">${INFO[id].icon} ${escapeHtml(INFO[id].name.replace(/ \(.*\)$/, '').replace(/ #\d$/, ''))}${id === 'ram1' ? ' 1' : id === 'ram2' ? ' 2' : ''}</button>`).join('');
    const extras = ['fans', 'chipset', 'cmos'].map((id) => `<button type="button" class="pc-chip" data-act="info:info/${id}">${INFO[id].icon} ${escapeHtml(INFO[id].name.replace(/ \(.*\)$/, ''))}</button>`).join('');
    const cables = Object.keys(CABLE_INFO).map((id) => `<button type="button" class="pc-chip cable" data-act="info:cable/${id}">🔌 ${escapeHtml(CABLE_INFO[id].short)}</button>`).join('');
    return `<p class="lp-lead">🔍 <b>Inspect mode:</b> click any part in 3D (or below) to learn what it does. Nothing gets removed in this mode.</p>
      <div class="lp-h">Components</div><div class="pc-chips">${chips}${extras}</div>
      <div class="lp-h" style="margin-top:10px">Cables</div><div class="pc-chips">${cables}</div>
      ${this.exploded ? '' : '<div class="lp-row stretch" style="margin-top:12px"><button class="lp-btn accent" data-act="tab:exploded">💥 Exploded view</button></div>'}`;
  }

  demoProgress() {
    const all = [...TEARDOWN_PLAN, ...BUILD_PLAN];
    const idx = Math.max(0, all.findIndex(([s]) => s === this.demoStep));
    return Math.round((idx / all.length) * 100);
  }

  demoHtml() {
    return `<div class="pc-demo"><p class="lp-lead">👀 <b>Sir Uncle Dags is servicing the PC.</b> Watch the order: safety first, then cables before parts, and the I/O shield before the board.</p>
      <div class="cr-hold-bar"><div class="cr-hold-fill" style="width:${this.demoProgress()}%"></div></div></div>
      <div class="lp-row stretch"><button class="lp-btn ghost" data-act="stopdemo">⏹ Stop demo, let me try</button></div>`;
  }

  resultHtml() {
    const s = this.session;
    if (s.phase === 'fault') {
      return `<div class="lp-result"><div class="lp-grade" data-g="${s.grade}">${s.grade}</div><div><h3>Fault fixed: it POSTs! 🕵️</h3><p>${richText(s.fixText || '')}</p></div></div>
        <div class="lp-card"><div class="lp-kv"><span>Time</span><b>${fmtTime(s.seconds)}</b><span>Hints</span><b>${s.hints || 0}</b><span>Mistakes</span><b>${s.mistakes}</b><span>Score</span><b>${s.score}</b></div></div>
        <div class="lp-row stretch"><button class="lp-btn danger" data-act="faulthunt">🕵️ Another fault</button><button class="lp-btn ghost" data-act="exit">Exit</button></div>`;
    }
    const teardown = s.phase === 'teardown';
    const notes = (s.notes || []).map((n) => `<li>${escapeHtml(n)}</li>`).join('');
    return `<div class="lp-result"><div class="lp-grade" data-g="${s.grade}">${s.grade}</div><div><h3>${teardown ? 'Teardown complete!' : 'Build complete: it POSTs! 🎉'}</h3><p>${teardown ? 'Every part is on the mat, in its outline.' : 'AlorikaOS booted and detected your hardware.'}</p></div></div>
      <div class="lp-card"><div class="lp-kv"><span>Time</span><b>${fmtTime(s.seconds)}</b><span>Mistakes</span><b>${s.mistakes}</b><span>Score</span><b>${s.score}</b></div></div>
      ${notes ? `<p class="lp-note warn">AlorikaOS noticed:</p><ul class="pc-notes">${notes}</ul>` : ''}
      <div class="lp-row stretch"><button class="lp-btn accent" data-act="${teardown ? 'rebuild' : 'reset'}">${teardown ? '🧩 Build it back' : '↺ Again'}</button><button class="lp-btn ghost" data-act="exit">Exit</button></div>`;
  }

  /* ================================================================ */
  /* Per frame                                                        */
  /* ================================================================ */

  update(dt) {
    this.time += dt;
    const zone = this.ctx.player ? this.ctx.player.zone : 'equipment';
    this.group.visible = !this.ctx.state.started || zone === 'equipment' || zone === 'hallway' || this.active;
    this.updateCoach(dt);
    if (!this.group.visible) return;
    const t = this.time;
    if (this.badge.visible) this.badge.position.y = 1.62 + (this.center.reduceMotion ? 0 : Math.sin(t * 2.2 + 1) * 0.03);
    // RGB cycling
    for (const m of this.rgbMats) m.color.setHSL((t * 0.08 + m.userData.phase) % 1, 0.9, 0.55);
    const running = this.state.os === 'desktop' || this.state.os === 'booting' || this.state.os === 'fault' || this.state.os === 'shutting';
    const fanSpeed = running ? 22 : t < (this.twitchUntil || 0) ? 7 : 0;
    for (const f of this.fans) f.blades.rotation.z += dt * fanSpeed;
    if (this.iosProxy) this.iosProxy.visible = this.installed('ioshield') && !this.installed('mobo') && !this.exploded;
    if (this.coolFan && running && this.installed('cooler') && this.plugged('cpufan')) this.coolFan.rotation.z += dt * 30;
    if (running && this.installed('gpu') && this.plugged('pcie')) this.gpuFans.forEach((f) => (f.rotation.y += dt * 14));
    const fp = this.state.fp;
    this.powerRing.material.color.setHex(running && !fp.pledRev ? 0x35e0ff : 0x0d2a33); // a reversed LED plug stays dark
    const hddOn = running && this.plugged('fpanel') && !fp.hddRev;
    if (hddOn !== this.hddLedOn) {
      this.hddLedOn = hddOn;
      this.hddLed.set(hddOn ? 'amber' : 'off', hddOn ? 'blink' : 'solid', 6);
    }
    this.hddLed.update(t);
    for (const r of Object.values(this.rings)) r.update(t);
    Object.values(this.debugLeds).forEach((l) => l.update(t));
    this.esdLed.update(t);
    this.monLed.update(t);
    this.screen.update(dt, this.osInfo());
    if (!this.active) return;
    this.updateLabels();
    const s = this.session;
    if (s && !s.done && !s.demo) {
      const el = this.panel.stats.querySelector('.pc-time');
      const shown = fmtTime(t - s.start);
      if (el && el.textContent !== shown) el.textContent = shown;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Monitor screen (BIOS / errors / AlorikaOS desktop)                  */
/* ------------------------------------------------------------------ */

class PcScreen {
  constructor() {
    this.canvas = makeCanvas(640, 360);
    this.g = this.canvas.getContext('2d');
    this.texture = canvasTex(this.canvas, { anisotropy: 4 });
    this.mode = 'off';
    this.data = {};
    this.t = 0;
    this.acc = 0;
  }

  draw(mode, data = {}) {
    this.mode = mode;
    this.data = data;
    this.t = 0;
    this.lastKey = null;
    this.paint();
  }

  /** Repaints only when something on screen actually changes (texture uploads are not free). */
  update(dt, info) {
    this.t += dt;
    this.acc += dt;
    if (this.mode === 'desktop') {
      if (this.acc < 1) return;
      this.acc = 0;
      const d = new Date();
      const key = `${JSON.stringify(info)}|${d.getHours()}:${d.getMinutes()}`;
      if (key === this.lastKey) return;
      this.lastKey = key;
      this.data = { ...this.data, ...info };
      this.paint();
    } else if (['boot', 'shutdown', 'bios'].includes(this.mode)) {
      if (this.acc < 0.12) return; // short animated phases
      this.acc = 0;
      this.paint();
    } else if (this.mode === 'nosignal' && this.acc > 2) {
      this.acc = 0; // the "No Signal" box drifts slowly, like a real monitor's OSD
      this.paint();
    }
  }

  paint() {
    const g = this.g;
    const W = 640;
    const H = 360;
    const d = this.data;
    g.textBaseline = 'alphabetic';
    if (this.mode === 'off') {
      const grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#0b0e13');
      grd.addColorStop(0.5, '#05070a');
      grd.addColorStop(1, '#0d1118');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    } else if (this.mode === 'nosignal') {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      const x = 180 + Math.sin(this.t * 0.6) * 120;
      const y = 140 + Math.cos(this.t * 0.45) * 80;
      g.fillStyle = '#1c2230';
      roundRect(g, x, y, 280, 80, 10);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = `700 26px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('No Signal', x + 140, y + 36);
      g.font = `500 15px ${FONT}`;
      g.fillStyle = '#9fb0d0';
      g.fillText('HDMI · check the cable', x + 140, y + 60);
    } else if (this.mode === 'bios' || this.mode === 'error') {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.textAlign = 'left';
      g.font = `700 18px ${MONO}`;
      g.fillStyle = '#35e0ff';
      g.fillText('ALORIKA BIOS v2.6  ·  OJT-B550', 24, 36);
      g.fillStyle = '#d7dce3';
      g.font = `500 16px ${MONO}`;
      if (this.mode === 'bios') {
        const lines = [`CPU : ${d.cpu}`, `RAM : ${d.ram}`, `GPU : ${d.gpu}`, `NVMe: ${d.nvme}`, `SATA: ${d.ssd}`, `SATA: ${d.hdd}`];
        const n = Math.min(lines.length, Math.floor(this.t * 6) + 1);
        lines.slice(0, n).forEach((l, i) => g.fillText(l, 24, 80 + i * 26));
        g.fillStyle = '#9fb0d0';
        g.fillText('Press DEL to enter SETUP', 24, 330);
      } else {
        g.fillStyle = '#ffcf8f';
        (d.lines || []).forEach((l, i) => g.fillText(l, 24, 110 + i * 30));
      }
    } else if (this.mode === 'boot' || this.mode === 'shutdown') {
      g.fillStyle = '#071226';
      g.fillRect(0, 0, W, H);
      g.textAlign = 'center';
      g.font = `800 54px ${FONT}`;
      g.fillStyle = '#ffffff';
      g.fillText('alorika', W / 2, 170);
      g.fillStyle = '#ff7a00';
      g.beginPath();
      g.arc(W / 2 + 37, 128, 7, 0, Math.PI * 2);
      g.fill();
      g.font = `500 18px ${FONT}`;
      g.fillStyle = '#9fd8ff';
      g.fillText(this.mode === 'boot' ? 'Starting AlorikaOS…' : 'Shutting down…', W / 2, 222);
      for (let i = 0; i < 6; i++) {
        const a = this.t * 5 + i * 0.6;
        g.fillStyle = `rgba(255,255,255,${0.25 + 0.75 * ((Math.sin(a) + 1) / 2)})`;
        g.beginPath();
        g.arc(W / 2 - 50 + i * 20, 262, 4, 0, Math.PI * 2);
        g.fill();
      }
    } else if (this.mode === 'desktop') {
      const grd = g.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, '#0f3fa8');
      grd.addColorStop(1, '#19c2b5');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
      // window: System Information
      g.fillStyle = 'rgba(8,18,42,0.9)';
      roundRect(g, 150, 34, 460, 268, 12);
      g.fill();
      g.fillStyle = '#1450d8';
      roundRect(g, 150, 34, 460, 34, 12);
      g.fill();
      g.fillStyle = '#fff';
      g.font = `700 16px ${FONT}`;
      g.textAlign = 'left';
      g.fillText('System Information · AlorikaOS', 166, 57);
      const rows = [['Processor', d.cpu], ['Memory', d.ram], ['Graphics', d.gpu], ['System drive', d.nvme], ['Drive D:', d.ssd], ['Drive E:', d.hdd]];
      rows.forEach(([k, v], i) => {
        g.font = `600 14px ${FONT}`;
        g.fillStyle = '#9fb0d0';
        g.fillText(k, 170, 100 + i * 32);
        g.font = `700 14px ${FONT}`;
        g.fillStyle = /not detected/.test(v || '') ? '#ff8e99' : '#e9efff';
        g.fillText(v || '—', 300, 100 + i * 32);
      });
      // desktop icons
      ['This PC', 'Tickets', 'Recycle'].forEach((n, i) => {
        g.fillStyle = 'rgba(255,255,255,0.85)';
        roundRect(g, 30, 34 + i * 82, 54, 46, 8);
        g.fill();
        g.fillStyle = '#fff';
        g.font = `600 12px ${FONT}`;
        g.textAlign = 'center';
        g.fillText(n, 57, 96 + i * 82);
      });
      // taskbar
      g.fillStyle = 'rgba(5,12,30,0.85)';
      g.fillRect(0, H - 34, W, 34);
      g.fillStyle = '#ff7a00';
      g.beginPath();
      g.arc(22, H - 17, 9, 0, Math.PI * 2);
      g.fill();
      const now = new Date();
      g.fillStyle = '#fff';
      g.textAlign = 'right';
      g.font = `600 14px ${FONT}`;
      g.fillText(`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, W - 14, H - 12);
      g.textAlign = 'left';
      g.fillText(`Signed in: ${d.user || 'OJT'}`, 44, H - 12);
    }
    this.texture.needsUpdate = true;
  }
}
