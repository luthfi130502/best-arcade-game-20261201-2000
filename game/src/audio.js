// Synthesised sound effects (WebAudio, no audio files): the keeper's shots are
// short square blips, kills a filtered noise burst, embers a rising sine ping,
// a hit a low sawtooth thud, a cleared wave a tiny arpeggio. The context is
// created lazily on the first user gesture, so a page that never gets input
// stays silent; every call is guarded, so headless runs and muted browsers
// simply play nothing instead of throwing.
export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context !== null) return context !== null && context.state === 'running';
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
    } catch {
      context = null;
      return false;
    }
    return context.state === 'running';
  }

  /** Call from a user gesture (start, first shot) to unlock sound. */
  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') {
      context.resume().catch(() => {});
    }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || muted) return;
    try {
      const now = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  function noise(dur, vol, cutoff) {
    if (!ensure() || muted) return;
    try {
      const now = context.currentTime;
      const length = Math.max(1, Math.floor(context.sampleRate * dur));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = context.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(now);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    shoot() { tone(880, 0.07, 'square', 0.25, 440); },
    kill(lit) { noise(0.18, 0.5, lit ? 3200 : 1800); tone(lit ? 660 : 330, 0.12, 'triangle', 0.3, 110); },
    ember(combo) { tone(520 + Math.min(combo, 8) * 60, 0.09, 'sine', 0.35, 1040 + Math.min(combo, 8) * 60); },
    hit() { tone(140, 0.3, 'sawtooth', 0.5, 55); noise(0.25, 0.4, 700); },
    wave() { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'sine', 0.3), i * 90)); },
    over() { [392, 311, 233].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.35), i * 160)); },
  };
}
