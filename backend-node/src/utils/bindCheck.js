/**
 * =============================================================================
 * 文件：bindCheck.js
 * 用途：亲子绑定关系校验工具
 * 说明：在聊天、位置等敏感接口调用前，统一判断两名用户是否已建立
 *       「已接受（ACCEPTED）」的亲子绑定，防止越权访问他人数据。
 * =============================================================================
 */

const db = require('../config/database');

// -----------------------------------------------------------------------------
// 绑定关系查询
// -----------------------------------------------------------------------------

/**
 * 判断两名用户之间是否存在已确认的亲子绑定
 *
 * WHAT：查询 parent_child_binds 表，status 必须为 ACCEPTED，且两人互为 parent/child。
 * WHY：  业务上只有「已绑定」的家长与儿童才能互查聊天、位置等；未绑定或待确认
 *        的申请一律视为无权限，避免水平越权（A 用户查看 B 用户数据）。
 *
 * @param {number|string} userIdA 用户 A 的 ID
 * @param {number|string} userIdB 用户 B 的 ID
 * @returns {boolean} 已绑定返回 true，否则 false
 */
function areUsersBound(userIdA, userIdB) {
  const a = Number(userIdA);
  const b = Number(userIdB);

  // 参数非法或同一人：不可能存在「自己与自己」的绑定，直接返回 false
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return false;

  // 双向匹配：无论 A 是家长还是儿童，只要表中存在 ACCEPTED 记录即视为已绑定
  const row = db
    .prepare(
      `SELECT 1 AS ok FROM parent_child_binds
       WHERE status = 'ACCEPTED'
         AND ((parent_id = ? AND child_id = ?) OR (parent_id = ? AND child_id = ?))
       LIMIT 1`
    )
    .get(a, b, b, a);

  return !!row;
}

module.exports = { areUsersBound };
