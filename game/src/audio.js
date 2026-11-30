// Tideforge's sounds, synthesized with WebAudio: a chip of stone, a block set down, a splash,
// the sunstone chime, a hurt buzz and the beacon's winning chord, plus a low sea ambience that
// breathes with the tide. No audio files, only oscillators and filtered noise.
export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let ambient = null;
  let seaGain = null;

  function makeNoise() {
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) channel[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function ensure() {
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      noiseBuffer = makeNoise();
      startSea();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function startSea() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    seaGain = ctx.createGain();
    seaGain.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain);
    lfoGain.connect(seaGain.gain);
    lfo.start();
    source.connect(filter);
    filter.connect(seaGain);
    seaGain.connect(master);
    source.start();
    ambient = { source, filter };
  }

  function envelope(gainNode, peaks, duration) {
    const now = ctx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(peaks, now + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  }

  function tone(freq, duration, type, volume, slideTo = null, delay = 0) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + duration);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  function noiseBurst(duration, frequency, volume, type = 'lowpass', delay = 0) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    const at = ctx.currentTime + delay;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.start(at);
    source.stop(at + duration + 0.05);
  }

  return {
    resume: ensure,
    /** A mining swing on one block kind: stone rings, wood knocks, sand thuds. */
    mine(id) {
      if (!ctx) return;
      const pitch = [920, 780, 640, 520, 700, 840, 1100, 1250, 400, 980][id] || 700;
      noiseBurst(0.11, pitch, 0.32, 'bandpass');
      tone(120 + id * 8, 0.09, 'sine', 0.16, 70);
    },
    place() {
      if (!ctx) return;
      tone(190, 0.1, 'sine', 0.22, 95);
      noiseBurst(0.06, 700, 0.14);
    },
    /** Loose sand dropping out of the air and settling with a soft thud. */
    sand() {
      if (!ctx) return;
      noiseBurst(0.12, 420, 0.16, 'lowpass');
      tone(95, 0.1, 'sine', 0.1, 55);
    },
    erode() {
      if (!ctx) return;
      noiseBurst(0.22, 320, 0.1, 'lowpass');
    },
    /** A shore losing its footing: a low grind under a scatter of falling grit. */
    crumble() {
      if (!ctx) return;
      noiseBurst(0.48, 190, 0.17, 'lowpass');
      noiseBurst(0.32, 900, 0.06, 'bandpass', 0.05);
      tone(88, 0.36, 'sine', 0.13, 48);
    },
    splash() {
      if (!ctx) return;
      noiseBurst(0.45, 900, 0.3, 'lowpass');
      tone(520, 0.16, 'sine', 0.1, 240);
    },
    /** A swimmer's stroke: a small, wet push of water, quieter than a full splash. */
    swim() {
      if (!ctx) return;
      noiseBurst(0.2, 1150, 0.09, 'bandpass');
      tone(360, 0.1, 'sine', 0.035, 210);
    },
    gem() {
      if (!ctx) return;
      tone(660, 0.16, 'triangle', 0.2, null, 0);
      tone(880, 0.18, 'triangle', 0.18, null, 0.09);
      tone(1320, 0.28, 'triangle', 0.14, null, 0.18);
    },
    hurt() {
      if (!ctx) return;
      tone(140, 0.22, 'sawtooth', 0.16, 70);
    },
    /** Thunder over the channel: a low boom and a scatter of high crackle. */
    thunder() {
      if (!ctx) return;
      noiseBurst(0.9, 120, 0.28, 'lowpass');
      noiseBurst(0.35, 1800, 0.12, 'bandpass', 0.05);
      tone(52, 0.7, 'sine', 0.16, 34);
      tone(104, 0.5, 'triangle', 0.08, null, 0.12);
    },
    win() {
      if (!ctx) return;
      [392, 494, 587, 784, 988].forEach((f, i) => tone(f, 0.7, 'triangle', 0.16, null, i * 0.12));
      noiseBurst(0.9, 2200, 0.06, 'highpass', 0.1);
    },
    lose() {
      if (!ctx) return;
      [330, 262, 196, 147].forEach((f, i) => tone(f, 0.5, 'sine', 0.16, null, i * 0.16));
    },
    /** Let the sea ambience swell with the water level. */
    setTide(level, low, high) {
      if (!seaGain || !ctx) return;
      const t = Math.max(0, Math.min(1, (level - low) / (high - low)));
      seaGain.gain.setTargetAtTime(0.028 + t * 0.05, ctx.currentTime, 0.6);
    },
  };
}
