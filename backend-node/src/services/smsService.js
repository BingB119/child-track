// ============================================================
//  短信验证码服务 — 基于 Spug 推送助手
// ============================================================

const crypto = require('crypto');
const https = require('https');
const config = require('../config');

const codeStore = new Map();
const MAX_VERIFY_ATTEMPTS = 5;

function generateCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function cleanExpired() {
  const now = Date.now();
  for (const [phone, entry] of codeStore) {
    if (now > entry.expireAt) codeStore.delete(phone);
  }
}

function sendSmsViaSpug(phone, code) {
  return new Promise((resolve) => {
    const templateId = config.spug.templateId;
    const urlStr = `${config.spug.baseUrl}/${templateId}?code=${code}&targets=${phone}`;
    const maskedPhone = phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
    console.log(`[SMS] ⇒ Spug send | template=${templateId} | phone=${maskedPhone}`);

    const url = new URL(urlStr);
    const options = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method: 'GET',
      timeout: 10000,
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        console.log(`[SMS] ⇐ Spug resp | status=${res.statusCode} | body=${data}`);
        try {
          const json = JSON.parse(data);
          if (json.code === 0 || json.code === '0' || json.code === 200) {
            resolve({ ok: true });
          } else {
            const msg = json.msg || json.message || data;
            console.error('[SMS] fail:', msg);
            resolve({ ok: false, message: typeof msg === 'string' ? msg : 'Spug 返回错误' });
          }
        } catch {
          if (res.statusCode === 200) {
            resolve({ ok: true });
          } else {
            resolve({ ok: false, message: `Spug HTTP ${res.statusCode}` });
          }
        }
      });
    });

    req.on('error', (err) => {
      console.error('[SMS] request error:', err.message);
      resolve({ ok: false, message: err.message });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, message: '连接 Spug 超时' }); });
    req.end();
  });
}

async function sendVerificationCode(phone) {
  cleanExpired();

  const existing = codeStore.get(phone);
  if (existing) {
    const elapsed = Date.now() - existing.sentAt;
    if (elapsed < config.sms.cooldownSeconds * 1000) {
      const wait = Math.ceil((config.sms.cooldownSeconds * 1000 - elapsed) / 1000);
      return { success: false, message: `请${wait}秒后再试`, waitSeconds: wait };
    }
  }

  const code = generateCode();
  const hasSpugConfig = !!config.spug.templateId;

  if (hasSpugConfig) {
    const result = await sendSmsViaSpug(phone, code);
    if (!result.ok) {
      return {
        success: false,
        message: result.message
          ? `短信发送失败：${result.message}`
          : '短信发送失败，请稍后重试',
      };
    }
  } else if (process.env.NODE_ENV === 'production') {
    console.error('[SMS] 生产环境未配置 SPUG_TEMPLATE_ID');
    return { success: false, message: '短信服务未配置，请联系管理员' };
  } else {
    console.warn('[DEV] SMS code for ' + phone + ': ' + code);
  }

  codeStore.set(phone, {
    code,
    expireAt: Date.now() + config.sms.expireSeconds * 1000,
    sentAt: Date.now(),
    failCount: 0,
  });

  if (!hasSpugConfig) {
    return { success: true, message: 'code sent', devCode: code };
  }
  return { success: true, message: '验证码已发送' };
}

/**
 * @returns {'ok'|'invalid'|'expired'|'locked'}
 */
async function verifyCode(phone, inputCode) {
  const entry = codeStore.get(phone);
  if (!entry) return 'invalid';
  if (Date.now() > entry.expireAt) {
    codeStore.delete(phone);
    return 'expired';
  }
  if ((entry.failCount || 0) >= MAX_VERIFY_ATTEMPTS) {
    codeStore.delete(phone);
    return 'locked';
  }
  if (entry.code === inputCode) {
    codeStore.delete(phone);
    return 'ok';
  }
  entry.failCount = (entry.failCount || 0) + 1;
  if (entry.failCount >= MAX_VERIFY_ATTEMPTS) {
    codeStore.delete(phone);
    return 'locked';
  }
  return 'invalid';
}

module.exports = { sendVerificationCode, verifyCode };
