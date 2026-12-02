import { parseListeningTranscriptForTTS } from './listeningAnalysisUtils';

export type TTSAccent = 'gb' | 'us' | 'au';

interface ActivePlayback {
  stop: () => void;
  audio?: HTMLAudioElement;
}

const audioCache = new Map<string, string>();
let activePlayback: ActivePlayback | null = null;

export function stopAllListeningAudio() {
  if (activePlayback) {
    activePlayback.stop();
    activePlayback = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function setActiveAudioRate(rate: number) {
  if (activePlayback?.audio) {
    activePlayback.audio.playbackRate = rate;
  }
}

export async function playConversationalListeningAudio(options: {
  text: string;
  accent?: TTSAccent;
  playbackRate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errMsg: string) => void;
}): Promise<void> {
  const { text, accent = 'gb', playbackRate = 1.0, onStart, onEnd, onError } = options;
  const parsed = parseListeningTranscriptForTTS(text);
  if (!parsed.cleanText) {
    onEnd?.();
    return;
  }

  stopAllListeningAudio();

  const cacheKey = `${accent}::${parsed.mode}::${parsed.cleanText}`;
  let dataUrl = audioCache.get(cacheKey);
  let cancelled = false;

  activePlayback = {
    stop: () => {
      cancelled = true;
    },
  };

  try {
    if (!dataUrl) {
      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: parsed.cleanText,
          turns: parsed.turns,
          mode: parsed.mode,
          accent,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.data?.audioBase64) {
        throw new Error(json?.error || 'TTS service unavailable');
      }
      const mime = json.data.mimeType || 'audio/wav';
      dataUrl = `data:${mime};base64,${json.data.audioBase64}`;
      if (audioCache.size > 40) {
        const oldestKey = audioCache.keys().next().value;
        if (oldestKey) audioCache.delete(oldestKey);
      }
      audioCache.set(cacheKey, dataUrl);
    }

    if (cancelled) return;

    const audio = new Audio(dataUrl);
    audio.playbackRate = playbackRate;

    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
    };

    activePlayback = {
      audio,
      stop: () => {
        cancelled = true;
        cleanup();
        audio.pause();
        audio.currentTime = 0;
      },
    };

    audio.onended = () => {
      cleanup();
      if (activePlayback?.audio === audio) {
        activePlayback = null;
      }
      onEnd?.();
    };

    audio.onerror = () => {
      cleanup();
      if (activePlayback?.audio === audio) {
        activePlayback = null;
      }
      onError?.('Không phát được tệp âm thanh.');
      onEnd?.();
    };

    onStart?.();
    await audio.play();
  } catch (err: any) {
    if (cancelled) return;
    // Graceful browser Web Speech fallback ONLY if server Gemini TTS failed
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const plainSpeech = parsed.cleanText
          .replace(/<breath>/g, '...')
          .replace(/\b[A-Z][A-Z0-9 _-]{0,20}:\s*/g, '')
          .trim();
        const utterance = new SpeechSynthesisUtterance(plainSpeech);
        utterance.rate = playbackRate;
        const voices = window.speechSynthesis.getVoices();
        const targetLang = accent === 'us' ? 'en-US' : accent === 'au' ? 'en-AU' : 'en-GB';
        const matchVoice = voices.find(
          (v) => v.lang.toLowerCase().includes(targetLang.toLowerCase()) || v.lang.startsWith('en')
        );
        if (matchVoice) utterance.voice = matchVoice;

        utterance.onend = () => {
          activePlayback = null;
          onEnd?.();
        };
        utterance.onerror = () => {
          activePlayback = null;
          onError?.(err?.message || 'Không thể phát âm thanh.');
          onEnd?.();
        };

        activePlayback = {
          stop: () => {
            window.speechSynthesis.cancel();
          },
        };
        onStart?.();
        window.speechSynthesis.speak(utterance);
        return;
      } catch {
        // Fall through to error notification
      }
    }
    onError?.(err?.message || 'Không thể tạo giọng nói lúc này.');
    onEnd?.();
  }
}
