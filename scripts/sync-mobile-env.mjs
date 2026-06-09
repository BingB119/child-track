/**
 * 检测本机局域网 IP，写入前端 .env.mobile.local 与 Capacitor 开发服务器地址
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const frontendDir = path.join(root, 'frontend');

function getLanIp() {
  const ips = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
    }
  }
  const wifi = ips.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.'));
  return wifi || ips[0] || '127.0.0.1';
}

const ip = process.env.MOBILE_LAN_IP || getLanIp();
const apiOrigin = `http://${ip}:8080`;
const viteUrl = `http://${ip}:5173`;

const envContent = `# 由 scripts/sync-mobile-env.mjs 自动生成，请勿提交敏感信息
VITE_API_ORIGIN=${apiOrigin}
VITE_DEV_LAN_HOST=0.0.0.0
`;

fs.writeFileSync(path.join(frontendDir, '.env.mobile.local'), envContent, 'utf8');

const capConfig = `/* 自动生成 — 运行 npm run mobile:sync 后更新 */
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.childtrack.app',
  appName: '儿童定位管控',
  webDir: 'dist',
  server: {
    url: '${viteUrl}',
    cleartext: true,
    androidScheme: 'http',
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
`;

fs.writeFileSync(path.join(frontendDir, 'capacitor.config.ts'), capConfig, 'utf8');

console.log('');
console.log('========================================');
console.log('  移动端环境已同步');
console.log(`  局域网 IP: ${ip}`);
console.log(`  后端 API:  ${apiOrigin}`);
console.log(`  手机浏览器: ${viteUrl}`);
console.log('========================================');
console.log('');
