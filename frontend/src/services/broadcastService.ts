/**
 * BroadcastChannel 服务 —跨页面实时通信
 *
 * 用途：
 * 1. 儿童端上报位置后，家长端页面实时收到更新通知
 * 2. 支持多标签页/多窗口之间的实时消息同步
 *
 * 原理：
 * BroadcastChannel API 允许同源的不同页面（标签页、窗口、iframe）之间
 * 进行双向通信，无需 WebSocket 或轮询】 *
 * 兼容性：Chrome 54+, Firefox 38+, Safari 15.4+
 * 不兼容时自务降级到localStorage 方案
 */

// 导入 type { Location } from '../types';
import type { Location } from '../types';

/** 频道名称 */
// 声明 CHANNEL_NAME
const CHANNEL_NAME = 'childtrack_location_channel';

/** 消息类型 */
// 导出 type BroadcastMessageType = 'LOCATION_UPDATE' | 
export type BroadcastMessageType = 'LOCATION_UPDATE' | 'CHILD_ONLINE' | 'CHILD_OFFLINE';

/** 消息结构 */
// 导出 interface BroadcastMessage {
export interface BroadcastMessage {
  // 执行 type: BroadcastMessageType;
  type: BroadcastMessageType;
  // 执行 childId: number;
  childId: number;
  // 执行 location?: Location;
  location?: Location;
  // 执行 timestamp: number;
  timestamp: number;
// 结束代码块
}

/** 回调函数类型 */
// 执行 type MessageHandler = (message: BroadcastM…
type MessageHandler = (message: BroadcastMessage) => void;

// 执行 class BroadcastService {
class BroadcastService {
  // 执行 private channel: BroadcastChannel | null =…
  private channel: BroadcastChannel | null = null;
  // 执行 private handlers: MessageHandler[] = [];
  private handlers: MessageHandler[] = [];
  // 执行 private storageListener: ((e: StorageEvent…
  private storageListener: ((e: StorageEvent) => void) | null = null;
  // 执行 private useLocalStorage = false;
  private useLocalStorage = false;

  // 执行 constructor() {
  constructor() {
    // 执行 this.init();
    this.init();
  // 结束代码块
  }

