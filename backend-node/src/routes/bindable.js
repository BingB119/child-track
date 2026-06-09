// ============================================================
//  绑定路由 — /api/bindable
//
//  【答辩要点 — 双角色授权模型】
//    家长不能输入手机号就立刻看到孩子位置。绑定分两步：
//    家长「发起申请」→ 儿童「明确同意」→ 状态变为 ACCEPTED 后
//    才可查位置、聊天、通话。敏感操作在 HTTP 与 WebSocket 层
//    均通过 bindCheck 统一校验，不只藏在前端按钮后面。
//
//  【双方确认流程】
//    1. 家长端 POST /bindChild { childPhone }
//       → 创建 status='PENDING' 的绑定申请
//    2. 儿童端 GET /pending
//       → 查看所有待确认的绑定申请
//    3. 儿童端 POST /accept/:bindId
//       → PENDING → ACCEPTED，绑定正式生效
//    4. 儿童端 POST /reject/:bindId
//       → DELETE 记录（拒绝不保留，家长可重新发起）
//
//  【数据表】parent_child_binds
//    parent_id, child_id, status(PENDING|ACCEPTED), created_at
//
//  接口清单：
//    GET    /api/bindable/children/all    家长获取所有申请（含 PENDING）
//    GET    /api/bindable/parents         儿童获取已确认绑定的家长列表
//    POST   /api/bindable/bindChild       家长发起绑定申请（PENDING）
//    GET    /api/bindable/pending         儿童查看待确认的绑定申请
//    POST   /api/bindable/accept/:bindId  儿童同意绑定
//    POST   /api/bindable/reject/:bindId  儿童拒绝绑定
//    DELETE /api/bindable/unbind/:childId 家长解绑儿童
// ============================================================
const { Router } = require('express');
const { body, param } = require('express-validator');
const db = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { encryptPhone } = require('../utils/phoneEncrypt');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

// 所有路由需 JWT 认证（authenticate 中间件解析 Authorization）
router.use(authenticate);

// ---------- 家长：获取全部绑定记录（含 PENDING，用于儿童列表展示状态）----------
router.get('/children/all', authorize('PARENT'), (req, res) => {
  const binds = db
    .prepare(
      `SELECT b.id, b.parent_id AS parentId, b.child_id AS childId,
              b.status, b.created_at AS createdAt,
              u.nickname AS childNickname, u.phone_tail
       FROM parent_child_binds b
       JOIN users u ON u.id = b.child_id
       WHERE b.parent_id = ?
       ORDER BY b.created_at DESC`
    )
    .all(req.user.id);

  // 手机号脱敏：只返回后四位，不暴露完整号码
  const data = binds.map((b) => ({
    id: b.id,
    parentId: b.parentId,
    childId: b.childId,
    childNickname: b.childNickname,
    childPhone: '***' + b.phone_tail,
    status: b.status,
    createdAt: b.createdAt,
  }));

  res.json({ code: 200, message: 'success', data });
});

// ---------- 儿童获取已确认绑定的家长列表 ----------
router.get('/parents', authorize('CHILD'), (req, res) => {
  const binds = db
    .prepare(
      `SELECT b.id, b.parent_id AS parentId, b.child_id AS childId,
              b.status, b.created_at AS createdAt,
              u.nickname AS parentNickname, u.phone_tail
       FROM parent_child_binds b
       JOIN users u ON u.id = b.parent_id
       WHERE b.child_id = ? AND b.status = 'ACCEPTED'
       ORDER BY b.created_at DESC`
    )
    .all(req.user.id);

  // 手机号脱敏：只返回后四位，不暴露完整号码
  const data = binds.map((b) => ({
    id: b.id,
    parentId: b.parentId,
    childId: b.childId,
    parentNickname: b.parentNickname,
    parentPhone: '***' + b.phone_tail,
    status: b.status,
    createdAt: b.createdAt,
  }));

  res.json({ code: 200, message: 'success', data });
});

// ---------- 儿童查看待确认的绑定申请（status=PENDING）----------
router.get('/pending', authorize('CHILD'), (req, res) => {
  const pending = db
    .prepare(
      `SELECT b.id, b.parent_id AS parentId, b.child_id AS childId,
              b.created_at AS createdAt,
              u.nickname AS parentNickname, u.phone_tail
       FROM parent_child_binds b
       JOIN users u ON u.id = b.parent_id
       WHERE b.child_id = ? AND b.status = 'PENDING'
       ORDER BY b.created_at DESC`
    )
    .all(req.user.id);

  const data = pending.map((b) => ({
    id: b.id,
    parentId: b.parentId,
    childId: b.childId,
    parentNickname: b.parentNickname,
    parentPhone: '***' + b.phone_tail,
    createdAt: b.createdAt,
  }));

  res.json({ code: 200, message: 'success', data });
});

