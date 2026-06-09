// ============================================================
//  认证路由 — /api/auth
//  功能：用户认证相关的所有接口，包括登录、注册、验证码、Token 刷新等
//
//  接口列表：
//  POST /api/auth/sms/send            发送短信验证码
//  POST /api/auth/login               登录/自动注册 → 返回双 Token
//  POST /api/auth/refresh             用 Refresh Token 换新 Access Token
//  GET  /api/auth/me                  获取当前用户信息
//  POST /api/auth/logout              退出登录
// ============================================================

const { Router } = require('express');
const { body } = require('express-validator');
const db = require('../config/database');
const config = require('../config');
const smsService = require('../services/smsService');
const { encryptPhone, getPhoneTail } = require('../utils/phoneEncrypt');
const { generateTokenPair, verifyRefreshToken, generateAccessToken } = require('../utils/jwt');
const { authenticate } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

/** 查找或自动注册用户，并签发双 Token */
function loginOrRegisterByPhone(phone, role) {
  const phoneHash = encryptPhone(phone);
  const phoneTail = getPhoneTail(phone);

  let user = db
    .prepare('SELECT * FROM users WHERE phone_hash = ? AND role = ?')
    .get(phoneHash, role);

  if (!user) {
    const nickname = (role === 'PARENT' ? '家长' : '宝贝') + phoneTail;
    const info = db.prepare(
      'INSERT INTO users (phone_hash, phone_tail, nickname, role) VALUES (?, ?, ?, ?)'
    ).run(phoneHash, phoneTail, nickname, role);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }

  const tokens = generateTokenPair(user);

  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: {
      id: user.id,
      phone: '***' + user.phone_tail,
      nickname: user.nickname,
      role: user.role,
      avatar: user.avatar,
      createdAt: user.created_at,
    },
  };
}

function requireDevLogin(_req, res, next) {
  if (!config.devLogin.enabled) {
    return res.status(404).json({ code: 404, message: '接口不存在', data: null });
  }
  next();
}

// ============================================================
// 短信验证码模块
// ============================================================

/**
 * POST /api/auth/sms/send
 * 发送短信验证码
 * 参数：{ phone }
 */
router.post('/sms/send', [
  // 在进入业务逻辑之前先校验手机号格式，不合格直接 400 拦截
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('请输入正确的手机号'),
], handleValidationErrors, async (req, res) => {
  const { phone } = req.body;

  // 发送短信验证码 (清理过期记录 → 检查 60s 冷却 → 生成验证码 → 调用 Spug 发送 →存入内存 codeStore，5 分钟后过期
  const result = await smsService.sendVerificationCode(phone);

  return res.json({
    code: result.success ? 200 : 400,
    message: result.message,
    data: result.devCode ? { devCode: result.devCode } : null,
  });
});

// ============================================================
// 登录/注册模块 — 双 Token 机制
// ============================================================

/**
 * POST /api/auth/login
 * 登录或自动注册
 *
 * 双 Token 机制说明：
 * 1. Access Token（访问令牌）：短期有效（默认2小时），用于访问受保护资源
 * 2. Refresh Token（刷新令牌）：长期有效（默认7天），仅用于获取新的 Access Token
 *
 * 流程：
 * 1. 验证手机号、验证码、角色
 * 2. 查找或创建用户
 * 3. 生成双 Token 返回给客户端
 * 4. 客户端存储 Token，后续请求携带 Access Token
 * 5. Access Token 过期时，用 Refresh Token 换取新的 Access Token
 */
router.post('/login', [
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('手机号格式不正确'),
  body('code').isLength({ min: 6, max: 6 }).isNumeric().withMessage('验证码为6位数字'),
  body('role').isIn(['PARENT', 'CHILD']).withMessage('角色必须为 PARENT 或 CHILD'),
], handleValidationErrors, async (req, res) => {
  const { phone, code, role } = req.body;

  // 验证短信验证码
  const valid = await smsService.verifyCode(phone, code);
  if (!valid) {
    return res.json({ code: 400, message: '验证码错误或已过期', data: null });
  }

  const data = loginOrRegisterByPhone(phone, role);

  return res.json({
    code: 200,
    message: 'success',
    data,
  });
});

