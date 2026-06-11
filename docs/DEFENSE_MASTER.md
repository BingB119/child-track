# 儿童定位管控系统 — 讲解总文档

> **云端演示地址**：http://39.96.41.232  
> **本地开发**：`npm run mobile:dev` → https://localhost:5173  
> **讲解主文档（推荐）**：[`DEFENSE_PRESENTATION.md`](./DEFENSE_PRESENTATION.md)  
> **详细讲解稿（旧版保留）**：[`DEFENSE_READ_ALOUD.md`](./DEFENSE_READ_ALOUD.md)  
> **流程图**：[`diagrams/`](./diagrams/)（已含 `.mmd` 源文件与 `.png` 图片，可直接插入 PPT）

---

## 一、九大亮点实现核查

| # | 亮点 | 实现状态 | 核心文件 | 验证方式 |
|---|------|----------|----------|----------|
| 1 | Docker 容器化部署 | ✅ 已实现 | `docker-compose.yml`、`backend-node/Dockerfile`、`frontend/Dockerfile`、`deploy/docker-deploy.sh` | 服务器 `docker compose ps` 两容器 healthy |
| 2 | CI/CD | ✅ 已实现 | `.github/workflows/ci.yml`、`cd.yml`、`scripts/docker-smoke.mjs` | GitHub Actions CI 绿勾；19 项冒烟 |
| 3 | 认证与授权（短信登录 + 双 Token） | ✅ 已实现 | `smsService.js`、`auth.js`、`jwt.js`、`tokenService.js`、`request.ts` | 云端短信登录；Token 刷新 + 登出吊销 |
| 4 | 国际化 + 主题切换 | ✅ 已实现 | `frontend/src/i18n/`、`ThemeContext.tsx`、`ThemeSettings.tsx` | 齿轮切换中/英、亮/暗、主题色 |
| 5 | AI 对话 | ✅ 已实现 | `services/aiService.js`、`routes/ai.js`、`AiChatPanel.tsx` | DeepSeek 真连网；儿童端也可用 |
| 6 | 语音转文字 | ✅ 已实现 | `hooks/useSpeechRecognition.ts`、`ChatPanel.tsx` | 聊天页麦克风 → 文字入框 |
| 7 | 移动端适配 | ✅ 已实现 | Capacitor、`useIsMobile.ts`、`npm run mobile:dev` | 手机同 WiFi 访问；Android 壳 |
| 8 | 地图 | ✅ 已实现 | `MapComponent.tsx`、`locationService.ts` | 高德地图 Marker + 导航 |
| 9 | WebSocket | ✅ 已实现 | `websocket/chat.js`、`chatService.ts` | 实时聊天 + 通话信令 |

**结论：9 项亮点均已落地，其中第 3 项为「短信验证码登录 + 双 Token」完整认证链路。**

---

## 二、口播逻辑顺序（推荐）

每个亮点**严格按此顺序**讲（详见 [`DEFENSE_PRESENTATION.md`](./DEFENSE_PRESENTATION.md)）：

1. **是什么**（定义 + 概念 + 生活类比）  
2. **实现流程与操作步骤** + **文字版解释**（表格后接一段话串起全流程）  
3. **代码片段与讲解**  
4. **文件地图**  
5. **常见疑惑**  
6. **讲解稿**  
7. **附**（数据流、流程图等，放讲解稿后面）  

> 旧版详细稿：[`DEFENSE_READ_ALOUD.md`](./DEFENSE_READ_ALOUD.md)

整体讲解顺序：**部署与工程化（1→2）→ 认证与体验（3→4）→ 业务功能（5→9）**。

---

## 亮点 1：Docker 容器化部署

### What — 干什么

将前端 Nginx 与 Node 后端打成两个镜像，用 Compose 一键启动，解决「在我电脑能跑、服务器不行」的环境一致性问题。

### Why — 技术选型

