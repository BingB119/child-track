/**
 * =============================================================================
 * useWebRTC.ts — WebRTC 音视频通话 Hook（答辩重点）
 * =============================================================================
 *
 * 【媒体 vs 信令】
 *   媒体：getUserMedia + RTCPeerConnection P2P，不经业务服务器
 *   信令：CALL_OFFER/ANSWER/ICE/HANGUP 经 chatWs.sendSignal → 后端透传
 *
 * 【主叫】startCall → createOffer → sendSignal(OFFER) → 等 ANSWER + ICE
 * 【被叫】answerCall(offer) → createAnswer → sendSignal(ANSWER)
 * 【工程】pcRef 稳定引用；信令 useEffect 只挂一次；30s 无人接自动挂断
 *
 * 【STUN】stun.l.google.com — 局域网演示够用；公网复杂场景需 TURN
 * =============================================================================
 */

// 导入 { useState, useRef, useCallback, useEffect } from 'react';
import { useState, useRef, useCallback, useEffect } from 'react';
// 导入 { chatWs, globalSignalBus, type SignalMessage } from '../s
import { chatWs, globalSignalBus, type SignalMessage } from '../services/chatService';
// 导入 type { CallState, CallType } from '../types';
import type { CallState, CallType } from '../types';
// 导入 i18n from '../i18n';
import i18n from '../i18n';
// 导入 { requestUserMedia } from '../utils/mediaAccess';
import { requestUserMedia } from '../utils/mediaAccess';

/** STUN 服务器配置（用于 NAT 穿透，获取公网 IP/端口） */
// 声明 ICE_SERVERS
const ICE_SERVERS: RTCIceServer[] = [
  // 执行 { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.l.google.com:19302' },
  // 执行 { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
// 执行 ];
];

// 执行 interface UseWebRTCOptions {
interface UseWebRTCOptions {
  // 执行 targetUserId: number;
  targetUserId: number;
  // 执行 callType: CallType;
  callType: CallType;
// 结束代码块
}

// 执行 interface UseWebRTCReturn {
interface UseWebRTCReturn {
  // 执行 localStream: MediaStream | null;
  localStream: MediaStream | null;
  // 执行 remoteStream: MediaStream | null;
  remoteStream: MediaStream | null;
  // 执行 callState: CallState;
  callState: CallState;
  // 执行 duration: number;
  duration: number;
  // 执行 muted: boolean;
  muted: boolean;
  // 执行 cameraOff: boolean;
  cameraOff: boolean;
  // 执行 endReason: string;
  endReason: string;
  // 执行 startCall: () => Promise<void>;
  startCall: () => Promise<void>;
  // 执行 answerCall: (offer: RTCSessionDescriptionI…
  answerCall: (offer: RTCSessionDescriptionInit) => Promise<void>;
  // 执行 hangUp: () => void;
  hangUp: () => void;
  // 执行 toggleMute: () => void;
  toggleMute: () => void;
  // 执行 toggleCamera: () => void;
  toggleCamera: () => void;
// 结束代码块
}

/** 呼叫超时时间（毫秒），对方 30 秒未接听自动挂断 */
// 声明 CALL_TIMEOUT_MS
const CALL_TIMEOUT_MS = 30_000;

