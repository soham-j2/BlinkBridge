import type { AppLang } from './i18n';

/**
 * Natural AI & Neural Speech wrapper:
 * 1. Checks /api/demo-config once in the background; only uses /api/tts if ELEVENLABS_API_KEY
 *    is configured on the server (so normal browser speech is never delayed by an async fetch).
 * 2. Selects the best Neural / Natural / Online voice in SpeechSynthesis for English, Hindi, or
 *    Marathi, resumes any stuck Chromium speechSynthesis pause state, and falls back to the
 *    default OS voice if a cloud voice errors.
 */
let pendingSpeakTimer: number | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudio: HTMLAudioElement | null = null;
let elevenLabsAvailable = false;
let configChecked = false;
const ttsCache = new Map<string, string>();
let speakSeq = 0;

const VOLUME_STORAGE_KEY = 'blinkbridge.volume';
const DEFAULT_VOLUME = 0.05;

export function getSavedVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_VOLUME;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isNaN(parsed)) return Math.min(1, Math.max(0, parsed));
  } catch {
    // ignore
  }
  return DEFAULT_VOLUME;
}

export function saveVolume(volume: number): number {
  const clamped = Math.min(1, Math.max(0, volume));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
  }
  if (activeAudio) {
    activeAudio.volume = clamped;
  }
  return clamped;
}

const LANG_BCP47: Record<AppLang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN'
};

if (typeof window !== 'undefined') {
  // Pre-warm voice list & check whether server-side neural TTS / ElevenLabs is available
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // ignore
    }
  }
  if (typeof fetch === 'function') {
    fetch('/api/demo-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        configChecked = true;
        elevenLabsAvailable = Boolean(data?.neuralTts || data?.elevenLabsConfigured);
      })
      .catch(() => {
        configChecked = true;
        elevenLabsAvailable = false;
      });
  }
}

function selectNaturalVoice(lang: AppLang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const prefix = lang;
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (matching.length === 0) return null;

  const score = (v: SpeechSynthesisVoice): number => {
    let s = 0;
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    if (vLang === LANG_BCP47[lang].toLowerCase()) s += 40;
    else if (vLang.startsWith(prefix)) s += 25;
    if (name.includes('natural')) s += 100;
    if (name.includes('neural')) s += 95;
    if (name.includes('online')) s += 80;
    if (name.includes('google')) s += 65;
    if (
      name.includes('swara') ||
      name.includes('aarohi') ||
      name.includes('neerja') ||
      name.includes('ava') ||
      name.includes('aria')
    ) {
      s += 50;
    }
    if (v.localService) s += 10;
    return s;
  };

  return [...matching].sort((a, b) => score(b) - score(a))[0] ?? null;
}

async function tryElevenLabs(
  text: string,
  lang: AppLang,
  seq: number,
  volume: number,
  onDone?: () => void
): Promise<boolean> {
  if (!elevenLabsAvailable || typeof fetch === 'undefined') return false;
  const cacheKey = `${lang}:${text}`;
  try {
    let objectUrl = ttsCache.get(cacheKey);
    if (!objectUrl) {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang })
      });
      if (resp.status === 204 || !resp.ok) {
        return false;
      }
      const blob = await resp.blob();
      objectUrl = URL.createObjectURL(blob);
      ttsCache.set(cacheKey, objectUrl);
    }
    if (seq !== speakSeq) {
      onDone?.();
      return true;
    }
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    const audio = new Audio(objectUrl);
    audio.volume = volume;
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      onDone?.();
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      onDone?.();
    };
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

export function speakText(
  text: string,
  options?: { muted?: boolean; rate?: number; lang?: AppLang; volume?: number; onDone?: () => void }
): void {
  const volume = Math.min(1, Math.max(0, options?.volume ?? getSavedVolume()));
  if (options?.muted || volume <= 0 || typeof window === 'undefined' || !text.trim()) {
    options?.onDone?.();
    return;
  }
  const lang: AppLang = options?.lang ?? 'en';
  const seq = ++speakSeq;

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  if (configChecked && elevenLabsAvailable) {
    void tryElevenLabs(text, lang, seq, volume, options?.onDone).then((played) => {
      if (!played && seq === speakSeq) {
        speakWithBrowserVoice(text, lang, options?.rate, volume, false, options?.onDone);
      }
    });
    return;
  }

  speakWithBrowserVoice(text, lang, options?.rate, volume, false, options?.onDone);
}

export function speakTextAsync(
  text: string,
  options?: { muted?: boolean; rate?: number; lang?: AppLang; volume?: number }
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    speakText(text, { ...options, onDone: finish });
    // Safety cap (20s) in case browser blocks autoplay or speechSynthesis hangs
    if (typeof window !== 'undefined') {
      window.setTimeout(finish, 20000);
    } else {
      finish();
    }
  });
}

function speakWithBrowserVoice(
  text: string,
  lang: AppLang,
  rate?: number,
  volume = 1.0,
  skipCustomVoice = false,
  onDone?: () => void
): void {
  if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      window.speechSynthesis.cancel();
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        try {
          const utterance = new SpeechSynthesisUtterance(text);
          const voice = skipCustomVoice ? null : selectNaturalVoice(lang);
          if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
          } else {
            utterance.lang = LANG_BCP47[lang];
          }
          utterance.rate = rate ?? 0.96;
          utterance.pitch = 1.02;
          utterance.volume = volume;
          activeUtterance = utterance;
          utterance.onend = () => {
            if (activeUtterance === utterance) activeUtterance = null;
            onDone?.();
          };
          utterance.onerror = () => {
            if (activeUtterance === utterance) activeUtterance = null;
            // If an Online/Natural voice failed (e.g. offline), retry with OS default voice
            if (!skipCustomVoice && voice) {
              speakWithBrowserVoice(text, lang, rate, volume, true, onDone);
            } else {
              playFallbackCue();
              onDone?.();
            }
          };
          window.speechSynthesis.speak(utterance);
        } catch {
          playFallbackCue();
          onDone?.();
        }
      }, 35);
      return;
    } catch {
      // Fall through to audio cue
    }
  }

  playFallbackCue();
  onDone?.();
}

export function stopSpeech(): void {
  if (pendingSpeakTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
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
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    // ignore audio errors in headless tests
  }
}
