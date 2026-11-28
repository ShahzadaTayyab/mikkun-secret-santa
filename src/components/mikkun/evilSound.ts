// Bass drop + cackle, synthesized with Web Audio so there are no sound files to load.
// Swap for real audio files later if you like; keep it under ~2.5 s.

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a tap handler once, so iOS allows sound later in the same visit. */
export function unlockAudio() {
  audio();
}

export function playEvilSound() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const out = ac.createGain();
  out.gain.value = 0.55;
  out.connect(ac.destination);

  // Bass drop: a sine sweeping 150 Hz -> 38 Hz with a punchy envelope.
  const bass = ac.createOscillator();
  const bg = ac.createGain();
  bass.type = "sine";
  bass.frequency.setValueAtTime(150, t);
  bass.frequency.exponentialRampToValueAtTime(38, t + 1.1);
  bg.gain.setValueAtTime(0.0001, t);
  bg.gain.exponentialRampToValueAtTime(1, t + 0.02);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  bass.connect(bg).connect(out);
  bass.start(t);
  bass.stop(t + 1.5);

  // Cackle: "HA-HA-HA-HA", falling in pitch, through a growly filter.
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 900;
  filter.Q.value = 1.2;
  filter.connect(out);
  for (let i = 0; i < 5; i++) {
    const s = t + 0.35 + i * 0.17;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(240 - i * 18, s);
    o.frequency.exponentialRampToValueAtTime(150 - i * 12, s + 0.13);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(0.7, s + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.14);
    o.connect(g).connect(filter);
    o.start(s);
    o.stop(s + 0.16);
  }
}

/** Android buzz. iOS Safari has no vibration API, so this quietly does nothing there. */
export function vibrate(pattern: number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}
