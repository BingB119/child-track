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

import { useState, useRef, useCallback, useEffect } from 'react';
import { chatWs, globalSignalBus, type SignalMessage } from '../services/chatService';
import type { CallState, CallType } from '../types';
import i18n from '../i18n';
import { requestUserMedia } from '../utils/mediaAccess';

/** STUN 服务器配置（用于 NAT 穿透，获取公网 IP/端口） */
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface UseWebRTCOptions {
  targetUserId: number;
  callType: CallType;
}

interface UseWebRTCReturn {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  callState: CallState;
  duration: number;
  muted: boolean;
  cameraOff: boolean;
  endReason: string;
  startCall: () => Promise<void>;
  answerCall: (offer: RTCSessionDescriptionInit) => Promise<void>;
  hangUp: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
}

/** 呼叫超时时间（毫秒），对方 30 秒未接听自动挂断 */
const CALL_TIMEOUT_MS = 30_000;

export function useWebRTC({ targetUserId, callType }: UseWebRTCOptions): UseWebRTCReturn {
  const [callState, setCallState] = useState<CallState>('idle');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [endReason, setEndReason] = useState<string>('');

  // ---- 用ref 维护最新值，避免 useCallback/useEffect 闭包过期 ----
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 同步保存最新 stream（cleanUpMedia 不依赖 state，改用 ref）
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  // 保存 targetUserId 和callType 到ref，供信令回调使用
  const targetUserIdRef = useRef(targetUserId);
  const callTypeRef = useRef(callType);

  // 同步 ref 和state
  useEffect(() => {
    targetUserIdRef.current = targetUserId;
  }, [targetUserId]);
  useEffect(() => {
    callTypeRef.current = callType;
  }, [callType]);

  // ---- 清理媒体资源（不依赖 state，直接用 ref：---
  const cleanUpMedia = useCallback(() => {
    // 停止本地媒体轨道（释放摄像头/麦克风指示灯）
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    remoteStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);

    // 关闭 PeerConnection
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }

    // 停止计时器
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // 清除呼叫超时
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
  }, []); // →空依赖，cleanUpMedia 引用永远稳定

  // ---- 获取本地媒体流----
  const getLocalStream = useCallback(async (): Promise<MediaStream | null> => {
    try {
      const constraints: MediaStreamConstraints =
        callTypeRef.current === 'video'
          ? { video: { width: 640, height: 480 }, audio: true }
          : { video: false, audio: true };

      const stream = await requestUserMedia(constraints);
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === 'NotAllowedError') {
        throw new Error(
          callTypeRef.current === 'video'
            ? i18n.t('call.allowMicCamera')
            : i18n.t('call.allowMic')
        );
      } else if (error.name === 'NotFoundError') {
        throw new Error(
          callTypeRef.current === 'video'
            ? i18n.t('call.noVideoDevice')
            : i18n.t('call.noMicDevice')
        );
      }
      throw new Error(i18n.t('call.mediaError', { msg: error.message }));
    }
  }, []); // →空依赖，通过 callTypeRef 访问最新callType

  // ---- 创建并配置PeerConnection ----
  const createPeerConnection = useCallback(
    (stream: MediaStream): RTCPeerConnection => {
      // 销毁旧连接
      if (pcRef.current) {
        pcRef.current.close();
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

      // 添加本地媒体轨道
      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      // 收到远端媒体流
      pc.ontrack = (event) => {
        const [remote] = event.streams;
        if (remote) {
          remoteStreamRef.current = remote;
          setRemoteStream(remote);
          console.info('[WebRTC] 收到远端媒体流');
        }
      };

      // ICE candidate 生成 →发送给对方
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          console.info('[WebRTC] 发送 ICE candidate');
          chatWs.sendSignal('CALL_ICE', targetUserIdRef.current, event.candidate.toJSON());
        }
      };

      // ICE 连接状态日志
      pc.oniceconnectionstatechange = () => {
        console.info('[WebRTC] ICE状态', pc.iceConnectionState);
      };

      // PeerConnection 整体连接状态
      pc.onconnectionstatechange = () => {
        console.info('[WebRTC] 连接状态', pc.connectionState);
        if (pc.connectionState === 'connected') {
          setCallState('connected');
          timerRef.current = setInterval(() => {
            setDuration((d) => d + 1);
          }, 1000);
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setCallState('ended');
          cleanUpMedia();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanUpMedia]
  ); // cleanUpMedia 是稳定引用，不会触发重建

  // ---- 发起通话（主叫方：---
  const startCall = useCallback(async () => {
    setCallState('calling');
    setDuration(0);
    setEndReason('');
    setCameraOff(false);

    try {
      const wsReady = await chatWs.waitUntilConnected();
      if (!wsReady) {
        throw new Error(i18n.t('call.signalChannelOffline'));
      }

      const stream = await getLocalStream();
      if (!stream) return;

      const pc = createPeerConnection(stream);

      // 创建 SDP Offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // 通过 WebSocket 信令通道发送给对方
      await chatWs.waitUntilConnected();
      chatWs.sendSignal('CALL_OFFER', targetUserIdRef.current, offer, callTypeRef.current);
      console.info('[WebRTC] 已发送 CALL_OFFER → targetUserId:', targetUserIdRef.current);

      // ---- 30 秒超时自动挂断（对方未接听）----
      callTimeoutRef.current = setTimeout(() => {
        // 仅在仍处于 calling 状态时触发
        if (pcRef.current && pcRef.current.connectionState !== 'connected') {
          console.warn('[WebRTC] 呼叫超时，对方未接听');
          chatWs.sendSignal('CALL_HANGUP', targetUserIdRef.current, null);
          setEndReason(i18n.t('call.noAnswer'));
          setCallState('ended');
          cleanUpMedia();
        }
      }, CALL_TIMEOUT_MS);
    } catch (err) {
      console.error('[WebRTC] 发起通话失败:', err);
      setCallState('ended');
      cleanUpMedia();
      throw err;
    }
  }, [getLocalStream, createPeerConnection, cleanUpMedia]);

  // ---- 接听通话（被叫方：---
  const answerCall = useCallback(
    async (offer: RTCSessionDescriptionInit) => {
      setCallState('calling');
      setDuration(0);

      try {
        const wsReady = await chatWs.waitUntilConnected();
        if (!wsReady) {
          throw new Error(i18n.t('call.signalChannelOffline'));
        }

        const stream = await getLocalStream();
        if (!stream) return;

        const pc = createPeerConnection(stream);

        await pc.setRemoteDescription(new RTCSessionDescription(offer));

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        await chatWs.waitUntilConnected();
        chatWs.sendSignal('CALL_ANSWER', targetUserIdRef.current, answer);
        console.info('[WebRTC] 已发送 CALL_ANSWER → targetUserId:', targetUserIdRef.current);
      } catch (err) {
        console.error('[WebRTC] 接听失败:', err);
        setCallState('ended');
        cleanUpMedia();
        throw err;
      }
    },
    [getLocalStream, createPeerConnection, cleanUpMedia]
  );

  // ---- 挂断 ----
  const hangUp = useCallback(() => {
    chatWs.sendSignal('CALL_HANGUP', targetUserIdRef.current, null);
    setCallState('ended');
    cleanUpMedia();
  }, [cleanUpMedia]);

  // ---- 切换静音 ----
  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setMuted((m) => !m);
    }
  }, []);

  // ---- 切换摄像头开关（仅视频通话）----
  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setCameraOff((c) => !c);
    }
  }, []);

  // ---- 监听信令消息（只挂载一次，通过 pcRef 访问最新PeerConnection：---
  useEffect(() => {
    const isPeerSignal = (signal: SignalMessage) =>
      signal.senderId === targetUserIdRef.current;

    const unsubscribe = globalSignalBus.subscribe(async (signal: SignalMessage) => {
      if (
        signal.type !== 'CALL_UNAVAILABLE' &&
        signal.type !== 'CALL_OFFER' &&
        !isPeerSignal(signal)
      ) {
        return;
      }

      console.info('[WebRTC] 收到信令:', signal.type, '来自:', signal.senderId);
      const pc = pcRef.current;

      switch (signal.type) {
        // 收到对方接受通话的Answer
        case 'CALL_ANSWER': {
          if (pc && signal.data) {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(signal.data as RTCSessionDescriptionInit)
              );
              console.info('[WebRTC] 已设置Remote Description (ANSWER)');
            } catch (e) {
              console.error('[WebRTC] 设置 Remote Description 失败:', e);
            }
          }
          break;
        }

        // 收到对方的ICE candidate
        case 'CALL_ICE': {
          if (pc && signal.data) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(signal.data as RTCIceCandidateInit));
              console.info('[WebRTC] 已添加 ICE candidate');
            } catch (e) {
              console.warn('[WebRTC] 添加 ICE candidate 失败:', e);
            }
          }
          break;
        }

        // 对方挂断
        case 'CALL_HANGUP': {
          setEndReason(i18n.t('call.peerHungUp'));
          setCallState('ended');
          cleanUpMedia();
          break;
        }

        // 对方拒绝接听
        case 'CALL_REJECT': {
          console.info('[WebRTC] 对方拒绝了通话');
          setEndReason(i18n.t('call.peerDeclined'));
          setCallState('ended');
          cleanUpMedia();
          break;
        }

        // 对方不在线
        case 'CALL_UNAVAILABLE': {
          if (signal.receiverId !== targetUserIdRef.current) break;
          console.warn('[WebRTC] 对方不在线');
          setEndReason(i18n.t('call.peerOffline'));
          setCallState('ended');
          cleanUpMedia();
          break;
        }

        default:
          break;
      }
    });

    // 组件卸载时取消订阅
    return () => {
      unsubscribe();
      cleanUpMedia();
    };
  }, [cleanUpMedia]); // cleanUpMedia 是 useCallback 空依赖，引用永远稳定

  return {
    localStream,
    remoteStream,
    callState,
    duration,
    muted,
    cameraOff,
    endReason,
    startCall,
    answerCall,
    hangUp,
    toggleMute,
    toggleCamera,
  };
}

export default useWebRTC;
