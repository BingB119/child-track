/**
 * 全功能验证 — 配置 + API + WebSocket 聊天 + 前端可达性
 * 用法: node scripts/verify-all-features.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const API = process.env.API_BASE || 'http://localhost:8080/api';
const FRONTEND = process.env.FRONTEND_BASE || 'https://localhost:5173';

const results = [];

function record(category, name, ok, detail = '') {
  results.push({ category, name, ok, detail });
  const mark = ok ? '✓' : '✗';
  console.log(`${mark} [${category}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function readEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
  return out;
}

function maskKey(val) {
  if (!val) return '(未配置)';
  if (val.length <= 8) return '***';
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

async function req(method, urlPath, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${urlPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function login(phone, role) {
  const { status, json } = await req('POST', '/auth/dev-login', { body: { phone, role } });
  if (status !== 200 || json?.code !== 200) throw new Error(`dev-login failed: ${JSON.stringify(json)}`);
  return json.data;
}

function wsChatTest(token, receiverId, content) {
  return new Promise((resolve) => {
    const WebSocket = globalThis.WebSocket;
    if (!WebSocket) {
      resolve({ ok: false, detail: '无 WebSocket' });
      return;
    }
    const ws = new WebSocket(`ws://localhost:8080/ws/chat?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      ws.close();
      resolve({ ok: false, detail: '超时' });
    }, 8000);
    let gotEcho = false;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          receiverId,
          content,
          type: 'TEXT',
        })
      );
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'TEXT' && msg.content === content) {
          gotEcho = true;
          clearTimeout(timer);
          ws.close();
          resolve({ ok: true, detail: `msgId=${msg.id}` });
        }
      } catch {
        /* ignore */
      }
    };
    ws.onerror = () => {
      clearTimeout(timer);
      resolve({ ok: false, detail: '连接错误' });
    };
  });
}

async function checkConfig() {
  console.log('\n--- 一、环境配置 ---\n');
  const backendEnv = readEnv(path.join(ROOT, 'backend-node', '.env'));
  const frontendEnv = readEnv(path.join(ROOT, 'frontend', '.env'));

  const deepseek = backendEnv.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY;
  const spug = backendEnv.SPUG_TEMPLATE_ID || process.env.SPUG_TEMPLATE_ID;
  const amapKey = frontendEnv.VITE_AMAP_KEY;
  const amapSecret = frontendEnv.VITE_AMAP_SECRET;

  record(
    '配置',
    'DeepSeek API Key',
    !!deepseek && deepseek.startsWith('sk-'),
    maskKey(deepseek)
  );
  record('配置', 'Spug 短信模板 ID', !!spug && spug.length > 5, maskKey(spug));
  record(
    '配置',
    '高德地图 Key',
    !!amapKey && amapKey !== 'YOUR_AMAP_KEY',
    maskKey(amapKey)
  );
  record('配置', '高德安全密钥', !!amapSecret && amapSecret.length > 10, maskKey(amapSecret));

  const jwtOk =
    backendEnv.JWT_ACCESS_SECRET &&
    !backendEnv.JWT_ACCESS_SECRET.includes('请改成');
  record(
    '配置',
    'JWT 密钥（生产建议）',
    jwtOk,
    jwtOk ? '已自定义' : '仍为占位文字，答辩演示可用'
  );
}

