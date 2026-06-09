/**
 * ============================================================
 * CaptchaModal.tsx — 滑块验证码弹窗组件
 * ============================================================
 */
import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import { Modal, App } from 'antd';
import { SafetyOutlined, CheckOutlined, RightOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

interface CaptchaModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const HANDLE_SIZE = 40;

const CaptchaModal: React.FC<CaptchaModalProps> = ({ open, onClose, onSuccess }) => {
  const { t } = useTranslation();
  const { message } = App.useApp();

  const [isDragging, setIsDragging] = useState(false);
  const [sliderPosition, setSliderPosition] = useState(0);
  const [verified, setVerified] = useState(false);
  const [trackWidth, setTrackWidth] = useState(280);

  const sliderRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef(0);
  const verifiedRef = useRef(false);

  const maxPosition = Math.max(0, trackWidth - HANDLE_SIZE);

  const measureTrack = useCallback(() => {
    const width = sliderRef.current?.getBoundingClientRect().width;
    if (width && width > 0) {
      setTrackWidth(width);
    }
  }, []);

  useLayoutEffect(() => {
    if (open) measureTrack();
  }, [open, measureTrack]);

  useEffect(() => {
    if (!open) return;
    measureTrack();
    window.addEventListener('resize', measureTrack);
    return () => window.removeEventListener('resize', measureTrack);
  }, [open, measureTrack]);

  const reset = useCallback(() => {
    setIsDragging(false);
    setSliderPosition(0);
    setVerified(false);
    verifiedRef.current = false;
  }, []);

  const completeVerify = useCallback(() => {
    if (verifiedRef.current) return;
    verifiedRef.current = true;
    setVerified(true);
    setIsDragging(false);
    setSliderPosition(maxPosition);
    message.success(t('captcha.success'));
    onSuccess();
    setTimeout(() => {
      onClose();
      reset();
    }, 500);
  }, [maxPosition, message, onClose, onSuccess, reset, t]);

  const handleStart = useCallback(
    (clientX: number) => {
      if (verifiedRef.current) return;
      measureTrack();
      setIsDragging(true);
      startXRef.current = clientX - sliderPosition;
    },
    [measureTrack, sliderPosition]
  );

  const handleMove = useCallback(
    (clientX: number) => {
      if (!isDragging || verifiedRef.current) return;
      const next = Math.max(0, Math.min(clientX - startXRef.current, maxPosition));
      setSliderPosition(next);
      if (next >= maxPosition - 4) {
        completeVerify();
      }
    },
    [completeVerify, isDragging, maxPosition]
  );

  const handleEnd = useCallback(() => {
    if (!isDragging || verifiedRef.current) return;
    setIsDragging(false);
    setSliderPosition((pos) => (pos >= maxPosition - 4 ? pos : 0));
  }, [isDragging, maxPosition]);

  useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const onMouseUp = () => handleEnd();
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        e.preventDefault();
        handleMove(e.touches[0].clientX);
      }
    };
    const onTouchEnd = () => handleEnd();

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd);

    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
    };
  }, [handleEnd, handleMove, isDragging]);

  return (
    <Modal
      title={
        <span>
          <SafetyOutlined style={{ marginRight: 8, color: '#52c41a' }} />
          {t('captcha.title')}
        </span>
      }
      open={open}
      onCancel={() => {
        reset();
        onClose();
      }}
      footer={null}
      mask={{ closable: false }}
      centered
      width="min(400px, calc(100vw - 32px))"
      className="captcha-modal"
      destroyOnHidden
    >
      <div className="captcha-modal-body">
        <p className="captcha-modal-hint">{t('captcha.hint')}</p>

        <div
          ref={sliderRef}
          className="captcha-slider-track"
          style={{
            height: HANDLE_SIZE,
            background: verified ? '#f6ffed' : '#f5f5f5',
            border: `1px solid ${verified ? '#52c41a' : '#d9d9d9'}`,
          }}
        >
          <div className={`captcha-slider-fill${verified ? ' verified' : ''}`} style={{ width: sliderPosition + HANDLE_SIZE / 2 }} />

          <div className={`captcha-slider-label${verified ? ' verified' : ''}`}>
            {verified ? t('captcha.successLabel') : t('captcha.dragHint')}
          </div>

          {!verified && (
            <div
              className="captcha-slider-handle"
              style={{ transform: `translateX(${sliderPosition}px)` }}
              onMouseDown={(e) => {
                e.preventDefault();
                handleStart(e.clientX);
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                handleStart(e.touches[0].clientX);
              }}
            >
              <RightOutlined />
            </div>
          )}

          {verified && (
            <div className="captcha-slider-handle verified">
              <CheckOutlined />
            </div>
          )}
        </div>

        <p className="captcha-modal-footer">{t('captcha.footer')}</p>
      </div>
    </Modal>
  );
};

export default CaptchaModal;
