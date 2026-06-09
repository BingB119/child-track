/**
 * =============================================================================
 * chatService.ts — WebSocket 客户端 + 全局消息/信令总线
 * =============================================================================
 */

// 导入 type { ChatMessage } from '../types';
import type { ChatMessage } from '../types';
// 导入 { getWsBaseUrl } from '../utils/apiConfig';
import { getWsBaseUrl } from '../utils/apiConfig';

// 执行 type MessageHandler = (message: ChatMessag…
type MessageHandler = (message: ChatMessage) => void;

// 导出 interface SignalMessage {
export interface SignalMessage {
  // 执行 type:
  type:
    // 执行 | 'CALL_OFFER'
    | 'CALL_OFFER'
    // 执行 | 'CALL_ANSWER'
    | 'CALL_ANSWER'
    // 执行 | 'CALL_ICE'
    | 'CALL_ICE'
    // 执行 | 'CALL_HANGUP'
    | 'CALL_HANGUP'
    // 执行 | 'CALL_REJECT'
    | 'CALL_REJECT'
    // 执行 | 'CALL_UNAVAILABLE';
    | 'CALL_UNAVAILABLE';
  // 执行 senderId: number;
  senderId: number;
  // 执行 senderName: string;
  senderName: string;
  // 执行 receiverId: number;
  receiverId: number;
  // 执行 data: RTCSessionDescriptionInit | RTCIceCa…
  data: RTCSessionDescriptionInit | RTCIceCandidateInit | null;
  // 执行 callType?: 'voice' | 'video';
  callType?: 'voice' | 'video';
// 结束代码块
}

// 执行 type SignalHandler = (signal: SignalMessag…
type SignalHandler = (signal: SignalMessage) => void;

// 执行 type PendingSignal = {
type PendingSignal = {
  // 执行 type: SignalMessage['type'];
  type: SignalMessage['type'];
  // 执行 receiverId: number;
  receiverId: number;
  // 执行 data: SignalMessage['data'];
  data: SignalMessage['data'];
  // 执行 callType?: 'voice' | 'video';
  callType?: 'voice' | 'video';
// 结束代码块
};

// 声明 SIGNAL_TYPES
const SIGNAL_TYPES = new Set([
  // 执行 'CALL_OFFER',
  'CALL_OFFER',
  // 执行 'CALL_ANSWER',
  'CALL_ANSWER',
  // 执行 'CALL_ICE',
  'CALL_ICE',
  // 执行 'CALL_HANGUP',
  'CALL_HANGUP',
  // 执行 'CALL_REJECT',
  'CALL_REJECT',
  // 执行 'CALL_UNAVAILABLE',
  'CALL_UNAVAILABLE',
// 执行 ]);
]);

// 声明 HEARTBEAT_INTERVAL_MS
const HEARTBEAT_INTERVAL_MS = 25_000;
// 声明 HEARTBEAT_TIMEOUT_MS
const HEARTBEAT_TIMEOUT_MS = 60_000;

// 声明 globalMessageBus
const globalMessageBus = {
  // 执行 handlers: new Set<MessageHandler>(),
  handlers: new Set<MessageHandler>(),
  // 执行 subscribe(handler: MessageHandler): () => …
  subscribe(handler: MessageHandler): () => void {
    // 执行 this.handlers.add(handler);
    this.handlers.add(handler);
    // 返回
    return () => {
      // 执行 this.handlers.delete(handler);
      this.handlers.delete(handler);
    // 结束代码块
    };
  // 结束代码块
  },
  // 执行 emit(message: ChatMessage): void {
  emit(message: ChatMessage): void {
    // 执行 this.handlers.forEach((h) => h(message));
    this.handlers.forEach((h) => h(message));
  // 结束代码块
  },
// 结束代码块
};

// 导出 { globalMessageBus };
export { globalMessageBus };

