/**
 * =============================================================================
 * 文件：chat.js
 * 用途：亲子聊天 HTTP 路由 — 挂载于 /api/chat
 * 说明：提供分页查询与指定用户之间的聊天记录；访问前强制校验 ACCEPTED 绑定关系。
 * =============================================================================
 */

const { Router } = require('express');
const { param, query } = require('express-validator');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const { areUsersBound } = require('../utils/bindCheck');
const { notifyMessageDelete, notifyChatClear } = require('../websocket/chat');

const router = Router();

function assertBoundOr403(req, res, targetUserId) {
  if (!areUsersBound(req.user.id, targetUserId)) {
    res.status(403).json({ code: 403, message: '无权操作该用户的聊天记录', data: null });
    return false;
  }
  return true;
}

// -----------------------------------------------------------------------------
// GET /api/chat/history/:targetUserId — 分页获取与对方的聊天历史
// -----------------------------------------------------------------------------

router.get('/history/:targetUserId', [
  param('targetUserId').isInt({ min: 1 }).withMessage('targetUserId 必须为正整数'),
  query('page').optional().isInt({ min: 0 }).withMessage('page 必须为非负整数'),
  query('size').optional().isInt({ min: 1, max: 100 }).withMessage('size 范围 1 ~ 100'),
], handleValidationErrors, authenticate, (req, res) => {
  const targetUserId = Number(req.params.targetUserId);
  const currentUserId = req.user.id;

  if (!assertBoundOr403(req, res, targetUserId)) return;

  // ---------- 分页参数 ----------
  const page = Math.max(0, Number(req.query.page) || 0);
  const size = Math.min(100, Math.max(1, Number(req.query.size) || 50));
  const offset = page * size;

  // ---------- 查询双向消息（按时间倒序取一页） ----------
  const rows = db
    .prepare(
      `SELECT * FROM chat_messages
       WHERE (sender_id = ? AND receiver_id = ?)
          OR (sender_id = ? AND receiver_id = ?)
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(currentUserId, targetUserId, targetUserId, currentUserId, size, offset);

  // 数据库按 DESC 取出，前端通常需要从早到晚展示，故在内存中反转
  rows.reverse();

  // ---------- 组装响应：附带发送者昵称 ----------
  const data = rows.map((m) => {
    const sender = db.prepare('SELECT nickname FROM users WHERE id = ?').get(m.sender_id);
    return {
      id: String(m.id),
      senderId: m.sender_id,
      senderName: sender?.nickname || '未知',
      receiverId: m.receiver_id,
      content: m.content,
      type: m.msg_type,
      timestamp: m.created_at,
    };
  });

  res.json({ code: 200, message: 'success', data });
});

// -----------------------------------------------------------------------------
// DELETE /api/chat/messages/:messageId — 删除单条聊天记录
// -----------------------------------------------------------------------------

router.delete('/messages/:messageId', [
  param('messageId').isInt({ min: 1 }).withMessage('messageId 必须为正整数'),
], handleValidationErrors, authenticate, (req, res) => {
  const messageId = Number(req.params.messageId);
  const currentUserId = req.user.id;

  const row = db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(messageId);
  if (!row) {
    return res.status(404).json({ code: 404, message: '消息不存在', data: null });
  }

  if (row.sender_id !== currentUserId && row.receiver_id !== currentUserId) {
    return res.status(403).json({ code: 403, message: '无权删除该消息', data: null });
  }

  const peerId = row.sender_id === currentUserId ? row.receiver_id : row.sender_id;
  if (!areUsersBound(currentUserId, peerId)) {
    return res.status(403).json({ code: 403, message: '无权删除该消息', data: null });
  }

  db.prepare('DELETE FROM chat_messages WHERE id = ?').run(messageId);
  notifyMessageDelete(currentUserId, peerId, messageId);

  res.json({ code: 200, message: '删除成功', data: { messageId: String(messageId) } });
});

// -----------------------------------------------------------------------------
// DELETE /api/chat/history/:targetUserId — 清空与对方的全部聊天记录
// -----------------------------------------------------------------------------

router.delete('/history/:targetUserId', [
  param('targetUserId').isInt({ min: 1 }).withMessage('targetUserId 必须为正整数'),
], handleValidationErrors, authenticate, (req, res) => {
  const targetUserId = Number(req.params.targetUserId);
  const currentUserId = req.user.id;

  if (!assertBoundOr403(req, res, targetUserId)) return;

  const info = db
    .prepare(
      `DELETE FROM chat_messages
       WHERE (sender_id = ? AND receiver_id = ?)
          OR (sender_id = ? AND receiver_id = ?)`
    )
    .run(currentUserId, targetUserId, targetUserId, currentUserId);

  notifyChatClear(currentUserId, targetUserId);

  res.json({
    code: 200,
    message: '清空成功',
    data: { deletedCount: info.changes },
  });
});

module.exports = router;
