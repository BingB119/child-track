/**
 * =============================================================================
 * chatService.ts — WebSocket 客户端 + 全局消息/信令总线
 * =============================================================================
 */

import type { ChatMessage } from '../types';
import { getWsBaseUrl } from '../utils/apiConfig';

type MessageHandler = (message: ChatMessage) => void;

export interface SignalMessage {
  type:
    | 'CALL_OFFER'
    | 'CALL_ANSWER'
    | 'CALL_ICE'
    | 'CALL_HANGUP'
    | 'CALL_REJECT'
    | 'CALL_UNAVAILABLE';
  senderId: number;
  senderName: string;
  receiverId: number;
  data: RTCSessionDescriptionInit | RTCIceCandidateInit | null;
  callType?: 'voice' | 'video';
}

type SignalHandler = (signal: SignalMessage) => void;

type PendingSignal = {
  type: SignalMessage['type'];
  receiverId: number;
  data: SignalMessage['data'];
  callType?: 'voice' | 'video';
};

const SIGNAL_TYPES = new Set([
  'CALL_OFFER',
  'CALL_ANSWER',
  'CALL_ICE',
  'CALL_HANGUP',
  'CALL_REJECT',
  'CALL_UNAVAILABLE',
]);

const HEARTBEAT_INTERVAL_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 60_000;

const globalMessageBus = {
  handlers: new Set<MessageHandler>(),
  subscribe(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  },
  emit(message: ChatMessage): void {
    this.handlers.forEach((h) => h(message));
  },
};

export { globalMessageBus };

export type ChatDeletePayload =
  | { type: 'MESSAGE_DELETE'; messageId: string; peerUserId: number }
  | { type: 'CHAT_CLEAR'; peerUserId: number };

type ChatDeleteHandler = (event: ChatDeletePayload) => void;

const CHAT_DELETE_TYPES = new Set(['MESSAGE_DELETE', 'CHAT_CLEAR']);

const globalChatDeleteBus = {
  handlers: new Set<ChatDeleteHandler>(),
  subscribe(handler: ChatDeleteHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  },
  emit(event: ChatDeletePayload): void {
    this.handlers.forEach((h) => h(event));
  },
};

export { globalChatDeleteBus };

const globalSignalBus = {
  handlers: new Set<SignalHandler>(),
  subscribe(handler: SignalHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  },
  emit(signal: SignalMessage): void {
    this.handlers.forEach((h) => h(signal));
  },
};

export { globalSignalBus };

type ConnectionHandler = (connected: boolean) => void;

class ChatWebSocket {
  private ws: WebSocket | null = null;
  private messageHandlers: MessageHandler[] = [];
  private connectionHandlers = new Set<ConnectionHandler>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private currentToken = '';
  private disconnected = false;
  private lifecycleBound = false;
  private signalQueue: PendingSignal[] = [];
  private messageQueue: Array<{ receiverId: number; content: string; type: string }> = [];
  private connectPromise: Promise<boolean> | null = null;

