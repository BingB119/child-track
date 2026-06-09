/**
 * 在非 React 模块（如 axios 拦截器）中安全使用 Ant Design 的 message / notification。
 * 由 App 内 AntdApiBridge 注入 App.useApp() 实例，避免静态 API 无法消费主题的警告。
 */
import { message as staticMessage, notification as staticNotification } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';
import type { NotificationInstance } from 'antd/es/notification/interface';

let messageApi: MessageInstance | null = null;
let notificationApi: NotificationInstance | null = null;

export function bindAntdApis(apis: {
  message: MessageInstance;
  notification: NotificationInstance;
}): void {
  messageApi = apis.message;
  notificationApi = apis.notification;
}

export function getMessageApi(): MessageInstance {
  return messageApi ?? staticMessage;
}

export function getNotificationApi(): NotificationInstance {
  return notificationApi ?? staticNotification;
}
