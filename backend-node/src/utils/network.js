// 获取本机局域网 IPv4 地址（供手机访问提示）
const os = require('os');

function getLanAddresses() {
  const ips = [];
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  const unique = [...new Set(ips)];
  unique.sort((a, b) => {
    const score = (ip) =>
      (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
    return score(a) - score(b);
  });
  return unique;
}

/** 开发环境 CORS：允许 localhost、局域网 IP、Capacitor */
function isAllowedCorsOrigin(origin) {
  if (!origin) return true;
  if (process.env.CORS_ALLOW_ALL === '1') return true;

  const extra = (process.env.CORS_ORIGINS || process.env.PUBLIC_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return true;

  const allowed = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'capacitor://localhost',
    'ionic://localhost',
    'http://localhost',
  ];

  if (allowed.includes(origin)) return true;

  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
    // 公网 IP（云服务器部署，如 60.205.179.23）
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  } catch {
    return false;
  }
  return false;
}

module.exports = { getLanAddresses, isAllowedCorsOrigin };
