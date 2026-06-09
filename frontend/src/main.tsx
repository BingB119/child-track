import './i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { init as initErrorMonitor } from './utils/errorMonitor';

function showBootError(msg: string) {
  const root = document.getElementById('root');
  if (!root) return;
  root.innerHTML = `<div id="app-boot-error">${msg}</div>`;
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('找不到 #root 容器');
}

try {
  initErrorMonitor();
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  showBootError(`应用启动失败：${msg}`);
}
