// All sound is synthesized with WebAudio in code: no audio files, nothing to load.
// A soft thrust hum follows the engines, scanning sweeps upward, a discovery lands
// with a two-note chime, rocks thud low, and docking plays a short home jingle.
// Sound starts on the first user interaction, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let thrustGain = null;
  let thrustFilter = null;
  let scanOsc = null;
  let scanGain = null;
  let lastLowFuelBeep = 0;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    // Thrust: looped filtered noise plus a low hum, gain driven by the engines.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    thrustFilter = ctx.createBiquadFilter();
    thrustFilter.type = 'lowpass';
    thrustFilter.frequency.value = 320;
    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    noise.connect(thrustFilter).connect(thrustGain).connect(master);
    noise.start();

    // Scan sweep: a sine whose pitch climbs while a scan runs.
    scanOsc = ctx.createOscillator();
    scanOsc.type = 'sine';
    scanOsc.frequency.value = 420;
    scanGain = ctx.createGain();
    scanGain.gain.value = 0;
    scanOsc.connect(scanGain).connect(master);
    scanOsc.start();
    return true;
  }

  function tone(freq, startIn, duration, type, volume, slideTo) {
    if (!ctx) return;
    const t0 = ctx.currentTime + startIn;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  return {
    /** Call on the first click or key press so the browser allows sound. */
    unlock() {
      ensureContext();
    },

    /** Drive the thrust hum and scan sweep from the live game state. */
    update(thrusting, boosting, scanning, scanProgress, fuelLow, now) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const target = thrusting ? (boosting ? 0.16 : 0.09) : 0;
      thrustGain.gain.setTargetAtTime(target, t, 0.08);
      thrustFilter.frequency.setTargetAtTime(boosting ? 640 : 320, t, 0.1);
      if (scanning) {
        scanOsc.frequency.setTargetAtTime(420 + scanProgress * 520, t, 0.05);
        scanGain.gain.setTargetAtTime(0.05, t, 0.05);
      } else {
        scanGain.gain.setTargetAtTime(0, t, 0.06);
      }
      if (fuelLow && now - lastLowFuelBeep > 2.4) {
        lastLowFuelBeep = now;
        tone(880, 0, 0.12, 'square', 0.035);
        tone(880, 0.16, 0.12, 'square', 0.035);
      }
    },

    playDiscovery() {
      if (!ensureContext()) return;
      tone(659, 0, 0.28, 'sine', 0.14);
      tone(988, 0.11, 0.42, 'sine', 0.13);
      tone(1319, 0.22, 0.3, 'triangle', 0.06);
    },

    playCache() {
      if (!ensureContext()) return;
      tone(523, 0, 0.18, 'triangle', 0.12);
      tone(784, 0.09, 0.3, 'triangle', 0.11);
    },

    playHit() {
      if (!ensureContext()) return;
      tone(110, 0, 0.3, 'sine', 0.22, 55);
      tone(70, 0, 0.22, 'triangle', 0.12, 45);
    },

    playDock() {
      if (!ensureContext()) return;
      tone(523, 0, 0.3, 'sine', 0.12);
      tone(659, 0.13, 0.3, 'sine', 0.12);
      tone(784, 0.26, 0.55, 'sine', 0.13);
    },

    playFail() {
      if (!ensureContext()) return;
      tone(330, 0, 0.5, 'sine', 0.12, 196);
      tone(196, 0.35, 0.9, 'sine', 0.11, 98);
    },

    playClick() {
      if (!ensureContext()) return;
      tone(740, 0, 0.07, 'triangle', 0.07);
    },

    playCourse() {
      if (!ensureContext()) return;
      tone(587, 0, 0.12, 'sine', 0.08);
      tone(880, 0.07, 0.16, 'sine', 0.07);
    },
  };
}
