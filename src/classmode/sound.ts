// Small sounds made in the browser (Web Audio), so no sound files are downloaded.
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, length: number, volume = 0.15, type: OscillatorType = 'sine') {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.05);
}

export const sounds = {
  /** Short click while names shuffle. */
  tick: () => tone(880, 0, 0.04, 0.05, 'triangle'),
  /** Happy two-note chime when a name lands. */
  chime: () => { tone(660, 0, 0.18); tone(990, 0.12, 0.3); },
  /** Timer finished: three clear beeps. */
  alarm: () => { [0, 0.35, 0.7].forEach((s) => tone(1046, s, 0.25, 0.25, 'square')); },
  /** Soft "point added". */
  plus: () => tone(784, 0, 0.12, 0.1),
};
