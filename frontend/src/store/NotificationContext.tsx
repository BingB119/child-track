/**
 * =============================================================================
 * NotificationContext.tsx — 聊天消息 → 铃铛 + 系统通知
 * =============================================================================
 *
 * 【答辩要点】
 *   - 订阅 chatService 的 globalMessageBus（不是直接绑 WS）
 *   - 过滤 senderId === 自己 的消息
 *   - 未读数、antd 弹条、可选 new Notification()
 *   - NotificationBell.tsx 消费 useNotification()
 * =============================================================================
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getNotificationApi } from '../utils/antdStaticApi';
import { MessageOutlined } from '@ant-design/icons';
import { globalMessageBus, globalChatDeleteBus } from '../services/chatService';
import { getActiveChatPeerId } from '../services/uiBus';
import { useAuth } from './AuthContext';
import type { ChatMessage } from '../types';
import i18n from '../i18n';

// ---- 通知数据结构 ----
export interface AppNotification {
  id: string; // 通知唯一 ID（使用消息 ID）
  message: ChatMessage; // 原始消息
  read: boolean; // 是否已读
  receivedAt: string; // 前端接收时间
}

// ---- Context 类型定义 ----
interface NotificationContextType {
  notifications: AppNotification[]; // 所有通知列表（含已读和未读）
  unreadCount: number; // 未读数量
  markRead: (id: string) => void; // 标记单条已读
  markAllRead: () => void; // 标记全部已读
  clearAll: () => void; // 清空所有通知
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

/**
 * NotificationProvider —通知 Provider
 *
 * 包裹圀App 内，订阅全局消息总线，接收所有聊天消息并管理通知状态 */
export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  // 通知列表（最多保留50 条）
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // 计算未读数量
  const unreadCount = notifications.filter((n) => !n.read).length;

  // ---- 请求浏览器通知权限 ----
  useEffect(() => {
    // 如果浏览器支持Notification API 且尚未被拒绝，请求权限
    if ('Notification' in window && Notification.permission === 'default') {
      // Notification.requestPermission是浏览器原生方法，用于向用户申请系统通知权限
      Notification.requestPermission().then((perm) => {
        console.info('[Notification] 权限状态', perm);
      });
    }
  }, []);

  // ---- 订阅全局消息总线 ----
  useEffect(() => {
    // 只有登录后才订阅（需要user.id 来过滤自己发的消息）
    if (!user) return;

    const unsubscribe = globalMessageBus.subscribe((msg) => {
      // 过滤：只处理别人发给自己的消息（排除自己发送的）
      if (msg.senderId === user.id) return;
      // 正在与该联系人聊天时不弹通知
      if (getActiveChatPeerId() === msg.senderId) return;

      // 添加到通知列表
      const newNotification: AppNotification = {
        id: msg.id,
        message: msg,
        read: false,
        receivedAt: new Date().toISOString(),
      };

      setNotifications((prev) => {
        const updated = [newNotification, ...prev];
        // 最多保留50 条通知
        return updated.slice(0, 50);
      });

      // 右上角浮窗通知（由 AntdApiBridge 注入实例，可正确消费主题）
      getNotificationApi().open({
        message: i18n.t('notify.fromMessage', { name: msg.senderName }),
        description: msg.content.length > 50 ? msg.content.slice(0, 50) + '...' : msg.content,
        icon: <MessageOutlined style={{ color: 'var(--color-primary)' }} />,
        duration: 4, // 4 秒后自动关闭
        key: `chat-${msg.id}`, // 同一消息不重复弹窗
      });

      // 发送系统级推送通知（需要浏览器权限）
      if ('Notification' in window && Notification.permission === 'granted') {
        // 页面不在前台时才发送系统通知（避免重复）
        if (document.hidden) {
          new Notification(i18n.t('notify.fromMessage', { name: msg.senderName }), {
            body: msg.content,
            icon: '/favicon.svg', // 应用图标
            tag: `chat-${msg.senderId}`, // 同一发送方合并通知
          });
        }
      }
    });

    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (!user) return;

    return globalChatDeleteBus.subscribe((event) => {
      if (event.type === 'MESSAGE_DELETE') {
        setNotifications((prev) => prev.filter((n) => n.id !== event.messageId));
      } else if (event.type === 'CHAT_CLEAR') {
        setNotifications((prev) =>
          prev.filter(
            (n) =>
              n.message.senderId !== event.peerUserId &&
              n.message.receiverId !== event.peerUserId
          )
        );
      }
    });
  }, [user]);

  // ---- 标记单条已读 ----
  const markRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  // ---- 标记全部已读 ----
  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  // ---- 清空所有通知 ----
  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        markRead,
        markAllRead,
        clearAll,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

/**
 * useNotification —消费通知 Context 的Hook
 */
export function useNotification(): NotificationContextType {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotification must be used within NotificationProvider');
  return ctx;
}

export default NotificationProvider;
