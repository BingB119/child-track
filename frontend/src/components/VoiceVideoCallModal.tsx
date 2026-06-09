/**
 * ============================================================
 * VoiceVideoCallModal.tsx — 语音/视频通话弹窗（主叫方）
 * ============================================================
 *
 * 【用途】
 *   主叫方（发起通话的一端）的通话界面。
 *   通过 useWebRTC Hook 建立真实 WebRTC 点对点连接，
 *   实现双端音视频互通。
 *
 * 【通话流程】
 *   打开弹窗 → startCall() 发起 CALL_OFFER 信令
 *   → 等待对方 CALL_ANSWER（onicecandidate 交换）
 *   → WebRTC 连接建立 → callState 变为 'connected'
 *   → 双方音视频互通
 *   → 挂断 → hangUp() 发送 CALL_HANGUP → 关闭弹窗
 *
 * 【视频区域布局】
 *   - 远端画面：占满弹窗主区域（大画面）
 *   - 本地画面：右下角小窗口（画中画，方便确认自己画面）
 *
 * 【Props】
 *   open        - 弹窗是否显示
 *   callType    - 通话类型：'voice' | 'video'
 *   targetUserId  - 对方用户 ID（用于信令路由）
 *   targetName  - 对方姓名（显示在界面上）
 *   onClose     - 关闭/挂断完成后的回调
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
import { useWebRTC } from '../hooks/useWebRTC';
import { useRingtone } from '../hooks/useRingtone';
import { chatWs } from '../services/chatService';
import type { CallType } from '../types';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;

interface VoiceVideoCallModalProps {
  open: boolean;
  callType: CallType;
  targetUserId: number; // 对方 ID，用于 WebRTC 信令路由
  targetName: string;
  onClose: () => void;
}

const VoiceVideoCallModal: React.FC<VoiceVideoCallModalProps> = ({
  open,
  callType,
  targetUserId,
  targetName,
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
    startCall,
    hangUp,
    toggleMute,
    toggleCamera,
  } = useWebRTC({ targetUserId, callType });

  // 呼叫等待音
  const { startRing, stopRing } = useRingtone();

  // 本地视频预览 ref
  const localVideoRef = useRef<HTMLVideoElement>(null);
  // 远端视频 ref
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  // 呼叫中播放等待音，接通/结束时停止
  useEffect(() => {
    if (callState === 'calling') {
      startRing();
    } else {
      stopRing();
    }
    return () => stopRing();
  }, [callState, startRing, stopRing]);

  // ---- 弹窗打开时发起真实 WebRTC 呼叫 ----
  useEffect(() => {
    if (!open) return;

    startCall().catch((err: Error) => {
      antdMessage.error(err.message || t('call.startFailed'));
      onClose();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ---- 本地流绑定到 video 元素 ----
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  // ---- 远端流绑定到 video 元素 ----
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  // 记录是否已发送通话记录消息（避免重复发送）
  const callRecordSentRef = useRef(false);

  // ---- 通话结束时自动关闭弹窗 + 插入通话记录 ----
  useEffect(() => {
    if (callState === 'ended') {
      // 插入通话记录消息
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
        chatWs.send({ receiverId: targetUserId, content, type: 'TEXT' });
      }
      const timer = setTimeout(() => onClose(), 1500);
      return () => clearTimeout(timer);
    } else {
      callRecordSentRef.current = false;
    }
  }, [callState, onClose, callType, duration, endReason, targetUserId, t, callTypeLabel]);

  /** 挂断并关闭 */
  const handleHangUp = useCallback(() => {
    hangUp();
    // hangUp 内部会将 callState 设为 ended，上面的 useEffect 会延迟关闭
  }, [hangUp]);

  /** 格式化通话时长：秒 → mm:ss */
  const formatDuration = (s: number) =>
    `${Math.floor(s / 60)
      .toString()
      .padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

  // ---- 各状态 UI ----

  /** calling 状态：呼叫中（等待对方接听）*/
  const renderCalling = () => (
    <div style={{ textAlign: 'center', padding: '24px 0' }}>
      {/* 脉冲动画圈 */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          justifyContent: 'center',
          alignItems: 'center',
          marginBottom: 24,
          width: 100,
          height: 100,
        }}
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              width: 80,
              height: 80,
              borderRadius: '50%',
              border: '2px solid var(--color-primary)',
              opacity: 0,
              animation: `pulse-ring 2s ease-out ${i * 0.6}s infinite`,
            }}
          />
        ))}
        <Avatar
          size={80}
          icon={<UserOutlined />}
          style={{ background: 'var(--color-primary)', zIndex: 1 }}
        />
      </div>

      <Text
        strong
        style={{ fontSize: 18, display: 'block', marginBottom: 6, color: 'var(--color-text)' }}
      >
        {targetName}
      </Text>
      <Text type="secondary" style={{ fontSize: 14 }}>
        {t('call.waitingStatus', { type: callTypeLabel })}
      </Text>
    </div>
  );

  /** connected 状态：通话中 */
  const renderConnected = () => (
    <div style={{ padding: '8px 0' }}>
      {callType === 'video' ? (
        // 视频通话：远端大画面 + 本地小窗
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

          {/* 本地画面（右下角小窗）*/}
          {localStream && (
            <video
              ref={localVideoRef}
              autoPlay
              muted // 本地预览静音，防止回声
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

          {/* 通话时长覆盖层 */}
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
            {formatDuration(duration)}
          </div>
        </div>
      ) : (
        // 语音通话：头像 + 声波动画
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <Avatar
            size={72}
            icon={<UserOutlined />}
            style={{ background: 'var(--color-primary)', marginBottom: 16 }}
          />
          {/* 声波动画（5根柱子）*/}
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 5,
              height: 36,
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                style={{
                  width: 5,
                  height: '100%',
                  background: 'var(--color-primary)',
                  borderRadius: 3,
                  animation: muted ? 'none' : `wave 0.8s ease-in-out ${i * 0.12}s infinite`,
                  opacity: muted ? 0.25 : 0.85,
                }}
              />
            ))}
          </div>
          <Text type="secondary" style={{ fontSize: 14 }}>
            {formatDuration(duration)}
          </Text>
        </div>
      )}

      {/* 对方姓名 */}
      <div style={{ textAlign: 'center', marginBottom: 4 }}>
        <Text strong style={{ fontSize: 15, color: 'var(--color-text)' }}>
          {targetName}
        </Text>
      </div>
    </div>
  );

  /** ended 状态：通话结束 */
  const renderEnded = () => (
    <div style={{ textAlign: 'center', padding: '24px 0' }}>
      <Avatar
        size={64}
        icon={<UserOutlined />}
        style={{ background: '#d9d9d9', marginBottom: 16 }}
      />
      <Text strong style={{ display: 'block', color: 'var(--color-text)', marginBottom: 4 }}>
        {endReason || t('call.callEnded')}
      </Text>
      <Text type="secondary">{t('call.durationLabel', { duration: formatDuration(duration) })}</Text>
    </div>
  );

  // ---- 底部控制按钮 ----
  const renderControls = () => (
    <div style={{ display: 'flex', justifyContent: 'center', gap: 20, paddingTop: 12 }}>
      {/* 静音按钮（通话中显示）*/}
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

      {/* 摄像头开关按钮（视频通话 + 通话中显示）*/}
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

      {/* 挂断按钮（呼叫中/通话中显示）*/}
      {(callState === 'calling' || callState === 'connected') && (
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
      )}

      {/* 通话结束时灰色图标 */}
      {callState === 'ended' && (
        <div style={{ color: '#ccc', fontSize: 28 }}>
          {callType === 'video' ? <VideoCameraOutlined /> : <PhoneOutlined />}
        </div>
      )}
    </div>
  );

  return (
    <Modal
      className="call-modal"
      open={open}
      footer={null}
      closable={false}
      centered
      width="min(380px, calc(100vw - 32px))"
      styles={{
        body: {
          padding: '24px 20px 16px',
          background: 'var(--color-card, #fff)',
        },
      }}
      maskClosable={false}
    >
      {/* 通话类型标头 */}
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

      {callState === 'calling' && renderCalling()}
      {callState === 'connected' && renderConnected()}
      {callState === 'ended' && renderEnded()}

      {renderControls()}
    </Modal>
  );
};

export default VoiceVideoCallModal;
