/**
 * =============================================================================
 * NotificationBell.tsx — 顶栏铃铛 UI（桌面/移动统一浮窗 Popover）
 * =============================================================================
 */
import React, { useState, useEffect, useRef } from 'react';
import { Badge, Popover, Button, Typography, Avatar } from 'antd';
import {
  BellOutlined,
  CheckOutlined,
  DeleteOutlined,
  MessageOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNotification } from '../store/NotificationContext';
import { useIsMobile } from '../hooks/useIsMobile';
import { emitChatNavigate } from '../services/uiBus';

const { Text } = Typography;

const NotificationBell: React.FC = () => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { notifications, unreadCount, markRead, markAllRead, clearAll } = useNotification();
  const [open, setOpen] = useState(false);
  const [shaking, setShaking] = useState(false);
  const prevUnreadRef = useRef(0);

  useEffect(() => {
    if (unreadCount > prevUnreadRef.current) {
      setShaking(true);
      const timer = setTimeout(() => setShaking(false), 600);
      prevUnreadRef.current = unreadCount;
      return () => clearTimeout(timer);
    }
    prevUnreadRef.current = unreadCount;
  }, [unreadCount]);

  const formatTime = (isoStr: string) => {
    const d = new Date(isoStr);
    const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return t('common.justNow');
    if (diffMin < 60) return t('common.minutesAgo', { count: diffMin });
    if (diffMin < 1440) return t('common.hoursAgo', { count: Math.floor(diffMin / 60) });
    return t('common.daysAgo', { count: Math.floor(diffMin / 1440) });
  };

  const actionButtons = (
    <div className="notification-panel-actions">
      {unreadCount > 0 && (
        <Button type="text" size="small" icon={<CheckOutlined />} onClick={markAllRead}>
          {t('notify.markAllRead')}
        </Button>
      )}
      {notifications.length > 0 && (
        <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={clearAll}>
          {t('notify.clearAll')}
        </Button>
      )}
    </div>
  );

  const notificationBody = notifications.length === 0 ? (
    <div className="notification-empty-state">
      <div className="notification-empty-icon">
        <BellOutlined />
      </div>
      <Text strong style={{ fontSize: 15 }}>
        {t('notify.emptyTitle')}
      </Text>
      <Text type="secondary" style={{ fontSize: 13, textAlign: 'center' }}>
        {t('notify.empty')}
      </Text>
    </div>
  ) : (
    <div className="notification-panel-list">
      {notifications.slice(0, 20).map((notif) => (
        <button
          key={notif.id}
          type="button"
          className={`notification-item${notif.read ? '' : ' unread'}`}
          onClick={() => {
            if (!notif.read) markRead(notif.id);
            setOpen(false);
            emitChatNavigate(notif.message.senderId, notif.message.senderName);
          }}
        >
          <Avatar
            size={40}
            icon={<MessageOutlined />}
            style={{
              background: notif.read ? 'var(--color-border)' : 'var(--color-primary)',
              flexShrink: 0,
            }}
          />
          <div className="notification-item-main">
            <div className="notification-item-top">
              <Text strong ellipsis className="notification-item-name">
                {notif.message.senderName}
              </Text>
              <Text type="secondary" className="notification-item-time">
                {formatTime(notif.receivedAt)}
              </Text>
            </div>
            <Text type="secondary" className="notification-item-content">
              {notif.message.content}
            </Text>
          </div>
          {!notif.read && <span className="notification-item-dot" aria-hidden />}
        </button>
      ))}
    </div>
  );

  const panelContent = (
    <div className="notification-panel">
      <div className="notification-panel-header">
        <div className="notification-panel-title-wrap">
          <span className="notification-panel-title-icon">
            <BellOutlined />
          </span>
          <div>
            <Text strong className="notification-panel-title">
              {t('notify.title')}
            </Text>
            {unreadCount > 0 && (
              <Text type="secondary" className="notification-panel-subtitle">
                {t('notify.unreadCount', { count: unreadCount })}
              </Text>
            )}
          </div>
        </div>
        {actionButtons}
      </div>
      {notificationBody}
    </div>
  );

  return (
    <Popover
      classNames={{ root: isMobile ? 'notification-popover notification-popover-mobile' : 'notification-popover' }}
      content={panelContent}
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement={isMobile ? 'bottom' : 'bottomRight'}
      arrow={false}
    >
      <span className="notification-bell-trigger" role="button" tabIndex={0} aria-label={t('notify.title')}>
        <Badge count={unreadCount} overflowCount={99} size="small">
          <BellOutlined
            className={shaking ? 'bell-animate' : ''}
            style={{ fontSize: 20, cursor: 'pointer', color: 'var(--color-text)', padding: '4px 8px' }}
          />
        </Badge>
      </span>
    </Popover>
  );
};

export default NotificationBell;
