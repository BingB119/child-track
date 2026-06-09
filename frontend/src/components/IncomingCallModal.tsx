/**
 * ============================================================
 * IncomingCallModal.tsx — 来电弹窗（被叫方）
 * ============================================================
 *
 * 【用途】
 *   当本用户收到对方发来的 CALL_OFFER 信令时弹出此界面，
 *   允许用户选择"接听"或"拒绝"。
 *
 * 【接听流程】
 *   点击接听 → answerCall(offer) → useWebRTC 创建 PeerConnection
 *   → createAnswer → 发送 CALL_ANSWER 信令 → WebRTC 连接建立
 *   → 切换到通话中界面（renderConnected）
 *
 * 【拒绝流程】
 *   点击拒绝 → 发送 CALL_REJECT 信令通知对方 → 关闭弹窗
 *
 * 【UI 说明】
 *   - 来电时铃铛脉冲动画 + 震动效果（CSS animation）
 *   - 接听按钮绿色圆圈，拒绝按钮红色圆圈
 *   - 接听后同样支持静音 + 挂断控制
 *   - 视频通话：本地小窗口 + 远端大画面
 *
 * 【Props】
 *   visible        - 弹窗是否显示
 *   callType       - 来电类型：'voice' | 'video'
 *   callerName     - 来电方姓名
 *   callerId       - 来电方用户 ID
 *   offer          - 来电方 SDP offer（createAnswer 时需要）
 *   onClose        - 关闭弹窗回调
 */

