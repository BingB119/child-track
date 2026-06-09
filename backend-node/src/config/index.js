// 加载 backend-node/.env（若存在）
const path = require('path');
const fs = require('fs');
const envFile = path.join(__dirname, '../../.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env) || process.env[key] === '' || process.env[key] == null) {
        process.env[key] = val;
      }
    }
  }
}

// ============================================================
//  应用配置 — 所有可配置项集中管理
//
//  ╔══════════════════════════════════════════════════════════╗
//  ║         ⬇️  需要填入的 API Key / 密钥汇总  ⬇️            ║
//  ╠══════════════════════════════════════════════════════════╣
//  ║  #1  SPUG_TEMPLATE_ID   Spug推送助手 短信模板ID          ║
//  ║  #2  DEEPSEEK_API_KEY   DeepSeek AI API Key               ║
//  ╚══════════════════════════════════════════════════════════╝
//
//  填入方式：通过环境变量设置（推荐）
//    Windows:  set DEEPSEEK_API_KEY=你的Key
//    Linux:    export DEEPSEEK_API_KEY=你的Key
// ============================================================
const isProd = process.env.NODE_ENV === 'production';

module.exports = {
  port: process.env.PORT || 8080,
  host: process.env.HOST || '0.0.0.0',

  // ---- 双 Token JWT（生产环境必须通过环境变量注入）----
  jwt: {
    accessSecret:
      process.env.JWT_ACCESS_SECRET ||
      (isProd ? '' : 'ChildTrack_Access_Secret_2024!@#'),
    refreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      (isProd ? '' : 'ChildTrack_Refresh_Secret_2024$%^'),
    accessExpiresIn: '2h',
    refreshExpiresIn: '7d',
  },

  // ---- 【API Key #1】Spug 推送助手（短信验证码）----
  // 使用说明：
  //   1. 访问 https://push.spug.cc 微信扫码登录
  //   2. 创建消息模板 → 选择短信通道 → 选择验证码模板
  //   3. 复制模板ID，设置到环境变量 SPUG_TEMPLATE_ID
  spug: {
    // Spug 推送助手 — 短信模板ID（已填入真实模板ID，可被环境变量覆盖）
    templateId: process.env.SPUG_TEMPLATE_ID || 'Lo5Ngm7nov8GRAW0',  // ← API Key #1：Spug 短信模板ID
    baseUrl: 'https://push.spug.cc/send',
  },

  // ---- 【API Key #2】DeepSeek（AI 助手）----
  // 申请：https://platform.deepseek.com/api_keys
  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    apiUrl: (process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
  },

  // ---- 短信验证码 ----
  sms: {
    codeLength: 6,
    expireSeconds: 300,   // 5 分钟
    cooldownSeconds: 60,  // 发送冷却 60 秒
  },

  // ---- 手机号加密盐值 ----
  phone: {
    salt:
      process.env.PHONE_SALT ||
      (isProd ? '' : 'ChildTrackPhoneEncryptSalt2024'),
  },

  // ---- 开发虚拟登录（免短信验证码，生产环境默认关闭）----
  devLogin: {
    enabled:
      process.env.ALLOW_DEV_LOGIN === 'true' ||
      (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_LOGIN !== 'false'),
  },
};

if (isProd) {
  const missing = [];
  if (!process.env.JWT_ACCESS_SECRET?.trim()) missing.push('JWT_ACCESS_SECRET');
  if (!process.env.JWT_REFRESH_SECRET?.trim()) missing.push('JWT_REFRESH_SECRET');
  if (!process.env.PHONE_SALT?.trim()) missing.push('PHONE_SALT');
  if (missing.length > 0) {
    throw new Error(`[配置错误] 生产环境缺少必填环境变量: ${missing.join(', ')}`);
  }
  if (process.env.ALLOW_DEV_LOGIN === 'true') {
    console.warn('[WARN] 生产环境已开启 ALLOW_DEV_LOGIN，仅建议演示环境使用');
  }
}