| 方案 | 优点 | 缺点 | 本项目选择 |
|------|------|------|------------|
| 手动装 Node + PM2 + Nginx | 简单直观 | 环境漂移、依赖难复现 | 并存备选 |
| **Docker Compose** | 一次构建到处运行；Volume 持久化 SQLite | 需学容器基础 | **主方案** |
| K8s | 大规模编排 | 毕设过重 | 未采用 |

### 难懂知识点

| 概念 | 一句话 |
|------|--------|
| 双容器 | web=Nginx 静态+反代；backend=Node，8080 仅内网 |
| 反代 | 浏览器只访问 `:80`，Nginx 把 `/api`、`/ws` 转给 backend |
| Volume | SQLite 写在卷里，删容器不删数据 |
| healthcheck | backend 探活通过后 web 才启动 |

### How — 实现逻辑

```
浏览器 :80 → web(Nginx) → backend:8080 → SQLite Volume
```

**代码 1 — Compose**（讲：持久化 + 启动顺序）：

```yaml
backend:
  volumes: [childtrack-data:/repo/backend-node/data]  # SQLite 落卷
  healthcheck: { test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:8080/api/health'] }
web:
  depends_on: { backend: { condition: service_healthy } }  # API 就绪再开网页
```

**代码 2 — Nginx**（讲：SPA + WebSocket Upgrade）：

```nginx
location / { try_files $uri $uri/ /index.html; }           # React 路由
location /api/ { proxy_pass http://backend:8080/api/; }
location /ws/ {
  proxy_set_header Upgrade $http_upgrade;                    # WS 握手必备
  proxy_read_timeout 86400;
}
```

**代码 3 — entrypoint**（讲：SQLite 写权限踩坑）：

```sh
chown -R node:node /repo/backend-node/data && exec su-exec node "$@"
```

### 流程图

见 `docs/diagrams/01-docker.mmd`

### 关键文件

| 文件 | 作用 |
|------|------|
| `docker-compose.yml` | 服务编排 |
| `backend-node/Dockerfile` | 后端镜像 |
| `frontend/Dockerfile` | 前端构建 + Nginx |
| `deploy/nginx-docker.conf` | `/api`、`/ws` 反代 |
| `deploy/docker-deploy.sh` | 服务器一键脚本 |
| `.env.docker.example` | 环境变量模板 |

---

## 亮点 2：CI/CD

### What

代码 push 到 GitHub 后自动构建 Docker、跑冒烟测试；main 分支 CI 通过后可 SSH 自动部署。

### Why

| 方案 | 说明 | 选择 |
|------|------|------|
| 纯手动 scp 部署 | 快但易漏测 | 开发期可用 |
| **GitHub Actions** | 与仓库一体、免费、YAML 配置 | **已采用** |
| Jenkins 自建 | 灵活但运维成本高 | 未采用 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| CI | push 后云端自动 build + 测试 |
| 冒烟测试 | 不测每个细节，测核心链路能否跑通 |
| concurrency | 同分支新 push 取消旧任务，省时间 |

### How — 实现逻辑

1. 准备 `.env.docker`（CI 开 `ALLOW_DEV_LOGIN`、端口 8088）  
2. `docker compose up -d --build`  
3. 循环 curl health  
4. `docker-smoke.mjs` 19 项 → `down -v` 清理  

**代码 — CI 核心**（讲：测试环境 + 冒烟）：

```yaml
- run: |
    cp .env.docker.example .env.docker
    echo "ALLOW_DEV_LOGIN=true" >> .env.docker
    echo "HTTP_PORT=8088" >> .env.docker
- run: docker compose --env-file .env.docker up -d --build
- run: node scripts/docker-smoke.mjs   # 失败 exit 1 → GitHub 红叉
```

**CD**（可选）：CI 成功后 `workflow_run` 触发 CD → SSH → `git fetch` + `reset --hard` → `compose up --build`；未配 `DEPLOY_HOST` 则跳过。

### 流程图

