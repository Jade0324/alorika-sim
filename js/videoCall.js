/**
 * videoCall.js — "Sir Uncle Dags is on a video call".
 *
 * Renders the real 3D Sir Uncle Dags at his IT Hub desk through a virtual webcam into a small
 * inset viewport (a scissored second pass right after the main render), with typed captions.
 * Stations attach the call window into their side panel and use say() for coaching / demos.
 * Voice clips (if generated) play through the voice layer: bus 'voice:play' { id }.
 */
import * as THREE from 'three';
import { richText } from './stationKit.js';

export class VideoCall {
  constructor(ctx) {
    this.ctx = ctx;
    // far = 12 m: the "webcam" only needs Uncle Dags and the IT Hub behind him; the other rooms are frustum-culled
    this.camera = new THREE.PerspectiveCamera(30, 16 / 10, 0.05, 12);
    this.camera.layers.enableAll(); // Uncle Dags' room may be zone-culled for the main camera (perf.js)
    this.active = false;
    this.connected = false;
    this.startedAt = 0;
    this.capFull = '';
    this.capShown = 0;
    this.capHideAt = 0;
    this.head = new THREE.Vector3();
    this.size = new THREE.Vector2();
    this.lastRect = null;

    this.el = document.createElement('div');
    this.el.className = 'vcall';
    this.el.innerHTML = `
      <div class="vc-view">
        <div class="vc-connecting"><div class="vc-avatar">UD</div><span>Calling Sir Uncle Dags&hellip;</span></div>
      </div>
      <div class="vc-top"><span class="vc-rec"></span><b>Sir Uncle Dags</b><span class="vc-role">Senior Tech &middot; video call</span><span class="vc-time">00:00</span></div>
      <div class="vc-cap"></div>`;
    this.view = this.el.querySelector('.vc-view');
    this.cap = this.el.querySelector('.vc-cap');
    this.timeEl = this.el.querySelector('.vc-time');
  }

  attach(slot) {
    if (slot && this.el.parentElement !== slot) slot.appendChild(this.el);
  }

  marco() {
    const npcs = this.ctx.world && this.ctx.world.npcs;
    return Array.isArray(npcs) ? npcs.find((n) => n.name === 'marco' && n.head) : null;
  }

  start(greeting = null, { instant = false } = {}) {
    if (this.active) {
      if (greeting) this.say(greeting);
      return;
    }
    this.active = true;
    this.connected = false;
    this.startedAt = performance.now() / 1000;
    if (instant) {
      this.connected = true;
      this.el.classList.add('show');
      this.el.classList.remove('connecting');
      if (greeting) this.say(greeting);
      return;
    }
    this.el.classList.add('show', 'connecting');
    if (this.ctx.audio && typeof this.ctx.audio.ring === 'function' && this.ctx.audio.ctx) this.ctx.audio.ring();
    clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      if (!this.active) return;
      this.connected = true;
      this.el.classList.remove('connecting');
      if (greeting) this.say(greeting);
    }, 1100);
  }

  end() {
    this.active = false;
    this.connected = false;
    clearTimeout(this.connectTimer);
    this.el.classList.remove('show', 'connecting');
    this.cap.classList.remove('show');
  }

  /**
   * Show a caption (typed) and optionally play a voice clip id.
   * Returns the time (s) the caption needs, so demos can wait for it.
   */
  say(text, { clip = null, hold = null } = {}) {
    this.capFull = text;
    // typed as plain characters (code points: emoji never split), formatted once complete
    this.capChars = Array.from(text.replace(/\*\*|`/g, ''));
    this.capShown = 0;
    const dur = hold ?? Math.max(2.6, text.length / 17);
    this.capHideAt = performance.now() / 1000 + dur + 1.2;
    this.cap.classList.add('show');
    this.renderCaption();
    if (clip) this.ctx.bus.emit('voice:play', { id: clip, priority: 2 });
    return dur;
  }

  renderCaption() {
    const total = this.capChars ? this.capChars.length : 0;
    const n = Math.floor(this.capShown);
    if (n >= total) {
      this.cap.innerHTML = richText(this.capFull);
      return;
    }
    this.cap.textContent = this.capChars.slice(0, n).join('');
    this.cap.insertAdjacentHTML('beforeend', '<i class="vc-caret"></i>');
  }

  update(dt) {
    if (!this.active) return;
    const now = performance.now() / 1000;
    const secs = Math.floor(now - this.startedAt);
    if (secs !== this.lastSecs) {
      this.lastSecs = secs;
      this.timeEl.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    }
    const total = this.capChars ? this.capChars.length : 0;
    if (this.capShown < total) {
      const before = Math.floor(this.capShown);
      this.capShown = Math.min(total, this.capShown + dt * 42);
      if (Math.floor(this.capShown) !== before) this.renderCaption();
    } else if (this.capFull && now > this.capHideAt) {
      this.cap.classList.remove('show');
    }
  }

  /** Second render pass into the call window (called right after the main render). */
  render() {
    if (!this.active || !this.connected || !this.el.isConnected) return;
    // inner (padding) box of the framed view — the border is the panel-coloured frame
    const outer = this.view.getBoundingClientRect();
    const rect = {
      left: outer.left + this.view.clientLeft,
      top: outer.top + this.view.clientTop,
      width: this.view.clientWidth,
      height: this.view.clientHeight
    };
    rect.bottom = rect.top + rect.height;
    if (rect.width < 20 || rect.height < 20 || rect.bottom < 0 || rect.top > window.innerHeight) return;
    const style = this.el.closest('.lab-panel');
    if (style && !style.classList.contains('show')) return;
    const marco = this.marco();
    if (!marco) return;

    // Webcam on top of Uncle Dags' monitor, looking back at his face.
    marco.head.getWorldPosition(this.head);
    const yaw = marco.group.rotation.y;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.camera.position.set(this.head.x + fx * 0.8, this.head.y + 0.05, this.head.z + fz * 0.8);
    this.camera.lookAt(this.head.x, this.head.y - 0.07, this.head.z);
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();

    const r = this.ctx.renderer;
    // The webcam picture is rendered into a small HDR target at ~15 fps (a typical call's frame rate),
    // then blitted into the panel every frame with one textured quad: cheap even on integrated GPUs.
    const w = Math.max(16, Math.round(rect.width));
    const h = Math.max(16, Math.round(rect.height));
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
      this.quadScene = new THREE.Scene();
      this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.rt.texture, depthTest: false, depthWrite: false }));
      this.quadScene.add(this.quad);
      this.lastShot = -1;
    } else if (this.rt.width !== w || this.rt.height !== h) {
      this.rt.setSize(w, h);
      this.lastShot = -1;
    }
    const now = performance.now() / 1000;
    if (this.lastShot < 0 || now - this.lastShot > 1 / 15) {
      this.lastShot = now;
      const prev = r.getRenderTarget();
      r.setRenderTarget(this.rt);
      r.render(this.ctx.scene, this.camera);
      r.setRenderTarget(prev);
    }
    r.getSize(this.size);
    const y = this.size.y - rect.bottom;
    r.setScissorTest(true);
    r.setScissor(rect.left, y, rect.width, rect.height);
    r.setViewport(rect.left, y, rect.width, rect.height);
    r.render(this.quadScene, this.quadCam);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.size.x, this.size.y);
  }
}
