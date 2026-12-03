/**
 * training.js — entry point for the Training Center (Claude's lane, see COLLAB.md):
 *   • Alorika TV (IT Hub east wall)            → js/tv.js
 *   • RJ45 Crimping Station (Equipment Room)   → js/crimper.js
 *   • PC Parts Lab (Equipment Room)            → js/pcBuilder.js
 *   • Sir Marco video call (shared)            → js/videoCall.js
 *
 * main.js only needs:  ctx.training = new TrainingCenter(ctx);
 *                      ctx.training.update(dt, t);   (in the loop)
 *                      ctx.training.afterRender();   (right after renderer.render)
 *
 * Each station is loaded with a dynamic import and built inside try/catch, so a problem in
 * one station can never break the core game or the other stations.
 */
import { Tweens, Sfx, injectCss, installDescriber } from './stationKit.js';
import { VideoCall } from './videoCall.js';

const STATIONS = [
  { key: 'tv', path: './tv.js', name: 'AlorikaTV' },
  { key: 'crimper', path: './crimper.js', name: 'CrimpStation' },
  { key: 'pc', path: './pcBuilder.js', name: 'PcBuilder' }
];

export class TrainingCenter {
  constructor(ctx) {
    this.ctx = ctx;
    this.tweens = new Tweens();
    this.sfx = new Sfx(ctx);
    this.stations = [];
    this.failed = new Set();
    injectCss('css/stations.css');
    this.call = new VideoCall(ctx);
    for (const prefix of ['tv:', 'crimp:', 'pcbuild:']) installDescriber(ctx, prefix);
    this.ready = Promise.all(STATIONS.map((s) => this.load(s)));
    ctx.bus.on('zone:changed', (zone) => {
      if (zone !== 'equipment' || this.announced || !ctx.state.started) return;
      this.announced = true;
      setTimeout(() => ctx.hud.toast('🔌 New here: the RJ45 Crimping Station and 🖥️ the PC Parts Lab. Click a bench to try them!', 'info', 5200), 900);
    });
  }

  async load({ key, path, name }) {
    try {
      const mod = await import(path);
      const station = new mod[name](this.ctx, this);
      this[key] = station;
      this.stations.push(station);
    } catch (err) {
      console.error(`[training] ${key} station could not be loaded`, err);
    }
  }

  update(dt, t) {
    this.tweens.update(dt);
    for (const s of this.stations) {
      if (this.failed.has(s)) continue;
      try {
        s.update(dt, t);
      } catch (err) {
        this.failed.add(s);
        console.error('[training] station update failed — station paused', err);
      }
    }
    this.call.update(dt);
  }

  afterRender() {
    try {
      this.call.render();
    } catch (err) {
      console.error('[training] video call render failed', err);
      this.call.end();
    }
  }
}
