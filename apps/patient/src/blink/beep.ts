/**
 * Plays a gentle soft tone via Web Audio API when a closure reaches 700 ms,
 * signalling the patient that they can open their eyes.
 */
let audioCtx: AudioContext | null = null;

export function playSoftBeep(frequencyHz = 520, durationMs = 120): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequencyHz, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.02);
  } catch {
    // Audio playback is best-effort if blocked by autoplay policy
  }
}

export function playDoubleBeep(): void {
  playSoftBeep(620, 100);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => playSoftBeep(620, 100), 160);
  }
}

