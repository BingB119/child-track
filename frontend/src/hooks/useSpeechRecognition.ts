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
// 导入 { useState, useRef, useCallback, useEffect } from 'react';
import { useState, useRef, useCallback, useEffect } from 'react';
// 导入 { Capacitor } from '@capacitor/core';
import { Capacitor } from '@capacitor/core';
// 导入 { SpeechRecognition } from '@capacitor-community/speech-re
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
// 导入 type { PluginListenerHandle } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
// 导入 i18n from '../i18n';
import i18n from '../i18n';
// 导入 { getMediaAccessBlockReason, requestUserMedia } from '../u
import { getMediaAccessBlockReason, requestUserMedia } from '../utils/mediaAccess';

// 执行 interface SpeechRecognitionAlternative {
interface SpeechRecognitionAlternative {
  // 执行 transcript: string;
  transcript: string;
  // 执行 confidence: number;
  confidence: number;
// 结束代码块
}

// 执行 interface SpeechRecognitionResult {
interface SpeechRecognitionResult {
  // 执行 isFinal: boolean;
  isFinal: boolean;
  // 执行 readonly length: number;
  readonly length: number;
  // 执行 item(index: number): SpeechRecognitionAlte…
  item(index: number): SpeechRecognitionAlternative;
  // 执行 [index: number]: SpeechRecognitionAlternat…
  [index: number]: SpeechRecognitionAlternative;
// 结束代码块
}

// 执行 interface SpeechRecognitionResultList {
interface SpeechRecognitionResultList {
  // 执行 readonly length: number;
  readonly length: number;
  // 执行 item(index: number): SpeechRecognitionResu…
  item(index: number): SpeechRecognitionResult;
  // 执行 [index: number]: SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
// 结束代码块
}

// 执行 interface SpeechRecognitionEvent extends E…
interface SpeechRecognitionEvent extends Event {
  // 执行 results: SpeechRecognitionResultList;
  results: SpeechRecognitionResultList;
// 结束代码块
}

// 执行 interface SpeechRecognitionErrorEvent exte…
interface SpeechRecognitionErrorEvent extends Event {
  // 执行 error: string;
  error: string;
// 结束代码块
}

// 执行 interface ISpeechRecognition extends Event…
interface ISpeechRecognition extends EventTarget {
  // 执行 lang: string;
  lang: string;
  // 执行 continuous: boolean;
  continuous: boolean;
  // 执行 interimResults: boolean;
  interimResults: boolean;
  // 执行 maxAlternatives: number;
  maxAlternatives: number;
  // 执行 onresult: ((event: SpeechRecognitionEvent)…
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  // 执行 onerror: ((event: SpeechRecognitionErrorEv…
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  // 执行 onend: (() => void) | null;
  onend: (() => void) | null;
  // 执行 start(): void;
  start(): void;
  // 执行 stop(): void;
  stop(): void;
  // 执行 abort(): void;
  abort(): void;
// 结束代码块
}

// 执行 interface ISpeechRecognitionConstructor {
interface ISpeechRecognitionConstructor {
  // 执行 new (): ISpeechRecognition;
  new (): ISpeechRecognition;
// 结束代码块
}

// 执行 declare global {
declare global {
  // 执行 interface Window {
  interface Window {
    // 执行 SpeechRecognition?: ISpeechRecognitionCons…
    SpeechRecognition?: ISpeechRecognitionConstructor;
    // 执行 webkitSpeechRecognition?: ISpeechRecogniti…
    webkitSpeechRecognition?: ISpeechRecognitionConstructor;
  // 结束代码块
  }
// 结束代码块
}

// 执行 interface UseSpeechRecognitionReturn {
interface UseSpeechRecognitionReturn {
  // 执行 isListening: boolean;
  isListening: boolean;
  // 执行 transcript: string;
  transcript: string;
  // 执行 startListening: (baseText?: string) => voi…
  startListening: (baseText?: string) => void;
  // 执行 stopListening: () => void;
  stopListening: () => void;
  // 执行 error: string | null;
  error: string | null;
  // 执行 isSupported: boolean;
  isSupported: boolean;
  // 执行 isNative: boolean;
  isNative: boolean;
// 结束代码块
}

// 函数 getRecognitionLang
function getRecognitionLang(): string {
  // 返回
  return i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
// 结束代码块
}