// 导出 type ChatDeletePayload =
export type ChatDeletePayload =
  // 执行 | { type: 'MESSAGE_DELETE'; messageId: str…
  | { type: 'MESSAGE_DELETE'; messageId: string; peerUserId: number }
  // 执行 | { type: 'CHAT_CLEAR'; peerUserId: number…
  | { type: 'CHAT_CLEAR'; peerUserId: number };

// 执行 type ChatDeleteHandler = (event: ChatDelet…
type ChatDeleteHandler = (event: ChatDeletePayload) => void;

// 声明 CHAT_DELETE_TYPES
const CHAT_DELETE_TYPES = new Set(['MESSAGE_DELETE', 'CHAT_CLEAR']);

// 声明 globalChatDeleteBus
const globalChatDeleteBus = {
  // 执行 handlers: new Set<ChatDeleteHandler>(),
  handlers: new Set<ChatDeleteHandler>(),
  // 执行 subscribe(handler: ChatDeleteHandler): () …
  subscribe(handler: ChatDeleteHandler): () => void {
    // 执行 this.handlers.add(handler);
    this.handlers.add(handler);
    // 返回
    return () => {
      // 执行 this.handlers.delete(handler);
      this.handlers.delete(handler);
    // 结束代码块
    };
  // 结束代码块
  },
  // 执行 emit(event: ChatDeletePayload): void {
  emit(event: ChatDeletePayload): void {
    // 执行 this.handlers.forEach((h) => h(event));
    this.handlers.forEach((h) => h(event));
  // 结束代码块
  },
// 结束代码块
};

// 导出 { globalChatDeleteBus };
export { globalChatDeleteBus };

// 声明 globalSignalBus
const globalSignalBus = {
  // 执行 handlers: new Set<SignalHandler>(),
  handlers: new Set<SignalHandler>(),
  // 执行 subscribe(handler: SignalHandler): () => v…
  subscribe(handler: SignalHandler): () => void {
    // 执行 this.handlers.add(handler);
    this.handlers.add(handler);
    // 返回
    return () => {
      // 执行 this.handlers.delete(handler);
      this.handlers.delete(handler);
    // 结束代码块
    };
  // 结束代码块
  },
  // 执行 emit(signal: SignalMessage): void {
  emit(signal: SignalMessage): void {
    // 执行 this.handlers.forEach((h) => h(signal));
    this.handlers.forEach((h) => h(signal));
  // 结束代码块
  },
// 结束代码块
};

// 导出 { globalSignalBus };
export { globalSignalBus };

// 执行 type ConnectionHandler = (connected: boole…
type ConnectionHandler = (connected: boolean) => void;

// 执行 class ChatWebSocket {
class ChatWebSocket {
  // 执行 private ws: WebSocket | null = null;
  private ws: WebSocket | null = null;
  // 执行 private messageHandlers: MessageHandler[] …
  private messageHandlers: MessageHandler[] = [];
  // 执行 private connectionHandlers = new Set<Conne…
  private connectionHandlers = new Set<ConnectionHandler>();
  // 执行 private reconnectTimer: ReturnType<typeof …
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  // 执行 private heartbeatTimer: ReturnType<typeof …
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  // 执行 private heartbeatTimeoutTimer: ReturnType<…
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  // 执行 private reconnectAttempts = 0;
  private reconnectAttempts = 0;
  // 执行 private currentToken = '';
  private currentToken = '';
  // 执行 private disconnected = false;
  private disconnected = false;
  // 执行 private lifecycleBound = false;
  private lifecycleBound = false;
  // 执行 private signalQueue: PendingSignal[] = [];
  private signalQueue: PendingSignal[] = [];
  // 执行 private messageQueue: Array<{ receiverId: …
  private messageQueue: Array<{ receiverId: number; content: string; type: string }> = [];
  // 执行 private connectPromise: Promise<boolean> |…
  private connectPromise: Promise<boolean> | null = null;

