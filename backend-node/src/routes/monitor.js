// 前端错误监控 — POST /api/monitor/error, GET /api/monitor/errors, GET /api/monitor/stats
const { Router } = require('express');
const { body } = require('express-validator');
const db = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();
const MAX_LOGS = 500;

router.post('/error', [
  body('message').trim().notEmpty().withMessage('缺少必要字段: message'),
  body('url').trim().notEmpty().withMessage('缺少必要字段: url'),
  body('type').optional().isIn(['js', 'promise', 'react', 'manual', 'unknown']).withMessage('type 类型不正确'),
], handleValidationErrors, (req, res) => {
  const { type, message, stack, url, line, col, timestamp, userId, userAgent } = req.body;

  db.prepare(
    `INSERT INTO error_logs (type, message, stack, url, line, col, user_id, user_agent, reported_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    type || 'unknown',
    message,
    stack || null,
    url,
    line ?? null,
    col ?? null,
    userId ?? null,
    userAgent || null,
    timestamp || new Date().toISOString()
  );

  // 保留最近 MAX_LOGS 条
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM error_logs').get();
  const extra = (countRow?.cnt || 0) - MAX_LOGS;
  if (extra > 0) {
    db.prepare(
      `DELETE FROM error_logs WHERE id IN (
         SELECT id FROM error_logs ORDER BY received_at ASC LIMIT ?
       )`
    ).run(extra);
  }

  console.error(`[MONITOR][${type}] ${message} | URL: ${url} | User: ${userId || 'anonymous'}`);
  res.json({ code: 200, message: 'error reported', data: null });
});

router.get('/errors', authenticate, authorize('PARENT'), (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const rows = db.prepare(
    `SELECT id, type, message, url, user_id AS userId, reported_at AS reportedAt, received_at AS receivedAt
     FROM error_logs ORDER BY received_at DESC LIMIT ?`
  ).all(limit);

  res.json({ code: 200, message: 'success', data: rows });
});

router.get('/stats', authenticate, authorize('PARENT'), (_req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS cnt FROM error_logs').get()?.cnt || 0;
  const today = db.prepare(
    `SELECT COUNT(*) AS cnt FROM error_logs
     WHERE date(received_at) = date('now','localtime')`
  ).get()?.cnt || 0;
  const byType = db.prepare(
    `SELECT type, COUNT(*) AS count FROM error_logs GROUP BY type ORDER BY count DESC`
  ).all();

  res.json({
    code: 200,
    message: 'success',
    data: { total, today, byType },
  });
});

module.exports = router;
