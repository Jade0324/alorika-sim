/**
 * voice.js — NPC voice barks (pre-generated ElevenLabs clips) with 3D spatial audio,
 * a "phone call" filter for remote speakers, captions/speech bubbles and ducking.
 *
 * Integration contract (no edits needed in other modules):
 *   - listens to bus events: 'chat:message', 'ticket:updated', 'ticket:resolved', 'action', 'zone:changed'
 *   - wraps ctx.hud.flashMistake (mistake barks) and ctx.hud.toast ("Jessa: ..." / "Paolo: ..." / "NOC ..." lines)
 *   - other modules may emit  bus.emit('voice:play', { group | id, speaker?, at?: THREE.Vector3 })
 *
 * Clips come from assets/voice/manifest.json (only files that exist). If the manifest is
 * missing, the game simply stays silent — nothing else breaks.
 */
import * as THREE from 'three';

const PREF_KEY = 'alorika_sim_voices';
const COLORS = { marco: '#35e0ff', jessa: '#ff7aa8', paolo: '#4ff59a', grace: '#ffcf8f', agentF: '#c9a7ff', agentM: '#9fd8ff', mika: '#c9a7ff', ken: '#9fd8ff', pa: '#ffb020' };
// Seat positions of the four seated call-centre agents (used if world.npcs is not exposed).
// Names match the cubicle nameplates; Mika (#104) and Ken (#105) share their ticket voices.
const AGENT_SEATS = [
  { x: -8.1, z: 6.15, voice: 'agentF', name: 'Rhea' },
  { x: -3.9, z: 6.15, voice: 'agentM', name: 'Ken' },
  { x: 3.9, z: 6.15, voice: 'agentF', name: 'Mika' },
  { x: 8.1, z: 6.15, voice: 'agentM', name: 'Leo' }
];
const EMPLOYEE_OF_TICKET = { '101': 'jessa', '102': 'paolo', '103': 'grace', '104': 'mika', '105': 'ken' };
const TICKET_OF_SPEAKER = { jessa: '101', paolo: '102', mika: '104', ken: '105' };
// Uncle Dags comments when the tracked ticket *enters* one of these steps (instead of a generic "good").
const STEP_LINES = { '104:esd': 'esd', '105:terminal': 'cli' };
// Uncle Dags reacts to these toast messages from the gameplay layer.
const TOAST_LINES = [
  { re: /3 short beeps|DRAM failure/i, group: 'ram', cooldown: 60 },
  { re: /cable tester/i, group: 'tester', cooldown: 90 }
];

export class VoiceDirector {
  constructor(ctx) {
    this.ctx = ctx;
    this.enabled = localStorage.getItem(PREF_KEY) !== '0';
    this.clips = new Map();
    this.groups = new Map();
    this.buffers = new Map();
    this.queue = [];
    this.current = null;
    this.cooldowns = new Map();
    this.groupCursor = new Map();
    this.lastSteps = new Map();
    this.agentCooldown = new Map();
    this.nextAmbientAt = 0;
    this.greeted = false;
    this.met = new Set();
    this.thanked = new Set();
    this.zonesSeen = new Set();
    this.tmp = new THREE.Vector3();

    this.injectUi();
    this.ready = this.loadManifest();
    this.hookEvents();
  }

  /* ---------------- setup ---------------- */

