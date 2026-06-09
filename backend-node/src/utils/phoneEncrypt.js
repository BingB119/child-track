/**
 * =============================================================================
 * 文件：phoneEncrypt.js
 * 用途：手机号安全处理工具（加密、脱敏、尾号提取）
 * 说明：登录/注册时手机号不以明文入库，采用 MD5+盐值哈希；展示时用脱敏
 *       或后四位，满足隐私保护与答辩中「数据安全」说明需求。
 * =============================================================================
 */

const crypto = require('crypto');
const config = require('../config');

// -----------------------------------------------------------------------------
// 加密与展示
// -----------------------------------------------------------------------------

/**
 * 对手机号进行 MD5 + 盐值单向哈希
 *
 * WHAT：将明文手机号与配置中的盐拼接后做 MD5，得到 32 位十六进制字符串。
 * WHY：  数据库不存明文手机号，即使库泄露也难以反推完整号码；盐值防止彩虹表攻击。
 *
 * @param {string} phone 明文手机号（通常 11 位）
 * @returns {string} 32 位十六进制哈希，用于入库或比对
 */
function encryptPhone(phone) {
  return crypto
    .createHash('md5')
    .update(phone + config.phone.salt)
    .digest('hex');
}

/**
 * 获取手机号后四位
 *
 * WHAT：截取号码末尾 4 位，用于界面展示「尾号 xxxx」等场景。
 * WHY：  在不暴露完整号码的前提下，让用户确认是否为本机号码。
 *
 * @param {string} phone 明文或部分手机号
 * @returns {string} 后四位，无效输入返回 '****'
 */
function getPhoneTail(phone) {
  if (!phone || phone.length < 4) return '****';
  return phone.slice(-4);
}

/**
 * 手机号脱敏显示（中间四位替换为星号）
 *
 * WHAT：将 11 位号码格式化为 138****1234 形式。
 * WHY：  列表、详情等 UI 需展示手机号时符合常见隐私规范，便于答辩说明脱敏策略。
 *
 * @param {string} phone 11 位手机号
 * @returns {string} 脱敏后的字符串，非 11 位返回占位符
 */
function maskPhone(phone) {
  if (!phone || phone.length !== 11) return '***********';
  return phone.slice(0, 3) + '****' + phone.slice(7);
}

module.exports = { encryptPhone, getPhoneTail, maskPhone };
