import type { AppLang } from './i18n';

/**
 * Natural AI & Neural Speech wrapper:
 * 1. If the server has ELEVENLABS_API_KEY configured, streams ElevenLabs multilingual v2 audio
 *    (with in-memory blob caching for instant repeat menu playback).
 * 2. Otherwise automatically selects the best Neural / Natural / Online voice available in
 *    the browser's SpeechSynthesis engine for English, Hindi (hi-IN), or Marathi (mr-IN),
 *    avoiding the robotic legacy OS default voice.
 */
let pendingSpeakTimer: number | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudio: HTMLAudioElement | null = null;
let elevenLabsAvailable: boolean | null = null;
const ttsCache = new Map<string, string>();

const LANG_BCP47: Record<AppLang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN'
};

function selectNaturalVoice(lang: AppLang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const prefix = lang;
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const pool = matching.length > 0 ? matching : voices;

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
    if (name.includes('swara') || name.includes('aarohi') || name.includes('neerja') || name.includes('ava') || name.includes('aria')) {
      s += 50;
    }
    if (!v.localService) s += 20;
    return s;
  };

  return [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
}

async function tryElevenLabs(text: string, lang: AppLang): Promise<boolean> {
  if (elevenLabsAvailable === false || typeof fetch === 'undefined') return false;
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
        if (resp.status === 204) elevenLabsAvailable = false;
        return false;
      }
      elevenLabsAvailable = true;
      const blob = await resp.blob();
      objectUrl = URL.createObjectURL(blob);
      ttsCache.set(cacheKey, objectUrl);
    }
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    const audio = new Audio(objectUrl);
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
    };
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

export function speakText(
  text: string,
  options?: { muted?: boolean; rate?: number; lang?: AppLang }
): void {
  if (options?.muted || typeof window === 'undefined') return;
  const lang: AppLang = options?.lang ?? 'en';

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  if (elevenLabsAvailable !== false) {
    void tryElevenLabs(text, lang).then((played) => {
      if (!played) {
        speakWithBrowserVoice(text, lang, options?.rate);
      }
    });
    return;
  }

  speakWithBrowserVoice(text, lang, options?.rate);
}

function speakWithBrowserVoice(text: string, lang: AppLang, rate?: number): void {
  if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      window.speechSynthesis.cancel();
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        try {
          const utterance = new SpeechSynthesisUtterance(text);
          const voice = selectNaturalVoice(lang);
          if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
          } else {
            utterance.lang = LANG_BCP47[lang];
          }
          utterance.rate = rate ?? 0.96;
          utterance.pitch = 1.02;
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
