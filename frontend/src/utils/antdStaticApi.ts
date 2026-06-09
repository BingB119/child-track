/**
 * 在非 React 模块（如 axios 拦截器）中安全使用 Ant Design 的 message / notification。
 * 由 App 内 AntdApiBridge 注入 App.useApp() 实例，避免静态 API 无法消费主题的警告。
 */
// 导入 { message as staticMessage, notification as staticNotifica
import { message as staticMessage, notification as staticNotification } from 'antd';
// 导入 type { MessageInstance } from 'antd/es/message/interface';
import type { MessageInstance } from 'antd/es/message/interface';
// 导入 type { NotificationInstance } from 'antd/es/notification/i
import type { NotificationInstance } from 'antd/es/notification/interface';

// 声明 messageApi
let messageApi: MessageInstance | null = null;
// 声明 notificationApi
let notificationApi: NotificationInstance | null = null;

// 导出 function bindAntdApis(apis: {
export function bindAntdApis(apis: {
  // 执行 message: MessageInstance;
  message: MessageInstance;
  // 执行 notification: NotificationInstance;
  notification: NotificationInstance;
// 执行 }): void {
}): void {
  // 执行 messageApi = apis.message;
  messageApi = apis.message;
  // 执行 notificationApi = apis.notification;
  notificationApi = apis.notification;
// 结束代码块
}

// 导出 function getMessageApi(): MessageInstance {
export function getMessageApi(): MessageInstance {
  // 返回
  return messageApi ?? staticMessage;
// 结束代码块
}

// 导出 function getNotificationApi(): NotificationInsta
export function getNotificationApi(): NotificationInstance {
  // 返回
  return notificationApi ?? staticNotification;
// 结束代码块
}
