# 儿童定位管控系统 — 答辩文档总索引（AI 四步法）

> 按「**获取上下文 → 梳理功能逻辑 → 代码审查 → 生成笔记**」四步整理。  
> 每个核心功能含 **6 块**：技术栈 · 实现流程 · 答辩话术 · 简历 · 面试亮点 · 追问 Q&A。

---

## 文档地图（先看这张表）

| 你想干什么 | 看哪里 |
|------------|--------|
| **按四步法系统复习** | **本文**（Step 1～4） |
| 答辩现场 20 分钟怎么分配 | [DEFENSE_GUIDE.md §十四](./DEFENSE_GUIDE.md#十四答辩完整讲法20-分钟攻略) |
| 照着念的口播稿 | [DEFENSE_READ_ALOUD.md](./DEFENSE_READ_ALOUD.md) |
| 分模块原理对比表 | [DEFENSE_SCRIPT.md](./DEFENSE_SCRIPT.md) |
| 现场演示勾选 | [ACCEPTANCE_TEST.md](./ACCEPTANCE_TEST.md) |
| Docker / CI/CD 部署 | [DOCKER_CI_CD.md](./DOCKER_CI_CD.md) |

---

# 第一步：项目上下文（让 AI / 你自己理解代码）

## 1.1 项目一句话

面向家长与儿童的 **Hybrid 安全协作应用**：**认人 → 授权 → 定位 → 通信 → AI 咨询** 一条链，不是单点地图 Demo。

## 1.2 技术栈总览

| 层级 | 技术 | 职责 |
|------|------|------|
| 表现层 | React 18 + TypeScript + Vite + Ant Design | 家长/儿童 UI、主题、i18n |
| 业务层 | Node.js + Express + WebSocket | REST 事务 + 实时推送 + 鉴权 |
| 数据层 | SQLite（sql.js） | 用户、绑定、位置、聊天、错误日志 |
| 地图 | 高德 Web JS API | 定位、地图、驾车/步行规划 |
| AI | DeepSeek（后端 BFF 代理） | 儿童安全问答 |
| 实时 | WebSocket + WebRTC | 聊天推送 + 音视频 P2P |
| 移动端 | Capacitor Android 壳 | 同一套 React 代码 |
| 部署 | Docker Compose + GitHub Actions | 容器化 + CI 冒烟 + CD SSH 部署 |

## 1.3 目录结构（答辩投屏对照）

```
project-myself/
├── frontend/src/
│   ├── pages/LoginPage.tsx, DashboardPage.tsx   # 登录、控制台
│   ├── components/ChatPanel, MapComponent, ...  # 聊天、地图
│   ├── store/AuthContext.tsx                    # Token 持久化
│   ├── utils/request.ts, apiConfig.ts           # HTTP 拦截、API 地址
│   └── services/                                # auth/chat/location
├── backend-node/src/
│   ├── app.js                                   # 入口、路由、WS 挂载
│   ├── routes/auth.js, bindable.js, location.js, chat.js, ai.js
│   ├── websocket/chat.js                        # WS 握手、推送
│   ├── services/smsService.js, aiService.js
│   └── config/database.js, jwt.js
├── docker-compose.yml                           # 生产容器编排
├── .github/workflows/ci.yml, cd.yml             # CI/CD
└── docs/                                        # 答辩文档（本目录）
```

## 1.4 三种协议分工（答辩开场必讲）

| 协议 | 用在哪 | 为什么 |
|------|--------|--------|
| **HTTP** | 登录、绑定、上报位置、拉聊天历史、AI | 有明确请求-响应 |
| **WebSocket** | 聊天推送、通话信令、在线通知 | 服务器要主动推 |
| **WebRTC** | 音视频媒体流 | 数据量大，两端直连，不过 Node |

## 1.5 答辩演示环境建议

| 场景 | 地址 | 说明 |
|------|------|------|
| **本机全功能演示** | `https://localhost:5173`（`npm run mobile:dev`） | 定位/语音/通话可用 |
| **云端已部署** | `http://39.96.41.232` | 真实短信登录；定位/语音需 HTTPS |
| **Docker 本地** | `http://localhost:8088` | 与 CI 同款 |

---

# 第二步：核心功能实现逻辑梳理

> 每个功能按 **3W1H**（干什么 · 谁来用 · 何时用 · 怎么用）+ 技术栈摘要。

## 2.1 功能优先级（答辩时间分配）

| 级别 | 功能 | 建议时长 |
|------|------|----------|
| ★★★ 必讲 | 登录+双Token、儿童知情绑定、定位+地图、WebSocket聊天、AI助手 | 12～14 min |
| ★★ 选讲 | WebRTC通话、语音转文字、Docker+CI/CD | 3～4 min |
| ★ 带过 | i18n主题、移动端适配、Vite分包、错误监控 | 1～2 min |

## 2.2 十二项功能 3W1H 速查

| # | 功能 | 干什么 | 谁来用 | 何时用 | 怎么用（技术路径） |
|---|------|--------|--------|--------|-------------------|
| 1 | 短信登录+双Token | 认人、免密码、会话保持 | 家长/儿童 | 首次打开、Token失效 | 滑块→Spug短信→哈希入库→JWT双Token→401队列刷新 |
| 2 | 儿童知情绑定 | 建监护关系、防越权 | 家长发起、儿童同意 | 要监护时；每次敏感接口前 | PENDING→ACCEPTED；`areUsersBound`全链路 |
| 3 | 定位+地图 | 上报位置、看图导航 | 儿童上报、家长查看 | 儿童进主页30s上报；家长选儿童看地图 | 高德优先→WGS84转GCJ-02→500m过滤→HTTP存取 |
| 4 | WebSocket聊天 | 即时文字+历史 | 已绑定亲子 | 登录建连；打开聊天拉历史 | WS鉴权→绑定校验→入库→推送；乐观更新 |
| 5 | WebRTC通话 | 语音/视频 | 已绑定亲子 | 聊天页发起/接听 | 媒体P2P；Offer/Answer/ICE经WS转发 |
| 6 | AI安全助手 | 安全/用法/应急问答 | 家长 | 打开AI面板提问 | BFF代理DeepSeek；Prompt+兜底 |
| 7 | 语音转文字 | 说话变文字 | 儿童聊天 | 点麦克风 | Capacitor原生 / Web Speech 双通道 |
| 8 | i18n+主题 | 中英文、亮暗色 | 所有用户 | 齿轮设置 | i18next + ThemeContext |
| 9 | 移动端适配 | 手机浏览器/App | 答辩评委 | 局域网/mobile:dev | 响应式CSS + apiConfig |
| 10 | Vite分包 | 减小首屏体积 | 所有访问者 | build时 | manualChunks拆antd/react/amap |
| 11 | Docker+CI/CD | 容器化自动部署 | 运维/答辩展示 | push main | compose构建→冒烟→SSH部署 |
| 12 | 错误监控 | 前端异常上报 | 开发/运维 | 运行时异常 | POST /api/monitor/error 持久化 |

---

# 第三步：代码审查结论（2026-06 全项目审查）

> 审查维度：**功能逻辑 · 性能 · 安全 · 架构 · 可维护性 · 商业级差距**  
> 结论：**毕设/答辩级达标**；核心授权链路正确；上线前需处理 P0 安全项。

## 3.1 总体评分（答辩可引用）

| 维度 | 评分 | 一句话 |
|------|------|--------|
| 功能逻辑 | ★★★★☆ | 登录→绑定→位置/聊天/WS 闭环完整，`areUsersBound` 全链路一致 |
| 安全 | ★★★☆☆ | 双 Token、哈希入库设计好；缺 Refresh 轮转、验证码防暴力、默认密钥兜底 |
| 性能 | ★★★☆☆ | 毕设规模够用；位置表无限增长、聊天历史 N+1、sql.js 全量落盘 |
| 架构 | ★★★★☆ | HTTP/WS/WebRTC 分工清晰；HTTP status 与 body code 混用 |
| 可维护性 | ★★★★☆ | 分层清楚、注释丰富、19 项冒烟；无单元测试、CI 未跑 lint |
| 工程化 | ★★★★☆ | Docker + CI/CD 已通；CD 未钉 commit、无回滚 |

**商业级差距一句话**：「授权模型和产品闭环已达演示标准；距商业级差 **Token 生命周期管理、Redis 化、HTTPS、自动化测试深度**。」

---

## 3.2 做得好的（答辩主动讲）

| 模块 | 亮点 |
|------|------|
| **认证** | 双 Token 不同密钥 + `type` 防混用；401 并发刷新队列（`request.ts`）；JWT 有效仍查库验用户 |
| **绑定** | PENDING→ACCEPTED 状态机；HTTP + WebSocket 统一 `areUsersBound` |
| **定位** | 前后端双端 500m 精度过滤；WGS84→GCJ-02；高德优先 + 浏览器回退 |
| **聊天** | WS 实时 + HTTP 历史；乐观更新；指数退避重连；删除消息 WS 同步 |
| **AI** | BFF 代理 Key 不进前端；System Prompt + 失败兜底 |
| **部署** | backend 仅 expose、web 映射 80；Compose 强制 JWT 三密钥；CI 冒烟 19/19 |

---

## 3.3 问题清单（按优先级）

### P0 — 上线前必须处理

| # | 问题 | 位置 | 风险 |
|---|------|------|------|
| 1 | JWT/PHONE_SALT **默认硬编码密钥** | `config/index.js` | 未配 env 时可伪造 Token |
| 2 | Refresh Token **无轮转、登出不吊销** | `auth.js` | 泄露后 7 天内可持续换票 |
| 3 | 验证码 **无 per-phone 失败次数** | `smsService.js` | 6 位数字可被暴力尝试 |
| 4 | 生产日志 **打印完整验证码** | `smsService.js:77` | 日志可见 = 明文验证码 |
| 5 | `ALLOW_DEV_LOGIN=true` 时 **API 可绕过短信** | `auth.js` dev-login | 生产误开则门户大开 |

### P1 — 重要改进

| # | 问题 | 位置 | 建议 |
|---|------|------|------|
| 6 | `accuracy` 可选，可绕过精度过滤 | `location.js` | 改为必填或缺失视为 9999 拒绝 |
| 7 | AI `history` 未校验结构与长度 | `ai.js` | role 白名单 + max length + 独立限流 |
| 8 | 验证码用 `Math.random()` | `smsService.js` | 改 `crypto.randomInt` |
| 9 | 滑块验证码仅前端 | `LoginPage.tsx` | 服务端人机验证或 Spug 风控 |
| 10 | WS Token 放 URL query | `websocket/chat.js` | 泄露面大于 Header；可改首帧 auth |
| 11 | 儿童端位置 **双发上报** | `DashboardPage.tsx` | AMap 与 browser 同时触发，去掉并行 |
| 12 | 切换儿童时 **stale 响应覆盖** | `DashboardPage.tsx` | 加 requestId / AbortController |
| 13 | `child_locations` **只 INSERT 无清理** | `location.js` | 30 天保留策略或定时 prune |
| 14 | 聊天历史 **N+1 查询** | `chat.js` | JOIN users 一次取 nickname |
| 15 | CD **未钉 commit SHA** | `cd.yml` | 部署触发 CI 的 exact commit |

### P2 — 体验与规范

| # | 问题 | 说明 |
|---|------|------|
| 16 | 业务错误返回 HTTP 200 + body code 400 | 监控/网关难统一；`auth.js`/`bindable.js` 与 `chat.js` 不一致 |
| 17 | 前端倒计时硬编码 60s | 与后端冷却不同步 |
| 18 | 容器以 root 运行 | Dockerfile 未设 `USER` |
| 19 | 无单元测试、CI 未跑 lint | 仅 docker-smoke |
| 20 | sql.js 每次 write 全量 persist | 高频上报时 I/O 压力 |
| 21 | WebRTC 无 ICE queue | `useWebRTC.ts` 时序问题导致复杂 NAT 失败 |
| 22 | 绑定接口 **用户枚举** | 可探测手机号是否注册儿童端 |

---

## 3.4 分模块审查摘要

### 认证（auth / sms / jwt / request）

- ✅ 参数化 SQL、express-validator、短信 60s 冷却、验证码一次性使用  
- ⚠️ MD5 哈希手机号偏弱（答辩可说升级 HMAC-SHA256）  
- ⚠️ localStorage 存 Token（SPA 通病，XSS 风险）  
- ⚠️ `avatar` 未校验 URL 协议  

### 绑定与授权（bindable / bindCheck）

- ✅ 所有权校验正确；双向 parent/child + ACCEPTED  
- ⚠️ bind 检查-插入非原子，并发可能 500  
- ⚠️ 返回文案可枚举已注册儿童手机号  

### 定位（location / DashboardPage）

- ✅ 绑定校验 + 精度过滤设计正确  
- ⚠️ 省略 accuracy 可写入低精度点  
- ⚠️ `/location` 跳过全局限流，可被高频灌库  

### 聊天与 WebSocket

- ✅ 绑定校验、入库、推送、重连设计完整  
- ⚠️ 非法消息静默丢弃，客户端无 ERROR  
- ⚠️ 无消息速率限制  

### AI

- ✅ BFF 模式正确  
- ⚠️ history 可 prompt 注入；无角色限制（CHILD 也能调）  
- ⚠️ 失败一律 fallback，掩盖真实故障  

### Docker / CI/CD

- ✅ 网络隔离、健康检查、冒烟覆盖主流程  
- ⚠️ Nginx 仅 HTTP；CD 无回滚、无 prune  
- ⚠️ 未覆盖真实短信登录、ALLOW_DEV_LOGIN=false 场景  

---

## 3.5 测试覆盖缺口

| 已覆盖（CI 冒烟） | 未覆盖 |
|-------------------|--------|
| dev-login、绑定、位置、WS 聊天、AI、profile、refresh | 真实短信登录全流程 |
| Docker 构建 + health | JWT 越权（家长查他人儿童） |
| | 限流 429、CORS 拒绝 |
| | 前端组件/hooks 单元测试 |
| | `verify-all-features.mjs` 未接入 CI |

---

## 3.6 答辩收尾可用话术（基于审查）

> 「代码审查下来，**授权闭环和协议分工**是达标的：绑定校验在 HTTP 和 WebSocket 统一执行，不是只藏前端按钮。已知改进点主要有三类：一是 **Token 生命周期**（Refresh 轮转、登出吊销）；二是 **生产加固**（验证码 Redis 化、防暴力、HTTPS）；三是 **数据与性能**（位置表归档、聊天查询优化）。当前架构适合毕设演示，产品化会优先做电子围栏和 Redis。」

---

## 3.7 优化路线图（审查 → 行动）

| 阶段 | 动作 | 工作量 |
|------|------|--------|
| 答辩前 | 确认生产 `ALLOW_DEV_LOGIN=false`、JWT 密钥非默认、Spug 短信模板正确 | 已完成大部分 |
| 答辩后 1 周 | P0：去默认密钥、验证码 randomInt、日志脱敏 | 小 |
| 答辩后 2 周 | P1：accuracy 必填、AI history 校验、位置双发修复 | 中 |
| 产品化 | Redis、Refresh 轮转、HTTPS、位置归档、TURN | 大 |

**原 3.2 速查表仍有效**，见下：

| 模块 | 现状 | 优化方向 |
|------|------|----------|
| 验证码 | 内存Map，重启丢失 | Redis 存验证码 + 分布式限流 |
| Token | 无黑名单 | Refresh 轮转 + 登出写 Redis 黑名单 |
| 定位 | 无电子围栏 | geofence 表 + 进出告警推送 |
| 聊天 | WS 单进程 | Redis Pub/Sub 多节点广播 |
| WebRTC | 仅 STUN | 公网加 TURN 中继 |
| AI | 关键词兜底 | RAG 向量检索 + 流式 SSE |
| 数据库 | SQLite 单文件 | 迁 MySQL + 读写分离 |
| HTTPS | 公网 HTTP | 域名 + Let's Encrypt |

**收尾一句话**：「当前版本完成了授权闭环和四类核心能力；产品化优先做 **Token 轮转、验证码 Redis 化、HTTPS + 电子围栏**。」

---

# 第四步：功能实现笔记（六块 × 核心功能）

> 以下按答辩 **必讲五模块 + Docker CI/CD** 展开。其余功能见 [DEFENSE_READ_ALOUD.md](./DEFENSE_READ_ALOUD.md) 第二章对应节。

---

## 功能 1：短信登录 + JWT 双 Token

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **Spug 推送助手** | 第三方短信 HTTP API | 免自建短信网关，验证码模板即配即用 | `GET push.spug.cc/send/{templateId}?code=&targets=` |
| **express-validator** | 请求体校验中间件 | 手机号/验证码格式在后端统一拦截 | `body('phone').matches(...)` + `handleValidationErrors` |
| **JWT (jsonwebtoken)** | 带签名的无状态令牌 | 前后端分离、无需 Session 表 | Access 2h + Refresh 7d，不同密钥 |
| **MD5+盐** | 手机号单向哈希 | 库泄露无法还原完整号码 | `encryptPhone(phone)` 入库 |
| **axios 拦截器** | 401 自动刷新 | Access 过期用户无感知 | `isRefreshing` + 请求队列 |

### ② 核心实现流程

```mermaid
sequenceDiagram
    participant U as 用户
    participant F as LoginPage
    participant A as auth.js
    participant S as smsService
    participant DB as SQLite

    U->>F: 输入手机号 + 滑块通过
    F->>A: POST /api/auth/sms/send
    A->>S: sendVerificationCode
    S->>S: 60s冷却检查 + 生成6位码
    S-->>U: Spug发短信
    U->>F: 输入验证码 + 选角色
    F->>A: POST /api/auth/login
    A->>S: verifyCode
    A->>DB: 查找/创建用户(phone_hash)
    A->>A: generateTokenPair
    A-->>F: accessToken + refreshToken
    F->>F: AuthContext.login → localStorage
```

**关键文件**：`LoginPage.tsx` · `auth.js` · `smsService.js` · `jwt.js` · `request.ts` · `AuthContext.tsx`

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| 脚本刷短信接口 | 前端滑块 + 后端60s冷却 + IP限流 |
| 单Token泄露窗口大 | 双Token：短Access + 长Refresh仅可刷新 |
| 并发401多次刷新 | `isRefreshing`标志 + Promise队列，只刷一次 |
| 生产Spug模板类型错 | 必须用「短信模板」ID，邮件模板会404 |

### ③ 答辩话术

「登录用手机号加短信验证码，库内不存明文手机号，只存哈希和后四位。鉴权用 JWT 双 Token：Access 约 2 小时访问业务，Refresh 约 7 天只用来换新 Access。前端 axios 拦截器在 401 时自动刷新并重发请求，用户不用反复收短信。」

### ④ 简历写法

> 设计并实现 JWT 双 Token 鉴权体系（Access 2h + Refresh 7d），前端 axios 拦截器实现 401 自动刷新与并发请求队列，配合 Spug 短信验证码与手机号哈希入库，缩短会话中断感知。

### ⑤ 面试亮点话术

「我没有用一张 7 天 Token，因为泄露窗口太大；也不用 2 小时单 Token，因为老让用户收短信体验差。双 Token 的核心难点是并发 401——多个接口同时过期时，我做了只刷新一次的队列，其余请求排队等新 Token。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| 为什么不用 Session？ | 前后端分离常见 JWT；毕设单机够用；可说明生产可加黑名单 |
| Refresh 被盗怎么办？ | 目前无轮转；优化方案：Refresh 一次性使用 + Redis 黑名单 |
| 验证码存在哪？ | 内存 Map，5 分钟过期；生产应迁 Redis |

---

## 功能 2：儿童知情绑定

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **SQLite 关系表** | parent_child_binds | 表达亲子监护关系 | status: PENDING/ACCEPTED |
| **bindCheck 中间件** | 统一绑定校验 | 防越权：未绑定不能查位置/聊天 | `areUsersBound(parentId, childId)` |
| **REST API** | 绑定 CRUD | 发起/同意/拒绝/列表 | `/api/bindable/*` |

### ② 核心实现流程

```mermaid
stateDiagram-v2
    [*] --> 无记录: 未绑定
    无记录 --> PENDING: 家长 POST bind
    PENDING --> ACCEPTED: 儿童 POST accept
    PENDING --> 无记录: 儿童 reject
    ACCEPTED --> 无记录: 解绑(可扩展)
```

```mermaid
flowchart LR
    A[HTTP请求] --> B{authenticate JWT}
    B --> C{涉及对方用户?}
    C -->|是| D{areUsersBound ACCEPTED?}
    D -->|否| E[403 未授权]
    D -->|是| F[执行业务]
    C -->|否| F
```

**关键文件**：`bindable.js` · `bindCheck.js` · `DashboardPage.tsx`

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| 只藏前端按钮不够 | HTTP + WebSocket 统一 `areUsersBound` |
| 家长伪造 childId | 后端用 Token 中 userId，再查 bind 表 |
| 自动绑定侵犯隐私 | 必须儿童 ACCEPTED 才生效 |

### ③ 答辩话术

「绑定必须儿童同意。家长在 bind 表插入 PENDING，儿童点同意后变 ACCEPTED。查位置、拉聊天、WebSocket 发消息前都调同一套校验，不是只在前端藏按钮。」

### ④ 简历写法

> 落地儿童知情同意的监护绑定模型（PENDING→ACCEPTED），在 HTTP 与 WebSocket 层统一 areUsersBound 校验，杜绝未授权查位置与聊天。

### ⑤ 面试亮点话术

「这是整个系统的授权边界。技术上关键是把 bindCheck 抽成可复用函数，REST 和 WS 共用，避免新接口漏校验。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| 一个儿童多个家长？ | 当前 UNIQUE(parent, child)；可扩展多家长 |
| 儿童能发起绑定吗？ | 当前仅家长发起；可扩展双向 |

---

## 功能 3：定位 + 高德地图

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **高德 Geolocation** | 国内定位 SDK | 精度优于纯浏览器 GPS，直接 GCJ-02 | `AMap.Geolocation.getCurrentPosition` |
| **WGS84→GCJ-02** | 坐标系转换 | 浏览器 GPS 是 WGS84，高德地图是 GCJ-02 | `coord.ts` 转换函数 |
| **定时上报** | setInterval 30s | 平衡实时性与耗电 | DashboardPage useEffect |
| **高德 Web 路线** | Driving/Walking | 家长导航接孩子 | `MapComponent` 规划路线 |

### ② 核心实现流程

```mermaid
flowchart TB
    A[儿童进入 Dashboard] --> B{高德 SDK 加载?}
    B -->|成功| C[AMap.Geolocation 定位]
    B -->|失败| D[navigator.geolocation]
    D --> E[WGS84 → GCJ-02]
    C --> F{accuracy ≤ 500m?}
    E --> F
    F -->|是| G[POST /api/location/report]
    F -->|否| H[丢弃]
    G --> I[(child_locations)]
    J[家长选儿童] --> K[GET 最新位置]
    K --> L[MapComponent 标点+路线]
```

**关键文件**：`DashboardPage.tsx` · `MapComponent.tsx` · `coord.ts` · `location.js`

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| 坐标偏 300～500m | 高德优先；浏览器 GPS 必须转 GCJ-02 |
| 室内精度差 | 前后端双端过滤 accuracy>500m |
| 高德加载慢 | 加载前先浏览器 GPS 兼上；失败回退 |
| 公网 HTTP 无法定位 | 浏览器安全策略；答辩本机 HTTPS 演示 |

### ③ 答辩话术

「定位处理了两件事：坐标系——浏览器 GPS 是 WGS84，高德是 GCJ-02，不转换会偏几百米；精度——前后端都过滤大于 500 米的点。儿童进主页每 30 秒上报，家长地图看最新点并可规划驾车/步行路线。」

### ④ 简历写法

> 解决国内地图坐标系偏差：WGS84→GCJ-02 转换 + 高德定位优先，配合前后端双端 500m 精度过滤；实现儿童端 30s 定时上报与家长端高德 Web 地图导航。

### ⑤ 面试亮点话术

「家长反馈『孩子明明在这，点却在几百米外』——根因是坐标系不一致，不是 GPS 坏了。我优先用高德定位拿 GCJ-02，失败再浏览器 GPS 并转换。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| 为什么 30 秒不是 5 秒？ | 耗电、流量、后端压力；产品化可动态频率 |
| 电子围栏呢？ | 当前未做；优化：geofence 表 + 进出 WS 推送 |

---

## 功能 4：WebSocket 实时聊天

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **ws 库** | Node WebSocket 服务 | 双向实时推送 | `setupWebSocket(server)` 挂载 `/ws/chat` |
| **JWT URL 鉴权** | 握手带 token | WS 无法设 Header，用 query | `ws://host/ws/chat?token=` |
| **乐观更新** | 发送前先本地显示 | 降低等待感 | ChatPanel 先 append 再 send |
| **指数退避重连** | 断线自动重连 | 移动网络不稳定 | chatService reconnect |

### ② 核心实现流程

```mermaid
sequenceDiagram
    participant A as 家长端
    participant WS as websocket/chat.js
    participant DB as SQLite
    participant B as 儿童端

    A->>WS: 连接 ?token=JWT
    WS->>WS: verifyAccessToken
    A->>WS: TEXT {to, content}
    WS->>WS: areUsersBound?
    WS->>DB: INSERT chat_messages
    WS->>B: push TEXT
    B->>B: 乐观更新/去重
```

**关键文件**：`chatService.ts` · `websocket/chat.js` · `ChatPanel.tsx` · `chat.js`(路由)

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| 轮询 vs 推送 | 聊天用 WS 推送；历史用 HTTP 分页拉 |
| 离线消息 | TEXT 必须 INSERT；连上后 HTTP 补历史 |
| 通话信令 | 同 WS 不同 type：TEXT 入库，CALL_* 只转发 |
| 多端重复连接 | onlineClients Map 按 userId 管理 |

### ③ 答辩话术

「实时用 WebSocket，补历史用 HTTP，各取所长。发送时先做乐观更新，用户感觉秒发。同一条 WebSocket 还承载 WebRTC 信令，按消息 type 分流：聊天入库，信令只转发。」

### ④ 简历写法

> 基于 WebSocket 构建实时聊天：握手 JWT 鉴权、消息持久化、乐观更新与指数退避重连；通话信令与聊天复用单连接并按类型分流。

### ⑤ 面试亮点话术

「难点是实时与持久化并存——纯 WS 离线收不到，纯 HTTP 没有推送。我的方案是 WS 推送 + DB 入库 + HTTP 拉历史，WebRTC 信令也复用这条连接。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| WS 怎么鉴权？ | 握手 URL 带 Access JWT，非法即关闭 |
| 消息丢了怎么办？ | 可扩展 ACK；当前依赖 TCP + 入库 |
| 多实例怎么广播？ | 当前单进程；优化 Redis Pub/Sub |

---

## 功能 5：AI 安全助手（DeepSeek BFF）

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **BFF 模式** | 后端代理第三方 API | API Key 不进前端打包 | `POST /api/ai/chat` → aiService |
| **DeepSeek API** | OpenAI 兼容大模型 | 成本低、接入简单 | HTTPS POST chat/completions |
| **System Prompt** | 系统级指令 | 约束回答领域、注入日期 | aiService 拼接 messages |
| **关键词兜底** | 失败时固定回复 | 答辩/弱网/无 Key 可演示 | `getFallbackResponse` |

### ② 核心实现流程

```mermaid
flowchart LR
    A[AiChatPanel] -->|POST /api/ai/chat| B[ai.js]
    B --> C[aiService.js]
    C --> D{DEEPSEEK_API_KEY?}
    D -->|有| E[HTTPS DeepSeek]
    D -->|无/失败| F[getFallbackResponse]
    E --> G[返回 answer]
    F --> G
```

**关键文件**：`AiChatPanel.tsx` · `ai.js` · `aiService.js`

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| Key 泄露 | 仅环境变量，前端只调自家 API |
| 幻觉/乱说 | System Prompt 领域约束 + 字数限制 |
| API 超时/失败 | 关键词兜底，保证 UI 有响应 |
| 历史过长 | 截断最近 N 条 messages |

### ③ 答辩话术

「AI 的 Key 只放后端，前端调 `/api/ai/chat`。后端统一拼 System Prompt，注入真实日期和儿童安全领域约束。DeepSeek 失败时用关键词兜底，答辩和弱网都能演示。」

### ④ 简历写法

> 后端代理 DeepSeek 大模型（BFF），System Prompt 注入领域约束与真实时间，API 失败时关键词兜底，保障弱网与无 Key 环境可演示。

### ⑤ 面试亮点话术

「大模型接入的核心是安全——Key 不能进前端。BFF 层还方便做 Prompt 统一管理、限流、日志，以后加 RAG 也只改这一层。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| 怎么防幻觉？ | Prompt 约束 + 兜底；量产加 RAG/审核 |
| 为什么不用前端直连？ | Key 会打进 JS 包，F12 可拿走 |
| 流式输出？ | 当前一次性返回；可扩展 SSE |

---

## 功能 6：Docker 容器化 + GitHub CI/CD

### ① 核心技术栈

| 技术 | 是什么 | 为什么用 | 如何使用 |
|------|--------|----------|----------|
| **Docker Compose** | 多容器编排 | 前后端+nginx 一键启动 | `docker compose up -d --build` |
| **GitHub Actions** | 云端 CI/CD | push 自动测试部署 | ci.yml + cd.yml |
| **冒烟测试** | docker-smoke.mjs | 19项 API 自动化验收 | CI 中跑 |
| **SSH Deploy** | appleboy/ssh-action | CD 连服务器拉代码重建 | Secrets: DEPLOY_* |

### ② 核心实现流程

```mermaid
flowchart TB
    A[git push main] --> B[CI: docker build]
    B --> C[CI: 冒烟 19/19]
    C -->|success| D[CD: SSH 部署]
    D --> E[git pull + compose up]
    E --> F[health check]
    F --> G[http://39.96.41.232]
```

**关键文件**：`docker-compose.yml` · `ci.yml` · `cd.yml` · `docker-deploy.sh` · `scripts/docker-smoke.mjs`

**重难点与方案**：

| 问题 | 方案 |
|------|------|
| 服务器拉 Docker Hub 超时 | daemon.json 配国内镜像加速 |
| 本机 push GitHub 超时 | ghproxy 或 Actions 手动 Run CD |
| .env.docker 不进 Git | 服务器手动维护，CD 只 pull 代码 |
| 公网 HTTP 限制 | 答辩本机演示全功能；云端展示部署 |

### ③ 答辩话术

「项目采用 Docker Compose 容器化，GitHub Actions 实现 CI/CD：推送代码后自动构建镜像、跑 19 项 API 冒烟测试；main 分支 CI 通过后 SSH 自动部署到阿里云，也支持 Actions 一键手动发布。」

### ④ 简历写法

> 基于 Docker Compose 容器化部署，GitHub Actions 实现 CI（构建+冒烟测试）与 CD（SSH 自动部署至云服务器），保障交付可重复、可验证。

### ⑤ 面试亮点话术

「CI 不是只 build，而是 compose up 后跑全量 API 冒烟，覆盖登录、绑定、聊天、位置。CD 用 SSH + git pull，环境变量与代码分离，符合生产实践。」

### ⑥ 追问 Q&A

| 追问 | 答 |
|------|-----|
| 为什么不用 K8s？ | 毕设规模 Compose 够用；可说明生产可迁移 |
| 密钥怎么管理？ | GitHub Secrets + 服务器 .env.docker |
| 回滚怎么做？ | git revert + 重新 Run CD；可扩展镜像 tag |

---

## 附录 A：其余功能速查（六块浓缩）

| 功能 | 答辩一句话 | 关键文件 | 详见 |
|------|------------|----------|------|
| WebRTC | 音视频 P2P，信令走 WS，服务器不传媒体 | `useWebRTC.ts` | DEFENSE_READ_ALOUD §五 |
| 语音转文字 | 浏览器/Capacitor 双通道，结果先入框 | `useSpeechRecognition.ts` | DEFENSE_READ_ALOUD §六 |
| i18n+主题 | 中英文 + 亮暗色，本地持久化 | `i18n/` · `ThemeContext.tsx` | DEFENSE_READ_ALOUD §七 |
| 移动端 | 响应式 + mobile:dev + 服务器设置 | `apiConfig.ts` · MOBILE.md | DEFENSE_READ_ALOUD §八 |
| Vite分包 | manualChunks 拆 vendor | `vite.config.ts` | DEFENSE_GUIDE §亮点10 |
| 错误监控 | 前端异常 POST 持久化 | `monitor.js` | 源码注释 |

---

## 附录 B：20 分钟答辩时间轴

| 时段 | 内容 | 文档 |
|------|------|------|
| 0～2 min | 商业背景 + 三协议分工 | 本文 Step 1.4 + DEFENSE_READ_ALOUD 零章 |
| 2～7 min | 登录+绑定 | 本文功能1、2 |
| 7～11 min | 定位+地图 | 本文功能3 |
| 11～14 min | 聊天+AI | 本文功能4、5 |
| 14～16 min | Docker CI/CD（可选） | 本文功能6 |
| 16～19 min | **本机演示** | ACCEPTANCE_TEST |
| 19～20 min | 优化方向收尾 | 本文 Step 3.2 |

---

## 附录 C：用 Cursor / AI 继续梳理的提示词

若需对某一功能深入，可在项目目录对 AI 说：

**Step 2 梳理逻辑：**
> 请帮我梳理【登录+双Token】功能的实现逻辑，包括核心技术栈及相关介绍（是什么、为什么用、如何使用）。

**Step 3 代码审查：**
> 请审查【WebSocket 聊天】相关代码，从功能合理性、性能与安全、架构与可维护性评估是否达商业级标准，并提出建议。

**Step 4 生成笔记：**
> 根据【定位+地图】的实现逻辑，整理功能笔记：1.技术栈 2.流程图+代码+重难点 3.答辩话术 4.简历 5.面试亮点 6.追问Q&A。

---

*本文 = 答辩总索引（四步法）；口播正文见 [DEFENSE_READ_ALOUD.md](./DEFENSE_READ_ALOUD.md)；原理对比见 [DEFENSE_SCRIPT.md](./DEFENSE_SCRIPT.md)。*
