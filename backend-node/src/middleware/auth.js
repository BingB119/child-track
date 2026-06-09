/**
 * =============================================================================
 * 文件：auth.js
 * 用途：Express 认证与授权中间件
 * 说明：在受保护路由前校验 JWT Access Token，并将当前用户挂到 req.user；
 *       通过 authorize 工厂按角色（PARENT / CHILD）限制接口访问，实现 RBAC。
 * =============================================================================
 */

const { verifyAccessToken } = require('../utils/jwt');
const db = require('../config/database');

// -----------------------------------------------------------------------------
// 身份认证（Authentication）
// -----------------------------------------------------------------------------

/**
 * 认证中间件 — 验证 Access Token 并加载用户
 *
 * WHAT：从 Authorization 头或 query.token 取出 Bearer Token，校验后查库填充 req.user。
 * WHY：  无状态 JWT 需在每次请求时证明身份；查库可发现用户已注销等「令牌仍有效但用户无效」情况。
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  // 优先标准 Bearer 头；部分场景（如 WebSocket/下载）可能通过 query 传 token
  const token =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : req.query.token;

  if (!token) {
    return res.status(401).json({ code: 401, message: '未提供认证 token', data: null });
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    return res.status(401).json({ code: 401, message: 'Access Token 无效或已过期，请刷新', data: null });
  }

  // 令牌合法仍须确认用户存在，避免已删除账号继续访问
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  if (!user) {
    return res.status(401).json({ code: 401, message: '用户不存在', data: null });
  }

  req.user = user;
  next();
}

// -----------------------------------------------------------------------------
// 角色授权（Authorization）
// -----------------------------------------------------------------------------

/**
 * 角色鉴权工厂 — 仅允许指定角色访问
 *
 * WHAT：返回一个中间件，检查 req.user.role 是否在允许列表中。
 * WHY：  例如位置上报仅 CHILD、家长查位置仅 PARENT，在路由层声明式限制，避免业务代码散落判断。
 *
 * @param {...string} roles 允许的角色，如 'PARENT'、'CHILD'
 * @returns {Function} Express 中间件 (req, res, next)
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ code: 403, message: '权限不足', data: null });
    }
    next();
  };
}

module.exports = { authenticate, authorize };