  async loadManifest() {
    try {
      const res = await fetch('assets/voice/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const { clips } = await res.json();
      for (const c of clips) {
        this.clips.set(c.id, c);
        const key = `${c.speaker}:${c.group}`;
        if (!this.groups.has(key)) this.groups.set(key, []);
        this.groups.get(key).push(c);
      }
    } catch {
      // No voice pack available: stay silent.
    }
  }

  injectUi() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'css/voice.css';
    document.head.appendChild(link);

    this.caption = document.createElement('div');
    this.caption.className = 'voice-caption';
    this.caption.innerHTML = '<span class="vc-icon"></span><b class="vc-name"></b><span class="vc-text"></span>';
    document.body.appendChild(this.caption);

    this.bubble = document.createElement('div');
    this.bubble.className = 'voice-bubble';
    document.body.appendChild(this.bubble);

    const btn = document.createElement('button');
    btn.className = 'round-btn voice-toggle';
    btn.title = 'NPC voices (N)';
    btn.setAttribute('aria-label', 'Toggle NPC voices');
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>';
    btn.addEventListener('click', () => this.toggle());
    const bar = document.querySelector('#hud .top-right');
    if (bar) bar.prepend(btn);
    this.toggleBtn = btn;
    this.syncButton();

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyN' || e.target instanceof HTMLInputElement || !this.ctx.state.started) return;
      this.toggle();
    });
  }

  syncButton() {
    this.toggleBtn.classList.toggle('muted', !this.enabled);
    this.toggleBtn.setAttribute('aria-pressed', String(!this.enabled));
  }

  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem(PREF_KEY, this.enabled ? '1' : '0');
    this.syncButton();
    if (!this.enabled) this.stop();
    this.ctx.hud.toast(this.enabled ? 'NPC voices on' : 'NPC voices off', 'info', 1400);
  }

  hookEvents() {
    const { bus, hud } = this.ctx;

    bus.on('chat:message', ({ text }) => {
      if (!this.greeted) {
        this.greeted = true;
        this.play({ id: 'pa_welcome' });
        const guide = this.ctx.training && this.ctx.training.guide;
        if (!(guide && guide.willWelcome())) this.play({ group: 'welcome', speaker: 'marco' });
        // Pro Mode is chosen before the shift starts; react once the welcome has played.
        setTimeout(() => {
          if (this.ctx.tickets.isPro) this.play({ group: 'pro', speaker: 'marco' });
        }, 400);
        return;
      }
      if (/^Need a hand\?/.test(text)) this.play({ group: 'hint', speaker: 'marco', cooldown: 20 });
    });

    bus.on('ticket:updated', () => this.onTicketUpdated());

    bus.on('ticket:resolved', ({ id }) => {
      const open = [...this.ctx.tickets.tickets.values()].filter((t) => t.status !== 'resolved');
      this.play({ group: open.length ? 'resolved' : 'alldone', speaker: 'marco', priority: 2 });
      if (EMPLOYEE_OF_TICKET[id] === 'grace') this.play({ group: 'thanks', speaker: 'grace' });
    });

    bus.on('action', ({ action }) => {
      if (action === 'npc:marco') this.play({ group: 'poke', speaker: 'marco', cooldown: 5, priority: 1 });
      if (action === 'deco:coffee') this.play({ group: 'coffee', speaker: 'marco', cooldown: 30 });
    });

    bus.on('voice:play', (req) => this.play(req));

    bus.on('zone:changed', (zone) => {
      if (zone === 'equipment' && !this.zonesSeen.has(zone) && this.ctx.state.started) this.play({ id: 'pa_2' });
      if ((zone === 'cubicleA' || zone === 'cubicleB') && !this.zonesSeen.has('cubicles') && this.ctx.state.started) {
        this.zonesSeen.add('cubicles');
        this.play({ id: 'pa_fish', cooldown: 600 });
      }
      this.zonesSeen.add(zone);
    });

    if (typeof hud.flashMistake === 'function') {
      const original = hud.flashMistake.bind(hud);
      hud.flashMistake = (...args) => {
        original(...args);
        this.play({ group: 'mistake', speaker: 'marco', cooldown: 3, priority: 3 });
      };
    }

    if (typeof hud.toast === 'function') {
      const original = hud.toast.bind(hud);
      hud.toast = (text, ...rest) => {
        original(text, ...rest);
        this.onToast(String(text));
      };
    }
  }

  /** Employee lines shown as toasts ("Jessa: ...") get the matching voice. */
  onToast(text) {
    for (const rule of TOAST_LINES) {
      if (rule.re.test(text)) {
        this.play({ group: rule.group, speaker: 'marco', cooldown: rule.cooldown, priority: 1 });
        return;
      }
    }
    const m = /^(Jessa|Paolo|Mika|Ken)\s*:/.exec(text);
    if (!m) return;
    const speaker = m[1].toLowerCase();
    const ticketId = TICKET_OF_SPEAKER[speaker];
    const t = this.ctx.tickets.get(ticketId);
    const resolved = t && t.status === 'resolved';
    const body = text.slice(m[0].length);
    // Match the spoken line to what the toast says, so caption, bubble and toast agree.
    let group;
    if (resolved && !this.thanked.has(speaker)) group = 'thanks';
    else if (/are you from IT|^\s*hi\b/i.test(body)) group = 'hi';
    else if (!resolved && !this.met.has(speaker) && !/wait|thanks for helping/i.test(body)) group = 'hi';
    else group = 'wait';
    this.met.add(speaker);
    if (group === 'thanks') this.thanked.add(speaker);
    this.play({ group, speaker, cooldown: group === 'thanks' ? 0 : 4, priority: 2 });
  }

  /** Praise the player (sometimes) when the tracked ticket advances a step. */
  onTicketUpdated() {
    const t = this.ctx.tickets.tracked;
    if (!t) return;
    const prev = this.lastSteps.get(t.def.id);
    this.lastSteps.set(t.def.id, t.step);
    if (prev === undefined || t.step <= prev || t.status === 'resolved') return;
    this.lastProgressAt = performance.now() / 1000;
    const stepKey = t.def.steps[t.step] && t.def.steps[t.step].key;
    const special = STEP_LINES[`${t.def.id}:${stepKey}`];
    if (special) this.play({ group: special, speaker: 'marco', priority: 1 });
    else if (Math.random() < 0.55) this.play({ group: 'good', speaker: 'marco', cooldown: 10 });
  }

  /** Uncle Dags nags (once in a while) if the player stalls on a step for ~2 minutes. */
  checkIdle(now) {
    const { state, tickets } = this.ctx;
    const t = tickets.tracked;
    if (!state.started || state.modalOpen || !t || t.status === 'resolved' || t.flags?.busy) return;
    if (typeof t.elapsed !== 'number' || typeof t.lastProgress !== 'number') return;
    if (t.elapsed - t.lastProgress > 115) this.play({ group: 'idle', speaker: 'marco', cooldown: 150 });
  }

  /* ---------------- playback ---------------- */

  pick(req) {
    if (req.id) return this.clips.get(req.id) || null;
    const list = this.groups.get(`${req.speaker}:${req.group}`);
    if (!list || !list.length) return null;
    const key = `${req.speaker}:${req.group}`;
    const i = this.groupCursor.get(key) || 0;
    this.groupCursor.set(key, i + 1);
    return list[i % list.length];
  }

  play(req) {
    if (!this.enabled) return;
    const cdKey = req.id || `${req.speaker}:${req.group}`;
    const now = performance.now() / 1000;
    if (req.cooldown && now - (this.cooldowns.get(cdKey) ?? -999) < req.cooldown) return;
    const clip = this.pick(req);
    if (!clip) return;
    this.cooldowns.set(cdKey, now);
    const item = { clip, at: req.at || null, name: req.name || null, priority: req.priority || 0, queuedAt: now };
    if (this.current && item.priority > this.current.priority) {
      this.stop(false);
      this.queue.unshift(item);
    } else {
      this.queue.push(item);
      this.queue.sort((a, b) => b.priority - a.priority);
      this.queue.length = Math.min(this.queue.length, 3);
    }
    if (!this.current) this.next();
  }

  async buffer(clip) {
    if (this.buffers.has(clip.id)) return this.buffers.get(clip.id);
    const ac = this.ctx.audio.ctx;
    const promise = fetch(clip.file)
      .then((r) => r.arrayBuffer())
      .then((data) => ac.decodeAudioData(data));
    this.buffers.set(clip.id, promise);
    return promise;
  }

  /** Where a speaker's voice comes from. null = no world position (phone / PA). */
  speakerPosition(speaker, at) {
    if (at) return at;
    const npcAction = { marco: 'npc:marco', jessa: 'npc:jessa', paolo: 'npc:paolo' }[speaker];
    if (npcAction) {
      const entry = this.ctx.world.interactables.find((e) => e.action === npcAction);
      if (entry) return entry.objects[0].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.5, 0));
    }
    return null;
  }

  async next() {
    const item = this.queue.shift();
    if (!item) {
      this.current = null;
      return;
    }
    const ac = this.ctx.audio.ctx;
    if (!ac || performance.now() / 1000 - item.queuedAt > 8) {
      this.next();
      return;
    }
    this.current = item;
    let buf;
    try {
      buf = await this.buffer(item.clip);
    } catch {
      this.current = null;
      this.next();
      return;
    }
    if (this.current !== item) return;

    const { speaker } = item.clip;
    const pos = this.speakerPosition(speaker, item.at);
    const cam = this.ctx.camera.position;
    const remote = !pos || (speaker === 'marco' && (this.ctx.player.zone !== 'hub' || cam.distanceTo(pos) > 7.5));
    const mode = speaker === 'pa' ? 'pa' : remote ? 'phone' : 'space';

    const src = ac.createBufferSource();
    src.buffer = buf;
    const gain = ac.createGain();
    const userGain = this.ctx.settings && typeof this.ctx.settings.voiceGain === 'number' ? this.ctx.settings.voiceGain : 1;
    gain.gain.value = (mode === 'space' ? 1.25 : 0.95) * userGain;
    let chain = src;
    if (mode === 'phone') {
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 380;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3300;
      chain.connect(hp).connect(lp);
      chain = lp;
    } else if (mode === 'pa') {
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 0.5;
      const echo = ac.createDelay();
      echo.delayTime.value = 0.13;
      const fb = ac.createGain();
      fb.gain.value = 0.28;
      chain.connect(bp);
      bp.connect(echo).connect(fb).connect(echo);
      echo.connect(gain);
      chain = bp;
    } else {
      const panner = ac.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.6;
      panner.rolloffFactor = 1.1;
      panner.maxDistance = 25;
      if (panner.positionX) {
        panner.positionX.value = pos.x;
        panner.positionY.value = pos.y;
        panner.positionZ.value = pos.z;
      } else {
        panner.setPosition(pos.x, pos.y, pos.z);
      }
      chain.connect(panner);
      chain = panner;
    }
    chain.connect(gain).connect(this.ctx.audio.master);
    const analyser = ac.createAnalyser();
    analyser.fftSize = 256;
    gain.connect(analyser);
    item.analyser = analyser;
    item.wave = new Uint8Array(analyser.fftSize);
    // lip-sync the speaker's 3D head in person *and* on the phone (Sir Uncle Dags' video call shows it)
    item.head = mode === 'pa' ? null : this.headOf(speaker) || (item.at ? this.headNear(item.at) : null);
    item.source = src;
    item.pos = mode === 'space' ? pos : null;
    this.duck(true);
    this.ctx.bus.emit('voice:start', { speaker, mode, id: item.clip.id, text: item.clip.text, duration: buf.duration });
    this.showCaption(item.clip, mode, item.name);
    src.onended = () => {
      this.ctx.bus.emit('voice:end', { speaker, id: item.clip.id });
      this.releaseHead(item);
      if (this.current !== item) return;
      this.duck(false);
      this.hideCaption();
      this.current = null;
      setTimeout(() => this.next(), 250);
    };
    src.start();
  }

  stop(clearQueue = true) {
    if (clearQueue) this.queue.length = 0;
    const item = this.current;
    if (item && item.clip) this.ctx.bus.emit('voice:end', { speaker: item.clip.speaker, id: item.clip.id });
    this.current = null;
    if (item) this.releaseHead(item);
    if (item && item.source) {
      try {
        item.source.onended = null;
        item.source.stop();
      } catch {
        // already stopped
      }
    }
    this.duck(false);
    this.hideCaption();
  }

  duck(on) {
    const amb = this.ctx.audio.ambience;
    const ac = this.ctx.audio.ctx;
    if (!amb || !ac) return;
    amb.gain.setTargetAtTime(on ? 0.22 : 0.5, ac.currentTime, 0.15);
  }

  /** Finds the head group of a speaking NPC (the group holding the 0.125 m icosahedron skull). */
  headOf(speaker) {
    if (this.heads?.has(speaker)) return this.heads.get(speaker);
    this.heads = this.heads || new Map();
    const npcAction = { marco: 'npc:marco', jessa: 'npc:jessa', paolo: 'npc:paolo', ken: 'npc:ken' }[speaker];
    const entry = npcAction && this.ctx.world.interactables.find((e) => e.action === npcAction);
    let head = null;
    if (entry) {
      // prefer the visible pose (standing vs. seated copies share the entry)
      const objs = [...entry.objects].sort((a, b) => Number(b.visible) - Number(a.visible));
      for (const obj of objs) {
        if (head) break;
        obj.traverse((o) => {
          if (!head && o.isMesh && o.geometry?.type === 'IcosahedronGeometry' && Math.abs((o.geometry.parameters?.radius || 0) - 0.125) < 1e-3) head = o.parent;
        });
      }
    }
    if (!head && speaker === 'marco') {
      const npc = Array.isArray(this.ctx.world.npcs) && this.ctx.world.npcs.find((n) => n.name === 'marco');
      head = npc ? npc.head : null;
    }
    if (speaker !== 'jessa' && speaker !== 'paolo' && speaker !== 'ken') this.heads.set(speaker, head);
    return head;
  }

  /** Nearest NPC head to a world position (ambient agents speak from their seat). */
  headNear(pos) {
    const npcs = this.ctx.world && this.ctx.world.npcs;
    if (!Array.isArray(npcs)) return null;
    let best = null;
    let bestD = 1.2;
    const p = new THREE.Vector3();
    for (const n of npcs) {
      if (!n.head || !n.group.visible) continue;
      n.head.getWorldPosition(p);
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = n.head;
      }
    }
    return best;
  }

  releaseHead(item) {
    if (item.head) {
      item.head.rotation.x = 0;
      item.head.rotation.z = 0;
      const mouth = item.head.userData.mouth;
      if (mouth) mouth.scale.y = 1;
    }
  }

  /** Gives every NPC a mouth (it opens with the voice's loudness) and lets them blink. */
  addFaces() {
    const npcs = this.ctx.world && this.ctx.world.npcs;
    if (!Array.isArray(npcs) || this.facesAdded) return;
    this.facesAdded = true;
    const geo = new THREE.BoxGeometry(0.042, 0.009, 0.012);
    const mat = new THREE.MeshBasicMaterial({ color: 0x3b1712 });
    const now = performance.now() / 1000;
    for (const n of npcs) {
      const head = n.head;
      if (!head || head.userData.mouth) continue;
      const mouth = new THREE.Mesh(geo, mat);
      mouth.position.set(0, -0.06, 0.109);
      mouth.raycast = () => {};
      head.add(mouth);
      head.userData.mouth = mouth;
      head.userData.eyes = head.children.filter((c) => c.isMesh && c.geometry && c.geometry.type === 'SphereGeometry' && Math.abs((c.geometry.parameters?.radius || 0) - 0.015) < 1e-3);
      head.userData.blinkAt = now + 1 + Math.random() * 5;
      if (n.name === 'marco') {
        const stache = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.017, 0.016), new THREE.MeshStandardMaterial({ color: 0x302a29, roughness: 0.9 }));
        stache.position.set(0, -0.043, 0.111);
        stache.raycast = () => {};
        head.add(stache);
      }
    }
  }

  updateBlinks(now) {
    const npcs = this.ctx.world && this.ctx.world.npcs;
    if (!Array.isArray(npcs)) return;
    for (const n of npcs) {
      const h = n.head;
      if (!h || !h.userData.eyes || !h.userData.eyes.length || !n.group.visible) continue;
      const shut = now > h.userData.blinkAt && now < h.userData.blinkAt + 0.13;
      for (const e of h.userData.eyes) e.scale.y = shut ? 0.15 : 1;
      if (now > h.userData.blinkAt + 0.13) h.userData.blinkAt = now + 2.2 + Math.random() * 4.5;
    }
  }

  /** 0…1 loudness of the line a speaker is saying right now (the guide's cartoon lip-syncs to it). */
  levelOf(speaker) {
    const item = this.current;
    if (!item || !item.analyser || !item.clip || item.clip.speaker !== speaker) return 0;
    if (!this.levelWave) this.levelWave = new Uint8Array(item.analyser.fftSize);
    item.analyser.getByteTimeDomainData(this.levelWave);
    let sum = 0;
    for (const v of this.levelWave) sum += (v - 128) * (v - 128);
    return Math.min(1, (Math.sqrt(sum / this.levelWave.length) / 128) * 4.5);
  }

  /** Nods the speaker's head with the loudness of the voice (cheap lip-sync stand-in). */
  animateTalking(t) {
    const item = this.current;
    if (!item || !item.head || !item.analyser) return;
    item.analyser.getByteTimeDomainData(item.wave);
    let sum = 0;
    for (const v of item.wave) sum += (v - 128) * (v - 128);
    const rms = Math.sqrt(sum / item.wave.length) / 128;
    const level = Math.min(1, rms * 4.5);
    item.head.rotation.x += (-level * 0.22 - item.head.rotation.x) * 0.5;
    item.head.rotation.z = Math.sin(t * 7) * 0.04 * level;
    const mouth = item.head.userData.mouth;
    if (mouth) mouth.scale.y += (1 + level * 3.6 - mouth.scale.y) * 0.6;
  }

  /* ---------------- captions ---------------- */

  showCaption(clip, mode, nameOverride = null) {
    // during Sir Uncle Dags' video call the call window already shows what he says
    const tc = this.ctx.training;
    if (clip.speaker === 'marco' && tc && [tc.call, tc.remoteCall].some((c) => c && c.active)) return;
    if (clip.speaker === 'marco' && tc && tc.guide && tc.guide.visible) return;
    const icon = mode === 'phone' ? '📱' : mode === 'pa' ? '📢' : '💬';
    this.caption.querySelector('.vc-icon').textContent = icon;
    const name = this.caption.querySelector('.vc-name');
    name.textContent = nameOverride || clip.name;
    name.style.color = COLORS[clip.speaker] || '#fff';
    this.caption.querySelector('.vc-text').textContent = clip.text;
    this.caption.classList.add('show');
    this.bubble.textContent = clip.text;
    this.bubble.style.borderColor = COLORS[clip.speaker] || '#fff';
  }

  hideCaption() {
    this.caption.classList.remove('show');
    this.bubble.classList.remove('show');
  }

  /* ---------------- per-frame ---------------- */

  update() {
    if (!this.facesAdded) this.addFaces();
    const now = performance.now() / 1000;
    this.updateBlinks(now);
    const ac = this.ctx.audio.ctx;
    if (!ac) return;
    const cam = this.ctx.camera;
    const L = ac.listener;
    const fwd = this.tmp.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (L.positionX) {
      L.positionX.value = cam.position.x;
      L.positionY.value = cam.position.y;
      L.positionZ.value = cam.position.z;
      L.forwardX.value = fwd.x;
      L.forwardY.value = fwd.y;
      L.forwardZ.value = fwd.z;
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else {
      L.setPosition(cam.position.x, cam.position.y, cam.position.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }

    this.updateBubble();
    this.animateTalking(now);
    this.updateAmbientAgents();
    this.checkIdle(now);
  }

  updateBubble() {
    const item = this.current;
    if (!item || !item.pos) {
      this.bubble.classList.remove('show');
      return;
    }
    const p = item.pos.clone().add(new THREE.Vector3(0, 0.55, 0)).project(this.ctx.camera);
    const onScreen = p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95;
    this.bubble.classList.toggle('show', onScreen);
    this.caption.classList.toggle('show', !onScreen);
    if (onScreen) {
      const x = ((p.x + 1) / 2) * window.innerWidth;
      const y = ((1 - p.y) / 2) * window.innerHeight;
      this.bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  /** Call-centre agents occasionally say a line when you walk past them. */
  updateAmbientAgents() {
    const { state, workbench, camera } = this.ctx;
    if (!this.enabled || !state.started || state.modalOpen || workbench.active || this.current) return;
    if (this.ctx.training && this.ctx.training.guide && this.ctx.training.guide.speaking) return;
    const now = performance.now() / 1000;
    if (now < this.nextAmbientAt) return;
    const seats = Array.isArray(this.ctx.world.npcs)
      ? this.ctx.world.npcs
          .filter((n) => n.name === 'agent')
          .map((n) => {
            const seat = AGENT_SEATS.reduce((best, s) => (Math.hypot(s.x - n.group.position.x, s.z - n.group.position.z) < Math.hypot(best.x - n.group.position.x, best.z - n.group.position.z) ? s : best));
            return { ...seat, x: n.group.position.x, z: n.group.position.z };
          })
      : AGENT_SEATS;
    for (const [i, seat] of seats.entries()) {
      const d = Math.hypot(camera.position.x - seat.x, camera.position.z - seat.z);
      if (d > 3.4 || now - (this.agentCooldown.get(i) ?? -999) < 45) continue;
      this.agentCooldown.set(i, now);
      this.nextAmbientAt = now + 14;
      this.play({ group: 'ambient', speaker: seat.voice, name: `${seat.name} (on a call)`, at: new THREE.Vector3(seat.x, 1.25, seat.z) });
      return;
    }
  }
}
