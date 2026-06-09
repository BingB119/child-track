// ============================================================
//  短信验证码服务 — 基于 Spug 推送助手
// ============================================================
//
// 【用途】
//   管理短信验证码的生成、发送、验证和过期清理。
//   验证码数据存储在内存 Map 中，服务重启后失效（无需持久化）。
//
// 【实现方式】
//   1. 生成 6 位随机数字验证码
//   2. 通过 Spug 推送助手 HTTP API 发送短信
//   3. 将验证码 + 过期时间存入内存 Map（以手机号为 key）
//   4. 验证时检查是否过期，验证成功后立即删除（一次性使用）
//
// 【防刷机制】
//   - 60 秒冷却时间：同一手机号 60 秒内只能发送一次
//   - 5 分钟有效期：超时自动失效
//
// 【开发模式】
//   未配置 SPUG_TEMPLATE_ID 时，验证码打印到控制台，并在响应中返回 devCode
// ============================================================

const https = require('https');
const config = require('../config');

/**
 * 验证码存储（内存 Map）
 * key: phone（手机号）
 * value: { code, expireAt, sentAt }
 *   - code:      6位数字验证码字符串
 *   - expireAt:  过期时间戳（ms）
 *   - sentAt:    发送时间戳（ms），用于冷却时间计算
 */
const codeStore = new Map();

// ----------------------------------------------------------------
// 内部工具函数
// ----------------------------------------------------------------

/**
 * 生成 6 位随机数字验证码
 * 范围：100000 ~ 999999（确保始终是6位数）
 * @returns {string} 6 位数字字符串
 */
function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * 清理过期的验证码记录
 * 在每次发送前调用，避免内存无限增长
 */
function cleanExpired() {
  const now = Date.now();
  for (const [phone, entry] of codeStore) {
    if (now > entry.expireAt) codeStore.delete(phone);
  }
}

/**
 * 通过 Spug 推送助手发送短信验证码
 *
 * 实现方式：
 *   GET https://push.spug.cc/send/{templateId}?code={code}&targets={phone}
 *   Spug 收到请求后，使用模板 templateId 向 targets 手机号发送短信
 *
 * @param {string} phone 接收手机号
 * @param {string} code  验证码
 * @returns {Promise<boolean>} 是否发送成功
 */
function sendSmsViaSpug(phone, code) {
  return new Promise((resolve) => {
    const templateId = config.spug.templateId;
    const urlStr = `${config.spug.baseUrl}/${templateId}?code=${code}&targets=${phone}`;
    // 调试日志：打印请求的 URL（手机号脱敏）
    const maskedPhone = phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
    console.log(`[SMS] ⇒ Spug send | template=${templateId} | phone=${maskedPhone} | code=${code}`);

    const url = new URL(urlStr);
    const options = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method: 'GET',
      timeout: 10000,  // 10 秒超时
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        console.log(`[SMS] ⇐ Spug resp | status=${res.statusCode} | body=${data}`);
        try {
          const json = JSON.parse(data);
          // Spug 新版返回 { code: 200, msg: '...' }；旧版返回 { code: 0 }
          if (json.code === 0 || json.code === '0' || json.code === 200 || res.statusCode === 200) {
            resolve(true);
          } else {
            console.error('[SMS] fail:', data);
            resolve(false);
          }
        } catch {
          // JSON 解析失败时，以 HTTP 状态码判断
          if (res.statusCode === 200) { resolve(true); } else { resolve(false); }
        }
      });
    });

    req.on('error', (err) => {
      console.error('[SMS] request error:', err.message);
      resolve(false);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end();
  });
}

// ----------------------------------------------------------------
// 对外暴露的服务函数
// ----------------------------------------------------------------

/**
 * 发送验证码
 *
 * 流程：
 *   1. 清理过期记录
 *   2. 检查冷却时间（60 秒内不能重复发送）
 *   3. 生成 6 位随机验证码
 *   4. 调用 Spug API 发送短信（未配置时仅打印到控制台）
 *   5. 将验证码存入 Map，设置 5 分钟过期
 *
 * @param {string} phone 手机号（已经过格式校验）
 * @returns {{ success: boolean, message: string, devCode?: string }}
 *   - success: 是否成功
 *   - message: 结果描述
 *   - devCode: 开发模式下返回验证码（方便调试，生产环境不返回）
 */
async function sendVerificationCode(phone) {
  cleanExpired();

  // 检查是否在冷却时间内
  const existing = codeStore.get(phone);
  if (existing) {
    const elapsed = Date.now() - existing.sentAt;
    if (elapsed < config.sms.cooldownSeconds * 1000) {
      const wait = Math.ceil((config.sms.cooldownSeconds * 1000 - elapsed) / 1000);
      // 返回剩余等待时间（前端会显示为中文提示）
      return { success: false, message: `请${wait}秒后再试` };
    }
  }

  // 生成验证码
  const code = generateCode();
  const hasSpugConfig = !!config.spug.templateId;

  if (hasSpugConfig) {
    // 生产模式：通过 Spug 发送真实短信
    // 同时也在控制台打印验证码，供本地调试在 Spug 消息延迟/故障时继续联调
    console.log(`[SMS] code for ${phone}: ${code}`);
    const sent = await sendSmsViaSpug(phone, code);
    if (!sent) {
      // 短信发送失败也将验证码存入缓存，允许开发者从控制台拿到验证码继续测试
      console.warn('[SMS] 实际短信发送失败，但验证码已存入缓存，请查看控制台打印的验证码');
    }
  } else {
    // 开发模式：打印到控制台，无需真实短信
    console.warn('[DEV] SMS code for ' + phone + ': ' + code);
  }

  // 存储验证码，设置过期时间（5分钟）和发送时间（用于冷却计算）
  codeStore.set(phone, {
    code,
    expireAt: Date.now() + config.sms.expireSeconds * 1000,
    sentAt: Date.now(),
  });

  // 开发模式返回 devCode（方便前端直接填入）
  if (!hasSpugConfig) {
    return { success: true, message: 'code sent', devCode: code };
  }
  return { success: true, message: 'code sent' };
}

/**
 * 验证验证码
 *
 * 规则：
 *   - 不存在 → 返回 false
 *   - 已过期 → 删除记录，返回 false
 *   - 正确   → 删除记录（一次性），返回 true
 *   - 错误   → 返回 false（不删除，允许重试）
 *
 * @param {string} phone     手机号
 * @param {string} inputCode 用户输入的验证码
 * @returns {boolean} 是否验证通过
 */
async function verifyCode(phone, inputCode) {
  const entry = codeStore.get(phone);
  if (!entry) return false;                       // 未发送过验证码
  if (Date.now() > entry.expireAt) {              // 已过期
    codeStore.delete(phone);
    return false;
  }
  if (entry.code === inputCode) {                 // 验证成功，删除记录（一次性使用）
    codeStore.delete(phone);
    return true;
  }
  return false;                                   // 验证码错误
}

module.exports = { sendVerificationCode, verifyCode };
