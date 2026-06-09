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

// 导入 { useRef, useCallback } from 'react';
import { useRef, useCallback } from 'react';

// 执行 interface RingtoneControl {
interface RingtoneControl {
  // 执行 startRing: () => void;
  startRing: () => void;
  // 执行 stopRing: () => void;
  stopRing: () => void;
// 结束代码块
}

// 导出 function useRingtone(): RingtoneControl {
export function useRingtone(): RingtoneControl {
  // 声明 audioCtxRef
  const audioCtxRef = useRef<AudioContext | null>(null);
  // 声明 intervalRef
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 声明 isPlayingRef
  const isPlayingRef = useRef(false);

  /** 播放一次"嘟"声（0.6 秒双音） */
  // 声明 playBeep
  const playBeep = useCallback(() => {
    // 声明 ctx
    const ctx = audioCtxRef.current;
    // 条件判断
    if (!ctx) return;

    // 创建双音振荡器
    const osc1 = ctx.createOscillator();
    // 声明 osc2
    const osc2 = ctx.createOscillator();
    // 声明 gain
    const gain = ctx.createGain();

    // 执行 osc1.type = 'sine';
    osc1.type = 'sine';
    osc1.frequency.value = 440; // A4
    // 执行 osc2.type = 'sine';
    osc2.type = 'sine';
    osc2.frequency.value = 480; // 略高，产生"嘟嘟"效果

    gain.gain.value = 0.15; // 音量控制，不要太吵

    // 执行 osc1.connect(gain);
    osc1.connect(gain);
    // 执行 osc2.connect(gain);
    osc2.connect(gain);
    // 执行 gain.connect(ctx.destination);
    gain.connect(ctx.destination);

    // 声明 now
    const now = ctx.currentTime;
    // 执行 osc1.start(now);
    osc1.start(now);
    // 执行 osc2.start(now);
    osc2.start(now);
    // 执行 osc1.stop(now + 0.6);
    osc1.stop(now + 0.6);
    // 执行 osc2.stop(now + 0.6);
    osc2.stop(now + 0.6);

    // 振荡器停止后自动释放资源
    osc1.onended = () => {
      // 执行 osc1.disconnect();
      osc1.disconnect();
      // 执行 osc2.disconnect();
      osc2.disconnect();
      // 执行 gain.disconnect();
      gain.disconnect();
    // 结束代码块
    };
  // 执行 }, []);
  }, []);

  /** 开始响铃（循环播放） */
  // 声明 startRing
  const startRing = useCallback(() => {
    // 条件判断
    if (isPlayingRef.current) return;
    // 执行 isPlayingRef.current = true;
    isPlayingRef.current = true;

    // 创建 AudioContext（浏览器要求用户交互后才能创建，但 Modal 弹出时一般已有交互）
    if (!audioCtxRef.current) {
      // 执行 audioCtxRef.current = new (
      audioCtxRef.current = new (
        // 执行 window.AudioContext ||
        window.AudioContext ||
        // 执行 (window as unknown as { webkitAudioContext…
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      // 执行 )();
      )();
    // 结束代码块
    }

    // 如果 AudioContext 被挂起（浏览器策略），尝试恢复
    if (audioCtxRef.current.state === 'suspended') {
      // 执行 audioCtxRef.current.resume();
      audioCtxRef.current.resume();
    // 结束代码块
    }

    // 立即播放第一声
    playBeep();

    // 每 1 秒播放一次（0.6s 响 + 0.4s 静）
    intervalRef.current = setInterval(() => {
      // 执行 playBeep();
      playBeep();
    // 执行 }, 1000);
    }, 1000);
  // 执行 }, [playBeep]);
  }, [playBeep]);

  /** 停止响铃 */
  // 声明 stopRing
  const stopRing = useCallback(() => {
    // 执行 isPlayingRef.current = false;
    isPlayingRef.current = false;

    // 条件判断
    if (intervalRef.current) {
      // 执行 clearInterval(intervalRef.current);
      clearInterval(intervalRef.current);
      // 执行 intervalRef.current = null;
      intervalRef.current = null;
    // 结束代码块
    }

    // 关闭 AudioContext 释放资源
    if (audioCtxRef.current) {
      // 执行 audioCtxRef.current.close();
      audioCtxRef.current.close();
      // 执行 audioCtxRef.current = null;
      audioCtxRef.current = null;
    // 结束代码块
    }
  // 执行 }, []);
  }, []);

  // 返回
  return { startRing, stopRing };
// 结束代码块
}

// 默认导出
export default useRingtone;
