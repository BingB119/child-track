/**
 * AI 助手 HTTP 路由 — 挂载于 /api/ai
 */

const { Router } = require('express');
const { body } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const { chatWithAI } = require('../services/aiService');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-10)
    .filter((item) => item && typeof item === 'object')
    .filter((item) => ['user', 'assistant'].includes(item.role))
    .map((item) => ({
      role: item.role,
      content: String(item.content || '').slice(0, 2000),
    }))
    .filter((item) => item.content.length > 0);
}

router.post('/chat', [
  body('message').trim().isLength({ min: 1, max: 2000 }).withMessage('消息长度 1~2000 字'),
  body('history').optional().isArray({ max: 20 }).withMessage('history 格式不正确'),
], handleValidationErrors, authenticate, authorize('PARENT', 'CHILD'), async (req, res) => {
  try {
    const { message, history } = req.body;
    const safeHistory = sanitizeHistory(history);
    const reply = await chatWithAI(message.trim(), safeHistory, req.user.role);

    res.json({
      code: 200,
      message: 'success',
      data: {
        reply,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('[AI] 路由异常:', err);
    res.status(500).json({
      code: 500,
      message: 'AI 服务暂时不可用，请稍后再试',
      data: null,
    });
  }
});

module.exports = router;
