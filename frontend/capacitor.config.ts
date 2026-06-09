/* 自动生成 — 运行 npm run mobile:sync 后更新 */
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.childtrack.app',
  appName: '儿童定位管控',
  webDir: 'dist',
  server: {
    url: 'http://192.168.0.3:5173',
    cleartext: true,
    androidScheme: 'http',
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