/**
 * POST /api/auth/dev-login
 * 开发虚拟登录：跳过短信验证码（仅 devLogin.enabled 时可用）
 * 参数：{ phone, role }
 */
router.post('/dev-login', requireDevLogin, [
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('手机号格式不正确'),
  body('role').isIn(['PARENT', 'CHILD']).withMessage('角色必须为 PARENT 或 CHILD'),
], handleValidationErrors, (req, res) => {
  const { phone, role } = req.body;
  console.info('[DEV] 虚拟登录', phone, role);
  const data = loginOrRegisterByPhone(phone, role);
  return res.json({ code: 200, message: 'success', data });
});

/**
 * POST /api/auth/refresh
 * 刷新 Access Token
 *
 * 使用场景：
 * - Access Token 过期（返回 401）
 * - 客户端拦截 401 后，自动调用此接口换取新的 Access Token
 * - 换取成功后，重试原请求
 *
 * 安全机制：
 * - Refresh Token 只能用于刷新，不能用于访问资源
 * - Refresh Token 过期后必须重新登录
 */
router.post('/refresh', [
  body('refreshToken').notEmpty().withMessage('缺少 Refresh Token'),
], handleValidationErrors, (req, res) => {
  const { refreshToken } = req.body;

  // 验证 Refresh Token
  const payload = verifyRefreshToken(refreshToken);
  if (!payload) {
    return res.status(401).json({ code: 401, message: 'Refresh Token 无效或已过期，请重新登录', data: null });
  }

  // 查询用户是否存在
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  if (!user) {
    return res.status(401).json({ code: 401, message: '用户不存在', data: null });
  }

  // 生成新的 Access Token（Refresh Token 保持不变）
  const newAccessToken = generateAccessToken(user);

  return res.json({
    code: 200,
    message: 'success',
    data: { accessToken: newAccessToken },
  });
});

// ============================================================
// 用户信息模块
// ============================================================

/**
 * GET /api/auth/me
 * 获取当前登录用户信息
 * 需要认证：请求头携带 Authorization: Bearer {accessToken}
 */
router.get('/me', authenticate, (req, res) => {
  const u = req.user;
  res.json({
    code: 200,
    message: 'success',
    data: {
      id: u.id,
      phone: '***' + u.phone_tail,
      nickname: u.nickname,
      role: u.role,
      avatar: u.avatar,
      createdAt: u.created_at,
    },
  });
});

/**
 * PATCH /api/auth/profile
 * 更新当前用户昵称/头像
 */
router.patch('/profile', [
  body('nickname').optional().isString().trim().isLength({ min: 1, max: 20 }).withMessage('昵称 1-20 字'),
  body('avatar').optional().isString().trim().isLength({ max: 500 }).withMessage('头像地址过长'),
], handleValidationErrors, authenticate, (req, res) => {
  const { nickname, avatar } = req.body;
  if (nickname === undefined && avatar === undefined) {
    return res.json({ code: 400, message: '请提供 nickname 或 avatar', data: null });
  }

  const updates = [];
  const params = [];
  if (nickname !== undefined) {
    updates.push('nickname = ?');
    params.push(nickname);
  }
  if (avatar !== undefined) {
    updates.push('avatar = ?');
    params.push(avatar);
  }
  updates.push("updated_at = datetime('now','localtime')");
  params.push(req.user.id);

  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);

  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({
    code: 200,
    message: 'success',
    data: {
      id: u.id,
      phone: '***' + u.phone_tail,
      nickname: u.nickname,
      role: u.role,
      avatar: u.avatar,
      createdAt: u.created_at,
    },
  });
});

/**
 * POST /api/auth/logout
 * 退出登录
 * 前端清除本地存储的 Token 即可，后端无状态无需额外处理
 */
router.post('/logout', authenticate, (_req, res) => {
  // 无状态认证，前端清除 Token 即可
  // 如需实现 Token 黑名单，可在此扩展
  res.json({ code: 200, message: '已退出登录', data: null });
});

module.exports = router;
