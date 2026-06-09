/**
 * ============================================================
 * aiService.ts — AI 助手对话 API
 * ============================================================
 *
 * 【答辩要点】
 *   前端只负责把用户消息和历史上下文 POST 给后端；
 *   DeepSeek API Key 保存在服务端，不暴露给浏览器。
 *
 * 【实现方式】
 *   POST /ai/chat → 后端转发 DeepSeek → 返回 reply + timestamp
 *
 * 【多轮对话】
 *   history 参数携带近期对话，后端截取最近 10 条以控制 Token 消耗。
 *
 * 【权限】
 *   需登录；具体角色限制由后端路由与业务规则决定。
 */

// 导入 request from '../utils/request';
import request from '../utils/request';
// 导入 type { ApiResponse, AiMessage } from '../types';
import type { ApiResponse, AiMessage } from '../types';

/**
 * 与 AI 助手对话
 * @param message 用户发送的消息内容
 * @param history 对话历史（用于多轮对话上下文）
 * @returns AI 回复内容和时间戳
 */
// 导出 function chatWithAI(
export function chatWithAI(
  // 执行 message: string,
  message: string,
  // 执行 history: AiMessage[]
  history: AiMessage[]
// 执行 ): Promise<ApiResponse<{ reply: string; ti…
): Promise<ApiResponse<{ reply: string; timestamp: string }>> {
  // 返回
  return request.post('/ai/chat', { message, history });
// 结束代码块
}