  // 执行 private getBaseUrl(): string {
  private getBaseUrl(): string {
    // 返回
    return getWsBaseUrl();
  // 结束代码块
  }

  // 执行 isConnected(): boolean {
  isConnected(): boolean {
    // 返回
    return this.ws?.readyState === WebSocket.OPEN;
  // 结束代码块
  }

  // 执行 onConnectionChange(handler: ConnectionHand…
  onConnectionChange(handler: ConnectionHandler): () => void {
    // 执行 this.connectionHandlers.add(handler);
    this.connectionHandlers.add(handler);
    // 执行 handler(this.isConnected());
    handler(this.isConnected());
    // 返回
    return () => {
      // 执行 this.connectionHandlers.delete(handler);
      this.connectionHandlers.delete(handler);
    // 结束代码块
    };
  // 结束代码块
  }

  // 执行 private notifyConnection(connected: boolea…
  private notifyConnection(connected: boolean): void {
    // 执行 this.connectionHandlers.forEach((h) => h(c…
    this.connectionHandlers.forEach((h) => h(connected));
  // 结束代码块
  }

  // 执行 private bindLifecycleEvents(): void {
  private bindLifecycleEvents(): void {
    // 条件判断
    if (this.lifecycleBound || typeof window === 'undefined') return;
    // 执行 this.lifecycleBound = true;
    this.lifecycleBound = true;

    // 声明 resume
    const resume = () => {
      // 条件判断
      if (this.disconnected || !this.currentToken) return;
      // 条件判断
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      // 执行 this.ensureConnected(this.currentToken);
      this.ensureConnected(this.currentToken);
    // 结束代码块
    };

    // 执行 document.addEventListener('visibilitychang…
    document.addEventListener('visibilitychange', resume);
    // 执行 window.addEventListener('online', resume);
    window.addEventListener('online', resume);
  // 结束代码块
  }

  // 执行 private clearHeartbeat(): void {
  private clearHeartbeat(): void {
    // 条件判断
    if (this.heartbeatTimer) {
      // 执行 clearInterval(this.heartbeatTimer);
      clearInterval(this.heartbeatTimer);
      // 执行 this.heartbeatTimer = null;
      this.heartbeatTimer = null;
    // 结束代码块
    }
    // 条件判断
    if (this.heartbeatTimeoutTimer) {
      // 执行 clearTimeout(this.heartbeatTimeoutTimer);
      clearTimeout(this.heartbeatTimeoutTimer);
      // 执行 this.heartbeatTimeoutTimer = null;
      this.heartbeatTimeoutTimer = null;
    // 结束代码块
    }
  // 结束代码块
  }

  // 执行 private scheduleHeartbeatTimeout(): void {
  private scheduleHeartbeatTimeout(): void {
    // 条件判断
    if (this.heartbeatTimeoutTimer) clearTimeout(this.heartbeatTimeoutTimer);
    // 执行 this.heartbeatTimeoutTimer = setTimeout(()…
    this.heartbeatTimeoutTimer = setTimeout(() => {
      // 日志
      console.warn('[ChatWS] 心跳超时，强制重连');
      // 执行 this.reopenSocket('heartbeat timeout');
      this.reopenSocket('heartbeat timeout');
    // 执行 }, HEARTBEAT_TIMEOUT_MS);
    }, HEARTBEAT_TIMEOUT_MS);
  // 结束代码块
  }

  // 执行 private startHeartbeat(): void {
  private startHeartbeat(): void {
    // 执行 this.clearHeartbeat();
    this.clearHeartbeat();
    // 执行 this.scheduleHeartbeatTimeout();
    this.scheduleHeartbeatTimeout();

    // 执行 this.heartbeatTimer = setInterval(() => {
    this.heartbeatTimer = setInterval(() => {
      // 条件判断
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      // 执行 this.ws.send(JSON.stringify({ type: 'PING'…
      this.ws.send(JSON.stringify({ type: 'PING', ts: Date.now() }));
    // 执行 }, HEARTBEAT_INTERVAL_MS);
    }, HEARTBEAT_INTERVAL_MS);
  // 结束代码块
  }

