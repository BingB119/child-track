/**
 * =============================================================================
 * 文件：ai.js
 * 用途：AI 助手 HTTP 路由 — 挂载于 /api/ai
 * 说明：为已登录用户提供与外部大模型对话的代理接口，统一鉴权、参数校验与错误响应。
 * =============================================================================
 */

const { Router } = require('express');
const { body } = require('express-validator');
const { authenticate } = require('../middleware/auth');
const { chatWithAI } = require('../services/aiService');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

// -----------------------------------------------------------------------------
// POST /api/ai/chat — 与 AI 助手单轮/多轮对话
// -----------------------------------------------------------------------------

router.post('/chat', [
  body('message').trim().notEmpty().withMessage('消息不能为空'),
], handleValidationErrors, authenticate, async (req, res) => {
  try {
    const { message, history } = req.body;

    // WHAT：将用户消息与可选历史上下文交给 aiService 调用大模型 API。
    // WHY：  路由层只负责 HTTP 契约；具体 prompt、API Key、重试逻辑集中在 service，便于维护与答辩分层说明。
    const reply = await chatWithAI(message.trim(), history || []);

    res.json({
      code: 200,
      message: 'success',
      data: {
        reply,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    // 捕获下游异常，向前端返回友好提示而非堆栈，避免泄露内部信息
    console.error('[AI] 路由异常:', err);
    res.json({
      code: 500,
      message: 'AI 服务暂时不可用，请稍后再试',
      data: null,
    });
  }
});

module.exports = router;
