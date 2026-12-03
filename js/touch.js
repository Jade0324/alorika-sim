/**
 * touch.js
 * Mobile/tablet virtual thumbstick, Gamepad API support, gentle Vibration API
 * haptics on ticket resolution, and Screen Wake Lock for uninterrupted demos.
 * Zero UI footprint on desktop mouse/keyboard unless a touch pointer is detected.
 */

const DEADZONE = 0.16;

export class InputExtras {
  constructor(ctx) {
    this.ctx = ctx;
    this.isTouch = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
    this.stick = null;
    this.knob = null;
    this.stickId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.touchAxis = { x: 0, z: 0, sprint: false };
    this.padPrev = [];
    this.padActive = false;
    this.wakeLock = null;

    if (this.isTouch) this.buildTouchUi();
    this.bindGamepad();
    this.bindWakeLock();
    this.bindHaptics();
  }

  /* ---------------- Mobile / Tablet Virtual Joystick ---------------- */

  buildTouchUi() {
    const wrap = document.createElement('div');
    wrap.id = 'touch-stick';
    wrap.className = 'touch-stick hidden';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = '<div class="ts-ring"><div class="ts-knob"></div></div>';
    document.body.appendChild(wrap);
    this.stick = wrap;
    this.knob = wrap.querySelector('.ts-knob');

    const MAX_R = 42;
    const setVec = (dx, dy) => {
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(MAX_R, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      this.knob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
      const norm = clamped / MAX_R;
      if (norm < 0.12) {
        this.touchAxis.x = 0;
        this.touchAxis.z = 0;
        this.touchAxis.sprint = false;
      } else {
        this.touchAxis.x = kx / MAX_R;
        this.touchAxis.z = ky / MAX_R;
        this.touchAxis.sprint = norm > 0.84;
      }
    };

    const reset = () => {
      this.stickId = null;
      this.knob.style.transform = 'translate(0px, 0px)';
      this.touchAxis.x = 0;
      this.touchAxis.z = 0;
      this.touchAxis.sprint = false;
    };

    wrap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (this.stickId !== null) return;
      this.stickId = e.pointerId;
      wrap.setPointerCapture(e.pointerId);
      const rect = wrap.getBoundingClientRect();
      this.stickOrigin.x = rect.left + rect.width / 2;
      this.stickOrigin.y = rect.top + rect.height / 2;
      setVec(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      e.stopPropagation();
      setVec(e.clientX - this.stickOrigin.x, e.clientY - this.stickOrigin.y);
    });
    wrap.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.stickId) return;
      e.stopPropagation();
      reset();
    });
    wrap.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.stickId) reset();
    });
  }

  /* ---------------- Gamepad API ---------------- */

  bindGamepad() {
    window.addEventListener('gamepadconnected', (e) => {
      this.padActive = true;
      if (this.ctx.state.started) {
        this.ctx.hud.toast(`🎮 Controller connected (${e.gamepad.id.slice(0, 28)})`, 'info', 2600);
      }
    });
    window.addEventListener('gamepaddisconnected', () => {
      const any = (navigator.getGamepads?.() || []).some(Boolean);
      this.padActive = any;
    });
  }

  pollGamepad(dt) {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    let gp = null;
    for (const p of pads) {
      if (p && p.connected) {
        gp = p;
        break;
      }
    }
    if (!gp) return null;
    this.padActive = true;

    const dz = (v) => (Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE));
    const lx = dz(gp.axes[0] || 0);
    const ly = dz(gp.axes[1] || 0);
    const rx = dz(gp.axes[2] || 0);
    const ry = dz(gp.axes[3] || 0);

    const { ctx } = this;
    if (ctx.state.started && !ctx.state.modalOpen && !ctx.workbench.controllingCamera && (rx !== 0 || ry !== 0)) {
      ctx.player.look(rx * dt * 440, ry * dt * 330);
      ctx.interactions.setPointer(window.innerWidth / 2, window.innerHeight / 2);
      ctx.interactions.dirty = true;
    }

    const pressed = (idx) => {
      const now = !!gp.buttons[idx]?.pressed;
      const was = !!this.padPrev[idx];
      return now && !was;
    };

    if (ctx.state.started) {
      if (pressed(0) && !ctx.state.modalOpen) {
        // A / Cross: interact with centered target
        ctx.interactions.setPointer(window.innerWidth / 2, window.innerHeight / 2);
        ctx.interactions.click();
      }
      if (pressed(1)) {
        // B / Circle: close phone or exit workbench
        if (ctx.phone.isOpen) ctx.phone.toggle(false);
        else if (ctx.workbench.active) ctx.workbench.exit();
      }
      if (pressed(2) && ctx.workbench.active) {
        // X / Square: cycle workbench view
        ctx.workbench.cycleView();
      }
      if (pressed(3) && !ctx.state.modalOpen) {
        // Y / Triangle: toggle smartphone
        ctx.phone.toggle();
      }
    }
    this.padPrev = gp.buttons.map((b) => !!b?.pressed);

    const sprint = !!gp.buttons[4]?.pressed || !!gp.buttons[10]?.pressed; // LB or L3
    return { x: lx, z: ly, sprint };
  }

  /* ---------------- Haptics & Wake Lock ---------------- */

  bindHaptics() {
    if (!navigator.vibrate) return;
    this.ctx.bus.on('ticket:resolved', () => navigator.vibrate([25, 40, 35]));
  }

  bindWakeLock() {
    if (!navigator.wakeLock) return;
    const acquire = async () => {
      if (document.hidden || !this.ctx.state.started || this.wakeLock) return;
      try {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      } catch {
        // ignore if unsupported or blocked by battery saver
      }
    };
    window.addEventListener('pointerdown', acquire, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) acquire();
    });
  }

  /* ---------------- per-frame update ---------------- */

  update(dt) {
    const { ctx } = this;
    if (this.stick) {
      const showStick = ctx.state.started && !ctx.state.modalOpen && !ctx.workbench.active && !ctx.phone.isOpen;
      this.stick.classList.toggle('hidden', !showStick);
      if (!showStick && this.stickId !== null) {
        this.stickId = null;
        this.touchAxis.x = 0;
        this.touchAxis.z = 0;
        this.touchAxis.sprint = false;
      }
    }

    const pad = this.pollGamepad(dt);
    const axis = ctx.player.moveAxis;
    if (axis) {
      if (pad && (pad.x !== 0 || pad.z !== 0)) {
        axis.x = pad.x;
        axis.z = pad.z;
        axis.sprint = pad.sprint;
      } else {
        axis.x = this.touchAxis.x;
        axis.z = this.touchAxis.z;
        axis.sprint = this.touchAxis.sprint;
      }
    }
  }
}