  /**
   * 初始化通信通道
   * 优先使用 BroadcastChannel，不支持时降级到 localStorage
   */
  // 执行 private init() {
  private init() {
    // 条件判断
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      // try
      try {
        // 执行 this.channel = new BroadcastChannel(CHANNE…
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        // 执行 this.channel.onmessage = (event) => {
        this.channel.onmessage = (event) => {
          // 执行 this.handleMessage(event.data);
          this.handleMessage(event.data);
        // 结束代码块
        };
        // 日志
        console.info('[Broadcast] 使用 BroadcastChannel');
      // 执行 } catch {
      } catch {
        // 执行 this.fallbackToLocalStorage();
        this.fallbackToLocalStorage();
      // 结束代码块
      }
    // 执行 } else {
    } else {
      // 执行 this.fallbackToLocalStorage();
      this.fallbackToLocalStorage();
    // 结束代码块
    }
  // 结束代码块
  }

  /**
   * 降级方案：使用localStorage
   * 原理：一个页面修放localStorage，其他页面触发storage 事件
   */
  // 执行 private fallbackToLocalStorage() {
  private fallbackToLocalStorage() {
    // 执行 this.useLocalStorage = true;
    this.useLocalStorage = true;
    // 执行 this.storageListener = (e: StorageEvent) =…
    this.storageListener = (e: StorageEvent) => {
      // 条件判断
      if (e.key === CHANNEL_NAME && e.newValue) {
        // try
        try {
          // 声明 message
          const message = JSON.parse(e.newValue);
          // 执行 this.handleMessage(message);
          this.handleMessage(message);
        // 执行 } catch {
        } catch {
          // 日志
          console.error('[Broadcast] 解析消息失败');
        // 结束代码块
        }
      // 结束代码块
      }
    // 结束代码块
    };
    // 执行 window.addEventListener('storage', this.st…
    window.addEventListener('storage', this.storageListener);
    // 日志
    console.info('[Broadcast] 使用 localStorage 降级方案');
  // 结束代码块
  }

  /**
   * 处理收到的消息   */
  // 执行 private handleMessage(message: BroadcastMe…
  private handleMessage(message: BroadcastMessage) {
    // 执行 this.handlers.forEach((handler) => handler…
    this.handlers.forEach((handler) => handler(message));
  // 结束代码块
  }

  /**
   * 发送消息   * @param message 要发送的消息
   */
  // 执行 send(message: Omit<BroadcastMessage, 'time…
  send(message: Omit<BroadcastMessage, 'timestamp'>): void {
    // 声明 fullMessage
    const fullMessage: BroadcastMessage = {
      // 执行 ...message,
      ...message,
      // 执行 timestamp: Date.now(),
      timestamp: Date.now(),
    // 结束代码块
    };

    // 条件判断
    if (this.channel) {
      // 执行 this.channel.postMessage(fullMessage);
      this.channel.postMessage(fullMessage);
    // 否则若
    } else if (this.useLocalStorage) {
      // localStorage 方案：设置后立即删除，避免污染存储
      try {
        // 执行 localStorage.setItem(CHANNEL_NAME, JSON.st…
        localStorage.setItem(CHANNEL_NAME, JSON.stringify(fullMessage));
        // 延迟删除，确保其他页面能收到事件
        setTimeout(() => {
          // 执行 localStorage.removeItem(CHANNEL_NAME);
          localStorage.removeItem(CHANNEL_NAME);
        // 执行 }, 100);
        }, 100);
      // 执行 } catch {
      } catch {
        // 日志
        console.error('[Broadcast] localStorage 写入失败');
      // 结束代码块
      }
    // 结束代码块
    }
  // 结束代码块
  }

  /**
   * 订阅消息
   * @param handler 消息处理回调
   * @returns 取消订阅函数
   */
  // 执行 subscribe(handler: MessageHandler): () => …
  subscribe(handler: MessageHandler): () => void {
    // 执行 this.handlers.push(handler);
    this.handlers.push(handler);
    // 返回
    return () => {
      // 执行 this.handlers = this.handlers.filter((h) =…
      this.handlers = this.handlers.filter((h) => h !== handler);
    // 结束代码块
    };
  // 结束代码块
  }

  /**
   * 发送位置更新消息
   * @param childId 儿童ID
   * @param location 位置信息
   */
  // 执行 sendLocationUpdate(childId: number, locati…
  sendLocationUpdate(childId: number, location: Location): void {
    // 执行 this.send({
    this.send({
      // 执行 type: 'LOCATION_UPDATE',
      type: 'LOCATION_UPDATE',
      // 执行 childId,
      childId,
      // 执行 location,
      location,
    // 结束代码块
    });
  // 结束代码块
  }

  /**
   * 发送儿童上线通知
   * @param childId 儿童ID
   */
  // 执行 sendChildOnline(childId: number): void {
  sendChildOnline(childId: number): void {
    // 执行 this.send({
    this.send({
      // 执行 type: 'CHILD_ONLINE',
      type: 'CHILD_ONLINE',
      // 执行 childId,
      childId,
    // 结束代码块
    });
  // 结束代码块
  }

  /**
   * 发送儿童下线通知
   * @param childId 儿童ID
   */
  // 执行 sendChildOffline(childId: number): void {
  sendChildOffline(childId: number): void {
    // 执行 this.send({
    this.send({
      // 执行 type: 'CHILD_OFFLINE',
      type: 'CHILD_OFFLINE',
      // 执行 childId,
      childId,
    // 结束代码块
    });
  // 结束代码块
  }

  /**
   * 销毁服务
   */
  // 执行 destroy(): void {
  destroy(): void {
    // 条件判断
    if (this.channel) {
      // 执行 this.channel.close();
      this.channel.close();
      // 执行 this.channel = null;
      this.channel = null;
    // 结束代码块
    }
    // 条件判断
    if (this.storageListener) {
      // 执行 window.removeEventListener('storage', this…
      window.removeEventListener('storage', this.storageListener);
      // 执行 this.storageListener = null;
      this.storageListener = null;
    // 结束代码块
    }
    // 执行 this.handlers = [];
    this.handlers = [];
  // 结束代码块
  }
// 结束代码块
}

// 单例导出
export const broadcastService = new BroadcastService();