// 函数 isMobileBrowser
function isMobileBrowser(): boolean {
  // 返回
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
// 结束代码块
}

// 函数 ensureWebMicPermission
async function ensureWebMicPermission(): Promise<{ ok: true } | { ok: false; message: string }> {
  // 声明 blockReason
  const blockReason = getMediaAccessBlockReason();
  // 条件判断
  if (blockReason) {
    // 返回
    return { ok: false, message: blockReason };
  // 结束代码块
  }
  // try
  try {
    // 声明 stream
    const stream = await requestUserMedia({ audio: true });
    // 执行 stream.getTracks().forEach((track) => trac…
    stream.getTracks().forEach((track) => track.stop());
    // 返回
    return { ok: true };
  // 执行 } catch (err: unknown) {
  } catch (err: unknown) {
    // 声明 error
    const error = err as Error;
    // 条件判断
    if (error.name === 'NotAllowedError') {
      // 返回
      return { ok: false, message: i18n.t('speech.micDenied') };
    // 结束代码块
    }
    // 返回
    return { ok: false, message: error.message || i18n.t('speech.audioCapture') };
  // 结束代码块
  }
// 结束代码块
}

// 函数 mapWebSpeechError
function mapWebSpeechError(code: string): string {
  // 声明 errorMessages
  const errorMessages: Record<string, string> = {
    // 执行 'not-allowed': i18n.t('speech.micDenied'),
    'not-allowed': i18n.t('speech.micDenied'),
    // 执行 'no-speech': i18n.t('speech.noSpeech'),
    'no-speech': i18n.t('speech.noSpeech'),
    // 执行 'audio-capture': i18n.t('speech.audioCaptu…
    'audio-capture': i18n.t('speech.audioCapture'),
    // 执行 network: i18n.t('speech.network'),
    network: i18n.t('speech.network'),
    // 执行 aborted: i18n.t('speech.aborted'),
    aborted: i18n.t('speech.aborted'),
  // 结束代码块
  };
  // 返回
  return errorMessages[code] || i18n.t('speech.unknown', { code });
// 结束代码块
}

