/**
 * ============================================================
 * useRingtone.ts — 来电铃声 Hook（Web Audio API 蜂鸣）
 * ============================================================
 *
 * 【用途】
 *   在收到来电（IncomingCallModal 弹出）时，使用 Web Audio API
 *   生成"嘟…嘟…"的双音铃声，提醒用户接听。
 *
 * 【原理】
 *   使用 OscillatorNode 生成正弦波 + GainNode 做周期性开关：
 *   播放 0.6 秒 → 静默 0.4 秒 → 循环
 *   双音频率 440Hz + 480Hz（经典电话铃声音调）
 *
 * 【使用方式】
 *   const { startRing, stopRing } = useRingtone();
 *   // 来电时调用 startRing()，接听/拒绝/超时后调用 stopRing()
 */

import { useRef, useCallback } from 'react';

interface RingtoneControl {
  startRing: () => void;
  stopRing: () => void;
}

export function useRingtone(): RingtoneControl {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isPlayingRef = useRef(false);

  /** 播放一次"嘟"声（0.6 秒双音） */
  const playBeep = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    // 创建双音振荡器
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.value = 440; // A4
    osc2.type = 'sine';
    osc2.frequency.value = 480; // 略高，产生"嘟嘟"效果

    gain.gain.value = 0.15; // 音量控制，不要太吵

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.6);
    osc2.stop(now + 0.6);

    // 振荡器停止后自动释放资源
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      gain.disconnect();
    };
  }, []);

  /** 开始响铃（循环播放） */
  const startRing = useCallback(() => {
    if (isPlayingRef.current) return;
    isPlayingRef.current = true;

    // 创建 AudioContext（浏览器要求用户交互后才能创建，但 Modal 弹出时一般已有交互）
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      )();
    }

    // 如果 AudioContext 被挂起（浏览器策略），尝试恢复
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }

    // 立即播放第一声
    playBeep();

    // 每 1 秒播放一次（0.6s 响 + 0.4s 静）
    intervalRef.current = setInterval(() => {
      playBeep();
    }, 1000);
  }, [playBeep]);

  /** 停止响铃 */
  const stopRing = useCallback(() => {
    isPlayingRef.current = false;

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    // 关闭 AudioContext 释放资源
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  }, []);

  return { startRing, stopRing };
}

export default useRingtone;
