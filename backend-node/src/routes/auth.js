// ============================================================
//  认证路由 — /api/auth
// ============================================================

const { Router } = require('express');
const { body } = require('express-validator');
const db = require('../config/database');
const config = require('../config');
const smsService = require('../services/smsService');
const tokenService = require('../services/tokenService');
const { encryptPhone, getPhoneTail } = require('../utils/phoneEncrypt');
const {
  generateTokenPair,
  verifyRefreshToken,
  getRefreshExpiresAt,
} = require('../utils/jwt');
const { authenticate } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = Router();

const VERIFY_MESSAGES = {
  ok: 'success',
  invalid: '验证码错误或已过期',
  expired: '验证码已过期，请重新获取',
  locked: '验证码错误次数过多，请重新获取',
};

function issueTokensForUser(user) {
  const tokens = generateTokenPair(user);
  tokenService.registerRefreshSession(
    user.id,
    tokens.refreshToken,
    getRefreshExpiresAt(tokens.refreshToken)
  );
  return tokens;
}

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

  const tokens = issueTokensForUser(user);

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

function isHttpsUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

router.post('/sms/send', [
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('请输入正确的手机号'),
], handleValidationErrors, async (req, res) => {
  const { phone } = req.body;
  const result = await smsService.sendVerificationCode(phone);
  const status = result.success ? 200 : 400;
  return res.status(status).json({
    code: result.success ? 200 : 400,
    message: result.message,
    data: result.devCode ? { devCode: result.devCode } : null,
  });
});

router.post('/login', [
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('手机号格式不正确'),
  body('code').isLength({ min: 6, max: 6 }).isNumeric().withMessage('验证码为6位数字'),
  body('role').isIn(['PARENT', 'CHILD']).withMessage('角色必须为 PARENT 或 CHILD'),
], handleValidationErrors, async (req, res) => {
  const { phone, code, role } = req.body;
  const verifyResult = await smsService.verifyCode(phone, code);
  if (verifyResult !== 'ok') {
    return res.status(400).json({
      code: 400,
      message: VERIFY_MESSAGES[verifyResult] || VERIFY_MESSAGES.invalid,
      data: null,
    });
  }
  const data = loginOrRegisterByPhone(phone, role);
  return res.json({ code: 200, message: 'success', data });
});

router.post('/dev-login', requireDevLogin, [
  body('phone').matches(/^1[3-9]\d{9}$/).withMessage('手机号格式不正确'),
  body('role').isIn(['PARENT', 'CHILD']).withMessage('角色必须为 PARENT 或 CHILD'),
], handleValidationErrors, (req, res) => {
  const { phone, role } = req.body;
  if (process.env.NODE_ENV === 'production') {
    console.info('[DEV] 虚拟登录', phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'), role);
  } else {
    console.info('[DEV] 虚拟登录', phone, role);
  }
  const data = loginOrRegisterByPhone(phone, role);
  return res.json({ code: 200, message: 'success', data });
});

router.post('/refresh', [
  body('refreshToken').notEmpty().withMessage('缺少 Refresh Token'),
], handleValidationErrors, (req, res) => {
  const { refreshToken } = req.body;
  const payload = verifyRefreshToken(refreshToken);
  if (!payload) {
    return res.status(401).json({
      code: 401,
      message: 'Refresh Token 无效或已过期，请重新登录',
      data: null,
    });
  }
  if (!tokenService.isRefreshSessionActive(refreshToken)) {
    return res.status(401).json({
      code: 401,
      message: 'Refresh Token 已失效，请重新登录',
      data: null,
    });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  if (!user) {
    tokenService.revokeRefreshSession(refreshToken);
    return res.status(401).json({ code: 401, message: '用户不存在', data: null });
  }
  const tokens = generateTokenPair(user);
  tokenService.rotateRefreshSession(
    user.id,
    refreshToken,
    tokens.refreshToken,
    getRefreshExpiresAt(tokens.refreshToken)
  );
  return res.json({
    code: 200,
    message: 'success',
    data: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    },
  });
});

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

router.patch('/profile', [
  body('nickname').optional().isString().trim().isLength({ min: 1, max: 20 }).withMessage('昵称 1-20 字'),
  body('avatar').optional().isString().trim().isLength({ max: 500 }).withMessage('头像地址过长')
    .custom((value) => {
      if (value === undefined || value === '') return true;
      if (!isHttpsUrl(value)) throw new Error('头像地址须为 http/https URL');
      return true;
    }),
], handleValidationErrors, authenticate, (req, res) => {
  const { nickname, avatar } = req.body;
  if (nickname === undefined && avatar === undefined) {
    return res.status(400).json({ code: 400, message: '请提供 nickname 或 avatar', data: null });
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

router.post('/logout', authenticate, (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken) {
    tokenService.revokeRefreshSession(refreshToken);
  }
  res.json({ code: 200, message: '已退出登录', data: null });
});

module.exports = router;