  // 执行 private handlePong(): void {
  private handlePong(): void {
    // 执行 this.scheduleHeartbeatTimeout();
    this.scheduleHeartbeatTimeout();
  // 结束代码块
  }

  // 执行 private detachSocket(socket: WebSocket): v…
  private detachSocket(socket: WebSocket): void {
    // 执行 socket.onopen = null;
    socket.onopen = null;
    // 执行 socket.onmessage = null;
    socket.onmessage = null;
    // 执行 socket.onclose = null;
    socket.onclose = null;
    // 执行 socket.onerror = null;
    socket.onerror = null;
  // 结束代码块
  }

  // 执行 private teardownSocket(): void {
  private teardownSocket(): void {
    // 执行 this.clearHeartbeat();
    this.clearHeartbeat();
    // 条件判断
    if (!this.ws) return;
    // 声明 socket
    const socket = this.ws;
    // 执行 this.ws = null;
    this.ws = null;
    // 执行 this.detachSocket(socket);
    this.detachSocket(socket);
    // 条件判断
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      // 执行 socket.close();
      socket.close();
    // 结束代码块
    }
  // 结束代码块
  }

  // 执行 private flushSignalQueue(): void {
  private flushSignalQueue(): void {
    // 条件判断
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // 循环
    while (this.signalQueue.length > 0) {
      // 声明 item
      const item = this.signalQueue.shift();
      // 条件判断
      if (!item) break;
      // 执行 this.ws.send(
      this.ws.send(
        // 执行 JSON.stringify({
        JSON.stringify({
          // 执行 type: item.type,
          type: item.type,
          // 执行 receiverId: item.receiverId,
          receiverId: item.receiverId,
          // 执行 data: item.data,
          data: item.data,
          // 执行 callType: item.callType,
          callType: item.callType,
        // 执行 })
        })
      // 执行 );
      );
    // 结束代码块
    }
  // 结束代码块
  }

  // 执行 private flushMessageQueue(): void {
  private flushMessageQueue(): void {
    // 条件判断
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // 循环
    while (this.messageQueue.length > 0) {
      // 声明 item
      const item = this.messageQueue.shift();
      // 条件判断
      if (!item) break;
      // 执行 this.ws.send(JSON.stringify(item));
      this.ws.send(JSON.stringify(item));
    // 结束代码块
    }
  // 结束代码块
  }

  // 执行 private reopenSocket(reason: string): void…
  private reopenSocket(reason: string): void {
    // 条件判断
    if (this.disconnected || !this.currentToken) return;
    // 日志
    console.info(`[ChatWS] 重连: ${reason}`);
    // 条件判断
    if (this.reconnectTimer) {
      // 执行 clearTimeout(this.reconnectTimer);
      clearTimeout(this.reconnectTimer);
      // 执行 this.reconnectTimer = null;
      this.reconnectTimer = null;
    // 结束代码块
    }
    // 执行 this.teardownSocket();
    this.teardownSocket();
    // 执行 this.notifyConnection(false);
    this.notifyConnection(false);
    // 执行 this.openSocket(this.currentToken);
    this.openSocket(this.currentToken);
  // 结束代码块
  }

  // 执行 private openSocket(token: string): void {
  private openSocket(token: string): void {
    // 执行 this.bindLifecycleEvents();
    this.bindLifecycleEvents();
    // 执行 this.teardownSocket();
    this.teardownSocket();

    // 声明 ws
    const ws = new WebSocket(`${this.getBaseUrl()}?token=${encodeURIComponent(token)}`);
    // 执行 this.ws = ws;
    this.ws = ws;

    // 执行 ws.onopen = () => {
    ws.onopen = () => {
      // 条件判断
      if (this.ws !== ws) return;
      // 日志
      console.info('[ChatWS] 连接成功');
      // 执行 this.reconnectAttempts = 0;
      this.reconnectAttempts = 0;
      // 执行 this.connectPromise = null;
      this.connectPromise = null;
      // 执行 this.notifyConnection(true);
      this.notifyConnection(true);
      // 执行 this.startHeartbeat();
      this.startHeartbeat();
      // 执行 this.flushSignalQueue();
      this.flushSignalQueue();
      // 执行 this.flushMessageQueue();
      this.flushMessageQueue();
    // 结束代码块
    };

    // 执行 ws.onmessage = (event: MessageEvent) => {
    ws.onmessage = (event: MessageEvent) => {
      // 条件判断
      if (this.ws !== ws) return;
      // try
      try {
        // 声明 parsed
        const parsed = JSON.parse(event.data);

        // 条件判断
        if (parsed.type === 'PONG' || parsed.type === 'PING') {
          // 条件判断
          if (parsed.type === 'PING') {
            // 执行 ws.send(JSON.stringify({ type: 'PONG', ts:…
            ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
          // 执行 } else {
          } else {
            // 执行 this.handlePong();
            this.handlePong();
          // 结束代码块
          }
          // 返回
          return;
        // 结束代码块
        }

        // 条件判断
        if (SIGNAL_TYPES.has(parsed.type)) {
          // 执行 globalSignalBus.emit(parsed as SignalMessa…
          globalSignalBus.emit(parsed as SignalMessage);
        // 否则若
        } else if (CHAT_DELETE_TYPES.has(parsed.type)) {
          // 执行 globalChatDeleteBus.emit(parsed as ChatDel…
          globalChatDeleteBus.emit(parsed as ChatDeletePayload);
        // 执行 } else {
        } else {
          // 声明 message
          const message = parsed as ChatMessage;
          // 执行 this.messageHandlers.forEach((handler) => …
          this.messageHandlers.forEach((handler) => handler(message));
          // 执行 globalMessageBus.emit(message);
          globalMessageBus.emit(message);
        // 结束代码块
        }
      // 执行 } catch (e) {
      } catch (e) {
        // 日志
        console.error('[ChatWS] 解析消息失败:', e);
      // 结束代码块
      }
    // 结束代码块
    };

    // 执行 ws.onclose = () => {
    ws.onclose = () => {
      // 条件判断
      if (this.ws !== ws) return;
      // 日志
      console.info('[ChatWS] 连接断开，尝试重连..');
      // 执行 this.ws = null;
      this.ws = null;
      // 执行 this.clearHeartbeat();
      this.clearHeartbeat();
      // 执行 this.connectPromise = null;
      this.connectPromise = null;
      // 执行 this.notifyConnection(false);
      this.notifyConnection(false);
      // 条件判断
      if (!this.disconnected) {
        // 执行 this.tryReconnect();
        this.tryReconnect();
      // 结束代码块
      }
    // 结束代码块
    };

    // 执行 ws.onerror = () => {
    ws.onerror = () => {
      // 日志
      console.error('[ChatWS] 连接错误');
    // 结束代码块
    };
  // 结束代码块
  }

  // 执行 connect(token: string): void {
  connect(token: string): void {
    // 条件判断
    if (!token) return;

    // 声明 tokenChanged
    const tokenChanged = Boolean(this.currentToken && this.currentToken !== token);
    // 执行 this.currentToken = token;
    this.currentToken = token;
    // 执行 this.disconnected = false;
    this.disconnected = false;
    // 执行 this.bindLifecycleEvents();
    this.bindLifecycleEvents();

    // 条件判断
    if (tokenChanged && this.ws) {
      // 执行 this.teardownSocket();
      this.teardownSocket();
      // 执行 this.openSocket(token);
      this.openSocket(token);
      // 返回
      return;
    // 结束代码块
    }

    // 条件判断
    if (this.ws?.readyState === WebSocket.OPEN) return;
    // 条件判断
    if (this.ws?.readyState === WebSocket.CONNECTING) return;

    // 执行 this.openSocket(token);
    this.openSocket(token);
  // 结束代码块
  }

  // 执行 async waitUntilConnected(timeoutMs = 10_00…
  async waitUntilConnected(timeoutMs = 10_000): Promise<boolean> {
    // 条件判断
    if (this.isConnected()) return true;
    // 条件判断
    if (!this.currentToken) return false;

    // 条件判断
    if (!this.connectPromise) {
      // 执行 this.connect(this.currentToken);
      this.connect(this.currentToken);
      // 执行 this.connectPromise = new Promise<boolean>…
      this.connectPromise = new Promise<boolean>((resolve) => {
        // 声明 timer
        const timer = window.setTimeout(() => {
          // 执行 cleanup();
          cleanup();
          // 执行 resolve(false);
          resolve(false);
        // 执行 }, timeoutMs);
        }, timeoutMs);

        // 声明 cleanup
        const cleanup = () => {
          // 执行 window.clearTimeout(timer);
          window.clearTimeout(timer);
          // 执行 unsub();
          unsub();
          // 执行 this.connectPromise = null;
          this.connectPromise = null;
        // 结束代码块
        };

        // 声明 unsub
        const unsub = this.onConnectionChange((connected) => {
          // 条件判断
          if (connected) {
            // 执行 cleanup();
            cleanup();
            // 执行 resolve(true);
            resolve(true);
          // 结束代码块
          }
        // 结束代码块
        });

        // 条件判断
        if (this.isConnected()) {
          // 执行 cleanup();
          cleanup();
          // 执行 resolve(true);
          resolve(true);
        // 结束代码块
        }
      // 结束代码块
      });
    // 结束代码块
    }

    // 返回
    return this.connectPromise;
  // 结束代码块
  }

  // 执行 ensureConnected(token?: string): void {
  ensureConnected(token?: string): void {
    // 声明 nextToken
    const nextToken = token || this.currentToken;
    // 条件判断
    if (!nextToken || this.disconnected) return;
    // 执行 this.currentToken = nextToken;
    this.currentToken = nextToken;

    // 条件判断
    if (this.ws?.readyState === WebSocket.OPEN) {
      // 返回
      return;
    // 结束代码块
    }

    // 条件判断
    if (this.ws?.readyState === WebSocket.CONNECTING) {
      // 返回
      return;
    // 结束代码块
    }

    // 执行 this.reconnectAttempts = 0;
    this.reconnectAttempts = 0;
    // 执行 this.openSocket(nextToken);
    this.openSocket(nextToken);
  // 结束代码块
  }

  // 执行 private tryReconnect(): void {
  private tryReconnect(): void {
    // 条件判断
    if (!this.currentToken || this.disconnected) return;
    // 条件判断
    if (this.reconnectTimer) return;

    // 声明 delay
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    // 执行 this.reconnectTimer = setTimeout(() => {
    this.reconnectTimer = setTimeout(() => {
      // 执行 this.reconnectTimer = null;
      this.reconnectTimer = null;
      // 执行 this.reconnectAttempts++;
      this.reconnectAttempts++;
      // 日志
      console.info(`[ChatWS] 重连第 ${this.reconnectAttempts} 次..`);
      // 执行 this.openSocket(this.currentToken);
      this.openSocket(this.currentToken);
    // 执行 }, delay);
    }, delay);
  // 结束代码块
  }

  // 执行 send(message: { receiverId: number; conten…
  send(message: { receiverId: number; content: string; type: string }): boolean {
    // 条件判断
    if (this.ws?.readyState === WebSocket.OPEN) {
      // 执行 this.ws.send(JSON.stringify(message));
      this.ws.send(JSON.stringify(message));
      // 返回
      return true;
    // 结束代码块
    }

    // 执行 this.messageQueue.push(message);
    this.messageQueue.push(message);
    // 条件判断
    if (this.messageQueue.length > 50) {
      // 执行 this.messageQueue = this.messageQueue.slic…
      this.messageQueue = this.messageQueue.slice(-50);
    // 结束代码块
    }

    // 条件判断
    if (this.currentToken) this.connect(this.currentToken);
    // 返回
    return false;
  // 结束代码块
  }

  // 执行 sendSignal(
  sendSignal(
    // 执行 type: SignalMessage['type'],
    type: SignalMessage['type'],
    // 执行 receiverId: number,
    receiverId: number,
    // 执行 data: SignalMessage['data'],
    data: SignalMessage['data'],
    // 执行 callType?: 'voice' | 'video'
    callType?: 'voice' | 'video'
  // 执行 ): boolean {
  ): boolean {
    // 声明 payload
    const payload: PendingSignal = { type, receiverId, data, callType };

    // 条件判断
    if (this.ws?.readyState === WebSocket.OPEN) {
      // 执行 this.ws.send(JSON.stringify({ type, receiv…
      this.ws.send(JSON.stringify({ type, receiverId, data, callType }));
      // 返回
      return true;
    // 结束代码块
    }

    // 声明 priorityTypes
    const priorityTypes = new Set(['CALL_OFFER', 'CALL_ANSWER', 'CALL_HANGUP', 'CALL_REJECT']);
    // 条件判断
    if (priorityTypes.has(type)) {
      // 执行 this.signalQueue.unshift(payload);
      this.signalQueue.unshift(payload);
    // 执行 } else {
    } else {
      // 执行 this.signalQueue.push(payload);
      this.signalQueue.push(payload);
    // 结束代码块
    }

    // 条件判断
    if (this.signalQueue.length > 200) {
      // 执行 this.signalQueue = this.signalQueue.slice(…
      this.signalQueue = this.signalQueue.slice(-200);
    // 结束代码块
    }

    // 条件判断
    if (this.currentToken) {
      // 执行 this.connect(this.currentToken);
      this.connect(this.currentToken);
    // 结束代码块
    }
    // 返回
    return false;
  // 结束代码块
  }

  // 执行 onMessage(handler: MessageHandler): () => …
  onMessage(handler: MessageHandler): () => void {
    // 执行 this.messageHandlers.push(handler);
    this.messageHandlers.push(handler);
    // 返回
    return () => {
      // 声明 idx
      const idx = this.messageHandlers.indexOf(handler);
      // 条件判断
      if (idx !== -1) this.messageHandlers.splice(idx, 1);
    // 结束代码块
    };
  // 结束代码块
  }

  // 执行 disconnect(): void {
  disconnect(): void {
    // 执行 this.disconnected = true;
    this.disconnected = true;
    // 执行 this.connectPromise = null;
    this.connectPromise = null;
    // 执行 this.signalQueue = [];
    this.signalQueue = [];
    // 执行 this.messageQueue = [];
    this.messageQueue = [];
    // 条件判断
    if (this.reconnectTimer) {
      // 执行 clearTimeout(this.reconnectTimer);
      clearTimeout(this.reconnectTimer);
      // 执行 this.reconnectTimer = null;
      this.reconnectTimer = null;
    // 结束代码块
    }
    // 执行 this.teardownSocket();
    this.teardownSocket();
    // 执行 this.messageHandlers = [];
    this.messageHandlers = [];
    // 执行 this.reconnectAttempts = 0;
    this.reconnectAttempts = 0;
    // 执行 this.currentToken = '';
    this.currentToken = '';
    // 执行 this.notifyConnection(false);
    this.notifyConnection(false);
  // 结束代码块
  }
// 结束代码块
}

// 导出 const chatWs = new ChatWebSocket();
export const chatWs = new ChatWebSocket();
