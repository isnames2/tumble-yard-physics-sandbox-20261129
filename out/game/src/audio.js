// Tiny synthesized sounds: no audio files, just WebAudio oscillators and noise.
// Every call is throttled by the caller, and everything is silent until the player
// first interacts (browsers block audio before a gesture).
export function createAudio() {
  let context = null;
  let master = null;
  let lastThud = 0;
  let lastPop = 0;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    if (!ensure() || !context) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noise(dur, gainValue, lowpass) {
    if (!ensure() || !context) return;
    const now = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * dur));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = context.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
  }

  /** A soft thud when something lands hard; strength 0..1. */
  function thud(strength) {
    const now = performance.now();
    if (now - lastThud < 70) return;
    lastThud = now;
    tone(90 + strength * 60, 0.09, 'sine', 0.25 + strength * 0.5, 50);
  }

  /** A pop when a body is spawned. */
  function pop() {
    const now = performance.now();
    if (now - lastPop < 90) return;
    lastPop = now;
    tone(520, 0.07, 'triangle', 0.25, 880);
  }

  /** The bomb: a low boom plus noise. */
  function boom() {
    tone(70, 0.5, 'sine', 0.9, 30);
    noise(0.45, 0.7, 900);
  }

  /** A bright chime when a preset is built. */
  function chime() {
    tone(660, 0.12, 'triangle', 0.3);
    setTimeout(() => tone(880, 0.16, 'triangle', 0.3), 90);
  }

  return { unlock, thud, pop, boom, chime };
}