见 `docs/diagrams/02-cicd.mmd`

---

## 亮点 3：认证与授权体系（短信验证码登录 + 双 Token）

### What

一条完整认证链路：

1. **短信验证码登录**：证明「手机号主人是谁」，家长/儿童按 role 区分  
2. **双 Token**：登录后 Access 短期访问 API/WS，Refresh 长期无感续期，登出可吊销  

### Why

| 维度 | 短信 vs 密码 | 双 Token vs 单 Token |
|------|--------------|----------------------|
| 体验 | 儿童无需记密码 | 不用每次短信；不用频繁重新登录 |
| 安全 | Spug 真短信 + 限频锁定 | Access 短期降泄露面；Refresh 服务端可吊销轮转 |
| 实现 | `smsService.js` + Spug | `jwt.js` + `refresh_sessions` 表 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| 短信 | 证明手机号主人；Map 存码 + 5 次锁定 + 60s 冷却 |
| Access | 短期，带 role，用于 API/WS |
| Refresh | 长期，仅 `/auth/refresh`；库中存哈希可吊销 |
| 轮转 | 每次 refresh 旧 Refresh 立即作废 |

### How — 实现逻辑（6 步）

发码 → 验码登录 → `issueTokensForUser` → 日常带 Access → 401 无感 refresh → 登出 revoke

**代码 1 — 发码**（`smsService.js`）：

```javascript
const code = String(crypto.randomInt(100000, 1000000));  // 安全随机 6 位
codeStore.set(phone, { code, expireAt, failCount: 0, sentAt: Date.now() });
```

**代码 2 — 登录签发**（`auth.js`）：

```javascript
if (await verifyCode(phone, code) !== 'ok') return res.status(400).json(...);
const tokens = generateTokenPair(user);
tokenService.registerRefreshSession(user.id, tokens.refreshToken, expiresAt);
```

**代码 3 — 类型隔离**（`jwt.js`）：

```javascript
jwt.sign({ userId, role, type: 'access' }, accessSecret, { expiresIn: '2h' });
jwt.sign({ userId, type: 'refresh', jti: uuid() }, refreshSecret, { expiresIn: '7d' });
```

**代码 4 — 401 无感刷新**（`request.ts`）：

```typescript
if (isRefreshing) pendingQueue.push(...);  // 并发只刷一次
const { accessToken, refreshToken } = await refresh();
chatWs.ensureConnected(accessToken);
return request(originalRequest);
```

**安全加固**：生产关 dev-login；手机号哈希；Refresh 哈希入库。  

### 流程图

- 登录：`docs/diagrams/03-sms-login.png`  
- 刷新/登出：`docs/diagrams/05-dual-token.png`  

### 关键文件

| 文件 | 职责 |
|------|------|
| `smsService.js` | 发码、校验、锁定 |
| `auth.js` | /sms/send、/login、/refresh、/logout |
| `jwt.js` | 生成/验证双 Token |
| `tokenService.js` | 会话登记、吊销、轮转 |
| `request.ts` | 401 拦截、无感刷新 |

---

## 亮点 4：国际化 + 主题切换（合并讲解）

### What

- **i18n**：界面中英文切换，API 错误信息本地化
- **主题**：亮/暗模式、自定义主题色，刷新后保持

### Why

| 技术 | 替代方案 | 为何选用 |
|------|----------|----------|
| **i18next** | react-intl | 生态成熟、JSON 文案分离 |
| **Ant Design ConfigProvider** | 手写 CSS 变量 | 与组件库深度集成 |
| **ThemeContext + localStorage** | 仅 CSS 媒体查询 | 用户可主动切换并持久化 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| `t('key')` | 文案查 JSON 表，换语言 = 换表 |
| Ant locale | 分页/日期组件语言需 ConfigProvider |
| `data-theme` | 非 Ant 区域（地图、聊天）靠 CSS 变量 |

### How — 实现逻辑