// 导出 function useSpeechRecognition(): UseSpeechRecogn
export function useSpeechRecognition(): UseSpeechRecognitionReturn {
  // 声明 isNative
  const isNative = Capacitor.isNativePlatform();
  // 声明变量
  const [isListening, setIsListening] = useState(false);
  // 声明变量
  const [transcript, setTranscript] = useState('');
  // 声明变量
  const [error, setError] = useState<string | null>(null);
  // 声明变量
  const [isSupported, setIsSupported] = useState(false);

  // 声明 recognitionRef
  const recognitionRef = useRef<ISpeechRecognition | null>(null);
  // 声明 nativeListenerRef
  const nativeListenerRef = useRef<PluginListenerHandle | null>(null);
  // 声明 baseTextRef
  const baseTextRef = useRef('');

  // 副作用
  useEffect(() => {
    // 声明 cancelled
    let cancelled = false;

    // 函数 detectSupport
    async function detectSupport() {
      // 条件判断
      if (isNative) {
        // try
        try {
          // 声明变量
          const { available } = await SpeechRecognition.available();
          // 条件判断
          if (!cancelled) setIsSupported(available);
        // 执行 } catch {
        } catch {
          // 条件判断
          if (!cancelled) setIsSupported(false);
        // 结束代码块
        }
        // 返回
        return;
      // 结束代码块
      }

      // 声明 webOk
      const webOk =
        // 执行 typeof window !== 'undefined' &&
        typeof window !== 'undefined' &&
        // 执行 ('SpeechRecognition' in window || 'webkitS…
        ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
      // 条件判断
      if (!cancelled) setIsSupported(webOk);
    // 结束代码块
    }

    // 执行 void detectSupport();
    void detectSupport();
    // 返回
    return () => {
      // 执行 cancelled = true;
      cancelled = true;
    // 结束代码块
    };
  // 执行 }, [isNative]);
  }, [isNative]);

  // 副作用
  useEffect(() => {
    // 返回
    return () => {
      // 条件判断
      if (isNative) {
        // 执行 void SpeechRecognition.removeAllListeners(…
        void SpeechRecognition.removeAllListeners();
        // 执行 void SpeechRecognition.stop().catch(() => …
        void SpeechRecognition.stop().catch(() => undefined);
      // 否则若
      } else if (recognitionRef.current) {
        // 执行 recognitionRef.current.abort();
        recognitionRef.current.abort();
        // 执行 recognitionRef.current = null;
        recognitionRef.current = null;
      // 结束代码块
      }
    // 结束代码块
    };
  // 执行 }, [isNative]);
  }, [isNative]);

  // 声明 startNativeListening
  const startNativeListening = useCallback(async () => {
    // try
    try {
      // 声明 perm
      const perm = await SpeechRecognition.requestPermissions();
      // 条件判断
      if (perm.speechRecognition !== 'granted') {
        // 执行 setError(i18n.t('speech.micDenied'));
        setError(i18n.t('speech.micDenied'));
        // 返回
        return;
      // 结束代码块
      }

      // await
      await SpeechRecognition.removeAllListeners();
      // 执行 nativeListenerRef.current = await SpeechRe…
      nativeListenerRef.current = await SpeechRecognition.addListener('partialResults', (data) => {
        // 声明 text
        const text = data.matches?.[0]?.trim();
        // 条件判断
        if (text) {
          // 声明 prefix
          const prefix = baseTextRef.current;
          // 声明 joined
          const joined = prefix ? (prefix.endsWith(' ') ? `${prefix}${text}` : `${prefix} ${text}`) : text;
          // 执行 setTranscript(joined);
          setTranscript(joined);
        // 结束代码块
        }
      // 结束代码块
      });

      // await
      await SpeechRecognition.addListener('listeningState', (state) => {
        // 条件判断
        if (state.status === 'stopped') {
          // 执行 setIsListening(false);
          setIsListening(false);
        // 结束代码块
        }
      // 结束代码块
      });

      // await
      await SpeechRecognition.start({
        // 执行 language: getRecognitionLang(),
        language: getRecognitionLang(),
        // 执行 partialResults: true,
        partialResults: true,
        // 执行 popup: false,
        popup: false,
        // 执行 maxResults: 1,
        maxResults: 1,
      // 结束代码块
      });

      // 执行 setIsListening(true);
      setIsListening(true);
    // 执行 } catch (err) {
    } catch (err) {
      // 日志
      console.error('[SpeechRecognition] native start failed:', err);
      // 执行 setError(i18n.t('speech.unavailable'));
      setError(i18n.t('speech.unavailable'));
      // 执行 setIsListening(false);
      setIsListening(false);
    // 结束代码块
    }
  // 执行 }, []);
  }, []);

  // 声明 stopNativeListening
  const stopNativeListening = useCallback(async () => {
    // try
    try {
      // await
      await SpeechRecognition.stop();
    // 执行 } catch {
    } catch {
      // ignore
    }
    // await
    await SpeechRecognition.removeAllListeners();
    // 执行 nativeListenerRef.current = null;
    nativeListenerRef.current = null;
    // 执行 setIsListening(false);
    setIsListening(false);
  // 执行 }, []);
  }, []);

  // 声明 startWebListening
  const startWebListening = useCallback(async () => {
    // 声明 SpeechRecognitionAPI
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    // 条件判断
    if (!SpeechRecognitionAPI) {
      // 执行 setError(i18n.t('speech.notSupported'));
      setError(i18n.t('speech.notSupported'));
      // 返回
      return;
    // 结束代码块
    }

    // 声明 micResult
    const micResult = await ensureWebMicPermission();
    // 条件判断
    if (!micResult.ok) {
      // 执行 setError(micResult.message);
      setError(micResult.message);
      // 返回
      return;
    // 结束代码块
    }

    // 声明 recognition
    const recognition = new SpeechRecognitionAPI();
    // 声明 mobile
    const mobile = isMobileBrowser();

    // 执行 recognition.lang = getRecognitionLang();
    recognition.lang = getRecognitionLang();
    // 执行 recognition.continuous = !mobile;
    recognition.continuous = !mobile;
    // 执行 recognition.interimResults = true;
    recognition.interimResults = true;
    // 执行 recognition.maxAlternatives = 1;
    recognition.maxAlternatives = 1;

    // 执行 recognition.onresult = (event: SpeechRecog…
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      // 声明 finalText
      let finalText = '';
      // 声明 interimText
      let interimText = '';

      // 循环
      for (let i = 0; i < event.results.length; i++) {
        // 声明 result
        const result = event.results[i];
        // 条件判断
        if (result.isFinal) {
          // 执行 finalText += result[0].transcript;
          finalText += result[0].transcript;
        // 执行 } else {
        } else {
          // 执行 interimText += result[0].transcript;
          interimText += result[0].transcript;
        // 结束代码块
        }
      // 结束代码块
      }

      // 声明 piece
      const piece = (finalText + interimText).trim();
      // 条件判断
      if (piece) {
        // 声明 prefix
        const prefix = baseTextRef.current;
        // 声明 joined
        const joined = prefix ? (prefix.endsWith(' ') ? `${prefix}${piece}` : `${prefix} ${piece}`) : piece;
        // 执行 setTranscript(joined);
        setTranscript(joined);
      // 结束代码块
      }
    // 结束代码块
    };

    // 执行 recognition.onerror = (event: SpeechRecogn…
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      // 日志
      console.error('[SpeechRecognition] web error:', event.error);
      // 执行 setIsListening(false);
      setIsListening(false);
      // 条件判断
      if (event.error !== 'aborted') {
        // 执行 setError(mapWebSpeechError(event.error));
        setError(mapWebSpeechError(event.error));
      // 结束代码块
      }
    // 结束代码块
    };

    // 执行 recognition.onend = () => {
    recognition.onend = () => {
      // 执行 setIsListening(false);
      setIsListening(false);
      // 执行 recognitionRef.current = null;
      recognitionRef.current = null;
    // 结束代码块
    };

    // try
    try {
      // 执行 recognition.start();
      recognition.start();
      // 执行 recognitionRef.current = recognition;
      recognitionRef.current = recognition;
      // 执行 setIsListening(true);
      setIsListening(true);
    // 执行 } catch (err) {
    } catch (err) {
      // 日志
      console.error('[SpeechRecognition] web start failed:', err);
      // 执行 setError(i18n.t('speech.unavailable'));
      setError(i18n.t('speech.unavailable'));
    // 结束代码块
    }
  // 执行 }, []);
  }, []);

  // 声明 stopWebListening
  const stopWebListening = useCallback(() => {
    // 条件判断
    if (recognitionRef.current) {
      // 执行 recognitionRef.current.stop();
      recognitionRef.current.stop();
      // 执行 recognitionRef.current = null;
      recognitionRef.current = null;
    // 结束代码块
    }
    // 执行 setIsListening(false);
    setIsListening(false);
  // 执行 }, []);
  }, []);

  // 声明 startListening
  const startListening = useCallback(
    // 执行 (baseText = '') => {
    (baseText = '') => {
      // 条件判断
      if (!isSupported) {
        // 执行 setError(i18n.t('speech.notSupported'));
        setError(i18n.t('speech.notSupported'));
        // 返回
        return;
      // 结束代码块
      }

      // 执行 baseTextRef.current = baseText;
      baseTextRef.current = baseText;
      // 执行 setTranscript(baseText);
      setTranscript(baseText);
      // 执行 setError(null);
      setError(null);

      // 条件判断
      if (isNative) {
        // 执行 void startNativeListening();
        void startNativeListening();
      // 执行 } else {
      } else {
        // 执行 void startWebListening();
        void startWebListening();
      // 结束代码块
      }
    // 结束代码块
    },
    // 执行 [isNative, isSupported, startNativeListeni…
    [isNative, isSupported, startNativeListening, startWebListening]
  // 执行 );
  );

  // 声明 stopListening
  const stopListening = useCallback(() => {
    // 条件判断
    if (isNative) {
      // 执行 void stopNativeListening();
      void stopNativeListening();
    // 执行 } else {
    } else {
      // 执行 stopWebListening();
      stopWebListening();
    // 结束代码块
    }
  // 执行 }, [isNative, stopNativeListening, stopWeb…
  }, [isNative, stopNativeListening, stopWebListening]);

  // 返回
  return {
    // 执行 isListening,
    isListening,
    // 执行 transcript,
    transcript,
    // 执行 startListening,
    startListening,
    // 执行 stopListening,
    stopListening,
    // 执行 error,
    error,
    // 执行 isSupported,
    isSupported,
    // 执行 isNative,
    isNative,
  // 结束代码块
  };
// 结束代码块
}

// 默认导出
export default useSpeechRecognition;
