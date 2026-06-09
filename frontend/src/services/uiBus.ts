/**
 * 轻量 UI 事件总线：聊天焦点、通知跳转
 */

// 执行 type ChatNavigateHandler = (senderId: numb…
type ChatNavigateHandler = (senderId: number, senderName: string) => void;

// 声明 activeChatPeerId
let activeChatPeerId: number | null = null;
// 声明 chatNavigateHandlers
const chatNavigateHandlers = new Set<ChatNavigateHandler>();

// 导出 function setActiveChatPeerId(peerId: number | nu
export function setActiveChatPeerId(peerId: number | null): void {
  // 执行 activeChatPeerId = peerId;
  activeChatPeerId = peerId;
// 结束代码块
}

// 导出 function getActiveChatPeerId(): number | null {
export function getActiveChatPeerId(): number | null {
  // 返回
  return activeChatPeerId;
// 结束代码块
}

// 导出 function subscribeChatNavigate(handler: ChatNavi
export function subscribeChatNavigate(handler: ChatNavigateHandler): () => void {
  // 执行 chatNavigateHandlers.add(handler);
  chatNavigateHandlers.add(handler);
  // 返回
  return () => chatNavigateHandlers.delete(handler);
// 结束代码块
}

// 导出 function emitChatNavigate(senderId: number, send
export function emitChatNavigate(senderId: number, senderName: string): void {
  // 执行 chatNavigateHandlers.forEach((fn) => fn(se…
  chatNavigateHandlers.forEach((fn) => fn(senderId, senderName));
// 结束代码块
}