async function checkApi() {
  console.log('\n--- 二、后端 API ---\n');

  const { status, json } = await req('GET', '/health');
  record('API', '健康检查', status === 200 && json?.code === 200);

  let parent, child;
  try {
    parent = await login('13800000001', 'PARENT');
    child = await login('13800000002', 'CHILD');
    record('API', '双角色虚拟登录', true);
  } catch (e) {
    record('API', '双角色虚拟登录', false, e.message);
    return null;
  }

  const pToken = parent.accessToken;
  const cToken = child.accessToken;
  const childId = child.user.id;

  {
    const { json } = await req('GET', '/auth/me', { token: pToken });
    record('API', '用户信息 /auth/me', json?.code === 200);
  }
  {
    const { json } = await req('POST', '/auth/logout', { token: pToken });
    record('API', '退出登录 /auth/logout', json?.code === 200);
    parent = await login('13800000001', 'PARENT');
  }
  const pToken2 = parent.accessToken;

  {
    const { json } = await req('GET', '/bindable/children/all', { token: pToken2 });
    const hasBind = (json?.data?.length ?? 0) > 0;
    record('API', '亲子绑定列表', json?.code === 200, hasBind ? '已有绑定' : '无绑定（需手动绑定）');
  }
  {
    const { json } = await req('POST', '/location/report', {
      token: cToken,
      body: { latitude: 38.816785, longitude: 115.488848, address: '验证测试', accuracy: 25 },
    });
    record('API', '儿童位置上报', json?.code === 200);
  }
  {
    const { json } = await req('GET', `/location/child/${childId}`, { token: pToken2 });
    record('API', '家长查最新位置', json?.code === 200 && !!json?.data);
  }
  {
    const { json } = await req('GET', `/location/history/${childId}?hours=24`, { token: pToken2 });
    record('API', '位置轨迹历史', json?.code === 200, `${json?.data?.length ?? 0} 点`);
  }

  const testMsg = `[全功能验证] ${Date.now()}`;
  const wsResult = await wsChatTest(pToken2, childId, testMsg);
  record('API', 'WebSocket 发聊天消息', wsResult.ok, wsResult.detail);

  if (wsResult.ok) {
    const { json } = await req('GET', `/chat/history/${childId}`, { token: pToken2 });
    const found = json?.data?.some((m) => m.content === testMsg);
    record('API', '聊天历史持久化', json?.code === 200 && found, found ? '已入库' : '未找到');
    const lastId = json?.data?.find((m) => m.content === testMsg)?.id;
    if (lastId) {
      const del = await req('DELETE', `/chat/messages/${lastId}`, { token: pToken2 });
      record('API', '删除单条聊天', del.json?.code === 200);
    }
  }

  {
    const { json } = await req('POST', '/ai/chat', {
      token: pToken2,
      body: { message: '请只回复：OK', history: [] },
    });
    const reply = json?.data?.reply || '';
    const fallback = reply.includes('请问有什么可以帮您');
    record('API', 'DeepSeek AI 真连网', json?.code === 200 && reply && !fallback, reply.slice(0, 40));
  }

  {
    const { json } = await req('POST', '/auth/sms/send', { body: { phone: '13800000099' } });
    const spugMode = !json?.data?.devCode;
    record(
      'API',
      '短信发送（Spug 模式）',
      json?.code === 200,
      spugMode ? '已走 Spug（看后端日志/手机）' : '开发模式返回 devCode'
    );
  }

  {
    const { json } = await req('POST', '/monitor/error', {
      body: { message: 'verify-all', url: 'http://localhost/verify', type: 'manual' },
    });
    record('API', '错误监控上报', json?.code === 200);
  }
  {
    const { json } = await req('GET', '/monitor/stats', { token: pToken2 });
    record('API', '错误监控统计', json?.code === 200);
  }
  {
    const { json } = await req('PATCH', '/auth/profile', {
      token: pToken2,
      body: { nickname: '功能验证家长' },
    });
    record('API', '用户资料更新', json?.code === 200);
  }
  {
    const { json } = await req('POST', '/auth/refresh', {
      body: { refreshToken: parent.refreshToken },
    });
    record('API', 'Token 刷新', json?.code === 200 && !!json?.data?.accessToken);
  }

  return { pToken: pToken2, childId };
}

async function checkFrontend() {
  console.log('\n--- 三、前端服务 ---\n');
  try {
    const res = await fetch(FRONTEND, { redirect: 'follow' });
    const html = await res.text();
    const ok = res.ok && html.includes('儿童定位管控系统');
    record('前端', `页面可访问 ${FRONTEND}`, ok, `status=${res.status}`);
    record('前端', '生产构建产物', fs.existsSync(path.join(ROOT, 'frontend', 'dist', 'index.html')));
  } catch (e) {
    record('前端', `页面可访问 ${FRONTEND}`, false, e.message);
    record('前端', '生产构建产物', fs.existsSync(path.join(ROOT, 'frontend', 'dist', 'index.html')));
  }
}

function printManualChecklist() {
  console.log('\n--- 四、需浏览器/双机手测（代码已实现，自动化未覆盖）---\n');
  const manual = [
    ['滑块验证码', '登录页获取验证码前弹出，拖到最右'],
    ['主题亮/暗 + 主题色', '右下角齿轮切换'],
    ['中/英国际化', '齿轮 → 语言'],
    ['通知铃铛跳转聊天', '收消息后点铃铛条目'],
    ['高德地图渲染', '家长端定位页选儿童，地图+轨迹线'],
    ['驾车/步行导航', '地图底部导航按钮'],
    ['语音/视频通话', '聊天页电话图标，需 HTTPS + 麦克风权限'],
    ['语音转文字', '聊天麦克风，Chrome/HTTPS'],
    ['手机响应式布局', '手机浏览器打开 https://电脑IP:5173'],
    ['儿童 30s 自动上报', '儿童端登录后状态提示'],
  ];
  for (const [name, how] of manual) {
    console.log(`  ○ ${name} — ${how}`);
  }

  console.log('\n--- 五、规划未实现（答辩可说扩展方向）---\n');
  console.log('  · 电子围栏告警');
  console.log('  · TURN 中继（复杂 NAT 跨网通话）');
  console.log('  · 服务端滑块验证码校验');
}

function printSummary() {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n========================================`);
  console.log(`自动化验证: ${passed}/${results.length} 通过`);
  if (failed.length) {
    console.log('\n未通过项:');
    failed.forEach((f) => console.log(`  - [${f.category}] ${f.name}: ${f.detail}`));
    process.exit(1);
  }
  console.log('后端与配置项均可正常工作。请对照第四节在浏览器完成 UI/通话手测。');
}

async function main() {
  console.log('\n======== 儿童定位系统 · 全功能验证 ========\n');
  await checkConfig();
  await checkApi();
  await checkFrontend();
  printManualChecklist();
  printSummary();
}

main().catch((e) => {
  console.error('验证异常:', e);
  process.exit(1);
});
