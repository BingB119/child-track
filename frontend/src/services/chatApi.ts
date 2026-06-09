/**
 * ============================================================
 * chatApi.ts — 聊天历史 HTTP API
 * ============================================================
 *
 * 【用途】
 *   封装获取聊天历史记录的 HTTP 接口。
 *   与 chatService.ts（WebSocket 实时通信）配合使用：
 *   - 页面加载时通过此 HTTP 接口加载历史消息
 *   - 后续新消息通过 WebSocket 实时接收
 */

// 导入 request from '../utils/request';
import request from '../utils/request';
// 导入 type { ApiResponse, ChatMessage } from '../types';
import type { ApiResponse, ChatMessage } from '../types';

/**
 * 获取与指定用户的聊天历史记录
 * 结果按时间正序排列（最早的消息在前）
 * @param targetUserId 对方的用户 ID（家长查儿童 / 儿童查家长）
 * @param params.page  分页页码（从 0 开始，默认 0）
 * @param params.size  每页条数（最大 100，默认 50）
 */
// 导出 function getChatHistory(
export function getChatHistory(
  // 执行 targetUserId: number,
  targetUserId: number,
  // 执行 params?: { page?: number; size?: number }
  params?: { page?: number; size?: number }
// 执行 ): Promise<ApiResponse<ChatMessage[]>> {
): Promise<ApiResponse<ChatMessage[]>> {
  // 返回
  return request.get(`/chat/history/${targetUserId}`, { params });
// 结束代码块
}

/** 删除单条聊天消息 */
// 导出 function deleteChatMessage(messageId: string): P
export function deleteChatMessage(messageId: string): Promise<ApiResponse<{ messageId: string }>> {
  // 返回
  return request.delete(`/chat/messages/${messageId}`);
// 结束代码块
}

/** 清空与指定用户的全部聊天记录 */
// 导出 function clearChatHistory(
export function clearChatHistory(
  // 执行 targetUserId: number
  targetUserId: number
// 执行 ): Promise<ApiResponse<{ deletedCount: num…
): Promise<ApiResponse<{ deletedCount: number }>> {
  // 返回
  return request.delete(`/chat/history/${targetUserId}`);
// 结束代码块
}
