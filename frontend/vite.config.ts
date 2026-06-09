import os from 'node:os';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import mkcert from 'vite-plugin-mkcert';

function getLanHosts(): string[] {
  const hosts = new Set(['localhost', '127.0.0.1']);
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        hosts.add(iface.address);
      }
    }
  }
  return [...hosts];
}

function getPrimaryLanIp(): string | undefined {
  const fromEnv = process.env.VITE_DEV_LAN_IP;
  if (fromEnv) return fromEnv;
  return getLanHosts().find((h) => h.startsWith('192.168.') || h.startsWith('10.'));
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const lanHost = env.VITE_DEV_LAN_HOST || '0.0.0.0';
  const useHttpDev = env.VITE_DEV_HTTP === '1' || env.VITE_DEV_HTTP === 'true';
  const noHmr = env.VITE_DEV_NO_HMR === '1' || env.VITE_DEV_NO_HMR === 'true';
  const lanIp = getPrimaryLanIp();
  const mkcertHosts = getLanHosts();
  const httpsOrigin = lanIp && !useHttpDev ? `https://${lanIp}:5173` : undefined;

  return {
    base: mode === 'mobile' ? './' : '/',
    plugins: [
      react(),
      ...(useHttpDev || process.env.DOCKER_BUILD === '1'
        ? []
        : [mkcert({ source: 'coding', hosts: mkcertHosts })]),
    ],
    server: {
      host: lanHost,
      port: 5173,
      strictPort: true,
      ...(httpsOrigin ? { origin: httpsOrigin } : {}),
      // 手机 LAN 访问时 @vite/client 的 WebSocket 易因证书失败导致白屏，默认关闭 HMR
      hmr: noHmr
        ? false
        : lanIp && !useHttpDev
          ? {
              host: lanIp,
              port: 5173,
              protocol: 'wss' as const,
              clientPort: 5173,
              overlay: false,
            }
          : true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8080',
          changeOrigin: true,
        },
        '/ws': {
          target: 'http://127.0.0.1:8080',
          ws: true,
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: lanHost,
      port: 5173,
      strictPort: true,
      ...(httpsOrigin ? { origin: httpsOrigin } : {}),
    },
    build: {
      target: 'es2015',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('antd') || id.includes('@ant-design')) {
                return 'vendor-antd';
              }
              if (id.includes('react') || id.includes('react-dom') || id.includes('react-router')) {
                return 'vendor-react';
              }
              if (id.includes('@amap')) {
                return 'vendor-amap';
              }
              return 'vendor';
            }
          },
        },
      },
      chunkSizeWarningLimit: 600,
    },
  };
});
