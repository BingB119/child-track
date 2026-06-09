/**
 * Docker 环境冒烟测试（Windows / Linux / macOS 通用）
 * 用法: npm run docker:smoke
 */
process.env.API_BASE = process.env.API_BASE || 'http://localhost:8088/api';
await import('./smoke-test.mjs');
