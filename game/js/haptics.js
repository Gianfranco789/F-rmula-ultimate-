// FORMULA ULTIMATE — Sistema centralizado de retroalimentación háptica y sensación de conducción.
// Traduce eventos físicos reales del monoplaza en:
//  1) Vibración real de mandos (Gamepad API dual-rumble, con separación de motor grave/agudo y control anti-fatiga).
//  2) Retroalimentación física de cámara (inercia longitudinal, balanceo lateral, golpes de piano, frenada, cambio).
//  3) Arquitectura extensible de Force Feedback (FFB) lista para volantes compatibles (WebHID / proveedores externos).
// Cero asignaciones por fotograma en el bucle caliente.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class DrivingFeedback {
  constructor() {
    this.enabled = true;
    this.intensity = 1.0;

    // Canales sensoriales normalizados (0..1 salvo signos direccionales)
    this.channels = {
      rpmLoad: 0,
      gearShift: 0,
      shiftDir: 0,
      curbL: 0,
      curbR: 0,
      curb: 0,
      surface: 0,
      gripLoss: 0,
      drift: 0,
      heavyBrake: 0,
      collision: 0,
      collisionSide: 0
    };

    // Estado de pulsos transitorios
    this._shiftPulse = 0;
    this._shiftDir = 0;
    this._colPulse = 0;
    this._colSide = 0;
    this._phase = 0;

    // Salida de cámara física amortiguada (dispositivos sin vibración + refuerzo general)
    this.cam = {
      surgeZ: 0,
      latLag: 0,
      fovKick: 0,
      rollKick: 0,
      pitchKick: 0,
      shakeX: 0,
      shakeY: 0,
      shakeZ: 0
    };

    // Salida actual enviada al mando (útil para telemetría y verificación)
    this.gamepad = {
      connected: false,
      hasActuator: false,
      strong: 0,
      weak: 0,
      lastSend: 0
    };

    // Canal de Force Feedback (FFB) preparado para volantes con retorno de fuerza real
    this.ffb = {
      torqueNm: 0,
      normalized: 0,
      spring: 0,
      damper: 0,
      curbKick: 0,
      scrubFreqHz: 0
    };
    this._ffbProviders = new Set();
  }

  registerFFBProvider(provider) {
    if (provider && typeof provider.applyTorque === 'function') this._ffbProviders.add(provider);
  }

  unregisterFFBProvider(provider) {
    this._ffbProviders.delete(provider);
  }

  // Eventos discretos originados por la física
  onGearShift(up) {
    this._shiftPulse = up ? 0.82 : 0.65;
    this._shiftDir = up ? 1 : -1;
  }

  onCollision(strength = 0, side = 0, isWall = true) {
    const k = clamp((strength || 0) / (isWall ? 18 : 14), 0.12, 1);
    if (k >= this._colPulse) {
      this._colPulse = k;
      this._colSide = clamp(side || 0, -1, 1);
    }
  }

  reset() {
    this._shiftPulse = 0;
    this._shiftDir = 0;
    this._colPulse = 0;
    this._colSide = 0;
    const ch = this.channels;
    for (const k in ch) ch[k] = 0;
    const cm = this.cam;
    for (const k in cm) cm[k] = 0;
    this.ffb.torqueNm = 0;
    this.ffb.normalized = 0;
    this.ffb.spring = 0;
    this.ffb.damper = 0;
    this.ffb.curbKick = 0;
    this.ffb.scrubFreqHz = 0;
    this.silence();
  }

  update(phys, dt, active = true) {
    const ch = this.channels;
    const cm = this.cam;
    if (!active || !phys || !this.enabled) {
      this._decayToZero(dt);
      this.silence();
      return this;
    }

    const stepDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
    const speed = Math.abs(phys.v || 0);
    const speedN = clamp(speed / 90, 0, 1);
    this._phase += stepDt * (18 + speed * 1.45);

    // 1) Motor: RPM y carga (sutil, nunca constante ni molesto en ralentí)
    const rpmN = clamp(((phys.rpm || 4000) - 5500) / 7000, 0, 1);
    const load = clamp(phys.throttle || 0, 0, 1);
    ch.rpmLoad = clamp((rpmN * 0.65 + load * 0.35) * (0.25 + speedN * 0.75) * (speed > 2 ? 1 : 0.15), 0, 1);

    // 2) Cambio de marcha (pulso seco de ~85 ms)
    this._shiftPulse = Math.max(0, this._shiftPulse - stepDt * 11.5);
    ch.gearShift = this._shiftPulse;
    ch.shiftDir = this._shiftDir;

    // 3) Pianos por lado (a partir de ruedas reales FL/RL vs FR/RR si existen)
    let kerbL = 0, kerbR = 0, surf = 0;
    if (phys.wheels && phys.wheels.length === 4) {
      // Orden car.js: 0 = FL (+X), 1 = FR (-X), 2 = RL (+X), 3 = RR (-X)
      const wFL = phys.wheels[0], wFR = phys.wheels[1], wRL = phys.wheels[2], wRR = phys.wheels[3];
      kerbL = ((wFL.onKerb ? 0.6 : 0) + (wRL.onKerb ? 0.4 : 0)) * clamp(speed / 22, 0, 1);
      kerbR = ((wFR.onKerb ? 0.6 : 0) + (wRR.onKerb ? 0.4 : 0)) * clamp(speed / 22, 0, 1);
      let roughSum = 0;
      for (let i = 0; i < 4; i++) {
        const sf = phys.wheels[i].surface;
        if (sf === 'grava') roughSum += 1.0;
        else if (sf === 'hierba') roughSum += 0.72;
        else if (sf === 'acera' || sf === 'escapatoria') roughSum += 0.25;
      }
      surf = (roughSum / 4) * clamp(speed / 16, 0, 1);
    } else {
      const k = phys.onKerb ? clamp(speed / 22, 0, 1) : 0;
      kerbL = (phys.lat || 0) < 0 ? k : 0;
      kerbR = (phys.lat || 0) >= 0 ? k : 0;
      if (phys.surface === 'grava') surf = clamp(speed / 16, 0, 1);
      else if (phys.surface === 'hierba') surf = 0.7 * clamp(speed / 16, 0, 1);
    }
    // Micro-irregularidad de asfalto a alta velocidad (muy leve, da sensación de conexión física)
    const roadMicro = clamp((speed - 38) / 60, 0, 1) * 0.14;
    ch.curbL = kerbL;
    ch.curbR = kerbR;
    ch.curb = Math.max(kerbL, kerbR);
    ch.surface = clamp(Math.max(surf, roadMicro), 0, 1);

    // 4) Pérdida de agarre y derrape controlado
    const slip = clamp(phys.slip || 0, 0, 1);
    const frontSlip = clamp(phys.frontSlip || 0, 0, 2);
    const rearSlip = clamp(phys.rearSlip || 0, 0, 2);
    const understeerEdge = clamp((frontSlip - 0.72) / 0.75, 0, 1);
    const oversteerEdge = clamp((rearSlip - 0.75) / 0.85, 0, 1);
    ch.gripLoss = clamp(Math.max(understeerEdge * 0.85, oversteerEdge, slip * 0.9) * (speed > 8 ? 1 : 0), 0, 1);
    const driftAngle = Math.abs(phys.slipAngle || 0);
    ch.drift = clamp((driftAngle - 0.065) / 0.22, 0, 1) * clamp(speed / 18, 0, 1);

    // 5) Frenada fuerte / ABS / bloqueo
    const decelG = clamp(-(phys.axF || 0) / 9.81, 0, 5.5);
    const brakePress = clamp(phys.brake || 0, 0, 1);
    const lockBoost = (phys.lockF || phys.lockR) ? 0.55 : phys.absActive ? 0.28 : 0;
    ch.heavyBrake = brakePress > 0.25 && speed > 10
      ? clamp((decelG - 1.2) / 3.2 + lockBoost, 0, 1) * brakePress
      : 0;

    // 6) Colisiones (decaimiento exponencial suave)
    this._colPulse = Math.max(0, this._colPulse - stepDt * 3.6);
    ch.collision = this._colPulse;
    ch.collisionSide = this._colSide;

    // ---------- Retroalimentación física de cámara (sutil, informativa, nunca molesta) ----------
    const kSmooth = 1 - Math.exp(-stepDt * 9);
    const kFast = 1 - Math.exp(-stepDt * 16);
    const axG = clamp((phys.axF || 0) / 9.81, -4.8, 2.2);
    const ayG = clamp((phys.ayF || 0) / 9.81, -4.2, 4.2);

    // Inercia longitudinal: al acelerar la cámara se retrasa levemente; al frenar se adelanta
    const targetSurge = clamp(axG * 0.065 - ch.gearShift * ch.shiftDir * 0.032, -0.22, 0.14);
    cm.surgeZ += (targetSurge - cm.surgeZ) * kSmooth;

    // Retardo lateral en curva + derrape: permite "sentir" el apoyo y la trasera
    const targetLatLag = clamp(ayG * 0.048 + (phys.slipAngle || 0) * 0.55, -0.26, 0.26);
    cm.latLag += (targetLatLag - cm.latLag) * kSmooth;

    // Pulso de FOV ligado a aceleración real, frenada fuerte y cambio
    const targetFovKick = clamp(axG * 1.15 - ch.heavyBrake * 2.1 + ch.gearShift * ch.shiftDir * 0.45, -3.2, 2.6);
    cm.fovKick += (targetFovKick - cm.fovKick) * kSmooth;

    // Inclinación y cabeceo sutil de cámara sincronizado con suspensión y carga
    const targetRollKick = clamp(-ayG * 0.0055 + (ch.curbR - ch.curbL) * 0.007 + ch.collision * ch.collisionSide * 0.018, -0.04, 0.04);
    const targetPitchKick = clamp(axG * 0.0045 - ch.gearShift * ch.shiftDir * 0.0035, -0.022, 0.018);
    cm.rollKick += (targetRollKick - cm.rollKick) * kFast;
    cm.pitchKick += (targetPitchKick - cm.pitchKick) * kFast;

    // Vibración coherente multifrecuencia (piano, superficie, frenada límite, impacto)
    const ph = this._phase;
    const kerbWave = Math.sin(ph * 1.85) * ch.curb;
    const surfWave = (Math.sin(ph * 1.1) * 0.6 + Math.sin(ph * 2.7 + 1.1) * 0.4) * ch.surface;
    const brakeShudder = Math.sin(ph * 3.4) * ch.heavyBrake * (phys.absActive ? 0.65 : (phys.lockF || phys.lockR ? 1.0 : 0.25));
    const impactWave = Math.sin(ph * 4.2) * ch.collision;

    const inten = this.intensity;
    const shX = (impactWave * 0.095 + kerbWave * 0.014 * (ch.curbR - ch.curbL) + surfWave * 0.016) * inten;
    const shY = (impactWave * 0.075 + kerbWave * 0.024 + surfWave * 0.022 + brakeShudder * 0.009 + ch.gearShift * 0.006) * inten;
    const shZ = (impactWave * 0.055 + brakeShudder * 0.01 + ch.gearShift * 0.01) * inten;
    cm.shakeX += (shX - cm.shakeX) * kFast;
    cm.shakeY += (shY - cm.shakeY) * kFast;
    cm.shakeZ += (shZ - cm.shakeZ) * kFast;

    // ---------- Canal FFB para volantes (par de alineación + piano + impacto + amortiguación) ----------
    const satNm = typeof phys.steeringTorque === 'number' ? phys.steeringTorque : -(phys.ayF || 0) * 0.22;
    const curbKickNm = (kerbR - kerbL) * 2.4 * Math.sin(ph * 1.85);
    const colKickNm = ch.collision * ch.collisionSide * 6.5;
    this.ffb.torqueNm = clamp(satNm + curbKickNm + colKickNm, -18, 18);
    this.ffb.normalized = clamp(this.ffb.torqueNm / 15, -1, 1);
    this.ffb.spring = clamp(0.15 + speedN * 0.45, 0, 1);
    this.ffb.damper = clamp(0.12 + speedN * 0.35 + ch.drift * 0.25, 0, 1);
    this.ffb.curbKick = curbKickNm;
    this.ffb.scrubFreqHz = ch.gripLoss > 0.05 ? 28 + ch.gripLoss * 36 : 0;

    if (this._ffbProviders.size > 0) {
      for (const prov of this._ffbProviders) {
        try { prov.applyTorque({ ...this.ffb, dt: stepDt }); } catch { }
      }
    }

    // ---------- Vibración real de mandos (Gamepad API dual-rumble) ----------
    this._updateGamepad(ch, inten);
    return this;
  }

  _decayToZero(dt) {
    const k = 1 - Math.exp(-Math.min(dt || 0.016, 0.05) * 10);
    for (const key in this.channels) this.channels[key] *= (1 - k);
    for (const key in this.cam) this.cam[key] *= (1 - k);
    this._shiftPulse = 0;
    this._colPulse = 0;
  }

  _updateGamepad(ch, inten) {
    // Motor grave (strong): golpes, pianos, cambios de marcha, frenada fuerte, derrape
    const strongRaw =
      ch.collision * 0.95 +
      ch.curb * 0.44 +
      ch.gearShift * 0.26 +
      ch.heavyBrake * 0.32 +
      ch.drift * 0.24 +
      ch.surface * 0.22;

    // Motor agudo (weak): pérdida de agarre, grava/asfalto, sutil carga de motor a altas RPM
    const weakRaw =
      ch.gripLoss * 0.46 +
      ch.curb * 0.36 +
      ch.surface * 0.32 +
      ch.heavyBrake * 0.22 +
      ch.rpmLoad * 0.09 +
      ch.collision * 0.5;

    // Zona muerta anti-fatiga: evitar zumbido molesto en conducción tranquila
    const strong = strongRaw < 0.05 ? 0 : clamp(strongRaw * inten, 0, 1);
    const weak = weakRaw < 0.05 ? 0 : clamp(weakRaw * inten, 0, 0.85);

    this.gamepad.strong = strong;
    this.gamepad.weak = weak;

    const now = performance.now();
    if (now - this.gamepad.lastSend < 32) return; // ~30 Hz max para no saturar IPC del controlador
    this.gamepad.lastSend = now;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let found = false, hasAct = false;
    for (const p of pads) {
      if (!p) continue;
      found = true;
      const act = p.vibrationActuator;
      if (act && typeof act.playEffect === 'function') {
        hasAct = true;
        if (strong > 0 || weak > 0) {
          try {
            const res = act.playEffect('dual-rumble', {
              startDelay: 0,
              duration: 75,
              strongMagnitude: strong,
              weakMagnitude: weak
            });
            if (res && typeof res.catch === 'function') res.catch(() => { });
          } catch { }
        } else if (typeof act.reset === 'function') {
          try { const res = act.reset(); if (res && typeof res.catch === 'function') res.catch(() => { }); } catch { }
        }
      } else if (p.hapticActuators && p.hapticActuators.length && typeof p.hapticActuators[0].pulse === 'function') {
        hasAct = true;
        const mag = Math.max(strong, weak * 0.7);
        if (mag > 0) {
          try { const res = p.hapticActuators[0].pulse(mag, 70); if (res && typeof res.catch === 'function') res.catch(() => { }); } catch { }
        }
      }
      break;
    }
    this.gamepad.connected = found;
    this.gamepad.hasActuator = hasAct;
  }

  silence() {
    this.gamepad.strong = 0;
    this.gamepad.weak = 0;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const act = p.vibrationActuator;
      if (act && typeof act.reset === 'function') {
        try { const r = act.reset(); if (r && typeof r.catch === 'function') r.catch(() => { }); } catch { }
      }
      break;
    }
    if (this._ffbProviders.size > 0) {
      for (const prov of this._ffbProviders) {
        try { prov.applyTorque({ torqueNm: 0, normalized: 0, spring: 0, damper: 0, curbKick: 0, scrubFreqHz: 0, dt: 0 }); } catch { }
      }
    }
  }

  getSnapshot() {
    return {
      channels: { ...this.channels },
      cam: { ...this.cam },
      gamepad: { ...this.gamepad },
      ffb: { ...this.ffb }
    };
  }
}
