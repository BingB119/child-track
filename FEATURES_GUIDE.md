# 儿童定位管控系统 — 功能实现指南

> 本文档按功能线索讲清每个能力**怎么实现的**、**涉及哪些文件**、**每个文件做什么**，最后给出全仓库逐文件索引。

---

## 目录

- [一、全栈架构速览](#一全栈架构速览)
- [二、按功能拆解实现](#二按功能拆解实现)
  - [2.1 用户认证](#21-用户认证)
  - [2.2 设备绑定](#22-设备绑定)
  - [2.3 实时定位](#23-实时定位)
  - [2.4 即时通讯](#24-即时通讯)
  - [2.5 语音/视频通话（WebRTC）](#25-语音视频通话webrtc)
  - [2.6 语音输入](#26-语音输入)
  - [2.7 AI 安全助手](#27-ai-安全助手)
  - [2.8 主题设置](#28-主题设置)
  - [2.9 消息通知系统](#29-消息通知系统)
  - [2.10 前端错误监控](#210-前端错误监控)
- [三、逐文件职责索引](#三逐文件职责索引)
  - [后端 `backend-node/src/`](#后端-backend-nodesrc)
  - [前端 `frontend/src/`](#前端-frontendsrc)
  - [根目录辅助脚本](#根目录辅助脚本)

---

## 一、全栈架构速览

```
┌──────────────────────────────────────────────────────────────┐
│                     Browser (React + Vite)                   │
│  Pages → Components → Hooks → Services(HTTP/WS) → Context    │
└───────────────────────┬──────────────────────────────────────┘
             HTTP (axios + 双 Token)     WebSocket (chat + 信令)
┌───────────────────────┴──────────────────────────────────────┐
│               Express Server (backend-node/src)              │
│   app.js → routes/*.js → services/*.js → utils/*.js          │
│                                                              │
│   websocket/chat.js  ← 聊天 + WebRTC 信令（同一条连接）      │
└───────────────────────┬──────────────────────────────────────┘
                        ▼
                 SQLite (sql.js)
                 data/childtrack.db
```

**技术栈**
- 前端：React 19 + TypeScript + Vite + Ant Design 6 + React Router + axios
- 后端：Node.js + Express + ws + sql.js + jsonwebtoken + express-rate-limit + helmet
- 第三方：高德地图 JS SDK、DeepSeek、Spug 推送助手（短信）、Google STUN

---

## 二、按功能拆解实现

### 2.1 用户认证

> 手机号 + 短信验证码登录/注册、滑块人机验证、双 Token、多角色隔离

#### 实现原理

1. **发送验证码**
   - 前端：`LoginPage` 点击"获取验证码" → 触发 `CaptchaModal` 滑块验证 → 调 `authService.sendSmsCode` → 后端 `/api/auth/sms/send`
   - 后端：`routes/auth.js` 用 `smsLimiter`（60s / IP 5 次）限流 → `services/smsService.js` 调 Spug API 下发；开发模式无模板 ID 时直接把 6 位码返回 `devCode` 字段
2. **登录/注册**
   - 前端：提交 `{phone, code, role}` 到 `/api/auth/login`
   - 后端：`routes/auth.js` 校验验证码 → 若该 `(phone, role)` 不存在则自动创建用户 → 签发 `accessToken (2h)` + `refreshToken (7d)`
3. **双 Token 机制**
   - `utils/jwt.js` 封装 sign/verify，两种 token 用不同 secret + 不同过期时间
   - 前端 `utils/request.ts` axios 响应拦截器：`401` 时自动用 refreshToken 换新 accessToken，失败则踢出登录
4. **多角色隔离**
   - 数据库表 `users` 以 `(phone, role)` 为唯一索引 → 同一手机号可分别注册 PARENT / CHILD 账号
   - 前端用 **sessionStorage** 按标签页存当前角色，不同标签页可以同时以不同角色登录，不互踢

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/pages/LoginPage.tsx](file:///d:/zg666/project/project-myself/frontend/src/pages/LoginPage.tsx) | 登录页 UI + 倒计时 + 防重入 |
| [frontend/src/components/CaptchaModal.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/CaptchaModal.tsx) | 滑块人机验证弹窗 |
| [frontend/src/services/authService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/authService.ts) | `sendSmsCode` / `loginByPhone` / `refreshToken` 封装 |
| [frontend/src/store/AuthContext.tsx](file:///d:/zg666/project/project-myself/frontend/src/store/AuthContext.tsx) | 全局登录状态 + Token 存储（sessionStorage 角色隔离） |
| [frontend/src/utils/request.ts](file:///d:/zg666/project/project-myself/frontend/src/utils/request.ts) | axios 实例 + Token 注入 + 401 自动刷新 |
| [frontend/src/components/ProtectedRoute.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/ProtectedRoute.tsx) | 受保护路由守卫 |
| [backend-node/src/routes/auth.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/auth.js) | `/sms/send`、`/login`、`/refresh`、`/logout` |
| [backend-node/src/services/smsService.js](file:///d:/zg666/project/project-myself/backend-node/src/services/smsService.js) | Spug 推送助手短信下发 + 60s 冷却 + 内存验证码缓存 |
| [backend-node/src/utils/jwt.js](file:///d:/zg666/project/project-myself/backend-node/src/utils/jwt.js) | JWT 签发/校验双 Token |
| [backend-node/src/utils/phoneEncrypt.js](file:///d:/zg666/project/project-myself/backend-node/src/utils/phoneEncrypt.js) | 手机号 AES 加密存储 |
| [backend-node/src/middleware/auth.js](file:///d:/zg666/project/project-myself/backend-node/src/middleware/auth.js) | `authenticate` + `requireRole` 中间件 |
| [backend-node/src/config/database.js](file:///d:/zg666/project/project-myself/backend-node/src/config/database.js) | SQLite 建表（users 有 UNIQUE(phone, role)） |

---

### 2.2 设备绑定

> 家长通过手机号绑定儿童；儿童查看已绑家长

#### 实现原理

- 家长端在"我的孩子"面板填儿童手机号 → `POST /api/bindable/bind {childPhone}`
- 后端 `routes/bindable.js` 查 `users` 表找到 `role=CHILD` 的用户，向 `bindings` 表插入 `(parentId, childId)`
- 双方都可以 `GET /api/bindable/list` 拿到自己已绑定的对方列表

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/pages/DashboardPage.tsx](file:///d:/zg666/project/project-myself/frontend/src/pages/DashboardPage.tsx) | 绑定入口 UI + 列表渲染 |
| [backend-node/src/routes/bindable.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/bindable.js) | `/bind` / `/list` / `/unbind` |
| [backend-node/src/config/database.js](file:///d:/zg666/project/project-myself/backend-node/src/config/database.js) | `bindings` 表结构 |

---

### 2.3 实时定位

> 儿童端 30 秒自动上报 GPS，家长端高德地图可视化，支持手动刷新

#### 实现原理

1. **儿童端上报**
   - `DashboardPage` 检测到 `role===CHILD` 时启动 `setInterval`，30 秒调用 `navigator.geolocation.getCurrentPosition` 获取坐标 → `POST /api/location/report`
   - 后端 `routes/location.js` 写入 `locations` 表（按 userId 最新一条覆盖）
2. **家长端查看**
   - `MapComponent` 加载高德 JS SDK，首次和每 30 秒从 `GET /api/location/latest?childId=` 拉取坐标 → 在地图上移动儿童 Marker
   - "手动刷新"按钮直接触发一次拉取

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/components/MapComponent.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/MapComponent.tsx) | 高德地图容器 + 定时拉取 + Marker |
| [frontend/src/services/locationService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/locationService.ts) | `reportLocation` / `getLatestLocation` |
| [frontend/src/pages/DashboardPage.tsx](file:///d:/zg666/project/project-myself/frontend/src/pages/DashboardPage.tsx) | 儿童端定时上报调度 |
| [backend-node/src/routes/location.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/location.js) | `/report` / `/latest` / `/history` |
| [backend-node/src/config/database.js](file:///d:/zg666/project/project-myself/backend-node/src/config/database.js) | `locations` 表 |

---

### 2.4 即时通讯

> WebSocket 实时收发 + SQLite 持久化 + HTTP 拉取历史

#### 实现原理

1. **WS 连接**
   - 前端 `chatService.ts` 是**单例**，`connect(token)` 创建 `WebSocket('ws://host/ws/chat?token=xxx')`
   - 后端 `websocket/chat.js` 在 http server 上 `setupWebSocket`，用 `ws` 库校验 Token → 把 userId 挂到连接上 → 加入 `clients` Map
2. **消息收发**
   - 发送：`chatWs.send({receiverId, content, type})` → 服务端收到后存表 `chat_messages` → 推给接收方（若在线）
   - 接收：`chatWs.onMessage(cb)` 订阅，内部用事件分发；ChatPanel 订阅后只收自己会话相关的消息
3. **历史加载**
   - `GET /api/chat/history?targetUserId=&page=&size=` → `routes/chat.js` 查 `chat_messages`
4. **断线重连**
   - `chatService.ts` 有 `tryReconnect`：指数退避重连最多 5 次

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/components/ChatPanel.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/ChatPanel.tsx) | 聊天 UI + 虚拟滚动（Virtuoso） |
| [frontend/src/services/chatService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/chatService.ts) | WebSocket 单例（含信令透传） |
| [frontend/src/services/chatApi.ts](file:///d:/zg666/project/project-myself/frontend/src/services/chatApi.ts) | `getChatHistory` HTTP API |
| [frontend/src/services/broadcastService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/broadcastService.ts) | 跨标签页广播（BroadcastChannel），保证多标签数据同步 |
| [backend-node/src/websocket/chat.js](file:///d:/zg666/project/project-myself/backend-node/src/websocket/chat.js) | WS 服务端：鉴权、消息转发、存库 |
| [backend-node/src/routes/chat.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/chat.js) | `/api/chat/history` |

---

### 2.5 语音/视频通话（WebRTC）

> OFFER/ANSWER/ICE 通过已有 WebSocket 透传，走 Google STUN 打洞

#### 实现原理

1. **发起方（caller）**
   - 点击 ChatPanel 上的电话/视频按钮 → 打开 `VoiceVideoCallModal`
   - `useWebRTC` Hook：`getUserMedia` 拿本地流 → `new RTCPeerConnection` → `createOffer` → 通过 `chatWs.send({type:'CALL_OFFER',...})` 发给对方
2. **接收方（callee）**
   - 在 `DashboardPage` 全局订阅 `chatWs.onSignal`：收到 `CALL_OFFER` → 弹出 `IncomingCallModal` → 接听后打开 `VoiceVideoCallModal` 并调 `setRemoteDescription(offer)` → `createAnswer` 回传
3. **ICE 交换**
   - 双方 `onicecandidate` 通过 `ICE_CANDIDATE` 信令互传，走 `stun:stun.l.google.com:19302` 打洞
4. **挂断**
   - 任一方点击挂断 → 发 `HANGUP` → 双方 `pc.close()` + 关闭 mediaStream

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/hooks/useWebRTC.ts](file:///d:/zg666/project/project-myself/frontend/src/hooks/useWebRTC.ts) | 核心 Hook：pc 创建、流管理、信令收发 |
| [frontend/src/components/VoiceVideoCallModal.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/VoiceVideoCallModal.tsx) | 通话弹窗（大画面 + 本地小窗） |
| [frontend/src/components/IncomingCallModal.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/IncomingCallModal.tsx) | 被叫来电弹窗（接听/拒绝） |
| [frontend/src/services/chatService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/chatService.ts) | 信令 send/onSignal 方法 |
| [backend-node/src/websocket/chat.js](file:///d:/zg666/project/project-myself/backend-node/src/websocket/chat.js) | 服务端透传 CALL_OFFER/ANSWER/ICE/HANGUP，不落库 |

---

### 2.6 语音输入

> Web Speech API 识别普通话，结果填入输入框

#### 实现原理

- `useSpeechRecognition.ts` 封装 `window.SpeechRecognition`：
  - `lang='zh-CN'`、`continuous=true`、`interimResults=true`
  - `onresult` 拼接 transcript，累计填回输入框
  - 自动做浏览器兼容检测（Firefox 无此 API → `isSupported=false`）
- ChatPanel 底部麦克风按钮触发 `startListening/stopListening`

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/hooks/useSpeechRecognition.ts](file:///d:/zg666/project/project-myself/frontend/src/hooks/useSpeechRecognition.ts) | 语音识别 Hook |
| [frontend/src/components/ChatPanel.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/ChatPanel.tsx) | UI 集成麦克风按钮 |

---

### 2.7 AI 安全助手

> 儿童安全场景对话，后端代理调 DeepSeek

#### 实现原理

1. 前端 `AiChatPanel` 提交 `{message, history}` → `POST /api/ai/chat`
2. 后端 `routes/ai.js` → `services/aiService.js`：
   - 注入系统 prompt（儿童安全助手角色）
   - 调 `https://api.deepseek.com/chat/completions`（OpenAI 兼容）
   - 返回 AI 回复内容
3. 前端把用户/AI 消息都展示在聊天气泡中（支持 pre-wrap 换行）

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/components/AiChatPanel.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/AiChatPanel.tsx) | AI 对话 UI |
| [frontend/src/services/aiService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/aiService.ts) | `askAi(messages)` HTTP 封装 |
| [backend-node/src/routes/ai.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/ai.js) | `/api/ai/chat` 入口 |
| [backend-node/src/services/aiService.js](file:///d:/zg666/project/project-myself/backend-node/src/services/aiService.js) | DeepSeek 调用 + 系统 prompt |

---

### 2.8 主题设置

> 亮/暗切换 + 6 预设色 + 自定义取色 + 持久化

#### 实现原理

1. `ThemeContext.tsx` 管理两个状态：`isDark`、`primaryColor`，都从 localStorage 恢复
2. `isDark` 变化 → 给 `<html>` 加/删 `data-theme="dark"` 属性
3. `primaryColor` 变化 → 写入 CSS 变量 `--color-primary`、`--color-primary-rgb`、`--color-chat-self`
4. `index.css` 里通过 `[data-theme="dark"]` 选择器覆盖一整套 `--color-*` 变量；所有组件均使用 `var(--color-xxx)` 引用
5. antd 组件通过 `ConfigProvider theme={{ algorithm, token: { colorPrimary } }}` 联动
6. `body` 背景带主题色径向渐晕（`rgba(var(--color-primary-rgb), alpha)`），主题色变化即联动
7. `ThemeSettings` 是右下角悬浮按钮 + Popover 面板

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/store/ThemeContext.tsx](file:///d:/zg666/project/project-myself/frontend/src/store/ThemeContext.tsx) | 主题状态 + CSS 变量写入 + hex→rgb 工具 |
| [frontend/src/components/ThemeSettings.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/ThemeSettings.tsx) | 浮动按钮 + 设置面板（Segmented、色块、取色器） |
| [frontend/src/index.css](file:///d:/zg666/project/project-myself/frontend/src/index.css) | 完整 CSS 变量体系 + 亮暗覆盖 + 登录页背景 |
| [frontend/src/App.tsx](file:///d:/zg666/project/project-myself/frontend/src/App.tsx) | `ThemeAwareConfigProvider` 把 token 注入 antd |

---

### 2.9 消息通知系统

> 顶部铃铛 + 未读数 + antd 页内弹窗 + Web Notification 系统推送

#### 实现原理

1. `NotificationContext.tsx` 维护 `unreadCount` 和 `notifications` 列表
2. ChatPanel 收到新消息时调 `chatWs.onMessage`，`NotificationContext` 也订阅一份 → 若当前会话不是这个发件人，unreadCount++ 并：
   - 调 antd `notification.open` 弹窗（页面可见时）
   - 调 `new Notification(...)`（页面隐藏时，`document.hidden===true`）
3. 顶部 `NotificationBell` 组件：
   - 显示未读数 Badge
   - 新消息时触发 `bell-animate` CSS 动画（摇铃）
   - 下拉列表显示最近通知，点击跳转对应会话

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/store/NotificationContext.tsx](file:///d:/zg666/project/project-myself/frontend/src/store/NotificationContext.tsx) | 全局未读/列表状态 + 推送逻辑 |
| [frontend/src/components/NotificationBell.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/NotificationBell.tsx) | 顶部铃铛 UI + 下拉列表 |
| [frontend/src/index.css](file:///d:/zg666/project/project-myself/frontend/src/index.css) | `bell-shake` 摇铃动画 |
| [frontend/src/services/broadcastService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/broadcastService.ts) | 跨标签页同步未读数 |

---

### 2.10 前端错误监控

> JS 运行时错误 + Promise rejection + React 渲染错误，全部上报后端

#### 实现原理

1. `errorMonitor.ts` `init()` 在 `main.tsx` 启动时调用：
   - `window.addEventListener('error', ...)` 捕获同步错误
   - `window.addEventListener('unhandledrejection', ...)` 捕获未处理 Promise
   - 每条错误加入内部队列，200ms 内去重，批量 `POST /api/monitor/error`
2. React 组件树最外层用 `ErrorBoundary.tsx`：
   - `componentDidCatch` 把错误 `reportError()`
   - 渲染兜底 UI，避免白屏
3. 后端 `routes/monitor.js` 接收并写入 `error_logs` 表

#### 涉及文件

| 位置 | 作用 |
|---|---|
| [frontend/src/utils/errorMonitor.ts](file:///d:/zg666/project/project-myself/frontend/src/utils/errorMonitor.ts) | 全局错误捕获 + 批量上报 |
| [frontend/src/components/ErrorBoundary.tsx](file:///d:/zg666/project/project-myself/frontend/src/components/ErrorBoundary.tsx) | React 错误边界 |
| [frontend/src/main.tsx](file:///d:/zg666/project/project-myself/frontend/src/main.tsx) | 启动时 `initErrorMonitor()` |
| [backend-node/src/routes/monitor.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/monitor.js) | `/api/monitor/error` 接收入库 |

---

## 三、逐文件职责索引

### 后端 `backend-node/src/`

#### 顶层

| 文件 | 职责 |
|---|---|
| `app.js` | Express 应用入口。加载 helmet/cors/rateLimit → 挂载所有路由 → 创建 http server → 调 `setupWebSocket` |

#### `config/`

| 文件 | 职责 |
|---|---|
| `index.js` | 读取 `.env`，导出 `config`（JWT、DEEPSEEK_API_KEY、SPUG_TEMPLATE_ID 等） |
| `database.js` | sql.js 初始化 + 建表（`users` / `bindings` / `chat_messages` / `locations` / `error_logs`） + 导出 `db` 单例 |

#### `middleware/`

| 文件 | 职责 |
|---|---|
| `auth.js` | `authenticate`（解析 `Authorization: Bearer`，把 user 挂到 req）；`requireRole('PARENT'\|'CHILD')` 角色守卫 |
| `validate.js` | 通用字段校验中间件（手机号格式、必填字段等） |

#### `routes/`

| 文件 | 职责 |
|---|---|
| `auth.js` | `/sms/send`（短信）、`/login`（登录注册二合一）、`/refresh`（刷新 token）、`/logout` |
| `bindable.js` | 家长-儿童绑定关系的 CRUD：`/bind` / `/list` / `/unbind` |
| `chat.js` | `/history` 分页拉取历史消息 |
| `location.js` | `/report`（儿童上报） / `/latest`（家长拉最新） / `/history`（轨迹） |
| `ai.js` | `/chat` 代理转发到 DeepSeek |
| `monitor.js` | `/error` 接收前端错误上报并入库；`/stats` 简单统计 |

#### `services/`

| 文件 | 职责 |
|---|---|
| `smsService.js` | 封装 Spug 推送助手 API，实现手机号 60s 冷却、内存缓存验证码（5 分钟过期）、开发模式返回 devCode |
| `aiService.js` | 封装 DeepSeek OpenAI 兼容调用；注入儿童安全系统 prompt |

#### `utils/`

| 文件 | 职责 |
|---|---|
| `jwt.js` | `signAccessToken` / `signRefreshToken` / `verifyAccessToken` / `verifyRefreshToken` |
| `phoneEncrypt.js` | 手机号 AES-256-CBC 加密 / 解密，避免明文入库 |

#### `websocket/`

| 文件 | 职责 |
|---|---|
| `chat.js` | WS 服务端：`setupWebSocket(server)`；Token 鉴权 → clients Map 管理 → 消息类型分流：`CHAT` 存库并转发、`CALL_OFFER/ANSWER/ICE_CANDIDATE/HANGUP` 纯透传 |

#### `models/`

| 文件 | 职责 |
|---|---|
| *(空目录)* | 预留 ORM/数据模型位置，目前 SQL 直接写在 routes 中 |

---

### 前端 `frontend/src/`

#### 顶层

| 文件 | 职责 |
|---|---|
| `main.tsx` | 应用入口：初始化错误监控 → 生产环境注册 SW / 开发环境注销旧 SW → `createRoot` 渲染 `<App />` |
| `App.tsx` | 根组件：`ErrorBoundary → ThemeProvider → ConfigProvider → AntdApp → AuthProvider → NotificationProvider → BrowserRouter → Routes` |
| `index.css` | 全局 CSS 变量体系 + 亮暗主题 + 滚动条 + antd 暗色适配 + 登录页 3D 背景 + 通话/铃铛动画 |

#### `pages/`

| 文件 | 职责 |
|---|---|
| `LoginPage.tsx` | 手机登录页：表单 + 倒计时 + 滑块触发 + 429 友好提示 + App.useApp 的 message |
| `DashboardPage.tsx` | 主控制台：左侧菜单 + 右侧内容区；家长端显示地图+聊天+绑定，儿童端显示家长列表+位置上报开关+AI 助手等；集成全局通话信令监听 |

#### `components/`

| 文件 | 职责 |
|---|---|
| `ProtectedRoute.tsx` | 受保护路由：未登录跳 `/login` |
| `ErrorBoundary.tsx` | React 错误边界兜底 + 上报 |
| `ChatPanel.tsx` | 家长↔儿童聊天面板：Virtuoso 虚拟滚动、WS 收发、语音输入、发起通话按钮 |
| `AiChatPanel.tsx` | 儿童与 AI 助手对话面板 |
| `MapComponent.tsx` | 高德地图：SDK 动态加载 + 儿童位置 Marker + 定时拉取 |
| `VoiceVideoCallModal.tsx` | 通话中弹窗：大画面 + 本地小窗 + 挂断/静音/开关摄像头 |
| `IncomingCallModal.tsx` | 被叫来电弹窗：铃声、接听、拒绝 |
| `CaptchaModal.tsx` | 滑块人机验证弹窗（拖动对齐） |
| `NotificationBell.tsx` | 顶部铃铛 + 未读 Badge + 下拉消息列表 |
| `ThemeSettings.tsx` | 右下角浮动设置按钮 + 主题面板（Segmented + 色块 + 取色器） |
| `LazyImage.tsx` | 基于 IntersectionObserver 的懒加载图片组件 |

##### `components/ui/`（通用小组件）

| 文件 | 职责 |
|---|---|
| `PageCard.tsx` | 带标题/图标的页面卡片壳 |
| `EmptyState.tsx` | 空状态占位（图标 + 文案 + 可选按钮） |
| `LoadingOverlay.tsx` | 覆盖式加载遮罩（Spin） |
| `StatusTag.tsx` | 统一风格的状态标签 |
| `UserAvatar.tsx` | 用户头像（角色着色、在线小圆点） |
| `index.ts` | 聚合导出 |

#### `hooks/`

| 文件 | 职责 |
|---|---|
| `useWebRTC.ts` | WebRTC 核心：`pc` 管理、`getUserMedia`、`createOffer/Answer`、ICE、远端/本地流 state、挂断清理 |
| `useSpeechRecognition.ts` | Web Speech API 封装：`start/stop`、`transcript`、`isListening`、`isSupported`、中文普通话 |

#### `services/`

| 文件 | 职责 |
|---|---|
| `authService.ts` | `sendSmsCode` / `loginByPhone` / `refreshToken` / `logout` HTTP 封装 |
| `chatApi.ts` | `getChatHistory` 分页拉历史 |
| `chatService.ts` | **WebSocket 单例**：connect/send/onMessage/onSignal；自动重连；信令透传 |
| `locationService.ts` | `reportLocation` / `getLatestLocation` / `getHistory` |
| `aiService.ts` | `chatWithAI` 调 DeepSeek 代理 |
| `broadcastService.ts` | BroadcastChannel 跨标签页通信，同步未读数/登录状态 |

#### `store/`（全局 Context）

| 文件 | 职责 |
|---|---|
| `AuthContext.tsx` | 登录/注销、当前 user、accessToken/refreshToken 读写（sessionStorage 隔离角色） |
| `ThemeContext.tsx` | isDark / primaryColor 状态 + 写 CSS 变量 + localStorage 持久化 |
| `NotificationContext.tsx` | 未读数 / 通知列表 / antd message + Web Notification 推送 |

#### `utils/`

| 文件 | 职责 |
|---|---|
| `request.ts` | axios 实例：Base URL、超时、请求拦截器加 Token、响应拦截器自动刷新 Token + 统一错误提示 |
| `errorMonitor.ts` | `init` / `reportError` / 批量队列 / 去重 / HTTP 上报 |

#### `types/`

| 文件 | 职责 |
|---|---|
| `index.ts` | 共享 TS 类型：`User`、`UserRole`、`ChatMessage`、`CallType`、`ApiResponse` 等 |

#### `assets/`

| 文件 | 职责 |
|---|---|
| `hero.png` | 登录页备用 hero 图 |

---

### 根目录辅助脚本

> 注：这些脚本是本次开发过程中为修复 PowerShell 批量替换导致的 UTF-8 编码损坏而产生的一次性工具，**正常运行不需要**，可按需清理。

| 文件 | 职责 |
|---|---|
| `auto-fix.js` | 扫描 + 自动修复 UTF-8 第三字节损坏 |
| `check-bom.js` | 检测 UTF-8 BOM |
| `check-encoding.js` | 检测文件编码 |
| `check-lf.js` | 检测换行符 |
| `final-fix.js` | 最终批量修复脚本 |
| `fix-bytes.js` | 字节级修复 |
| `fix-console.js` / `fix-console.ps1` | 批量把 `console.log` 改回来的修复脚本 |
| `fix-current.js` / `fix-remaining.js` / `fix-text.js` | 不同阶段的修复脚本 |
| `hex-dump.js` / `hex-dump2.js` / `hex-dump3.js` | 打印文件字节用于排查 |
| `PROJECT_DOC.md` | 项目总览文档 |
| `README.md` | 项目说明文档 |
| `TECHNICAL_GUIDE.md` | 技术实现指南 |
| `package.json` / `package-lock.json` | 根 workspace 配置（仅用于全局脚本） |

---

## 附：新人接手阅读顺序

1. [README.md](file:///d:/zg666/project/project-myself/README.md) — 项目总览
2. [backend-node/src/app.js](file:///d:/zg666/project/project-myself/backend-node/src/app.js) — 后端入口
3. [backend-node/src/config/database.js](file:///d:/zg666/project/project-myself/backend-node/src/config/database.js) — 数据库表结构
4. [backend-node/src/routes/auth.js](file:///d:/zg666/project/project-myself/backend-node/src/routes/auth.js) — 登录流程
5. [frontend/src/main.tsx](file:///d:/zg666/project/project-myself/frontend/src/main.tsx) → [App.tsx](file:///d:/zg666/project/project-myself/frontend/src/App.tsx) — 前端入口
6. [frontend/src/store/AuthContext.tsx](file:///d:/zg666/project/project-myself/frontend/src/store/AuthContext.tsx) — 登录状态
7. [frontend/src/utils/request.ts](file:///d:/zg666/project/project-myself/frontend/src/utils/request.ts) — HTTP 拦截器
8. [frontend/src/services/chatService.ts](file:///d:/zg666/project/project-myself/frontend/src/services/chatService.ts) + [backend-node/src/websocket/chat.js](file:///d:/zg666/project/project-myself/backend-node/src/websocket/chat.js) — 实时通信
9. [frontend/src/hooks/useWebRTC.ts](file:///d:/zg666/project/project-myself/frontend/src/hooks/useWebRTC.ts) — 通话核心
10. [frontend/src/pages/DashboardPage.tsx](file:///d:/zg666/project/project-myself/frontend/src/pages/DashboardPage.tsx) — 主界面逻辑集成

---


