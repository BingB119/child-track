/**
 * 轻量 UI 事件总线：聊天焦点、通知跳转
 */

type ChatNavigateHandler = (senderId: number, senderName: string) => void;

let activeChatPeerId: number | null = null;
const chatNavigateHandlers = new Set<ChatNavigateHandler>();

export function setActiveChatPeerId(peerId: number | null): void {
  activeChatPeerId = peerId;
}

export function getActiveChatPeerId(): number | null {
  return activeChatPeerId;
}

export function subscribeChatNavigate(handler: ChatNavigateHandler): () => void {
  chatNavigateHandlers.add(handler);
  return () => chatNavigateHandlers.delete(handler);
}

export function emitChatNavigate(senderId: number, senderName: string): void {
  chatNavigateHandlers.forEach((fn) => fn(senderId, senderName));
}
