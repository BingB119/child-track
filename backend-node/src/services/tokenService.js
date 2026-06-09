/**
 * Refresh Token 会话管理：登记、校验、轮转、吊销
 */
const crypto = require('crypto');
const db = require('../config/database');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function registerRefreshSession(userId, refreshToken, expiresAt) {
  const tokenHash = hashToken(refreshToken);
  db.prepare(
    `INSERT INTO refresh_sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
  ).run(userId, tokenHash, expiresAt);
}

function isRefreshSessionActive(refreshToken) {
  const row = db
    .prepare(
      `SELECT 1 FROM refresh_sessions
       WHERE token_hash = ? AND revoked = 0
         AND datetime(expires_at) > datetime('now','localtime')`
    )
    .get(hashToken(refreshToken));
  return !!row;
}

function revokeRefreshSession(refreshToken) {
  if (!refreshToken) return;
  db.prepare(
    `UPDATE refresh_sessions SET revoked = 1 WHERE token_hash = ?`
  ).run(hashToken(refreshToken));
}

function rotateRefreshSession(userId, oldRefreshToken, newRefreshToken, expiresAt) {
  revokeRefreshSession(oldRefreshToken);
  registerRefreshSession(userId, newRefreshToken, expiresAt);
}

module.exports = {
  registerRefreshSession,
  isRefreshSessionActive,
  revokeRefreshSession,
  rotateRefreshSession,
};
