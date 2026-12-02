// Synthesised sound for REDLINE RIDGE. No audio files: every sound is a
// WebAudio oscillator or filtered noise, built at run time. The engine hums
// with speed, tyres squeal in a drift, the countdown beeps, the win plays a
// little fanfare. Nothing starts until the player presses a key.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc1 = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let started = false;
  let unlocked = false;

  function ensure() {
    if (!unlocked) return false;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      engineOsc1 = ctx.createOscillator();
      engineOsc1.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineOsc1.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc1.start();
      engineOsc2.start();
      // Skid: looped noise through a band-pass.
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 1.2;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur = 0.12, type = 'sine', vol = 0.5) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    get muted() {
      return muted;
    },
    unlock() {
      unlocked = true;
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    toggleMute() {
      this.setMuted(!muted);
      return muted;
    },
    /** Engine note follows speed; call every frame while racing. */
    engine(speedFraction, throttle, drifting) {
      if (!ensure() || muted) return;
      const rpm = 50 + speedFraction * 160;
      engineOsc1.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.06);
      engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, ctx.currentTime, 0.06);
      engineGain.gain.setTargetAtTime(throttle ? 0.05 + speedFraction * 0.06 : 0.02, ctx.currentTime, 0.1);
      skidGain.gain.setTargetAtTime(drifting ? 0.12 : 0, ctx.currentTime, 0.05);
    },
    idle() {
      if (!ctx) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    countdown(final) {
      beep(final ? 880 : 440, final ? 0.35 : 0.15, 'square', 0.4);
    },
    click() {
      beep(660, 0.06, 'sine', 0.3);
    },
    scrape() {
      if (!ensure() || muted) return;
      const t = ctx.currentTime;
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2000;
      const gain = ctx.createGain();
      gain.gain.value = 0.4;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t);
    },
    fanfare() {
      if (!ensure() || muted) return;
      [523, 659, 784, 1047].forEach((freq, i) => {
        setTimeout(() => beep(freq, 0.25, 'triangle', 0.45), i * 130);
      });
    },
    get ready() {
      return started;
    },
  };
}
