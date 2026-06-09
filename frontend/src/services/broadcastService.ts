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

import type { Location } from '../types';

/** 频道名称 */
const CHANNEL_NAME = 'childtrack_location_channel';

/** 消息类型 */
export type BroadcastMessageType = 'LOCATION_UPDATE' | 'CHILD_ONLINE' | 'CHILD_OFFLINE';

/** 消息结构 */
export interface BroadcastMessage {
  type: BroadcastMessageType;
  childId: number;
  location?: Location;
  timestamp: number;
}

/** 回调函数类型 */
type MessageHandler = (message: BroadcastMessage) => void;

class BroadcastService {
  private channel: BroadcastChannel | null = null;
  private handlers: MessageHandler[] = [];
  private storageListener: ((e: StorageEvent) => void) | null = null;
  private useLocalStorage = false;

  constructor() {
    this.init();
  }

  /**
   * 初始化通信通道
   * 优先使用 BroadcastChannel，不支持时降级到 localStorage
   */
  private init() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event) => {
          this.handleMessage(event.data);
        };
        console.info('[Broadcast] 使用 BroadcastChannel');
      } catch {
        this.fallbackToLocalStorage();
      }
    } else {
      this.fallbackToLocalStorage();
    }
  }

  /**
   * 降级方案：使用localStorage
   * 原理：一个页面修放localStorage，其他页面触发storage 事件
   */
  private fallbackToLocalStorage() {
    this.useLocalStorage = true;
    this.storageListener = (e: StorageEvent) => {
      if (e.key === CHANNEL_NAME && e.newValue) {
        try {
          const message = JSON.parse(e.newValue);
          this.handleMessage(message);
        } catch {
          console.error('[Broadcast] 解析消息失败');
        }
      }
    };
    window.addEventListener('storage', this.storageListener);
    console.info('[Broadcast] 使用 localStorage 降级方案');
  }

  /**
   * 处理收到的消息   */
  private handleMessage(message: BroadcastMessage) {
    this.handlers.forEach((handler) => handler(message));
  }

  /**
   * 发送消息   * @param message 要发送的消息
   */
  send(message: Omit<BroadcastMessage, 'timestamp'>): void {
    const fullMessage: BroadcastMessage = {
      ...message,
      timestamp: Date.now(),
    };

    if (this.channel) {
      this.channel.postMessage(fullMessage);
    } else if (this.useLocalStorage) {
      // localStorage 方案：设置后立即删除，避免污染存储
      try {
        localStorage.setItem(CHANNEL_NAME, JSON.stringify(fullMessage));
        // 延迟删除，确保其他页面能收到事件
        setTimeout(() => {
          localStorage.removeItem(CHANNEL_NAME);
        }, 100);
      } catch {
        console.error('[Broadcast] localStorage 写入失败');
      }
    }
  }

  /**
   * 订阅消息
   * @param handler 消息处理回调
   * @returns 取消订阅函数
   */
  subscribe(handler: MessageHandler): () => void {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  /**
   * 发送位置更新消息
   * @param childId 儿童ID
   * @param location 位置信息
   */
  sendLocationUpdate(childId: number, location: Location): void {
    this.send({
      type: 'LOCATION_UPDATE',
      childId,
      location,
    });
  }

  /**
   * 发送儿童上线通知
   * @param childId 儿童ID
   */
  sendChildOnline(childId: number): void {
    this.send({
      type: 'CHILD_ONLINE',
      childId,
    });
  }

  /**
   * 发送儿童下线通知
   * @param childId 儿童ID
   */
  sendChildOffline(childId: number): void {
    this.send({
      type: 'CHILD_OFFLINE',
      childId,
    });
  }

  /**
   * 销毁服务
   */
  destroy(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (this.storageListener) {
      window.removeEventListener('storage', this.storageListener);
      this.storageListener = null;
    }
    this.handlers = [];
  }
}

// 单例导出
export const broadcastService = new BroadcastService();