齿轮 → `setAppLanguage` / `setIsDark` → localStorage → ConfigProvider 全局生效

**代码 1 — i18n**（`i18n/index.ts`）：

```typescript
void i18n.init({ resources: { 'zh-CN': zhCN, 'en-US': enUS }, lng: getInitialLang() });
export function setAppLanguage(lang) {
  localStorage.setItem('app_lang', lang);
  void i18n.changeLanguage(lang);
}
```

**代码 2 — 主题**（`App.tsx`）：

```tsx
<ConfigProvider
  locale={antdLocale}
  theme={{ algorithm: isDark ? darkAlgorithm : defaultAlgorithm, token: { colorPrimary } }}
>
```

### 流程图

见 `docs/diagrams/04-i18n-theme.mmd`

---

## 亮点 5：AI 对话

### What

家长/儿童端均可与 AI 安全助手对话；后端代理 DeepSeek，Key 不暴露给前端。

### Why

| 方案 | 说明 | 选择 |
|------|------|------|
| 前端直连 OpenAI | Key 泄露 | ❌ |
| **后端代理 DeepSeek** | OpenAI 兼容、成本低 | ✅ |
| 纯规则回复 | 无智能感 | 仅作 API Key 缺失兜底 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| 后端代理 | Key 在服务器环境变量，前端 F12 看不到 |
| system prompt | 按 PARENT/CHILD 切换人设 |
| sanitizeHistory | 防篡改 history、超长注入 |

### How — 实现逻辑

前端 POST → authenticate → sanitize → buildSystemPrompt(含真实日期) → HTTPS DeepSeek

**代码 1 — 路由**（`routes/ai.js`）：

```javascript
router.post('/chat', authenticate, authorize('PARENT','CHILD'), async (req, res) => {
  const reply = await chatWithAI(message, sanitizeHistory(history), req.user.role);
});
```

**代码 2 — DeepSeek**（`aiService.js`）：

```javascript
if (!apiKey) return getFallbackResponse(message, role);  // 无 Key 兜底
const messages = [{ role: 'system', content: buildSystemPrompt(role) }, ...history, { role: 'user', content }];
// https.request → /chat/completions
```

### 流程图

见 `docs/diagrams/06-ai-chat.mmd`

---

## 亮点 6：语音转文字

### What

儿童聊天时点击麦克风，语音实时转文字填入输入框，改完再发送。

### Why

| 环境 | API | 原因 |
|------|-----|------|
| Android App | Capacitor SpeechRecognition 插件 | 原生识别更稳 |
| 浏览器 | webkitSpeechRecognition | 免插件 |
| **Hybrid 双通道** | 运行时 `Capacitor.isNativePlatform()` 分支 | 一套 UI 覆盖两端 |

**设计选择**：结果**先入框再发送**（非自动发送），方便纠错。

### 难懂知识点

| 概念 | 说明 |
|------|------|
| 客户端识别 | 音频不上传服务器，只传文字 |
| Hybrid | `isNative` 分支选插件或 Web API |
| 先入框再发送 | transcript → inputText，用户确认后 WS 发送 |

### How — 实现逻辑

点麦克风 → 权限 → startNative/Web → partial 更新 transcript → 用户点发送

**代码**（`useSpeechRecognition.ts`）：

```typescript
const isNative = Capacitor.isNativePlatform();
const startListening = (baseText = '') => {
  if (isNative) void startNativeListening();  // partialResults: true
  else void startWebListening();              // webkitSpeechRecognition
};
// ChatPanel: useEffect(() => setInputText(transcript), [transcript]);
```

### 流程图

见 `docs/diagrams/07-speech.mmd`

---

## 亮点 7：移动端适配

### What

同一套 React 代码适配桌面浏览器、手机浏览器、Capacitor Android 壳。

### Why