import React, { useEffect, useRef, useCallback } from 'react';
import { Modal, Button, Typography, Avatar, message as antdMessage } from 'antd';
import {
  PhoneOutlined,
  VideoCameraOutlined,
  AudioOutlined,
  AudioMutedOutlined,
  UserOutlined,
  CameraOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { chatWs } from '../services/chatService';
import { useWebRTC } from '../hooks/useWebRTC';
import { useRingtone } from '../hooks/useRingtone';
import type { CallType } from '../types';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;

interface IncomingCallModalProps {
  visible: boolean;
  callType: CallType;
  callerName: string;
  callerId: number;
  offer: RTCSessionDescriptionInit;
  onClose: () => void;
}

const IncomingCallModal: React.FC<IncomingCallModalProps> = ({
  visible,
  callType,
  callerName,
  callerId,
  offer,
  onClose,
}) => {
  const { t } = useTranslation();
  const callTypeLabel = callType === 'video' ? t('call.videoType') : t('call.voiceType');
  const {
    localStream,
    remoteStream,
    callState,
    duration,
    muted,
    cameraOff,
    endReason,
    answerCall,
    hangUp,
    toggleMute,
    toggleCamera,
  } = useWebRTC({ targetUserId: callerId, callType });

  // 来电铃声
  const { startRing, stopRing } = useRingtone();

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  // 来电时开始响铃，接听/拒绝/结束时停止
  useEffect(() => {
    if (visible && callState === 'idle') {
      startRing();
    } else {
      stopRing();
    }
    return () => stopRing();
  }, [visible, callState, startRing, stopRing]);

  // 本地流绑定
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  // 远端流绑定
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  // 记录是否已发通话记录
  const callRecordSentRef = useRef(false);

  // 通话结束时关闭弹窗 + 插入通话记录
  useEffect(() => {
    if (callState === 'ended') {
      if (!callRecordSentRef.current) {
        callRecordSentRef.current = true;
        const formatDur = (s: number) =>
          `${Math.floor(s / 60)
            .toString()
            .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
        const content =
          duration > 0
            ? t('call.record', { type: callTypeLabel, duration: formatDur(duration) })
            : t('call.recordNotConnected', {
                type: callTypeLabel,
                detail: endReason || t('call.notConnected'),
              });
        chatWs.send({ receiverId: callerId, content, type: 'TEXT' });
      }
      const timer = setTimeout(() => onClose(), 1500);
      return () => clearTimeout(timer);
    } else {
      callRecordSentRef.current = false;
    }
  }, [callState, onClose, callType, duration, endReason, callerId, t, callTypeLabel]);

  /** 接听：调用 answerCall 传入对方 offer */
  const handleAnswer = useCallback(async () => {
    try {
      await answerCall(offer);
    } catch (err: unknown) {
      const error = err as Error;
      antdMessage.error(error.message || t('call.answerFailed'));
      onClose();
    }
  }, [answerCall, offer, onClose, t]);

  /** 拒绝来电：发送 CALL_REJECT 信令，关闭弹窗 */
  const handleReject = useCallback(() => {
    chatWs.sendSignal('CALL_REJECT', callerId, null);
    onClose();
  }, [callerId, onClose]);

  /** 挂断（接通后）*/
  const handleHangUp = useCallback(() => {
    hangUp();
  }, [hangUp]);

  /** 格式化时长 */
  const formatDuration = (s: number) =>
    `${Math.floor(s / 60)
      .toString()
      .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

  // ---- 来电铃声界面（idle 状态，等待用户操作）----
  const renderRinging = () => (
    <div style={{ textAlign: 'center', padding: '20px 0' }}>
      {/* 铃铛图标 + 脉冲圈 */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          justifyContent: 'center',
          alignItems: 'center',
          width: 100,
          height: 100,
          marginBottom: 20,
        }}
      >
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              width: 84,
              height: 84,
              borderRadius: '50%',
              border: `2px solid ${callType === 'video' ? '#1890ff' : '#52c41a'}`,
              opacity: 0,
              animation: `pulse-ring 2s ease-out ${i * 0.8}s infinite`,
            }}
          />
        ))}
        <Avatar
          size={80}
          icon={<UserOutlined />}
          style={{ background: callType === 'video' ? '#1890ff' : '#52c41a', zIndex: 1 }}
        />
      </div>

      <Text
        strong
        style={{ fontSize: 18, display: 'block', marginBottom: 6, color: 'var(--color-text)' }}
      >
        {callerName}
      </Text>
      <Text type="secondary" style={{ fontSize: 14, display: 'block', marginBottom: 24 }}>
        {t('call.incomingStatus', { type: callTypeLabel })}
      </Text>

      {/* 接听 / 拒绝按钮 */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 48 }}>
        {/* 拒绝（红色）*/}
        <div style={{ textAlign: 'center' }}>
          <Button
            shape="circle"
            size="large"
            danger
            type="primary"
            icon={<PhoneOutlined rotate={135} />}
            onClick={handleReject}
            style={{ width: 56, height: 56, fontSize: 20 }}
          />
          <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
            {t('call.reject')}
          </Text>
        </div>

        {/* 接听（绿色）*/}
        <div style={{ textAlign: 'center' }}>
          <Button
            shape="circle"
            size="large"
            icon={callType === 'video' ? <VideoCameraOutlined /> : <PhoneOutlined />}
            onClick={handleAnswer}
            style={{
              width: 56,
              height: 56,
              fontSize: 20,
              background: '#52c41a',
              borderColor: '#52c41a',
              color: '#fff',
            }}
          />
          <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
            {t('call.accept')}
          </Text>
        </div>
      </div>
    </div>
  );

  // ---- 通话中界面（connected/calling 状态）----
  const renderConnected = () => (
    <div>
      {callType === 'video' ? (
        <div
          className="call-modal-video-wrap"
          style={{
            position: 'relative',
            background: '#000',
            borderRadius: 12,
            overflow: 'hidden',
            marginBottom: 12,
          }}
        >
          {remoteStream ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="call-modal-video"
            />
          ) : (
            <div className="call-modal-video call-modal-video-placeholder">
              <Avatar size={80} icon={<UserOutlined />} style={{ background: '#555' }} />
            </div>
          )}
          {localStream && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              style={{
                position: 'absolute',
                bottom: 8,
                right: 8,
                width: 90,
                height: 68,
                borderRadius: 8,
                objectFit: 'cover',
                border: '2px solid rgba(255,255,255,0.5)',
                background: '#222',
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 0,
              right: 0,
              textAlign: 'center',
              color: 'rgba(255,255,255,0.85)',
              fontSize: 13,
            }}
          >
            {callState === 'calling' ? t('call.connecting') : formatDuration(duration)}
          </div>
        </div>
      ) : (
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <Avatar
            size={72}
            icon={<UserOutlined />}
            style={{ background: '#52c41a', marginBottom: 16 }}
          />
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 5,
              height: 36,
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                style={{
                  width: 5,
                  height: '100%',
                  background: '#52c41a',
                  borderRadius: 3,
                  animation:
                    muted || callState !== 'connected'
                      ? 'none'
                      : `wave 0.8s ease-in-out ${i * 0.12}s infinite`,
                  opacity: muted ? 0.25 : 0.85,
                }}
              />
            ))}
          </div>
          <Text type="secondary" style={{ fontSize: 13 }}>
            {callState === 'calling' ? t('call.connecting') : formatDuration(duration)}
          </Text>
        </div>
      )}

      <div style={{ textAlign: 'center', marginBottom: 4 }}>
        <Text strong style={{ fontSize: 15, color: 'var(--color-text)' }}>
          {callerName}
        </Text>
      </div>

      {/* 通话控制按钮 */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 20, paddingTop: 12 }}>
        {callState === 'connected' && (
          <Button
            shape="circle"
            size="large"
            icon={muted ? <AudioMutedOutlined /> : <AudioOutlined />}
            onClick={toggleMute}
            title={muted ? t('call.unmute') : t('call.mute')}
            style={{
              background: muted ? '#ff4d4f' : 'var(--color-bg-layout, #f5f5f5)',
              color: muted ? '#fff' : 'var(--color-text)',
              border: 'none',
              width: 48,
              height: 48,
            }}
          />
        )}
        {callState === 'connected' && callType === 'video' && (
          <Button
            shape="circle"
            size="large"
            icon={cameraOff ? <StopOutlined /> : <CameraOutlined />}
            onClick={toggleCamera}
            title={cameraOff ? t('call.cameraOn') : t('call.cameraOff')}
            style={{
              background: cameraOff ? '#faad14' : 'var(--color-bg-layout, #f5f5f5)',
              color: cameraOff ? '#fff' : 'var(--color-text)',
              border: 'none',
              width: 48,
              height: 48,
            }}
          />
        )}
        <Button
          shape="circle"
          size="large"
          icon={<PhoneOutlined rotate={135} />}
          danger
          type="primary"
          onClick={handleHangUp}
          title={t('call.hangup')}
          style={{ width: 56, height: 56, fontSize: 20 }}
        />
      </div>
    </div>
  );

  // ---- 通话结束界面 ----
  const renderEnded = () => (
    <div style={{ textAlign: 'center', padding: '24px 0' }}>
      <Avatar
        size={64}
        icon={<UserOutlined />}
        style={{ background: '#d9d9d9', marginBottom: 16 }}
      />
      <Text strong style={{ display: 'block', color: 'var(--color-text)', marginBottom: 4 }}>
        {t('call.callEnded')}
      </Text>
      <Text type="secondary">{t('call.durationLabel', { duration: formatDuration(duration) })}</Text>
    </div>
  );

  return (
    <Modal
      className="call-modal"
      open={visible}
      footer={null}
      closable={false}
      centered
      width="min(380px, calc(100vw - 32px))"
      styles={{
        body: { padding: '24px 20px 16px', background: 'var(--color-card, #fff)' },
      }}
      maskClosable={false}
    >
      <div
        style={{
          textAlign: 'center',
          marginBottom: 12,
          color: 'var(--color-text-secondary)',
          fontSize: 13,
        }}
      >
        {callType === 'video' ? (
          <span>
            <VideoCameraOutlined style={{ marginRight: 4 }} />
            {callTypeLabel}
          </span>
        ) : (
          <span>
            <PhoneOutlined style={{ marginRight: 4 }} />
            {callTypeLabel}
          </span>
        )}
      </div>

      {/* 根据状态切换界面 */}
      {callState === 'idle' && renderRinging()}
      {(callState === 'calling' || callState === 'connected') && renderConnected()}
      {callState === 'ended' && renderEnded()}
    </Modal>
  );
};

export default IncomingCallModal;
