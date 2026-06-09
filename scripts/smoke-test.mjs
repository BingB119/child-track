/**
 * 全功能 API 冒烟测试 — 验证各模块 HTTP 接口是否正常
 * 用法: node scripts/smoke-test.mjs
 */
const BASE = process.env.API_BASE || 'http://localhost:8080/api';
const API_ORIGIN = BASE.replace(/\/api\/?$/, '');
const WS_ORIGIN = process.env.WS_BASE || API_ORIGIN.replace(/^http/, 'ws');

const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  const mark = ok ? '✓' : '✗';
  console.log(`${mark} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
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
  const { status, json } = await req('POST', '/auth/dev-login', {
    body: { phone, role },
  });
  if (status !== 200 || json?.code !== 200) {
    throw new Error(`dev-login ${phone} failed: ${status} ${JSON.stringify(json)}`);
  }
  return json.data;
}

/** 确保家长与儿童已 ACCEPTED 绑定（CI/Docker 新库自动完成） */
async function ensureParentChildBind(pToken, cToken, childPhone = '13800000002') {
  const { json: listJson } = await req('GET', '/bindable/children/all', { token: pToken });
  const accepted =
    listJson?.data?.filter((b) => b.status === 'ACCEPTED' || !b.status) ?? [];
  if (accepted.length > 0) return true;

  await req('POST', '/bindable/bindChild', {
    token: pToken,
    body: { childPhone },
  });

  const { json: pendingJson } = await req('GET', '/bindable/pending', { token: cToken });
  const bindId = pendingJson?.data?.[0]?.id;
  if (!bindId) return false;

  const { json: acceptJson } = await req('POST', `/bindable/accept/${bindId}`, { token: cToken });
  return acceptJson?.code === 200;
}

function wsSendChat(token, receiverId, content) {
  return new Promise((resolve) => {
    const WebSocket = globalThis.WebSocket;
    if (!WebSocket) {
      resolve({ ok: false, detail: '无 WebSocket' });
      return;
    }
    const ws = new WebSocket(`${WS_ORIGIN}/ws/chat?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      ws.close();
      resolve({ ok: false, detail: '超时' });
    }, 8000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ receiverId, content, type: 'TEXT' }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'TEXT' && msg.content === content) {
          clearTimeout(timer);
          ws.close();
          resolve({ ok: true, messageId: msg.id });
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

async function main() {
  console.log(`\n=== 儿童定位系统 冒烟测试 ===\nBase: ${BASE}\n`);

  // 1. 健康检查
  {
    const { status, json } = await req('GET', '/health');
    record('健康检查 /api/health', status === 200 && json?.code === 200, `uptime=${json?.data?.uptime ?? '?'}`);
  }

  // 2. 虚拟登录
  let parent, child;
  try {
    parent = await login('13800000001', 'PARENT');
    record('家长虚拟登录', true, `id=${parent.user.id}`);
    child = await login('13800000002', 'CHILD');
    record('儿童虚拟登录', true, `id=${child.user.id}`);
  } catch (e) {
    record('虚拟登录', false, e.message);
    printSummary();
    process.exit(1);
  }

  const pToken = parent.accessToken;
  const cToken = child.accessToken;
  const parentId = parent.user.id;
  const childId = child.user.id;

  // 3. 用户信息
  {
    const { json } = await req('GET', '/auth/me', { token: pToken });
    record('获取当前用户 /auth/me', json?.code === 200, json?.data?.nickname);
  }

  // 4. 绑定关系（新库自动完成绑定）
  {
    const ok = await ensureParentChildBind(pToken, cToken);
    record('亲子绑定（自动建立）', ok, ok ? 'ACCEPTED' : '绑定失败');
  }
  {
    const { json } = await req('GET', '/bindable/children/all', { token: pToken });
    const accepted = json?.data?.filter((b) => b.status === 'ACCEPTED' || !b.status) ?? [];
    record('家长获取绑定儿童', json?.code === 200, `共${json?.data?.length ?? 0}条, 已确认${accepted.length}`);
  }
  {
    const { json } = await req('GET', '/bindable/parents', { token: cToken });
    record('儿童获取绑定家长', json?.code === 200, `共${json?.data?.length ?? 0}条`);
  }

  // 5. 位置
  {
    const { json } = await req('POST', '/location/report', {
      token: cToken,
      body: {
        latitude: 38.816785,
        longitude: 115.488848,
        address: '冒烟测试位置',
        accuracy: 30,
      },
    });
    record('儿童上报位置', json?.code === 200, json?.message);
  }
  {
    const { json } = await req('GET', `/location/child/${childId}`, { token: pToken });
    record(
      '家长查询儿童位置',
      json?.code === 200 && !!json?.data,
      json?.data ? `lat=${json.data.latitude}` : json?.message || '无数据'
    );
  }
  {
    const { json } = await req('GET', `/location/history/${childId}?hours=24&limit=50`, { token: pToken });
    const count = json?.data?.length ?? 0;
    record('家长查询位置轨迹', json?.code === 200 && count > 0, `${count} 个点`);
  }

  // 6. 聊天（WebSocket 发送 + 历史）
  const chatContent = `[冒烟测试] ${Date.now()}`;
  let messageId = null;
  {
    const sent = await wsSendChat(pToken, childId, chatContent);
    record('WebSocket 发送聊天', sent.ok, sent.ok ? `msgId=${sent.messageId}` : sent.detail);
    if (sent.messageId) messageId = sent.messageId;
  }
  {
    const { json } = await req('GET', `/chat/history/${childId}`, { token: pToken });
    const found = json?.data?.some((m) => m.content === chatContent);
    if (!messageId && found) {
      messageId = json.data.find((m) => m.content === chatContent)?.id;
    }
    record('获取聊天历史', json?.code === 200 && found, `${json?.data?.length ?? 0} 条`);
  }

  // 7. 聊天删除（若有消息）
  if (messageId && !String(messageId).startsWith('local')) {
    const { json } = await req('DELETE', `/chat/messages/${messageId}`, { token: pToken });
    record('删除单条聊天', json?.code === 200, `id=${messageId}`);
  } else {
    record('删除单条聊天', true, '跳过（无消息 ID）');
  }

  // 8. AI 助手（需 DEEPSEEK_API_KEY 真连网）
  {
    if (process.env.SKIP_AI_TEST === '1') {
      record('AI 对话（DeepSeek 真连网）', true, '跳过（SKIP_AI_TEST=1）');
    } else {
      const { json } = await req('POST', '/ai/chat', {
        token: pToken,
        body: { message: '请只回复：在线', history: [] },
      });
      const reply = json?.data?.reply || '';
      const isFallback =
        reply.includes('AI 安全助手') && reply.includes('请问有什么可以帮您');
      const ok = json?.code === 200 && reply && !isFallback;
      record(
        'AI 对话（DeepSeek 真连网）',
        ok,
        ok ? `回复: ${reply.slice(0, 30)}` : isFallback ? '仍为离线兜底，请检查 DEEPSEEK_API_KEY' : json?.message
      );
    }
  }

  // 9. 监控上报与统计
  {
    const { json } = await req('POST', '/monitor/error', {
      body: {
        message: 'smoke-test',
        url: 'http://localhost/smoke',
        type: 'manual',
      },
    });
    record('错误监控上报', json?.code === 200);
  }
  {
    const { json } = await req('GET', '/monitor/stats', { token: pToken });
    record('错误监控统计', json?.code === 200, `total=${json?.data?.total ?? 0}`);
  }

  // 9b. 用户资料
  {
    const { json } = await req('PATCH', '/auth/profile', {
      token: pToken,
      body: { nickname: '冒烟测试家长' },
    });
    record('更新用户资料', json?.code === 200, json?.data?.nickname);
  }

  // 10. Token 刷新
  {
    const { json } = await req('POST', '/auth/refresh', {
      body: { refreshToken: parent.refreshToken },
    });
    const refreshed = json?.code === 200 && json?.data?.accessToken;
    record('Token 刷新', refreshed);
    if (json?.data?.refreshToken) {
      parent.refreshToken = json.data.refreshToken;
    }
  }

  // 11. WebSocket 心跳
  await testWebSocketPing(pToken);

  printSummary();
}

function testWebSocketPing(token) {
  return new Promise((resolve) => {
    const WebSocket = globalThis.WebSocket;
    if (!WebSocket) {
      record('WebSocket 心跳', false, '环境无 WebSocket');
      resolve();
      return;
    }
    const ws = new WebSocket(`${WS_ORIGIN}/ws/chat?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      ws.close();
      record('WebSocket 心跳', false, '超时');
      resolve();
    }, 5000);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'PING', ts: Date.now() }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'PONG' || msg.type === 'PING') {
          clearTimeout(timer);
          record('WebSocket 心跳', true, 'PING/PONG 正常');
          ws.close();
          resolve();
        }
      } catch {
        /* ignore */
      }
    };
    ws.onerror = () => {
      clearTimeout(timer);
      record('WebSocket 心跳', false, '连接错误');
      resolve();
    };
  });
}

function printSummary() {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== 结果: ${passed}/${results.length} 通过 ===`);
  if (failed.length) {
    console.log('\n未通过:');
    failed.forEach((f) => console.log(`  - ${f.name}: ${f.detail}`));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('测试异常:', e);
  process.exit(1);
});