| 技术 | 作用 |
|------|------|
| **Capacitor** | Web 技术打包原生 App，比 RN 复用现有 React 代码 |
| **Vite `--host 0.0.0.0`** | 局域网手机可访问 dev 服务 |
| **`useIsMobile` 断点 991px** | 与 Ant Design `lg` 对齐，切换底栏/侧栏布局 |
| **`sync-mobile-env.mjs`** | 自动写入本机局域网 IP 到 `capacitor.config.ts` |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| `mobile:sync` | 写局域网 IP 到 Capacitor |
| 991.98px | 与 Ant Design `lg` 对齐 |
| 同源部署 | 生产 `window.location.origin`，零配置 |

### How — 实现逻辑

`mobile:dev` → 手机访问 Vite → `useIsMobile` 切布局 → `apiConfig` 解析 API 地址

**代码 1**（`useIsMobile.ts`）：`matchMedia('(max-width: 991.98px)')`  
**代码 2**（`apiConfig.ts`）：`PROD ? window.location.origin : hostname:8080`

### 流程图

见 `docs/diagrams/08-mobile.mmd`

---

## 亮点 8：地图

### What

家长端高德地图展示儿童实时位置、历史轨迹，支持驾车/步行导航。

### Why

| 方案 | 说明 | 选择 |
|------|------|------|
| 原生 Android 地图 SDK | 需双份代码 | 未采用 |
| **高德 Web JS API** | 与 React 同栈、Key 白名单可控 | ✅ |
| Leaflet | 国内偏转需额外处理 | 未采用 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| GCJ-02 | 中国地图坐标系，GPS 需转换 |
| accuracy | 0~500m，过滤劣质定位 |
| Polyline | 多点数组画轨迹折线 |

### How — 实现逻辑

儿童 report → DB → 家长 latest 更新 Marker → trail 画 Polyline → Driving 导航

**代码 1 — 上报**（`location.js`）：`authorize('CHILD')` + `accuracy` 校验 + 限流  
**代码 2 — 地图**（`MapComponent.tsx`）：

```typescript
AMapLoader.load({ key, plugins: ['AMap.Polyline', 'AMap.Driving'] })
  .then((AMap) => {
    childMarkerRef.current?.setPosition([lng, lat]);
    new AMap.Polyline({ path, strokeColor: '#1890ff' });
  });
```

### 流程图

见 `docs/diagrams/09-map.mmd`

---

## 亮点 9：WebSocket 实时通信

### What

亲子实时聊天；WebRTC 通话信令（Offer/Answer/ICE）同连接透传。

### Why

| 方案 | 延迟 | 选择 |
|------|------|------|
| HTTP 轮询 | 高 | ❌ |
| SSE 单向 | 不能双向 | ❌ |
| **WebSocket** | 低、双向 | ✅ |
| 信令与聊天共用连接 | 减连接数 | `CALL_*` 类型分支 |

### 难懂知识点

| 概念 | 说明 |
|------|------|
| Upgrade | HTTP 升级为 WS，之后传 JSON 帧 |
| query token | 浏览器 WS 不便设 Authorization |
| 信令 vs 聊天 | CALL_* 只转发；聊天 INSERT 后推送 |

### How — 实现逻辑

`?token=Access` 握手 → onlineClients → areUsersBound → 分流处理 → 前端心跳重连

**代码 1 — 握手**（`websocket/chat.js`）：

```javascript
const payload = verifyAccessToken(query.token);
if (!payload) { socket.write('HTTP/1.1 401\r\n\r\n'); socket.destroy(); }
```

**代码 2 — 分流**：

```javascript
if (SIGNAL_TYPES.includes(msg.type)) sendToUser(receiverId, msg);  // 信令
else { db.prepare('INSERT INTO chat_messages ...').run(...); sendToUser(...); }
```

### 流程图

见 `docs/diagrams/10-websocket.mmd`

---

## 三、流程图 PNG

`docs/diagrams/` 下已生成 10 张 PNG（`01-docker.png` … `10-websocket.png`），汇报 PPT 可直接插入。

如需重新导出：

