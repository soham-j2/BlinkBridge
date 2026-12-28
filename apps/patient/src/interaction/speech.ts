/**
 * Web Speech API wrapper with a gentle Web Audio tone fallback
 * when SpeechSynthesis is unavailable or muted.
 *
 * Uses a short delay after speechSynthesis.cancel() to avoid the Chromium/Windows
 * race where an immediate speak() is dropped or plays out of order.
 */
let pendingSpeakTimer: number | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;

export function speakText(text: string, options?: { muted?: boolean; rate?: number }): void {
  if (options?.muted || typeof window === 'undefined') return;

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      window.speechSynthesis.cancel();
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        try {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'en-US';
          utterance.rate = options?.rate ?? 0.98;
          utterance.pitch = 1.0;
          activeUtterance = utterance;
          utterance.onend = () => {
            if (activeUtterance === utterance) activeUtterance = null;
          };
          utterance.onerror = () => {
            if (activeUtterance === utterance) activeUtterance = null;
          };
          window.speechSynthesis.speak(utterance);
        } catch {
          playFallbackCue();
        }
      }, 35);
      return;
    } catch {
      // Fall through to audio cue
    }
  }

  playFallbackCue();
}

export function stopSpeech(): void {
  if (pendingSpeakTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  activeUtterance = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function playFallbackCue(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch {
    // ignore
  }
}