// 导出 function useWebRTC({ targetUserId, callType }: U
export function useWebRTC({ targetUserId, callType }: UseWebRTCOptions): UseWebRTCReturn {
  // 声明变量
  const [callState, setCallState] = useState<CallState>('idle');
  // 声明变量
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  // 声明变量
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  // 声明变量
  const [duration, setDuration] = useState(0);
  // 声明变量
  const [muted, setMuted] = useState(false);
  // 声明变量
  const [cameraOff, setCameraOff] = useState(false);
  // 声明变量
  const [endReason, setEndReason] = useState<string>('');

  // ---- 用ref 维护最新值，避免 useCallback/useEffect 闭包过期 ----
  const pcRef = useRef<RTCPeerConnection | null>(null);
  // 声明 timerRef
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 声明 callTimeoutRef
  const callTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 同步保存最新 stream（cleanUpMedia 不依赖 state，改用 ref）
  const localStreamRef = useRef<MediaStream | null>(null);
  // 声明 remoteStreamRef
  const remoteStreamRef = useRef<MediaStream | null>(null);
  // 保存 targetUserId 和callType 到ref，供信令回调使用
  const targetUserIdRef = useRef(targetUserId);
  // 声明 callTypeRef
  const callTypeRef = useRef(callType);

  // 同步 ref 和state
  useEffect(() => {
    // 执行 targetUserIdRef.current = targetUserId;
    targetUserIdRef.current = targetUserId;
  // 执行 }, [targetUserId]);
  }, [targetUserId]);
  // 副作用
  useEffect(() => {
    // 执行 callTypeRef.current = callType;
    callTypeRef.current = callType;
  // 执行 }, [callType]);
  }, [callType]);

  // ---- 清理媒体资源（不依赖 state，直接用 ref：---
  const cleanUpMedia = useCallback(() => {
    // 停止本地媒体轨道（释放摄像头/麦克风指示灯）
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    // 执行 remoteStreamRef.current?.getTracks().forEa…
    remoteStreamRef.current?.getTracks().forEach((t) => t.stop());
    // 执行 localStreamRef.current = null;
    localStreamRef.current = null;
    // 执行 remoteStreamRef.current = null;
    remoteStreamRef.current = null;
    // 执行 setLocalStream(null);
    setLocalStream(null);
    // 执行 setRemoteStream(null);
    setRemoteStream(null);

    // 关闭 PeerConnection
    if (pcRef.current) {
      // 执行 pcRef.current.close();
      pcRef.current.close();
      // 执行 pcRef.current = null;
      pcRef.current = null;
    // 结束代码块
    }

    // 停止计时器
    if (timerRef.current) {
      // 执行 clearInterval(timerRef.current);
      clearInterval(timerRef.current);
      // 执行 timerRef.current = null;
      timerRef.current = null;
    // 结束代码块
    }

    // 清除呼叫超时
    if (callTimeoutRef.current) {
      // 执行 clearTimeout(callTimeoutRef.current);
      clearTimeout(callTimeoutRef.current);
      // 执行 callTimeoutRef.current = null;
      callTimeoutRef.current = null;
    // 结束代码块
    }
  }, []); // →空依赖，cleanUpMedia 引用永远稳定

  // ---- 获取本地媒体流----
  const getLocalStream = useCallback(async (): Promise<MediaStream | null> => {
    // try
    try {
      // 声明 constraints
      const constraints: MediaStreamConstraints =
        // 执行 callTypeRef.current === 'video'
        callTypeRef.current === 'video'
          // 执行 ? { video: { width: 640, height: 480 }, au…
          ? { video: { width: 640, height: 480 }, audio: true }
          // 执行 : { video: false, audio: true };
          : { video: false, audio: true };

      // 声明 stream
      const stream = await requestUserMedia(constraints);
      // 执行 localStreamRef.current = stream;
      localStreamRef.current = stream;
      // 执行 setLocalStream(stream);
      setLocalStream(stream);
      // 返回
      return stream;
    // 执行 } catch (err: unknown) {
    } catch (err: unknown) {
      // 声明 error
      const error = err as Error;
      // 条件判断
      if (error.name === 'NotAllowedError') {
        // 执行 throw new Error(
        throw new Error(
          // 执行 callTypeRef.current === 'video'
          callTypeRef.current === 'video'
            // 执行 ? i18n.t('call.allowMicCamera')
            ? i18n.t('call.allowMicCamera')
            // 执行 : i18n.t('call.allowMic')
            : i18n.t('call.allowMic')
        // 执行 );
        );
      // 否则若
      } else if (error.name === 'NotFoundError') {
        // 执行 throw new Error(
        throw new Error(
          // 执行 callTypeRef.current === 'video'
          callTypeRef.current === 'video'
            // 执行 ? i18n.t('call.noVideoDevice')
            ? i18n.t('call.noVideoDevice')
            // 执行 : i18n.t('call.noMicDevice')
            : i18n.t('call.noMicDevice')
        // 执行 );
        );
      // 结束代码块
      }
      // 执行 throw new Error(i18n.t('call.mediaError', …
      throw new Error(i18n.t('call.mediaError', { msg: error.message }));
    // 结束代码块
    }
  }, []); // →空依赖，通过 callTypeRef 访问最新callType

  // ---- 创建并配置PeerConnection ----
  const createPeerConnection = useCallback(
    // 执行 (stream: MediaStream): RTCPeerConnection =…
    (stream: MediaStream): RTCPeerConnection => {
      // 销毁旧连接
      if (pcRef.current) {
        // 执行 pcRef.current.close();
        pcRef.current.close();
      // 结束代码块
      }

      // 声明 pc
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

      // 添加本地媒体轨道
      stream.getTracks().forEach((track) => {
        // 执行 pc.addTrack(track, stream);
        pc.addTrack(track, stream);
      // 结束代码块
      });

      // 收到远端媒体流
      pc.ontrack = (event) => {
        // 声明变量
        const [remote] = event.streams;
        // 条件判断
        if (remote) {
          // 执行 remoteStreamRef.current = remote;
          remoteStreamRef.current = remote;
          // 执行 setRemoteStream(remote);
          setRemoteStream(remote);
          // 日志
          console.info('[WebRTC] 收到远端媒体流');
        // 结束代码块
        }
      // 结束代码块
      };

      // ICE candidate 生成 →发送给对方
      pc.onicecandidate = (event) => {
        // 条件判断
        if (event.candidate) {
          // 日志
          console.info('[WebRTC] 发送 ICE candidate');
          // 执行 chatWs.sendSignal('CALL_ICE', targetUserId…
          chatWs.sendSignal('CALL_ICE', targetUserIdRef.current, event.candidate.toJSON());
        // 结束代码块
        }
      // 结束代码块
      };

      // ICE 连接状态日志
      pc.oniceconnectionstatechange = () => {
        // 日志
        console.info('[WebRTC] ICE状态', pc.iceConnectionState);
      // 结束代码块
      };

      // PeerConnection 整体连接状态
      pc.onconnectionstatechange = () => {
        // 日志
        console.info('[WebRTC] 连接状态', pc.connectionState);
        // 条件判断
        if (pc.connectionState === 'connected') {
          // 执行 setCallState('connected');
          setCallState('connected');
          // 执行 timerRef.current = setInterval(() => {
          timerRef.current = setInterval(() => {
            // 执行 setDuration((d) => d + 1);
            setDuration((d) => d + 1);
          // 执行 }, 1000);
          }, 1000);
        // 否则若
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          // 执行 setCallState('ended');
          setCallState('ended');
          // 执行 cleanUpMedia();
          cleanUpMedia();
        // 结束代码块
        }
      // 结束代码块
      };

      // 执行 pcRef.current = pc;
      pcRef.current = pc;
      // 返回
      return pc;
    // 结束代码块
    },
    // 执行 [cleanUpMedia]
    [cleanUpMedia]
  ); // cleanUpMedia 是稳定引用，不会触发重建

  // ---- 发起通话（主叫方：---
  const startCall = useCallback(async () => {
    // 执行 setCallState('calling');
    setCallState('calling');
    // 执行 setDuration(0);
    setDuration(0);
    // 执行 setEndReason('');
    setEndReason('');
    // 执行 setCameraOff(false);
    setCameraOff(false);

    // try
    try {
      // 声明 wsReady
      const wsReady = await chatWs.waitUntilConnected();
      // 条件判断
      if (!wsReady) {
        // 执行 throw new Error(i18n.t('call.signalChannel…
        throw new Error(i18n.t('call.signalChannelOffline'));
      // 结束代码块
      }

      // 声明 stream
      const stream = await getLocalStream();
      // 条件判断
      if (!stream) return;

      // 声明 pc
      const pc = createPeerConnection(stream);

      // 创建 SDP Offer
      const offer = await pc.createOffer();
      // await
      await pc.setLocalDescription(offer);

      // 通过 WebSocket 信令通道发送给对方
      await chatWs.waitUntilConnected();
      // 执行 chatWs.sendSignal('CALL_OFFER', targetUser…
      chatWs.sendSignal('CALL_OFFER', targetUserIdRef.current, offer, callTypeRef.current);
      // 日志
      console.info('[WebRTC] 已发送 CALL_OFFER → targetUserId:', targetUserIdRef.current);

      // ---- 30 秒超时自动挂断（对方未接听）----
      callTimeoutRef.current = setTimeout(() => {
        // 仅在仍处于 calling 状态时触发
        if (pcRef.current && pcRef.current.connectionState !== 'connected') {
          // 日志
          console.warn('[WebRTC] 呼叫超时，对方未接听');
          // 执行 chatWs.sendSignal('CALL_HANGUP', targetUse…
          chatWs.sendSignal('CALL_HANGUP', targetUserIdRef.current, null);
          // 执行 setEndReason(i18n.t('call.noAnswer'));
          setEndReason(i18n.t('call.noAnswer'));
          // 执行 setCallState('ended');
          setCallState('ended');
          // 执行 cleanUpMedia();
          cleanUpMedia();
        // 结束代码块
        }
      // 执行 }, CALL_TIMEOUT_MS);
      }, CALL_TIMEOUT_MS);
    // 执行 } catch (err) {
    } catch (err) {
      // 日志
      console.error('[WebRTC] 发起通话失败:', err);
      // 执行 setCallState('ended');
      setCallState('ended');
      // 执行 cleanUpMedia();
      cleanUpMedia();
      // 执行 throw err;
      throw err;
    // 结束代码块
    }
  // 执行 }, [getLocalStream, createPeerConnection, …
  }, [getLocalStream, createPeerConnection, cleanUpMedia]);

  // ---- 接听通话（被叫方：---
  const answerCall = useCallback(
    // 执行 async (offer: RTCSessionDescriptionInit) =…
    async (offer: RTCSessionDescriptionInit) => {
      // 执行 setCallState('calling');
      setCallState('calling');
      // 执行 setDuration(0);
      setDuration(0);

      // try
      try {
        // 声明 wsReady
        const wsReady = await chatWs.waitUntilConnected();
        // 条件判断
        if (!wsReady) {
          // 执行 throw new Error(i18n.t('call.signalChannel…
          throw new Error(i18n.t('call.signalChannelOffline'));
        // 结束代码块
        }

        // 声明 stream
        const stream = await getLocalStream();
        // 条件判断
        if (!stream) return;

        // 声明 pc
        const pc = createPeerConnection(stream);

        // await
        await pc.setRemoteDescription(new RTCSessionDescription(offer));

        // 声明 answer
        const answer = await pc.createAnswer();
        // await
        await pc.setLocalDescription(answer);

        // await
        await chatWs.waitUntilConnected();
        // 执行 chatWs.sendSignal('CALL_ANSWER', targetUse…
        chatWs.sendSignal('CALL_ANSWER', targetUserIdRef.current, answer);
        // 日志
        console.info('[WebRTC] 已发送 CALL_ANSWER → targetUserId:', targetUserIdRef.current);
      // 执行 } catch (err) {
      } catch (err) {
        // 日志
        console.error('[WebRTC] 接听失败:', err);
        // 执行 setCallState('ended');
        setCallState('ended');
        // 执行 cleanUpMedia();
        cleanUpMedia();
        // 执行 throw err;
        throw err;
      // 结束代码块
      }
    // 结束代码块
    },
    // 执行 [getLocalStream, createPeerConnection, cle…
    [getLocalStream, createPeerConnection, cleanUpMedia]
  // 执行 );
  );

  // ---- 挂断 ----
  const hangUp = useCallback(() => {
    // 执行 chatWs.sendSignal('CALL_HANGUP', targetUse…
    chatWs.sendSignal('CALL_HANGUP', targetUserIdRef.current, null);
    // 执行 setCallState('ended');
    setCallState('ended');
    // 执行 cleanUpMedia();
    cleanUpMedia();
  // 执行 }, [cleanUpMedia]);
  }, [cleanUpMedia]);

  // ---- 切换静音 ----
  const toggleMute = useCallback(() => {
    // 声明 stream
    const stream = localStreamRef.current;
    // 条件判断
    if (stream) {
      // 执行 stream.getAudioTracks().forEach((track) =>…
      stream.getAudioTracks().forEach((track) => {
        // 执行 track.enabled = !track.enabled;
        track.enabled = !track.enabled;
      // 结束代码块
      });
      // 执行 setMuted((m) => !m);
      setMuted((m) => !m);
    // 结束代码块
    }
  // 执行 }, []);
  }, []);

  // ---- 切换摄像头开关（仅视频通话）----
  const toggleCamera = useCallback(() => {
    // 声明 stream
    const stream = localStreamRef.current;
    // 条件判断
    if (stream) {
      // 执行 stream.getVideoTracks().forEach((track) =>…
      stream.getVideoTracks().forEach((track) => {
        // 执行 track.enabled = !track.enabled;
        track.enabled = !track.enabled;
      // 结束代码块
      });
      // 执行 setCameraOff((c) => !c);
      setCameraOff((c) => !c);
    // 结束代码块
    }
  // 执行 }, []);
  }, []);

  // ---- 监听信令消息（只挂载一次，通过 pcRef 访问最新PeerConnection：---
  useEffect(() => {
    // 声明 isPeerSignal
    const isPeerSignal = (signal: SignalMessage) =>
      // 执行 signal.senderId === targetUserIdRef.curren…
      signal.senderId === targetUserIdRef.current;

    // 声明 unsubscribe
    const unsubscribe = globalSignalBus.subscribe(async (signal: SignalMessage) => {
      // 条件判断
      if (
        // 执行 signal.type !== 'CALL_UNAVAILABLE' &&
        signal.type !== 'CALL_UNAVAILABLE' &&
        // 执行 signal.type !== 'CALL_OFFER' &&
        signal.type !== 'CALL_OFFER' &&
        // 执行 !isPeerSignal(signal)
        !isPeerSignal(signal)
      // 执行 ) {
      ) {
        // 返回
        return;
      // 结束代码块
      }

      // 日志
      console.info('[WebRTC] 收到信令:', signal.type, '来自:', signal.senderId);
      // 声明 pc
      const pc = pcRef.current;

      // 执行 switch (signal.type) {
      switch (signal.type) {
        // 收到对方接受通话的Answer
        case 'CALL_ANSWER': {
          // 条件判断
          if (pc && signal.data) {
            // try
            try {
              // await
              await pc.setRemoteDescription(
                // 执行 new RTCSessionDescription(signal.data as R…
                new RTCSessionDescription(signal.data as RTCSessionDescriptionInit)
              // 执行 );
              );
              // 日志
              console.info('[WebRTC] 已设置Remote Description (ANSWER)');
            // 执行 } catch (e) {
            } catch (e) {
              // 日志
              console.error('[WebRTC] 设置 Remote Description 失败:', e);
            // 结束代码块
            }
          // 结束代码块
          }
          // 执行 break;
          break;
        // 结束代码块
        }

        // 收到对方的ICE candidate
        case 'CALL_ICE': {
          // 条件判断
          if (pc && signal.data) {
            // try
            try {
              // await
              await pc.addIceCandidate(new RTCIceCandidate(signal.data as RTCIceCandidateInit));
              // 日志
              console.info('[WebRTC] 已添加 ICE candidate');
            // 执行 } catch (e) {
            } catch (e) {
              // 日志
              console.warn('[WebRTC] 添加 ICE candidate 失败:', e);
            // 结束代码块
            }
          // 结束代码块
          }
          // 执行 break;
          break;
        // 结束代码块
        }

        // 对方挂断
        case 'CALL_HANGUP': {
          // 执行 setEndReason(i18n.t('call.peerHungUp'));
          setEndReason(i18n.t('call.peerHungUp'));
          // 执行 setCallState('ended');
          setCallState('ended');
          // 执行 cleanUpMedia();
          cleanUpMedia();
          // 执行 break;
          break;
        // 结束代码块
        }

        // 对方拒绝接听
        case 'CALL_REJECT': {
          // 日志
          console.info('[WebRTC] 对方拒绝了通话');
          // 执行 setEndReason(i18n.t('call.peerDeclined'));
          setEndReason(i18n.t('call.peerDeclined'));
          // 执行 setCallState('ended');
          setCallState('ended');
          // 执行 cleanUpMedia();
          cleanUpMedia();
          // 执行 break;
          break;
        // 结束代码块
        }

        // 对方不在线
        case 'CALL_UNAVAILABLE': {
          // 条件判断
          if (signal.receiverId !== targetUserIdRef.current) break;
          // 日志
          console.warn('[WebRTC] 对方不在线');
          // 执行 setEndReason(i18n.t('call.peerOffline'));
          setEndReason(i18n.t('call.peerOffline'));
          // 执行 setCallState('ended');
          setCallState('ended');
          // 执行 cleanUpMedia();
          cleanUpMedia();
          // 执行 break;
          break;
        // 结束代码块
        }

        // 执行 default:
        default:
          // 执行 break;
          break;
      // 结束代码块
      }
    // 结束代码块
    });

    // 组件卸载时取消订阅
    return () => {
      // 执行 unsubscribe();
      unsubscribe();
      // 执行 cleanUpMedia();
      cleanUpMedia();
    // 结束代码块
    };
  }, [cleanUpMedia]); // cleanUpMedia 是 useCallback 空依赖，引用永远稳定

  // 返回
  return {
    // 执行 localStream,
    localStream,
    // 执行 remoteStream,
    remoteStream,
    // 执行 callState,
    callState,
    // 执行 duration,
    duration,
    // 执行 muted,
    muted,
    // 执行 cameraOff,
    cameraOff,
    // 执行 endReason,
    endReason,
    // 执行 startCall,
    startCall,
    // 执行 answerCall,
    answerCall,
    // 执行 hangUp,
    hangUp,
    // 执行 toggleMute,
    toggleMute,
    // 执行 toggleCamera,
    toggleCamera,
  // 结束代码块
  };
// 结束代码块
}

// 默认导出
export default useWebRTC;
