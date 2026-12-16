/**
 * training.js — entry point for the Training Center (Claude's lane, see COLLAB.md):
 *   • Alorika TV (IT Hub east wall)            → js/tv.js
 *   • RJ45 Crimping Station (Equipment Room)   → js/crimper.js
 *   • PC Parts Lab (Equipment Room)            → js/pcBuilder.js
 *   • Sir Uncle Dags video call (shared)            → js/videoCall.js
 *   • Tech Trivia (TV) + pop quizzes            → js/trivia.js, js/popquiz.js
 *   • Rubber-duck hunt, zone culling            → js/ducks.js, js/perf.js
 *   • OJT Wall of Fame (IT Hub), certificate    → js/fame.js, js/certificate.js
 *   • Sir Uncle Dags' tutorials (G) + coach card → js/guide.js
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
import { UncleDagsGuide } from './guide.js';
import { BenchCam } from './benchCam.js';

const STATIONS = [
  { key: 'tv', path: './tv.js', name: 'AlorikaTV' },
  { key: 'crimper', path: './crimper.js', name: 'CrimpStation' },
  { key: 'pc', path: './pcBuilder.js', name: 'PcBuilder' },
  { key: 'ducks', path: './ducks.js', name: 'RubberDucks' },
  { key: 'popquiz', path: './popquiz.js', name: 'PopQuiz' },
  { key: 'fame', path: './fame.js', name: 'WallOfFame' },
  { key: 'certificate', path: './certificate.js', name: 'Certificate' }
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
    this.setupRemoteCall();
    // Settings → Reduce Motion (Gemini's settings.js): no bobbing badges / wobbling ducks / sliding pop-ups
    this.reduceMotion = !!(ctx.settings && ctx.settings.values && ctx.settings.values.reduceMotion);
    document.body.classList.toggle('reduce-motion', this.reduceMotion);
    ctx.bus.on('settings:changed', (s) => {
      this.reduceMotion = !!(s && s.reduceMotion);
      document.body.classList.toggle('reduce-motion', this.reduceMotion);
    });
    for (const prefix of ['tv:', 'crimp:', 'pcbuild:', 'duck:', 'fame:']) installDescriber(ctx, prefix);
    // free camera for workbench close-ups (drag to rotate, right-drag to pan, C to reset)
    try {
      this.benchCam = new BenchCam(ctx);
    } catch (err) {
      console.error('[training] bench camera could not be created', err);
      this.benchCam = null;
    }
    this.ready = Promise.all(STATIONS.map((s) => this.load(s)));
    // Sir Uncle Dags' tutorials for every mechanic (if it fails, the game simply has no coach card)
    try {
      this.guide = new UncleDagsGuide(ctx, this);
    } catch (err) {
      console.error('[training] guide could not be created', err);
      this.guide = null;
    }
    // zone culling + perf overlay (optional module: if it fails, nothing else is affected)
    import('./perf.js')
      .then(({ ZoneCulling }) => {
        this.perf = new ZoneCulling(ctx);
      })
      .catch((err) => console.error('[training] perf module could not be loaded', err));
    ctx.bus.on('zone:changed', (zone) => {
      if (zone !== 'equipment' || this.announced || !ctx.state.started) return;
      this.announced = true;
      if (this.guide && this.guide.store.auto) return; // Sir Uncle Dags gives the tour instead
      setTimeout(() => ctx.hud.toast('🔌 New here: the RJ45 Crimping Station and 🖥️ the PC Parts Lab. Click a bench to try them!', 'info', 5200), 900);
    });
  }

  /** When Sir Uncle Dags talks to you from another room, his face pops up in a small call bubble. */
  setupRemoteCall() {
    const { ctx } = this;
    this.bubble = document.createElement('div');
    this.bubble.className = 'marco-bubble';
    document.body.appendChild(this.bubble);
    this.remoteCall = new VideoCall(ctx);
    this.remoteCall.attach(this.bubble);
    ctx.bus.on('voice:start', ({ speaker, mode, text, duration }) => {
      if (speaker !== 'marco' || mode !== 'phone' || this.call.active || !ctx.state.started) return;
      if (this.guide && this.guide.visible) return; // his coach card is already on screen and talks instead
      clearTimeout(this.bubbleTimer);
      this.remoteCall.start(null, { instant: true });
      this.remoteCall.say(text, { hold: Math.max(1.5, duration - 0.5) });
      this.bubble.classList.add('show');
    });
    ctx.bus.on('voice:end', ({ speaker }) => {
      if (speaker !== 'marco' || this.bubbleHold) return; // a pop quiz keeps the call open
      clearTimeout(this.bubbleTimer);
      this.bubbleTimer = setTimeout(() => {
        this.bubble.classList.remove('show');
        this.remoteCall.end();
      }, 900);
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
    if (this.perf) {
      try {
        this.perf.update(dt);
      } catch (err) {
        console.error('[training] zone culling disabled after an error', err);
        this.perf.setEnabled(false);
        this.perf = null;
      }
    }
    for (const s of this.stations) {
      if (this.failed.has(s)) continue;
      try {
        s.update(dt, t);
      } catch (err) {
        this.failed.add(s);
        console.error('[training] station update failed — station paused', err);
      }
    }
    if (this.guide) {
      try {
        this.guide.update(dt, t);
      } catch (err) {
        console.error('[training] guide paused after an error', err);
        this.guide.close();
        this.guide = null;
      }
    }
    if (this.benchCam) {
      try {
        this.benchCam.update(dt);
      } catch (err) {
        console.error('[training] bench camera paused after an error', err);
        this.ctx.camera.clearViewOffset();
        this.benchCam = null;
      }
    }
    this.call.update(dt);
    this.remoteCall.update(dt);
  }

  afterRender() {
    if (this.perf) this.perf.captureMainStats();
    try {
      this.call.render();
      if (this.remoteCall.active) this.remoteCall.render();
    } catch (err) {
      console.error('[training] video call render failed', err);
      this.call.end();
      this.remoteCall.end();
    }
  }
}
