/**
 * =============================================================================
 * 文件：location.js
 * 用途：儿童位置 HTTP 路由 — 挂载于 /api/location
 * 说明：儿童端上报 GCJ-02 坐标入库；家长端在已绑定前提下查询儿童最新位置。
 *       与前端配合做精度过滤，后端保留第二道防线。
 * =============================================================================
 */

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { body, param } = require('express-validator');
const db = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 429, message: '位置上报过于频繁，请稍后再试', data: null },
});

function pruneOldLocations(userId) {
  db.prepare(
    `DELETE FROM child_locations
     WHERE user_id = ?
       AND datetime(reported_at) < datetime('now', 'localtime', '-30 days')`
  ).run(userId);
}

// -----------------------------------------------------------------------------
// POST /api/location/report — 儿童端上报位置
// -----------------------------------------------------------------------------
// 注：前端上报前通常已完成 WGS84 → GCJ-02 转换，并过滤 accuracy > 500m；
//     本接口仍校验精度，防止旧版客户端或未走前端过滤的请求写入脏数据。

router.post('/report', reportLimiter, [
  body('latitude').isFloat({ min: -90, max: 90 }).withMessage('纬度范围 -90 ~ 90'),
  body('longitude').isFloat({ min: -180, max: 180 }).withMessage('经度范围 -180 ~ 180'),
  body('address').optional().isString().trim().isLength({ max: 200 }).withMessage('地址过长'),
  body('accuracy').isFloat({ min: 0, max: 500 }).withMessage('位置精度无效（0~500米），请到空旷处重试'),
], handleValidationErrors, authenticate, authorize('CHILD'), (req, res) => {
  const { latitude, longitude, address, accuracy } = req.body;

  const stmt = db.prepare(
    `INSERT INTO child_locations (user_id, latitude, longitude, address)
     VALUES (?, ?, ?, ?)`
  );
  const info = stmt.run(req.user.id, latitude, longitude, address || '');
  pruneOldLocations(req.user.id);

  const location = db.prepare('SELECT * FROM child_locations WHERE id = ?').get(info.lastInsertRowid);
  console.log(
    `[Location] user=${req.user.id} lnglat=${longitude.toFixed(6)},${latitude.toFixed(6)} accuracy=${accuracy ?? '-'}m (GCJ-02)`
  );

  res.json({
    code: 200,
    message: 'success',
    data: {
      id: location.id,
      userId: location.user_id,
      latitude: location.latitude,
      longitude: location.longitude,
      address: location.address,
      timestamp: location.reported_at,
    },
  });
});

// -----------------------------------------------------------------------------
// GET /api/location/child/:childId — 家长端获取绑定儿童的最新位置
// -----------------------------------------------------------------------------

router.get('/child/:childId', [
  param('childId').isInt({ min: 1 }).withMessage('childId 必须为正整数'),
], handleValidationErrors, authenticate, authorize('PARENT'), (req, res) => {
  const childId = Number(req.params.childId);

  // WHAT：确认当前家长与 childId 存在 ACCEPTED 绑定。
  // WHY：  仅绑定且已确认的儿童才可被查看位置，避免家长查询任意儿童 ID（垂直/水平越权）。
  const bound = db
    .prepare("SELECT 1 FROM parent_child_binds WHERE parent_id = ? AND child_id = ? AND status = 'ACCEPTED'")
    .get(req.user.id, childId);
  if (!bound) {
    return res.json({ code: 400, message: '未绑定该儿童（或申请尚未被确认）', data: null });
  }

  // 取该儿童最近一次上报记录（按 reported_at 倒序 LIMIT 1）
  const loc = db
    .prepare('SELECT * FROM child_locations WHERE user_id = ? ORDER BY reported_at DESC LIMIT 1')
    .get(childId);

  if (!loc) {
    return res.json({ code: 404, message: '暂无位置数据', data: null });
  }

  res.json({
    code: 200,
    message: 'success',
    data: {
      userId: loc.user_id,
      latitude: loc.latitude,
      longitude: loc.longitude,
      address: loc.address,
      timestamp: loc.reported_at,
    },
  });
});

// -----------------------------------------------------------------------------
// GET /api/location/history/:childId — 家长端获取绑定儿童的位置轨迹
// Query: hours (默认24), limit (默认100, 最大500)
// -----------------------------------------------------------------------------

router.get('/history/:childId', [
  param('childId').isInt({ min: 1 }).withMessage('childId 必须为正整数'),
], handleValidationErrors, authenticate, authorize('PARENT'), (req, res) => {
  const childId = Number(req.params.childId);
  const hours = Math.min(Math.max(Number(req.query.hours) || 24, 1), 168);
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);

  const bound = db
    .prepare("SELECT 1 FROM parent_child_binds WHERE parent_id = ? AND child_id = ? AND status = 'ACCEPTED'")
    .get(req.user.id, childId);
  if (!bound) {
    return res.json({ code: 400, message: '未绑定该儿童（或申请尚未被确认）', data: null });
  }

  const rows = db.prepare(
    `SELECT id, user_id AS userId, latitude, longitude, address,
            reported_at AS timestamp
     FROM child_locations
     WHERE user_id = ?
       AND datetime(reported_at) >= datetime('now', 'localtime', ?)
     ORDER BY reported_at ASC
     LIMIT ?`
  ).all(childId, `-${hours} hours`, limit);

  res.json({ code: 200, message: 'success', data: rows });
});

module.exports = router;