  private getBaseUrl(): string {
    return getWsBaseUrl();
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  onConnectionChange(handler: ConnectionHandler): () => void {
    this.connectionHandlers.add(handler);
    handler(this.isConnected());
    return () => {
      this.connectionHandlers.delete(handler);
    };
  }

  private notifyConnection(connected: boolean): void {
    this.connectionHandlers.forEach((h) => h(connected));
  }

  private bindLifecycleEvents(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;

    const resume = () => {
      if (this.disconnected || !this.currentToken) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      this.ensureConnected(this.currentToken);
    };

    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
  }

  private scheduleHeartbeatTimeout(): void {
    if (this.heartbeatTimeoutTimer) clearTimeout(this.heartbeatTimeoutTimer);
    this.heartbeatTimeoutTimer = setTimeout(() => {
      console.warn('[ChatWS] 心跳超时，强制重连');
      this.reopenSocket('heartbeat timeout');
    }, HEARTBEAT_TIMEOUT_MS);
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    this.scheduleHeartbeatTimeout();

    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      this.ws.send(JSON.stringify({ type: 'PING', ts: Date.now() }));
    }, HEARTBEAT_INTERVAL_MS);
  }

  private handlePong(): void {
    this.scheduleHeartbeatTimeout();
  }

  private detachSocket(socket: WebSocket): void {
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.onerror = null;
  }

  private teardownSocket(): void {
    this.clearHeartbeat();
    if (!this.ws) return;
    const socket = this.ws;
    this.ws = null;
    this.detachSocket(socket);
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close();
    }
  }

  private flushSignalQueue(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    while (this.signalQueue.length > 0) {
      const item = this.signalQueue.shift();
      if (!item) break;
      this.ws.send(
        JSON.stringify({
          type: item.type,
          receiverId: item.receiverId,
          data: item.data,
          callType: item.callType,
        })
      );
    }
  }

  private flushMessageQueue(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    while (this.messageQueue.length > 0) {
      const item = this.messageQueue.shift();
      if (!item) break;
      this.ws.send(JSON.stringify(item));
    }
  }

  private reopenSocket(reason: string): void {
    if (this.disconnected || !this.currentToken) return;
    console.info(`[ChatWS] 重连: ${reason}`);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownSocket();
    this.notifyConnection(false);
    this.openSocket(this.currentToken);
  }

  private openSocket(token: string): void {
    this.bindLifecycleEvents();
    this.teardownSocket();

    const ws = new WebSocket(`${this.getBaseUrl()}?token=${encodeURIComponent(token)}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      console.info('[ChatWS] 连接成功');
      this.reconnectAttempts = 0;
      this.connectPromise = null;
      this.notifyConnection(true);
      this.startHeartbeat();
      this.flushSignalQueue();
      this.flushMessageQueue();
    };

    ws.onmessage = (event: MessageEvent) => {
      if (this.ws !== ws) return;
      try {
        const parsed = JSON.parse(event.data);

        if (parsed.type === 'PONG' || parsed.type === 'PING') {
          if (parsed.type === 'PING') {
            ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
          } else {
            this.handlePong();
          }
          return;
        }

        if (SIGNAL_TYPES.has(parsed.type)) {
          globalSignalBus.emit(parsed as SignalMessage);
        } else if (CHAT_DELETE_TYPES.has(parsed.type)) {
          globalChatDeleteBus.emit(parsed as ChatDeletePayload);
        } else {
          const message = parsed as ChatMessage;
          this.messageHandlers.forEach((handler) => handler(message));
          globalMessageBus.emit(message);
        }
      } catch (e) {
        console.error('[ChatWS] 解析消息失败:', e);
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      console.info('[ChatWS] 连接断开，尝试重连..');
      this.ws = null;
      this.clearHeartbeat();
      this.connectPromise = null;
      this.notifyConnection(false);
      if (!this.disconnected) {
        this.tryReconnect();
      }
    };

    ws.onerror = () => {
      console.error('[ChatWS] 连接错误');
    };
  }

  connect(token: string): void {
    if (!token) return;

    const tokenChanged = Boolean(this.currentToken && this.currentToken !== token);
    this.currentToken = token;
    this.disconnected = false;
    this.bindLifecycleEvents();

    if (tokenChanged && this.ws) {
      this.teardownSocket();
      this.openSocket(token);
      return;
    }

    if (this.ws?.readyState === WebSocket.OPEN) return;
    if (this.ws?.readyState === WebSocket.CONNECTING) return;

    this.openSocket(token);
  }

  async waitUntilConnected(timeoutMs = 10_000): Promise<boolean> {
    if (this.isConnected()) return true;
    if (!this.currentToken) return false;

    if (!this.connectPromise) {
      this.connect(this.currentToken);
      this.connectPromise = new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(() => {
          cleanup();
          resolve(false);
        }, timeoutMs);

        const cleanup = () => {
          window.clearTimeout(timer);
          unsub();
          this.connectPromise = null;
        };

        const unsub = this.onConnectionChange((connected) => {
          if (connected) {
            cleanup();
            resolve(true);
          }
        });

        if (this.isConnected()) {
          cleanup();
          resolve(true);
        }
      });
    }

    return this.connectPromise;
  }

  ensureConnected(token?: string): void {
    const nextToken = token || this.currentToken;
    if (!nextToken || this.disconnected) return;
    this.currentToken = nextToken;

    if (this.ws?.readyState === WebSocket.OPEN) {
      return;
    }

    if (this.ws?.readyState === WebSocket.CONNECTING) {
      return;
    }

    this.reconnectAttempts = 0;
    this.openSocket(nextToken);
  }

  private tryReconnect(): void {
    if (!this.currentToken || this.disconnected) return;
    if (this.reconnectTimer) return;

    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectAttempts++;
      console.info(`[ChatWS] 重连第 ${this.reconnectAttempts} 次..`);
      this.openSocket(this.currentToken);
    }, delay);
  }

  send(message: { receiverId: number; content: string; type: string }): boolean {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      return true;
    }

    this.messageQueue.push(message);
    if (this.messageQueue.length > 50) {
      this.messageQueue = this.messageQueue.slice(-50);
    }

    if (this.currentToken) this.connect(this.currentToken);
    return false;
  }

  sendSignal(
    type: SignalMessage['type'],
    receiverId: number,
    data: SignalMessage['data'],
    callType?: 'voice' | 'video'
  ): boolean {
    const payload: PendingSignal = { type, receiverId, data, callType };

    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, receiverId, data, callType }));
      return true;
    }

    const priorityTypes = new Set(['CALL_OFFER', 'CALL_ANSWER', 'CALL_HANGUP', 'CALL_REJECT']);
    if (priorityTypes.has(type)) {
      this.signalQueue.unshift(payload);
    } else {
      this.signalQueue.push(payload);
    }

    if (this.signalQueue.length > 200) {
      this.signalQueue = this.signalQueue.slice(-200);
    }

    if (this.currentToken) {
      this.connect(this.currentToken);
    }
    return false;
  }

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.push(handler);
    return () => {
      const idx = this.messageHandlers.indexOf(handler);
      if (idx !== -1) this.messageHandlers.splice(idx, 1);
    };
  }

  disconnect(): void {
    this.disconnected = true;
    this.connectPromise = null;
    this.signalQueue = [];
    this.messageQueue = [];
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownSocket();
    this.messageHandlers = [];
    this.reconnectAttempts = 0;
    this.currentToken = '';
    this.notifyConnection(false);
  }
}

export const chatWs = new ChatWebSocket();
