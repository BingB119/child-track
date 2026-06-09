/**
 * =============================================================================
 * 文件：jwt.js
 * 用途：双 Token JWT 工具（Access Token + Refresh Token）
 * 说明：Access Token 短期用于 API 鉴权；Refresh Token 长期用于无感刷新。
 *       访问与刷新使用不同密钥与 payload.type，降低令牌混用与泄露风险。
 * =============================================================================
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

// -----------------------------------------------------------------------------
// 令牌生成
// -----------------------------------------------------------------------------

/**
 * 生成 Access Token（短期，默认约 2 小时）
 *
 * WHAT：签发含 userId、role、nickname、type:'access' 的 JWT。
 * WHY：  短期令牌即使泄露，攻击窗口有限；业务接口主要校验此类令牌（见 middleware/auth.js）。
 *
 * @param {object} user 用户对象，至少含 id、role、nickname
 * @returns {string} JWT 字符串
 */
function generateAccessToken(user) {
  return jwt.sign(
    { userId: user.id, role: user.role, nickname: user.nickname, type: 'access' },
    config.jwt.accessSecret,
    { expiresIn: config.jwt.accessExpiresIn }
  );
}

/**
 * 生成 Refresh Token（长期，默认约 7 天）
 *
 * WHAT：仅携带 userId 与 type:'refresh'，信息最小化。
 * WHY：  Refresh 只用于换取新 Access Token，不应携带过多声明；长期有效故单独密钥与较短 payload。
 *
 * @param {object} user 用户对象，至少含 id
 * @returns {string} JWT 字符串
 */
function generateRefreshToken(user) {
  return jwt.sign(
    { userId: user.id, type: 'refresh', jti: crypto.randomUUID() },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpiresIn }
  );
}

/**
 * 一次性生成 Access + Refresh 双令牌对
 *
 * WHAT：登录成功时同时返回两个 token，供前端分别存储与使用。
 * WHY：  符合「双 Token」答辩要点：短效访问 + 长效刷新，减少频繁登录又控制接口暴露面。
 *
 * @param {object} user 用户对象
 * @returns {{ accessToken: string, refreshToken: string }}
 */
function generateTokenPair(user) {
  return {
    accessToken: generateAccessToken(user),
    refreshToken: generateRefreshToken(user),
  };
}

/** 从 Refresh Token 解析过期时间（ISO 字符串，供会话表使用） */
function getRefreshExpiresAt(refreshToken) {
  const decoded = jwt.decode(refreshToken);
  if (!decoded?.exp) return new Date(Date.now() + 7 * 86400000).toISOString();
  return new Date(decoded.exp * 1000).toISOString();
}

// -----------------------------------------------------------------------------
// 令牌验证
// -----------------------------------------------------------------------------

/**
 * 验证 Access Token 并解析载荷
 *
 * WHAT：用 accessSecret 验签，且要求 payload.type === 'access'。
 * WHY：  防止有人误用 Refresh Token 调用业务接口；验签失败统一返回 null 由上层返回 401。
 *
 * @param {string} token JWT 字符串
 * @returns {object|null} 有效载荷或 null
 */
function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret);
    if (payload.type !== 'access') return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * 验证 Refresh Token 并解析载荷
 *
 * WHAT：用 refreshSecret 验签，且要求 payload.type === 'refresh'。
 * WHY：  刷新接口专用；与 Access 分离可避免同一密钥泄露导致两类令牌同时失效策略难以区分。
 *
 * @param {string} token JWT 字符串
 * @returns {object|null} 有效载荷或 null
 */
function verifyRefreshToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.refreshSecret);
    if (payload.type !== 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTokenPair,
  getRefreshExpiresAt,
  verifyAccessToken,
  verifyRefreshToken,
};
