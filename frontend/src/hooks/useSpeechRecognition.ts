/**
 * =============================================================================
 * useSpeechRecognition.ts — 语音转文字（Hybrid 双通道）
 * =============================================================================
 *
 * 【答辩要点】
 *   - Capacitor 原生：@capacitor-community/speech-recognition + partialResults
 *   - 浏览器：webkitSpeechRecognition + getUserMedia 先要麦克风
 *   - 语言随 i18n：zh-CN / en-US
 *   - 结果写入 ChatPanel 的 inputText，用户改完再发送
 *
 * 【导出】useSpeechRecognition() → isListening, transcript, start/stop, isSupported
 * =============================================================================
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import type { PluginListenerHandle } from '@capacitor/core';
import i18n from '../i18n';
import { getMediaAccessBlockReason, requestUserMedia } from '../utils/mediaAccess';

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface ISpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface ISpeechRecognitionConstructor {
  new (): ISpeechRecognition;
}

declare global {
  interface Window {
    SpeechRecognition?: ISpeechRecognitionConstructor;
    webkitSpeechRecognition?: ISpeechRecognitionConstructor;
  }
}

interface UseSpeechRecognitionReturn {
  isListening: boolean;
  transcript: string;
  startListening: (baseText?: string) => void;
  stopListening: () => void;
  error: string | null;
  isSupported: boolean;
  isNative: boolean;
}

function getRecognitionLang(): string {
  return i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
}

function isMobileBrowser(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

async function ensureWebMicPermission(): Promise<{ ok: true } | { ok: false; message: string }> {
  const blockReason = getMediaAccessBlockReason();
  if (blockReason) {
    return { ok: false, message: blockReason };
  }
  try {
    const stream = await requestUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return { ok: true };
  } catch (err: unknown) {
    const error = err as Error;
    if (error.name === 'NotAllowedError') {
      return { ok: false, message: i18n.t('speech.micDenied') };
    }
    return { ok: false, message: error.message || i18n.t('speech.audioCapture') };
  }
}

function mapWebSpeechError(code: string): string {
  const errorMessages: Record<string, string> = {
    'not-allowed': i18n.t('speech.micDenied'),
    'no-speech': i18n.t('speech.noSpeech'),
    'audio-capture': i18n.t('speech.audioCapture'),
    network: i18n.t('speech.network'),
    aborted: i18n.t('speech.aborted'),
  };
  return errorMessages[code] || i18n.t('speech.unknown', { code });
}

export function useSpeechRecognition(): UseSpeechRecognitionReturn {
  const isNative = Capacitor.isNativePlatform();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(false);

  const recognitionRef = useRef<ISpeechRecognition | null>(null);
  const nativeListenerRef = useRef<PluginListenerHandle | null>(null);
  const baseTextRef = useRef('');

  useEffect(() => {
    let cancelled = false;

    async function detectSupport() {
      if (isNative) {
        try {
          const { available } = await SpeechRecognition.available();
          if (!cancelled) setIsSupported(available);
        } catch {
          if (!cancelled) setIsSupported(false);
        }
        return;
      }

      const webOk =
        typeof window !== 'undefined' &&
        ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
      if (!cancelled) setIsSupported(webOk);
    }

    void detectSupport();
    return () => {
      cancelled = true;
    };
  }, [isNative]);

  useEffect(() => {
    return () => {
      if (isNative) {
        void SpeechRecognition.removeAllListeners();
        void SpeechRecognition.stop().catch(() => undefined);
      } else if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    };
  }, [isNative]);

  const startNativeListening = useCallback(async () => {
    try {
      const perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        setError(i18n.t('speech.micDenied'));
        return;
      }

      await SpeechRecognition.removeAllListeners();
      nativeListenerRef.current = await SpeechRecognition.addListener('partialResults', (data) => {
        const text = data.matches?.[0]?.trim();
        if (text) {
          const prefix = baseTextRef.current;
          const joined = prefix ? (prefix.endsWith(' ') ? `${prefix}${text}` : `${prefix} ${text}`) : text;
          setTranscript(joined);
        }
      });

      await SpeechRecognition.addListener('listeningState', (state) => {
        if (state.status === 'stopped') {
          setIsListening(false);
        }
      });

      await SpeechRecognition.start({
        language: getRecognitionLang(),
        partialResults: true,
        popup: false,
        maxResults: 1,
      });

      setIsListening(true);
    } catch (err) {
      console.error('[SpeechRecognition] native start failed:', err);
      setError(i18n.t('speech.unavailable'));
      setIsListening(false);
    }
  }, []);

  const stopNativeListening = useCallback(async () => {
    try {
      await SpeechRecognition.stop();
    } catch {
      // ignore
    }
    await SpeechRecognition.removeAllListeners();
    nativeListenerRef.current = null;
    setIsListening(false);
  }, []);

  const startWebListening = useCallback(async () => {
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) {
      setError(i18n.t('speech.notSupported'));
      return;
    }

    const micResult = await ensureWebMicPermission();
    if (!micResult.ok) {
      setError(micResult.message);
      return;
    }

    const recognition = new SpeechRecognitionAPI();
    const mobile = isMobileBrowser();

    recognition.lang = getRecognitionLang();
    recognition.continuous = !mobile;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let finalText = '';
      let interimText = '';

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalText += result[0].transcript;
        } else {
          interimText += result[0].transcript;
        }
      }

      const piece = (finalText + interimText).trim();
      if (piece) {
        const prefix = baseTextRef.current;
        const joined = prefix ? (prefix.endsWith(' ') ? `${prefix}${piece}` : `${prefix} ${piece}`) : piece;
        setTranscript(joined);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error('[SpeechRecognition] web error:', event.error);
      setIsListening(false);
      if (event.error !== 'aborted') {
        setError(mapWebSpeechError(event.error));
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setIsListening(true);
    } catch (err) {
      console.error('[SpeechRecognition] web start failed:', err);
      setError(i18n.t('speech.unavailable'));
    }
  }, []);

  const stopWebListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(
    (baseText = '') => {
      if (!isSupported) {
        setError(i18n.t('speech.notSupported'));
        return;
      }

      baseTextRef.current = baseText;
      setTranscript(baseText);
      setError(null);

      if (isNative) {
        void startNativeListening();
      } else {
        void startWebListening();
      }
    },
    [isNative, isSupported, startNativeListening, startWebListening]
  );

  const stopListening = useCallback(() => {
    if (isNative) {
      void stopNativeListening();
    } else {
      stopWebListening();
    }
  }, [isNative, stopNativeListening, stopWebListening]);

  return {
    isListening,
    transcript,
    startListening,
    stopListening,
    error,
    isSupported,
    isNative,
  };
}

export default useSpeechRecognition;