```powershell
npx @mermaid-js/mermaid-cli -i docs/diagrams/01-docker.mmd -o docs/diagrams/01-docker.png
```

---

## 四、PPT 制作 AI 提示词

将以下提示词复制到 ChatGPT / Kimi / 通义等，生成 **9 页**技术汇报 PPT（风格参考：左侧编号步骤+右侧代码块+底部「实现/设计」总结）：

```
请为「儿童定位管控系统」毕设汇报制作 9 页 PPT，风格：深色技术风、左侧步骤编号、右侧代码片段、底部黄字总结区。

每页结构：
- 标题：亮点名称
- 左上：What 一句话场景
- 左中：Why 技术对比表（2~3 行）
- 右侧：核心代码 5~8 行（带文件名）
- 底部总结分两栏：「一、实现」全链路一句话；「二、设计」为何这样设计 3 个 bullet
- 配一张流程图（用 Mermaid 或框图）

9 页顺序：
1 Docker Compose 双容器 Nginx+Node+SQLite Volume
2 GitHub Actions CI 构建+冒烟 CD SSH 部署
3 认证与授权（合并一页）：短信验证码登录 Spug+crypto.randomInt+5次锁定 → 登录签发双 Token → Access/Refresh 轮转+refresh_sessions 吊销+401无感刷新
4 i18n i18next + ThemeContext 亮暗主题
5 AI 对话 DeepSeek 后端代理 家长儿童双 Prompt
6 语音转文字 Hybrid Capacitor插件 vs Web Speech API 先入框再发送
7 移动端 Capacitor+Vite 局域网+useIsMobile 响应式
8 高德地图 Web JS API Marker轨迹导航
9 WebSocket 聊天+WebRTC信令 绑定校验 JWT握手

（可选附加页）系统架构总览（浏览器→Nginx→Node→SQLite + WS + 高德 + DeepSeek + Spug）

配色：深蓝背景 #0d1117，代码区 #161b22，强调色 #58a6ff，总结区 #f0b429 标题。
字体：标题微软雅黑加粗，代码 Consolas。
```

---

## 五、附录

### 本地/云端命令速查

| 场景 | 命令 |
|------|------|
| 本地开发 | `npm run mobile:dev` |
| 本地冒烟（npm 直跑后端） | `node scripts/smoke-test.mjs` |
| Docker 启动 | `npm run docker:up` |
| Docker 验证 | `docker compose --env-file .env.docker ps`；`curl http://localhost:8088/api/health` |
| Docker 停止 | `npm run docker:down` |
| CI 冒烟（Docker 已起） | `npm run docker:smoke` |
| CI 本地复现 | 见 `DEFENSE_PRESENTATION.md` 亮点 2「演示（命令速查）」精简版 |
| CD 自动部署 | CI 绿勾后 Actions 自动跑 **CD**；或 Actions → CD → Run workflow（需配 `DEPLOY_HOST` 等 Secrets） |
| CD 服务器等价 | `git fetch` + `git reset --hard <SHA>` + `docker compose up --build`（见亮点 2 CD 演示） |
| 上传服务器 | `.\deploy\upload-from-windows.ps1 -Server root@39.96.41.232` |
| 服务器部署 | `bash deploy/docker-deploy.sh` |

**Docker Desktop 状态**：绿色圆点 = 容器正在运行；`childtrack-web` + `childtrack-backend` 双绿 = 可演示；端口 `8088:80` → 浏览器开 `http://localhost:8088`。

### 保留文档

| 文件 | 用途 |
|------|------|
| `DEFENSE_MASTER.md` | 本文档 |
| `DEFENSE_PRESENTATION.md` | **讲解主文档（六段结构，推荐）** |
| `DEFENSE_READ_ALOUD.md` | 详细讲解稿（旧版保留） |
| `ACCEPTANCE_TEST.md` | 验收测试清单 |
| `diagrams/*.mmd` | 流程图源文件 |
