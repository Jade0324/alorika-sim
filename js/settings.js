/**
 * settings.js
 * Persistent player preferences: audio channel volumes (including NPC voice gain),
 * mouse sensitivity, invert-Y, graphics quality (PBR reflections + DPR), and
 * color-blind LED assist (Okabe-Ito palette for 3D LEDs + labeled Cable Tester pins).
 */

const STORAGE_KEY = 'alorika_sim_settings';

const DEFAULTS = {
  master: 0.9,
  sfx: 0.85,
  ambience: 0.65,
  voice: 1.0,
  sensitivity: 1.0,
  invertY: false,
  colorBlind: false,
  highQuality: true,
  reduceMotion: false
};

const $ = (sel) => document.querySelector(sel);

export class Settings {
  constructor(ctx) {
    this.ctx = ctx;
    this.values = this.load();
    this.lastHighQuality = null;
    this.bindUi();
    this.applyAll();
  }

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        master: clampNum(raw.master, 0, 1, DEFAULTS.master),
        sfx: clampNum(raw.sfx, 0, 1, DEFAULTS.sfx),
        ambience: clampNum(raw.ambience, 0, 1, DEFAULTS.ambience),
        voice: clampNum(raw.voice, 0, 1, DEFAULTS.voice),
        sensitivity: clampNum(raw.sensitivity, 0.5, 2.0, DEFAULTS.sensitivity),
        invertY: typeof raw.invertY === 'boolean' ? raw.invertY : DEFAULTS.invertY,
        colorBlind: typeof raw.colorBlind === 'boolean' ? raw.colorBlind : DEFAULTS.colorBlind,
        highQuality: typeof raw.highQuality === 'boolean' ? raw.highQuality : DEFAULTS.highQuality,
        reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : DEFAULTS.reduceMotion
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.values));
    } catch {
      // ignore storage quota errors
    }
  }

  /** Exposed for voice.js / training stations (COLLAB.md contract). */
  get voiceGain() {
    return this.values.voice;
  }

  get colorBlind() {
    return this.values.colorBlind;
  }

  bindUi() {
    const btn = $('#btn-settings');
    if (btn) btn.addEventListener('click', () => this.toggle());
    const close = $('#set-close');
    if (close) close.addEventListener('click', () => this.close());
    const reset = $('#set-reset');
    if (reset) {
      reset.addEventListener('click', () => {
        this.values = { ...DEFAULTS };
        this.syncInputs();
        this.applyAll();
        this.save();
        this.ctx.audio.tap();
        this.ctx.hud.toast('Settings reset to defaults.', 'info', 1800);
      });
    }

    const bindRange = (id, key, fmt) => {
      const inp = $(id);
      const out = $(`${id}-val`);
      if (!inp) return;
      inp.addEventListener('input', () => {
        this.values[key] = Number(inp.value);
        if (out) out.textContent = fmt(this.values[key]);
        this.applyAll();
        this.save();
      });
    };

    const bindToggle = (id, key) => {
      const inp = $(id);
      if (!inp) return;
      inp.addEventListener('change', () => {
        this.values[key] = inp.checked;
        this.applyAll();
        this.save();
        this.ctx.audio.tap();
      });
    };

    bindRange('#set-master', 'master', pct);
    bindRange('#set-sfx', 'sfx', pct);
    bindRange('#set-ambience', 'ambience', pct);
    bindRange('#set-voice', 'voice', pct);
    bindRange('#set-sens', 'sensitivity', (v) => `${v.toFixed(2).replace(/\.?0+$/, '')}×`);
    bindToggle('#set-invert', 'invertY');
    bindToggle('#set-cb', 'colorBlind');
    bindToggle('#set-quality', 'highQuality');
    bindToggle('#set-reduce-motion', 'reduceMotion');

    const perfInp = $('#set-perf');
    if (perfInp) {
      perfInp.addEventListener('change', () => {
        const perf = this.ctx.training?.perf;
        if (perf && typeof perf.toggleOverlay === 'function') {
          const isOpen = !!perf.overlay?.classList.contains('show');
          if (isOpen !== perfInp.checked) perf.toggleOverlay();
        }
        this.ctx.audio.tap();
      });
    }

    const guideAuto = $('#set-guide-auto');
    if (guideAuto) {
      guideAuto.addEventListener('change', () => {
        const guide = this.ctx.training?.guide;
        if (guide) {
          guide.store.auto = !!guideAuto.checked;
          guide.save();
        }
        this.ctx.audio.tap();
      });
    }
    const guideSpeak = $('#set-guide-speak');
    if (guideSpeak) {
      guideSpeak.addEventListener('change', () => {
        const guide = this.ctx.training?.guide;
        if (guide) guide.setSpeak(guideSpeak.checked);
        this.ctx.audio.tap();
      });
    }
    $('#set-guide-tour')?.addEventListener('click', () => {
      const guide = this.ctx.training?.guide;
      this.ctx.audio.tap();
      this.close();
      if (guide) {
        guide.play('welcome');
        guide.pump();
      }
    });
    $('#set-guide-lib')?.addEventListener('click', () => {
      const guide = this.ctx.training?.guide;
      this.ctx.audio.tap();
      this.close();
      if (guide) guide.openLibrary();
    });

    this.syncInputs();
  }

  syncInputs() {
    const v = this.values;
    const setVal = (id, val, txt) => {
      const el = $(id);
      const out = $(`${id}-val`);
      if (el) el.value = String(val);
      if (out) out.textContent = txt;
    };
    const setChk = (id, checked) => {
      const el = $(id);
      if (el) el.checked = !!checked;
    };
    setVal('#set-master', v.master, pct(v.master));
    setVal('#set-sfx', v.sfx, pct(v.sfx));
    setVal('#set-ambience', v.ambience, pct(v.ambience));
    setVal('#set-voice', v.voice, pct(v.voice));
    setVal('#set-sens', v.sensitivity, `${v.sensitivity.toFixed(2).replace(/\.?0+$/, '')}×`);
    setChk('#set-invert', v.invertY);
    setChk('#set-cb', v.colorBlind);
    setChk('#set-quality', v.highQuality);
    setChk('#set-reduce-motion', v.reduceMotion);
    setChk('#set-perf', !!this.ctx.training?.perf?.overlay?.classList.contains('show'));
    const guide = this.ctx.training?.guide;
    const guideSec = $('#set-guide-section');
    if (guideSec) guideSec.classList.toggle('hidden', !guide);
    if (guide) {
      setChk('#set-guide-auto', guide.store.auto);
      setChk('#set-guide-speak', guide.store.speak);
    }
  }

  applyAudio() {
    const v = this.values;
    if (this.ctx.audio && typeof this.ctx.audio.setVolumes === 'function') {
      this.ctx.audio.setVolumes({ master: v.master, sfx: v.sfx, ambience: v.ambience });
    }
  }

  applyAll() {
    const v = this.values;
    this.applyAudio();
    if (this.ctx.player) {
      this.ctx.player.sensitivity = v.sensitivity;
      this.ctx.player.invertY = v.invertY;
      this.ctx.player.reduceMotion = v.reduceMotion;
    }
    if (this.ctx.world && typeof this.ctx.world.setColorBlind === 'function') {
      this.ctx.world.setColorBlind(v.colorBlind);
    }
    document.body.classList.toggle('cb-mode', !!v.colorBlind);
    document.body.classList.toggle('reduce-motion', !!v.reduceMotion);
    if (typeof this.ctx.applyQuality === 'function' && this.lastHighQuality !== v.highQuality) {
      this.lastHighQuality = v.highQuality;
      this.ctx.applyQuality(v.highQuality);
    }
    this.ctx.bus.emit('settings:changed', { ...v, voiceGain: v.voice });
  }

  open() {
    this.syncInputs();
    this.ctx.hud.openModal('#settings-modal');
  }

  close() {
    this.ctx.hud.closeModal('#settings-modal');
  }

  toggle() {
    if (this.ctx.hud.isOpen('#settings-modal')) this.close();
    else this.open();
  }
}

function pct(v) {
  return `${Math.round(v * 100)}%`;
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