// ---------- 家长发起绑定：按手机号哈希查找儿童用户，写入 PENDING ----------
router.post('/bindChild', [
  body('childPhone').matches(/^1[3-9]\d{9}$/).withMessage('请输入正确的儿童手机号'),
], handleValidationErrors, authorize('PARENT'), (req, res) => {
  const { childPhone } = req.body;
  // 手机号哈希匹配（库中不存明文，见 phoneEncrypt.js）
  const phoneHash = encryptPhone(childPhone);
  const child = db
    .prepare('SELECT * FROM users WHERE phone_hash = ? AND role = ?')
    .get(phoneHash, 'CHILD');

  if (!child) {
    return res.json({
      code: 400,
      message: '未找到该手机号对应的儿童端账号，请确认儿童已注册',
      data: null,
    });
  }

  // 检查重复：已有 ACCEPTED 或 PENDING 的记录都不允许重复发起
  const exists = db
    .prepare('SELECT id, status FROM parent_child_binds WHERE parent_id = ? AND child_id = ?')
    .get(req.user.id, child.id);

  if (exists) {
    if (exists.status === 'ACCEPTED') {
      return res.json({ code: 400, message: '已绑定该儿童，无需重复绑定', data: null });
    }
    if (exists.status === 'PENDING') {
      return res.json({ code: 400, message: '已发起过绑定申请，请等待儿童确认', data: null });
    }
    // 历史被拒绝后记录可能仍存在：允许重新发起，状态改回 PENDING
    db.prepare(
      `UPDATE parent_child_binds
       SET status = 'PENDING', updated_at = datetime('now','localtime')
       WHERE id = ?`
    ).run(exists.id);
    return res.json({
      code: 200,
      message: '绑定申请已重新发送，等待儿童确认',
      data: { bindId: exists.id, status: 'PENDING' },
    });
  }

  const result = db.prepare(
    `INSERT INTO parent_child_binds (parent_id, child_id, status)
     VALUES (?, ?, 'PENDING')`
  ).run(req.user.id, child.id);

  res.json({
    code: 200,
    message: '绑定申请已发送，等待儿童确认',
    data: { bindId: result.lastInsertRowid, status: 'PENDING' },
  });
});

// ---------- 儿童同意：PENDING → ACCEPTED，此后家长可监护 ----------
router.post('/accept/:bindId', [
  param('bindId').isInt({ min: 1 }).withMessage('bindId 必须为正整数'),
], handleValidationErrors, authorize('CHILD'), (req, res) => {
  const bindId = Number(req.params.bindId);
  const bind = db
    .prepare('SELECT * FROM parent_child_binds WHERE id = ? AND child_id = ?')
    .get(bindId, req.user.id);

  if (!bind) {
    return res.json({ code: 404, message: '未找到对应的绑定申请', data: null });
  }
  if (bind.status !== 'PENDING') {
    return res.json({ code: 400, message: '该申请已处理，无法重复操作', data: null });
  }

  db.prepare(
    `UPDATE parent_child_binds
     SET status = 'ACCEPTED', updated_at = datetime('now','localtime')
     WHERE id = ?`
  ).run(bindId);

  res.json({ code: 200, message: '已同意绑定', data: null });
});

// ---------- 儿童拒绝：删除记录，家长下次可重新 POST /bindChild ----------
router.post('/reject/:bindId', [
  param('bindId').isInt({ min: 1 }).withMessage('bindId 必须为正整数'),
], handleValidationErrors, authorize('CHILD'), (req, res) => {
  const bindId = Number(req.params.bindId);
  const bind = db
    .prepare('SELECT * FROM parent_child_binds WHERE id = ? AND child_id = ?')
    .get(bindId, req.user.id);

  if (!bind) {
    return res.json({ code: 404, message: '未找到对应的绑定申请', data: null });
  }
  if (bind.status !== 'PENDING') {
    return res.json({ code: 400, message: '该申请已处理，无法重复操作', data: null });
  }

  db.prepare('DELETE FROM parent_child_binds WHERE id = ?').run(bindId);
  res.json({ code: 200, message: '已拒绝绑定', data: null });
});

// ---------- 家长解绑：删除绑定记录，家长无法再查该儿童位置 ----------
router.delete('/unbind/:childId', [
  param('childId').isInt({ min: 1 }).withMessage('childId 必须为正整数'),
], handleValidationErrors, authorize('PARENT'), (req, res) => {
  const childId = Number(req.params.childId);
  const bind = db
    .prepare('SELECT * FROM parent_child_binds WHERE parent_id = ? AND child_id = ?')
    .get(req.user.id, childId);

  if (!bind) {
    return res.json({ code: 400, message: '未找到绑定关系', data: null });
  }

  db.prepare('DELETE FROM parent_child_binds WHERE id = ?').run(bind.id);
  res.json({ code: 200, message: '解绑成功', data: null });
});

module.exports = router;
