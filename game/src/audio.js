// audio.js — every sound is synthesised with WebAudio; no audio files.
// One clear job: kick thumps, the referee's whistle, crowd cheers, UI clicks.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdNodes = null;
  let enabled = true;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch { return false; }
    return true;
  }

  /** A short filtered-noise burst, the workhorse for kicks and whistles. */
  function noiseBurst({ duration, freq, q, gain, type = 'bandpass', when = 0 }) {
    if (!ensure() || !enabled) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + duration);
  }

  function tone({ freq, freqEnd, duration, type = 'sine', gain = 0.2, when = 0 }) {
    if (!ensure() || !enabled) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + duration + 0.05);
  }

  function startCrowdBed() {
    if (!ensure() || crowdNodes) return;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.4;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.0;
    src.connect(filter); filter.connect(crowdGain); crowdGain.connect(master);
    src.start();
    crowdNodes = { src };
  }

  return {
    /** Call from any user gesture so the browser unlocks audio. */
    unlock() { ensure(); startCrowdBed(); },
    setEnabled(v) { enabled = v; },
    isEnabled() { return enabled; },

    /** Ball struck: pitch follows how hard it was hit. */
    kick(power = 0.5) {
      noiseBurst({ duration: 0.09, freq: 300 + power * 500, q: 1.2, gain: 0.35 + power * 0.3 });
      tone({ freq: 140 + power * 60, freqEnd: 60, duration: 0.1, type: 'sine', gain: 0.3 });
    },
    /** Soft pass tick. */
    pass() {
      noiseBurst({ duration: 0.06, freq: 700, q: 1.5, gain: 0.22 });
    },
    /** Referee's whistle: one blast, or two short blasts for full time. */
    whistle(blasts = 1) {
      for (let i = 0; i < blasts; i++) {
        const when = i * 0.32;
        tone({ freq: 2350, duration: 0.26, type: 'square', gain: 0.055, when });
        tone({ freq: 2480, duration: 0.26, type: 'square', gain: 0.04, when });
      }
    },
    /** Goal: horn plus a crowd swell that fades over a few seconds. */
    goalCheer() {
      tone({ freq: 220, freqEnd: 440, duration: 0.7, type: 'sawtooth', gain: 0.12 });
      tone({ freq: 277, freqEnd: 554, duration: 0.7, type: 'sawtooth', gain: 0.08 });
      if (!ensure() || !enabled) return;
      startCrowdBed();
      const t0 = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t0);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t0);
      crowdGain.gain.linearRampToValueAtTime(0.5, t0 + 0.25);
      crowdGain.gain.linearRampToValueAtTime(0.06, t0 + 3.2);
      // Extra noise wash on top of the bed.
      noiseBurst({ duration: 1.6, freq: 1100, q: 0.5, gain: 0.22 });
    },
    /** A near miss or a save: a short crowd "oooh". */
    crowdOoh() {
      if (!ensure() || !enabled) return;
      startCrowdBed();
      const t0 = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t0);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t0);
      crowdGain.gain.linearRampToValueAtTime(0.22, t0 + 0.15);
      crowdGain.gain.linearRampToValueAtTime(0.04, t0 + 1.1);
    },
    /** UI click. */
    click() { tone({ freq: 880, duration: 0.06, type: 'sine', gain: 0.15 }); },
  };
}
