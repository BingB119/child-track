/**
 * =============================================================================
 * app.js — 后端入口（答辩：从这里讲「服务怎么起来」）
 * =============================================================================
 *
 * 【流程】
 *   1. 等待 database.js 建表完成
 *   2. 挂 helmet / cors / json / 限流
 *   3. 挂 REST 路由：auth、bindable、location、chat、ai、monitor
 *   4. http.createServer(app) + setupWebSocket(server) 共用 8080
 *   5. listen(0.0.0.0) 允许手机局域网访问
 * =============================================================================
 */
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const config = require('./config');
const db = require('./config/database');
const { setupWebSocket } = require('./websocket/chat');
const { getLanAddresses, isAllowedCorsOrigin } = require('./utils/network');

// ============================================================
// 限流器配置
// ============================================================

/** 全局 API 限流（定位上报等高频接口跳过） */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.path.startsWith('/location') ||
    req.path === '/health' ||
    req.path.startsWith('/monitor/error'),
  message: { code: 429, message: '请求过于频繁，请稍后再试', data: null },
});

/** 短信验证码限流：优先按手机号（代码内已有 60s 冷却），限制 IP 防刷 */
const smsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5, // 60秒内同 IP 最多 5 次短信请求
  standardHeaders: true,
  legacyHeaders: false,
  // 按 IP 限流（使用默认 keyGenerator 避免 IPv6 验证问题）
  message: { code: 429, message: '验证码请求过于频繁，请稍后再试', data: null },
});

/** 登录限流：15 分钟 20 次（防暴力，开发下留充足空间） */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 429, message: '登录尝试次数过多，请 15 分钟后再试', data: null },
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 429, message: 'AI 请求过于频繁，请稍后再试', data: null },
});

async function main() {
  // 等待数据库初始化完成
  await db.ready;
  console.log('[APP] 数据库就绪');

  const app = express();
  app.set('trust proxy', 1);

  // ---------- 全局中间件 ----------
  // Helmet 安全响应头（CSP / X-Frame-Options / HSTS 等）
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    crossOriginEmbedderPolicy: false, // 允许加载跨域资源（如高德地图）
  }));

  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '512kb' }));

  // ---------- 限流中间件 ----------
  app.use('/api/', apiLimiter);
  app.use('/api/auth/sms/send', smsLimiter);
  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth/dev-login', loginLimiter);
  app.use('/api/ai/chat', aiLimiter);

  // ---------- 路由挂载 ----------
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/bindable', require('./routes/bindable'));
  app.use('/api/location', require('./routes/location'));
  app.use('/api/chat', require('./routes/chat'));
  app.use('/api/ai', require('./routes/ai'));
  // 前端错误监控接口（无需认证，以便认证失败本身的错误也能上报）
  app.use('/api/monitor', require('./routes/monitor'));

  // 健康检查
  app.get('/api/health', (_req, res) => {
    res.json({ code: 200, message: 'ok', data: { uptime: process.uptime() } });
  });

  // 全局错误处理
  app.use((err, _req, res, _next) => {
    console.error('[ERROR]', err);
    res.status(500).json({ code: 500, message: '服务器内部错误', data: null });
  });

  // ---------- 启动 HTTP + WebSocket ----------
  const server = http.createServer(app);
  setupWebSocket(server);

  const host = config.host || '0.0.0.0';
  server.listen(config.port, host, () => {
    const lanIps = getLanAddresses();
    console.log('========================================');
    console.log('  儿童定位管控系统 - Node.js 后端');
    console.log(`  本机   http://localhost:${config.port}`);
    console.log(`  WS     ws://localhost:${config.port}/ws/chat`);
    if (lanIps.length > 0) {
      console.log('  ---- 手机/局域网访问（需同一 WiFi）----');
      lanIps.forEach((ip) => {
        console.log(`  HTTP   http://${ip}:${config.port}`);
        console.log(`  前端   http://${ip}:5173  （先 npm run dev:mobile）`);
      });
    }
    console.log('========================================');
  });
}

main().catch((err) => {
  console.error('[FATAL] 启动失败:', err);
  process.exit(1);
});
