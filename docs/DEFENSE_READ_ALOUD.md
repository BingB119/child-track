# 儿童定位管控系统 — 完整口播稿（商业背景 + 3W1H + 实现详解 + 流程图 · 照着读）

> **用法**：从 **「零」** 读到 **「三」**；**第二章** 每项按 **3W1H → 实现展开 → 流程图** 讲，不限时长。  
> **四步法总索引**（技术栈·流程·话术·简历·面试·Q&A 按功能整理）：[DEFENSE_MASTER.md](./DEFENSE_MASTER.md)  
> 【停顿】= 换气；【演示】= 切手机；【看代码】= 打开标注文件。  
> **3W1H**：**干什么** What · **谁来用** Who · **何时用** When · **怎么用** How（摘要）；下面「实现展开」讲技术细节。  
> **流程图**：每项附 Mermaid 图，VS Code / GitHub / Typora 预览中可看图讲。  
> 原理对比表见 [DEFENSE_SCRIPT.md](./DEFENSE_SCRIPT.md) · 亮点索引见 [DEFENSE_GUIDE.md](./DEFENSE_GUIDE.md)

---

## 零、商业背景与产品定位

老师们同学们大家好，我介绍的项目是**儿童定位管控系统**。

### 为什么做

家长有三类焦虑：**不知道孩子在哪**、**联系不上**、**出事不知道怎么办**。市面工具往往是散的——地图一个 App、微信聊天、问题自己上网搜。儿童端更缺一条底线：**只有我愿意绑定的人，才能看我的位置和跟我通话**。

### 产品定位

面向家庭监护的 **Hybrid 安全协作应用**：**认人 → 授权 → 定位 → 通信 → AI 咨询** 一条链，不是单点地图 Demo。

### 和竞品的差异

- 纯地图 App：我有**授权绑定**和实时协作；  
- 微信：我只服务**已确认监护关系**，边界清晰；  
- 儿童手表：我用 **Web + Capacitor**，一套代码双端，迭代快。

### 我负责的范围

全栈：React 前端、Node.js 后端、地图/实时通信/AI 接入、鉴权全链路。

**流程图：产品主链路**

```mermaid
flowchart LR
    A[认人<br/>验证码登录] --> B[授权<br/>儿童知情绑定]
    B --> C[定位<br/>上报与地图]
    C --> D[通信<br/>聊天 / 通话]
    D --> E[咨询<br/>AI 安全助手]
```

【停顿】下面按**十二项核心亮点**，逐项讲清楚**怎么实现的**。

---

## 一、整体架构（实现视角）

### 三层

| 层 | 技术 | 职责 |
|----|------|------|
| 表现层 | React + Ant Design | 家长/儿童两套 UI，`DashboardPage` 按 `user.role` 分支 |
| 业务层 | Express + WebSocket | REST 做事务；WS 做推送；鉴权中间件统一拦 |
| 数据层 | SQLite | users、parent_child_binds、locations、chat_messages |

### 三种协议怎么分工

| 协议 | 用在哪 | 为什么 |
|------|--------|--------|
| HTTP | 登录、绑定、上报位置、拉聊天历史 | 有明确请求-响应 |
| WebSocket | 聊天推送、通话信令、通知 | 服务器要主动推 |
| WebRTC | 音视频媒体流 | 数据量大，两端直连，不过 Node |

### 请求怎么走（口述主线）

用户打开页面 → `AuthContext` 读 localStorage 里的 Token → `request.ts` 自动带 `Authorization` → 后端 `authenticate` 中间件验 JWT → 业务路由里再验角色、验绑定 → 返回 JSON。  
需要实时能力时，`chatService.ts` 另建一条 `ws://.../ws/chat?token=` 长连接，和 HTTP 并行。

**流程图：三层架构**

```mermaid
flowchart TB
    subgraph 表现层["表现层 · React + Ant Design"]
        UI[LoginPage / DashboardPage / ChatPanel]
        CTX[AuthContext · request.ts · chatService.ts]
    end
    subgraph 业务层["业务层 · Express + WebSocket"]
        REST[REST 路由 auth/bind/location/chat/ai]
        WS[websocket/chat.js]
        MID[authenticate · bindCheck]
    end
    subgraph 数据层["数据层 · SQLite"]
        DB[(users · binds · locations · messages)]
    end
    UI --> CTX
    CTX -->|HTTP Bearer| MID --> REST --> DB
    CTX -->|WS ?token=| WS --> MID
    WS --> DB
```

**流程图：三种协议分工**

```mermaid
flowchart LR
    subgraph HTTP["HTTP · 请求-响应"]
        H1[登录/刷新 Token]
        H2[绑定/位置上报]
        H3[聊天历史/AI]
    end
    subgraph WS["WebSocket · 服务端推送"]
        W1[聊天实时推送]
        W2[通话信令转发]
        W3[在线通知]
    end
    subgraph RTC["WebRTC · P2P 媒体"]
        R1[音视频流]
        R2[ICE 候选交换]
    end
    HTTP -.->|鉴权后事务| WS
    WS -.->|CALL_* 信令| RTC
```

**流程图：HTTP 请求主线**

```mermaid
sequenceDiagram
    participant U as 用户/浏览器
    participant A as AuthContext
    participant R as request.ts
    participant E as Express
    participant M as authenticate
    participant B as 业务路由+bindCheck

    U->>A: 打开页面
    A->>A: 读 localStorage Token
    U->>R: 发起 API 请求
    R->>R: 拦截器加 Authorization
    R->>E: HTTP 请求
    E->>M: 验 JWT
    M->>B: 验角色/验绑定
    B-->>R: JSON 响应
    R-->>U: 渲染页面
```

【停顿】进入十二项亮点实现详解。

---

## 二、十二项核心亮点 · 3W1H + 实现详解（照着读）

> **每项结构**：先读 **3W1H 表**（答辩四问）→ 再读 **实现展开**（技术细节）→ 指着 **流程图** 讲数据流。  
> 流程图索引：1 登录 · 2 双Token · 3 绑定 · 4 定位 · 5 WS · 6 WebRTC · 7 AI · 8 语音 · 9 i18n · 10 主题 · 11 移动端 · 12 分包

### 3W1H 说明（每项表头相同）

| 维度 | 答辩时要回答 |
|------|----------------|
| **干什么** What | 解决什么业务问题、交付什么能力 |
| **谁来用** Who | 哪些角色用、各自得到什么价值 |
| **何时用** When | 什么时机触发——用户操作、系统状态、时间条件 |
| **怎么用** How | 技术路径摘要（下文有展开） |

---

### 亮点 1：手机号验证码登录

| 3W1H | 内容 |
|------|------|
| **干什么** | 用手机号+短信验证码完成登录/注册；区分家长与儿童两种身份；免密码、防刷短信接口 |
| **谁来用** | 家长、儿童进入系统；平台降低脚本刷短信、盗号风险 |
| **何时用** | **首次打开 App**、**退出后重进**、尚未持有有效 Token 时；点「获取验证码」「登录」的当下 |
| **怎么用** | 前端滑块防刷 → 后端发码验码 → 手机号 MD5 哈希入库 → 签发双 Token 写 localStorage |

**实现展开——分四步：**

**第一步，前端滑块（`CaptchaModal.tsx`）**  
用户点「获取验证码」前先完成滑块。这是纯前端交互，不通过就不调 `/api/auth/sms/send`，零成本挡掉一部分脚本刷接口。

**第二步，后端发短信（`smsService.js` + `auth.js`）**  
收到手机号后：清理过期记录 → 检查 60 秒冷却 → 生成 6 位随机码 → 存进内存 `Map`（key 是手机号，value 是码+过期时间）→ 开发环境打印到终端，配置了 Spug 则真发短信。验证码 5 分钟过期，验证成功立刻从 Map 删除，防重放。

**第三步，登录验码（`auth.js` POST `/api/auth/login`）**  
校验手机号格式、6 位验证码、角色 PARENT/CHILD → 调 `verifyCode` → 通过后用手机号+盐做 **MD5 哈希**（`phoneEncrypt.js`）入库，界面只显示后四位，不存明文。

**第四步，签发 Token 并写前端（`jwt.js` + `AuthContext.tsx`）**  
`generateTokenPair` 生成 Access 和 Refresh 两张 JWT，密钥不同、payload 里 `type` 字段不同。前端按角色写入 localStorage：`parent_accessToken`、`child_accessToken` 等；`sessionStorage` 记当前标签页是家长还是儿童，两个浏览器标签可同时登双端演示。

**流程图：**

```mermaid
sequenceDiagram
    participant U as 用户
    participant L as LoginPage
    participant C as CaptchaModal
    participant S as smsService
    participant A as auth.js
    participant J as jwt.js
    participant AC as AuthContext

    U->>L: 输入手机号+角色
    U->>C: 点「获取验证码」
    C->>C: 完成滑块
    C->>A: POST /api/auth/sms/send
    A->>S: 冷却检查→生成6位码→存Map
    S-->>U: 收到短信/终端打印
    U->>L: 输入验证码登录
    L->>A: POST /api/auth/login
    A->>S: verifyCode→删Map防重放
    A->>A: phoneEncrypt MD5哈希入库
    A->>J: generateTokenPair
    J-->>AC: Access + Refresh
    AC->>AC: 按角色写 localStorage
```

**关键文件**：`LoginPage.tsx` · `smsService.js` · `phoneEncrypt.js` · `auth.js` · `AuthContext.tsx`

---

### 亮点 2：JWT 双 Token + 401 自动刷新

| 3W1H | 内容 |
|------|------|
| **干什么** | Access 短命保安全、Refresh 长命保体验；Access 过期后**无感续期**，不用反复收短信 |
| **谁来用** | 所有已登录用户；`request.ts` 对业务请求**自动**携带与刷新 |
| **何时用** | **每次 HTTP 请求**带 Access；接口返回 **401** 时触发刷新；Refresh 也失效则回登录页 |
| **怎么用** | 双密钥签发两张 JWT → 请求拦截器带 Bearer → 响应拦截器 401 队列刷新 |

**实现展开：**

**后端签发（`jwt.js`）**  
- Access：payload 含 `userId、role、nickname、type:'access'`，约 2 小时；  
- Refresh：只含 `userId、type:'refresh'`，约 7 天；  
- 用**不同密钥**签名；`verifyRefreshToken` 会拒绝拿 Refresh 当 Access 用。

**前端携带（`request.ts` 请求拦截器）**  
每次 HTTP 请求：读 `sessionStorage.current_role` → 从 localStorage 取对应角色的 Access → 塞进 Header `Authorization: Bearer xxx`。

**401 自动刷新（`request.ts` 响应拦截器——答辩重点）**  
1. 业务请求返回 401；  
2. 若正在刷新（`isRefreshing === true`），当前请求**进队列** `pendingQueue`，等新 Token 后统一重发；  
3. 若没在刷新，置 `isRefreshing = true`，用 Refresh 调 `POST /api/auth/refresh`；  
4. 成功：把新 Access 写回 localStorage，**重发**触发 401 的那次请求，并清空队列里等待的请求；  
5. 失败：清认证信息，`location.reload()` 回登录页。

这样用户长时间用 App，Access 过期无感续期；多个按钮同时点也不会刷爆刷新接口。

**流程图：**

```mermaid
flowchart TD
    A[HTTP 业务请求] --> B{响应 401?}
    B -->|否| C[正常返回数据]
    B -->|是| D{isRefreshing 已为 true?}
    D -->|是| E[当前请求进 pendingQueue 排队]
    D -->|否| F[置 isRefreshing = true]
    F --> G[用 Refresh 调 POST /api/auth/refresh]
    G --> H{刷新成功?}
    H -->|是| I[新 Access 写回 localStorage]
    I --> J[重发触发 401 的原请求]
    J --> K[依次重发 pendingQueue 中请求]
    K --> L[置 isRefreshing = false]
    H -->|否| M[清除认证信息]
    M --> N[location.reload 回登录页]
    E --> I
```

```mermaid
flowchart LR
    subgraph Access["Access Token · 约2h"]
        A1[userId · role · nickname]
        A2[type: access]
        A3[密钥 A 签名]
    end
    subgraph Refresh["Refresh Token · 约7天"]
        R1[userId]
        R2[type: refresh]
        R3[密钥 B 签名]
    end
    Access -->|过期| Refresh
    Refresh -->|/api/auth/refresh| Access
```

**关键文件**：`jwt.js` · `request.ts` · `auth.js`（refresh 路由）

---

### 亮点 3：儿童知情绑定授权

| 3W1H | 内容 |
|------|------|
| **干什么** | 建立家长与儿童的监护关系；**儿童同意前**不能查位置、聊天、通话 |
| **谁来用** | 家长发起绑定、管理列表；儿童对「谁可以监护我」有**同意权**；后端统一拦截越权 |
| **何时用** | 家长需要监护某儿童时**发起**；儿童见到待确认申请时**处理**；**每次**查位置/拉聊天/发 WS 消息前校验 |
| **怎么用** | 绑定表 PENDING→ACCEPTED；`areUsersBound` 一处定义、HTTP 与 WS 多处调用 |

**实现展开：**

**数据模型（`database.js`）**  
表 `parent_child_binds`：`parent_id`、`child_id`、`status`（PENDING / ACCEPTED）、时间戳。家长发起绑定插入 PENDING；儿童同意改 ACCEPTED；拒绝则删记录。

**绑定 API（`bindable.js`）**  
- 家长 POST 发起：根据儿童手机号哈希找到 CHILD 用户，插 PENDING；已有 PENDING/ACCEPTED 则返回对应错误；  
- 儿童 POST 同意/拒绝：改状态或删除；  
- 双方 GET 列表：家长看已绑定儿童，儿童看待确认申请。

**统一校验函数（`bindCheck.js`）——全项目核心**  
`areUsersBound(userIdA, userIdB)`：查表里是否存在 `status='ACCEPTED'` 且两人互为 parent/child（双向匹配）。  
**调用位置**（一处定义，多处使用）：  
- `location.js` 家长查位置前；  
- `chat.js` 拉聊天历史前；  
- `websocket/chat.js` 每条 WS 消息发送前。

这样 HTTP 和 WebSocket **同一套规则**，前端藏按钮挡不住直接调 API。

**前端表现（`DashboardPage.tsx`）**  
家长端：绑定列表、选儿童看地图；儿童端：待确认列表、同意/拒绝。`isParent = user.role === PARENT` 控制菜单，但真正的安全在后端。

**流程图：**

```mermaid
stateDiagram-v2
    [*] --> 无记录: 家长发起绑定
    无记录 --> PENDING: INSERT parent_child_binds
    PENDING --> ACCEPTED: 儿童同意
    PENDING --> 无记录: 儿童拒绝→DELETE
    ACCEPTED --> [*]: 可访问位置/聊天/通话
```

```mermaid
flowchart TD
    REQ[敏感 API / WS 消息] --> CHK[areUsersBound A, B]
    CHK --> Q{查 parent_child_binds<br/>status=ACCEPTED 且互为 parent/child?}
    Q -->|是| OK[放行业务逻辑]
    Q -->|否| DENY[403 拒绝]
    OK --> LOC[location.js 查位置]
    OK --> CHAT[chat.js 拉历史]
    OK --> WS[websocket 发消息]
```

**关键文件**：`bindable.js` · `bindCheck.js` · `database.js` · `DashboardPage.tsx`

---

### 亮点 4：地图定位与导航

| 3W1H | 内容 |
|------|------|
| **干什么** | 儿童端上报经纬度；家长端地图看位置；支持驾车/步行路线规划去接孩子 |
| **谁来用** | 儿童被动/主动上报；家长掌握行踪、规划路线 |
| **何时用** | **上报**：儿童登录进 Dashboard 后**立即一次**，之后**每 30 秒**，离开页面停止。**查看**：家长选中**已 ACCEPTED** 儿童时拉最新点，约 30 秒刷新。**导航**：确认位置后点驾车/步行规划 |
| **怎么用** | 高德定位优先 + GPS 兜底 → WGS84 转 GCJ-02 → 500m 精度过滤 → HTTP 存取 → 高德 Web API 展示与导航 |

**实现展开——儿童端上报：**

**定位获取（`DashboardPage.tsx` + `coord.ts`）**  
1. 进主页后 `useEffect` 启动定时器；  
2. **优先**调高德 `AMap.Geolocation`，返回已是 GCJ-02；  
3. **兜底** `navigator.geolocation`，得到 WGS84，经 `wgs84ToGcj02(lng, lat)` 转火星坐标（`coord.ts` 用国测局公开算法，纯数学运算）；  
4. 若 `accuracy > 500` 米，**前端直接丢弃**，不上报；  
5. 合格则 `POST /api/location/report`，body 里 `latitude、longitude、accuracy`；  
6. 立即报一次，之后 `setInterval` 每 30 秒；离开页面 `clearInterval`。

**后端入库（`location.js`）**  
`authenticate` + 角色必须是 CHILD → 再拦一道精度 > 500m → `INSERT INTO locations` 按次存点（可扩展轨迹）。

**家长端查看（`DashboardPage.tsx` + `MapComponent.tsx`）**  
选中已 ACCEPTED 的儿童 → `GET` 该儿童**最新一条**位置（注意参数是儿童 **userId**，不是绑定表 id）→ 传给 `MapComponent` 画 Marker → 约 30 秒刷新。

**导航（`MapComponent.tsx`）**  
加载高德 Web JS API（Key 在 `frontend/.env`）→ 起点家长当前位置（Geolocation）→ 终点儿童最新点 → `AMap.Driving` 或 `AMap.Walking` 画路线。

**流程图：**

```mermaid
flowchart TD
    subgraph 儿童端上报
        S1[进 Dashboard useEffect] --> S2{高德 Geolocation?}
        S2 -->|成功| S3[已是 GCJ-02]
        S2 -->|失败| S4[navigator.geolocation WGS84]
        S4 --> S5[wgs84ToGcj02 转火星坐标]
        S3 --> S6{accuracy ≤ 500m?}
        S5 --> S6
        S6 -->|否| S7[丢弃不上报]
        S6 -->|是| S8[POST /api/location/report]
        S8 --> S9[每30秒 setInterval 重复]
    end
    subgraph 后端
        S8 --> B1[authenticate + 角色CHILD]
        B1 --> B2[再拦精度>500m]
        B2 --> B3[INSERT locations]
    end
    subgraph 家长端查看
        P1[选中已绑定儿童] --> P2[GET 最新位置 by child userId]
        P2 --> P3[MapComponent 画 Marker]
        P3 --> P4[可选 AMap.Driving 导航]
    end
```

**关键文件**：`coord.ts` · `DashboardPage.tsx` · `MapComponent.tsx` · `location.js` · `locationService.ts`

---

### 亮点 5：WebSocket 实时聊天

| 3W1H | 内容 |
|------|------|
| **干什么** | 已绑定家长与儿童之间发送文字；在线秒级送达；离线可 HTTP 拉历史留存 |
| **谁来用** | 已 ACCEPTED 绑定的家长与儿童日常沟通 |
| **何时用** | **建连**：登录后进 Dashboard。**发消息**：聊天面板点发送的当下。**拉历史**：每次**打开聊天页**。**收推送**：对方在线且已绑定时消息入库后**立即**经 WS 推送 |
| **怎么用** | WS 长连接鉴权 → 绑定校验 → 入库 → 推送；前端乐观更新 + 指数退避重连；历史 REST 补拉 |

**实现展开——连接建立：**

**前端（`chatService.ts`）**  
单例 `chatWs`：登录后进 Dashboard 调 `connect(accessToken)`，地址 `getWsBaseUrl() + '/ws/chat?token=' + token`（浏览器 WS 不方便带 Header，所以 Token 放 query）。  
断线后**指数退避重连**：1s、2s、4s… 上限 30s，最多 8 次；`logout` 时 `disconnect` 不再重连。

**后端握手（`websocket/chat.js`）**  
HTTP Server 监听 `upgrade` 事件 → 路径必须是 `/ws/chat` → 从 query 取 token → `verifyAccessToken` → 查用户是否存在 → `wss.handleUpgrade` 完成握手 → `ws.user` 挂上用户对象 → 记入 `onlineClients` Map。

**发一条消息的完整链路：**

1. 家长在 `ChatPanel.tsx` 输入，点发送；  
2. 前端**乐观更新**：先把气泡 append 到本地列表；  
3. 同时 `chatWs.send(JSON)` 发到服务器；  
4. 服务端 `handleMessage`：  
   - 调 `areUsersBound(sender, receiver)`，未绑定直接拒绝；  
   - `INSERT INTO chat_messages` 持久化；  
   - 若接收方在 `onlineClients` 里，`sendToUser` 推送同一条 JSON；  
5. 儿童端 `onmessage` → `globalMessageBus.emit` → `ChatPanel` 追加 + `NotificationContext` 更新铃铛。

**拉历史（HTTP，各取所长）**  
打开聊天页时 `GET /api/chat/history?targetUserId=xx`，最近 50 条，和 WS 实时消息 merge 显示。

**聊天 vs 信令分流**  
`type` 为 `CALL_OFFER` 等走信令分支：只转发，**不 INSERT**；普通 TEXT 才入库。避免 SDP 进聊天记录。

**流程图：**

```mermaid
sequenceDiagram
    participant P as 家长 ChatPanel
    participant CW as chatService.ts
    participant S as websocket/chat.js
    participant DB as SQLite
    participant C as 儿童 ChatPanel
    participant N as NotificationContext

    Note over P,CW: 连接建立
    CW->>S: ws://.../ws/chat?token=Access
    S->>S: verifyAccessToken + 记入 onlineClients

    Note over P,N: 发一条 TEXT 消息
    P->>P: 乐观更新本地气泡
    P->>CW: send JSON
    CW->>S: WebSocket 帧
    S->>S: areUsersBound 校验
    S->>DB: INSERT chat_messages
    S->>C: sendToUser 推送
    C->>C: globalMessageBus.emit
    C->>N: 更新铃铛通知

    Note over P,DB: 打开聊天页拉历史
    P->>S: GET /api/chat/history
    S->>DB: 最近50条
    DB-->>P: merge 到列表
```

```mermaid
flowchart LR
    MSG[收到 WS 消息] --> T{type 字段?}
    T -->|TEXT| INS[INSERT 入库 + 推送]
    T -->|CALL_OFFER/ANSWER/ICE/HANGUP| FWD[只 sendToUser 转发]
    T -->|其他| IGN[忽略或拒绝]
```

**关键文件**：`chatService.ts` · `ChatPanel.tsx` · `websocket/chat.js` · `routes/chat.js` · `NotificationContext.tsx`

---

### 亮点 6：WebRTC 音视频通话

| 3W1H | 内容 |
|------|------|
| **干什么** | 已绑定用户之间语音/视频通话；媒体两端直连，服务器不传音视频 |
| **谁来用** | 家长与儿童；文字聊天不够用时升级通话 |
| **何时用** | 聊天页**发起通话**、被叫**接听/拒绝**、通话中**挂断**的当下；依赖已建立的 WS 信令连接 |
| **怎么用** | 媒体走 WebRTC P2P；Offer/Answer/ICE 经已有 WS 转发；STUN 辅助 NAT 打洞 |

**实现展开——三层：**

**第一层：媒体（`useWebRTC.ts`）**  
主叫 `getUserMedia` 拿麦克风/摄像头 → 创建 `RTCPeerConnection`（配置 Google STUN）→ `createOffer` → 本地 `setLocalDescription`。

**第二层：信令（走已有 WebSocket）**  
Offer 经 `chatWs.send({ type:'CALL_OFFER', data: sdp, ... })` 发给被叫；被叫 `IncomingCallModal` 弹出（`DashboardPage` 订阅 `globalSignalBus`）→ 接听后 `createAnswer` 回传 → 双方交换 `CALL_ICE` 候选地址。

**第三层：连通**  
`ontrack` 收到远端流，绑到 `<video>` / `<audio>`；挂断发 `CALL_HANGUP`，停止所有 media track。

服务器 `websocket/chat.js` 对 `CALL_*` 只做 `sendToUser` 转发，不解析音视频。

**流程图：**

```mermaid
sequenceDiagram
    participant A as 主叫 useWebRTC
    participant WS as WebSocket 信令
    participant B as 被叫 useWebRTC
    participant STUN as Google STUN
    participant P2P as WebRTC P2P

    A->>A: getUserMedia 麦克风/摄像头
    A->>A: new RTCPeerConnection
    A->>A: createOffer + setLocalDescription
    A->>WS: CALL_OFFER sdp
    WS->>B: 转发信令
    B->>B: IncomingCallModal 弹窗
    B->>B: getUserMedia + createAnswer
    B->>WS: CALL_ANSWER sdp
    WS->>A: 转发
    A->>WS: CALL_ICE 候选
    WS->>B: 转发 ICE
    B->>WS: CALL_ICE 候选
    A->>STUN: NAT 穿透协商
    B->>STUN: NAT 穿透协商
    P2P-->>A: ontrack 远端音视频流
    P2P-->>B: ontrack 远端音视频流
    A->>WS: CALL_HANGUP
    A->>A: stop 所有 media track
```

**关键文件**：`useWebRTC.ts` · `VoiceVideoCallModal.tsx` · `IncomingCallModal.tsx` · `websocket/chat.js`

---

### 亮点 7：AI 安全助手（DeepSeek BFF）

| 3W1H | 内容 |
|------|------|
| **干什么** | 家长就儿童安全、系统用法、应急处理等进行对话问答，获得简短中文建议 |
| **谁来用** | 家长（Dashboard AI 菜单）；**辅助参考**，不替代报警或专业医疗 |
| **何时用** | **打开 AI 面板**后随时提问；**每次发送一条问题**触发一次后端请求；非后台常驻、不自动推送 |
| **怎么用** | 前端只调 `/api/ai/chat` → 后端拼 Prompt 调 DeepSeek → Key 不进前端 → 失败关键词兜底 |

**实现展开：**

**前端（`AiChatPanel.tsx` + `aiService.ts`）**  
用户输入 → 把当前问题 + 最近多轮 `{role, content}` POST 到 **`/api/ai/chat`**（前端永远没有 DeepSeek Key）。

**后端路由（`routes/ai.js`）**  
`authenticate` 验登录 → 校验 message 非空 → 调 `aiService.chatWithAI`。

**AI 服务（`aiService.js`）**  
1. 读环境变量 `DEEPSEEK_API_KEY`，没有则直接 `getFallbackResponse` 关键词兜底；  
2. 有 Key：`buildSystemPrompt()` 拼系统说明（角色、职责、**服务器真实日期时间**、200 字以内）；  
3. messages = `[system, ...history.slice(-10), user]`；  
4. HTTPS POST DeepSeek `/chat/completions`（OpenAI 兼容格式）；  
5. 成功返回 `choices[0].message.content`；失败同样走兜底。

兜底逻辑：用户问「定位」「导航」「聊天」等，返回与系统功能对应的固定说明，答辩无 Key 也能演示。

**流程图：**

```mermaid
flowchart TD
    U[用户输入问题] --> FE[AiChatPanel + aiService.ts]
    FE --> API[POST /api/ai/chat<br/>带 history 多轮上下文]
    API --> AUTH[authenticate 验登录]
    AUTH --> SVC[aiService.chatWithAI]
    SVC --> KEY{DEEPSEEK_API_KEY 存在?}
    KEY -->|否| FB[getFallbackResponse 关键词兜底]
    KEY -->|是| PROMPT[buildSystemPrompt 拼系统说明+服务器时间]
    PROMPT --> MSG[messages = system + history最近10轮 + user]
    MSG --> DS[HTTPS POST DeepSeek /chat/completions]
    DS --> OK{调用成功?}
    OK -->|是| OUT[返回 choices 正文]
    OK -->|否| FB
    FB --> OUT
    OUT --> FE
```

**关键文件**：`AiChatPanel.tsx` · `aiService.ts`（前端）· `ai.js` · `aiService.js`（后端）

---

### 亮点 8：语音转文字（Hybrid）

| 3W1H | 内容 |
|------|------|
| **干什么** | 把语音实时转成文字，填入聊天输入框，降低儿童打字成本 |
| **谁来用** | 儿童端聊天（打字慢、不方便打字的场景） |
| **何时用** | 聊天页**点麦克风**开始识别；**再点停止**；改完文字后**点发送**走普通聊天流程 |
| **怎么用** | Capacitor 原生识别 / 浏览器 Web Speech API；识别结果**先入框、可编辑、再发送** |

**实现展开（`useSpeechRecognition.ts`）：**

**环境判断**  
`Capacitor.isNativePlatform()` 为 true → 走 `@capacitor-community/speech-recognition` 插件；否则走浏览器 `webkitSpeechRecognition` / `SpeechRecognition`。

**流程**  
聊天页点麦克风 → 请求麦克风权限 → `start` 识别，语言跟 i18n：`zh-CN` 或 `en-US` → 实时回调把文字写入输入框 state → 再点停止；用户改完后点发送，走普通聊天 WS 流程。

**为什么先入框再发**：识别有错字，儿童可以改，比自动发送更稳妥。

**流程图：**

```mermaid
flowchart TD
    START[ChatPanel 点麦克风] --> ENV{Capacitor.isNativePlatform?}
    ENV -->|是 Android/iOS| CAP[Capacitor SpeechRecognition 插件]
    ENV -->|否 浏览器| WEB[webkitSpeechRecognition]
    CAP --> PERM[请求麦克风权限]
    WEB --> PERM
    PERM --> LANG[语言跟 i18n: zh-CN 或 en-US]
    LANG --> REC[start 实时识别]
    REC --> BOX[回调写入输入框 state]
    BOX --> STOP[用户点停止]
    STOP --> EDIT[可手动改错字]
    EDIT --> SEND[点发送→走普通 WS 聊天流程]
```

**关键文件**：`useSpeechRecognition.ts` · `ChatPanel.tsx`

---

### 亮点 9：国际化（i18n）

| 3W1H | 内容 |
|------|------|
| **干什么** | 界面中英文切换；API 错误信息按当前语言展示 |
| **谁来用** | 所有用户；答辩时演示国际化能力 |
| **何时用** | 右下角齿轮**切换语言**时；**刷新页面后**仍读 localStorage 偏好 |
| **怎么用** | i18next 加载 zh-CN / en-US 文案包 → `t('key')` 渲染 → Ant Design `ConfigProvider` locale 同步 |

**实现展开：**

**初始化（`i18n/index.ts`）**  
`i18next` + `react-i18next`，加载 `zh-CN.json`、`en-US.json`；读 localStorage 语言偏好；`setAppLanguage` 切换并写回。

**组件使用**  
各页面 `useTranslation()` 的 `t('key')`；`App.tsx` 里 `ConfigProvider` 的 `locale` 跟语言走（`useAntdLocale.ts` 返回 zhCN 或 enUS），Ant Design 组件与自定义文案语言一致。

**接口错误中文化（`translateApi.ts`）**  
后端返回中文错误串 → 映射到 i18n key → 展示当前语言文案。

**流程图：**

```mermaid
flowchart LR
    INIT[i18n/index.ts 初始化] --> LOAD[加载 zh-CN.json / en-US.json]
    LOAD --> LS[读 localStorage 语言偏好]
    LS --> UI[各页面 t key 渲染]
    UI --> ANT[App ConfigProvider locale 同步]
    ERR[API 中文错误] --> MAP[translateApi 映射 key]
    MAP --> UI
    SW[ThemeSettings 切换语言] --> SET[setAppLanguage 写回 localStorage]
    SET --> UI
```

**关键文件**：`i18n/index.ts` · `locales/*.json` · `ThemeSettings.tsx`（语言切换入口）· `translateApi.ts`

---

### 亮点 10：主题切换

| 3W1H | 内容 |
|------|------|
| **干什么** | 亮/暗色模式切换；自定义主题色；全站 Ant Design 组件即时换肤 |
| **谁来用** | 所有用户；夜间或偏好暗色场景 |
| **何时用** | 右下角齿轮**切换主题/主题色**时；设置**持久化**，下次打开仍生效 |
| **怎么用** | ThemeContext 存 state + localStorage → App ConfigProvider algorithm/token → CSS `data-theme` 覆盖 |

**实现展开（`ThemeContext.tsx`）：**

- `isDark`、`primaryColor` 存 localStorage；  
- `App.tsx` 读 `useTheme()`，给 `ConfigProvider` 传 `algorithm: isDark ? darkAlgorithm : defaultAlgorithm` 和 `token: { colorPrimary }`；  
- `index.css` 里 `[data-theme='dark']` 覆盖部分自定义样式；  
- `ThemeSettings.tsx` 齿轮面板切换，即时生效。

**流程图：**

```mermaid
flowchart TD
    T[ThemeSettings 切换] --> CTX[ThemeContext 更新 state]
    CTX --> LS[写 localStorage isDark / primaryColor]
    CTX --> APP[App.tsx useTheme]
    APP --> CP[ConfigProvider algorithm + colorPrimary token]
    APP --> CSS[index.css data-theme=dark 覆盖样式]
    CP --> RENDER[全站 Ant Design 组件即时换肤]
```

**关键文件**：`ThemeContext.tsx` · `ThemeSettings.tsx` · `App.tsx`

---

### 亮点 11：移动端适配

| 3W1H | 内容 |
|------|------|
| **干什么** | 同一套 React 在手机浏览器与 Capacitor Hybrid App 壳中可用 |
| **谁来用** | 答辩评委真机验收、家长/儿童移动端使用 |
| **何时用** | **`npm run mobile:dev`** 局域网访问时；屏幕 **≤768px** 自动走响应式布局；打包 Android 时走 `mobile:build` |
| **怎么用** | 响应式 CSS 断点 → `apiConfig` 自动猜 API 地址 → 连不上时 MobileServerSettings 手填 → Capacitor sync |

**实现展开：**

**响应式（`index.css`）**  
`@media (max-width: 768px)` 等断点：侧栏改抽屉、地图和聊天全宽、触控区域加大。

**局域网验收（`apiConfig.ts` + `MobileServerSettings.tsx`）**  
`npm run mobile:dev` 起前后端；前端根据 `window.location.hostname` 猜 API 为同 IP 的 8080；连不上时登录页「服务器设置」手动存 `mobile_api_origin`。

**Capacitor 壳（`capacitor.config.ts` + `mobile:build`）**  
Vite `--mode mobile` 构建相对路径 `./` → `cap sync` 打进 Android 工程；权限在 AndroidManifest 声明定位、麦克风、摄像头。

**流程图：**

```mermaid
flowchart TD
    subgraph Web响应式
        W1[index.css 768px 断点] --> W2[侧栏改抽屉 / 触控区加大]
    end
    subgraph 局域网联调
        M1[npm run mobile:dev] --> M2[apiConfig 按 hostname 猜 :8080]
        M2 --> M3{能连上后端?}
        M3 -->|否| M4[MobileServerSettings 手动存 API 地址]
        M3 -->|是| M5[手机浏览器访问同 WiFi IP]
    end
    subgraph Android打包
        A1[vite build --mode mobile] --> A2[相对路径 ./ 产物]
        A2 --> A3[cap sync 进 Android 工程]
        A3 --> A4[Manifest 声明定位/麦克风/摄像头权限]
    end
```

**关键文件**：`index.css` · `apiConfig.ts` · `MobileServerSettings.tsx` · [MOBILE.md](../MOBILE.md)

---

### 亮点 12：Vite 构建分包优化

| 3W1H | 内容 |
|------|------|
| **干什么** | 生产构建时把大依赖拆成多个 chunk，减小首屏 JS 体积 |
| **谁来用** | 所有访问前端的用户（尤其首进登录页、尚未打开地图的用户） |
| **何时用** | 执行 **`npm run build`** 生产构建时生效；用户按路由懒加载各 chunk |
| **怎么用** | `vite.config.ts` 的 `manualChunks` 按路径拆 vendor-antd / vendor-react / vendor-amap |

**实现展开（`vite.config.ts`）：**

`build.rollupOptions.output.manualChunks(id)` 函数：  
- `node_modules` 里含 `antd` 或 `@ant-design` → `vendor-antd`；  
- 含 `react`、`react-dom`、`react-router` → `vendor-react`；  
- 含 `@amap` → `vendor-amap`；  
- 其余依赖 → `vendor`。

效果：首屏 JS 不一次性加载地图大包；用户先进登录页不必下载高德 SDK；`chunkSizeWarningLimit: 600` 控制构建告警阈值。

**流程图：**

```mermaid
flowchart TD
    BUILD[Vite build] --> CHK[manualChunks 扫描 node_modules 路径]
    CHK --> A{含 antd / @ant-design?}
    A -->|是| CA[vendor-antd]
    CHK --> R{含 react / react-dom / react-router?}
    R -->|是| CR[vendor-react]
    CHK --> M{含 @amap?}
    M -->|是| CM[vendor-amap 地图大包延后]
    CHK --> V[其余 → vendor]
    CA --> OUT[多 chunk 并行加载]
    CR --> OUT
    CM --> OUT
    V --> OUT
    OUT --> FX[登录页首屏不拉高德 SDK]
```

**关键文件**：`vite.config.ts`

---

## 三、全链路串联 · 演示 · 收尾

### 按 3W1H 串整条用户旅程（照着读）

从 **何时用** 视角，把十二项亮点串成一条时间线：

| 阶段 | 何时用 | 干什么 | 怎么用（一句） |
|------|--------|--------|----------------|
| 1 认人 | 首次打开 / 会话失效 | 验证码登录 | 滑块→短信→双 Token |
| 2 授权 | 家长要监护、儿童处理申请 | 知情绑定 | PENDING→ACCEPTED |
| 3 定位 | 儿童在主页 | 上报位置 | GCJ-02 + 30s 上报 |
| 4 查看 | 家长选中儿童 | 地图导航 | HTTP 拉点 + 高德 |
| 5 通信 | 打开聊天 / 点发送 | 实时聊天 | WS 推送 + HTTP 历史 |
| 6 增强 | 按需 | 通话/语音/AI/设置 | WebRTC · 语音入框 · BFF · i18n/主题 |

**逐步口述：**

1. **滑块 + 短信登录** → 哈希入库 → 双 Token 写入 localStorage；  
2. **家长发起绑定** → 儿童同意 → `areUsersBound` 从此生效；  
3. **儿童进主页** → 高德/GPS 定位 → 转 GCJ-02 → 过滤 → POST 上报；  
4. **家长选儿童** → HTTP 拉最新点 → 高德地图 Marker + 导航；  
5. **WS 连接** → 聊天乐观更新 + 入库 + 推送 + 铃铛通知；  
6. **可选 WebRTC** → 信令走 WS，媒体 P2P；  
7. **可选语音输入** → 识别入框再发送；  
8. **家长打开 AI** → BFF 调 DeepSeek 或兜底；  
9. **齿轮** → 切中英文、亮暗色。

**流程图：全链路用户旅程**

```mermaid
flowchart TD
    START([打开 App]) --> L1[滑块 + 短信登录]
    L1 --> L2[双 Token 写入 localStorage]
    L2 --> P[家长端] & C[儿童端]
    P --> B1[发起绑定请求]
    B1 --> B2[儿童同意 ACCEPTED]
    B2 --> BIND[areUsersBound 全链路生效]
    C --> LOC[定位 GCJ-02 每30秒上报]
    BIND --> PMAP[家长选儿童看地图]
    LOC --> PMAP
    PMAP --> CHAT[WebSocket 聊天]
    CHAT --> OPT1{可选}
    OPT1 --> RTC[WebRTC 通话]
    OPT1 --> VOICE[语音转文字入框]
    OPT1 --> AI[AI 安全助手 BFF]
    OPT1 --> SET[i18n + 主题切换]
    RTC --> END([演示收尾])
    VOICE --> END
    AI --> END
    SET --> END
    CHAT --> END
```

### 【演示】完整路径

双端登录 → 绑定同意 → 儿童留主页 → 家长地图有点 → 互发聊天 → 可选通话/语音 → 问 AI → 切英文主题。

### 收尾（照着读）

**商业上**，解决家庭监护场景工具分散、授权不清、联系不便；**技术上**，十二项亮点从鉴权、地图、实时通信到 AI 和工程化打包，HTTP/WebSocket/WebRTC 各司其职，每项都能对应到具体文件。

若您关心某一项，我可以打开 `【答辩要点】` 注释对照讲源码。

谢谢。

---

## 附：面试追问 · 实现向备答

| 追问 | 照着答 |
|------|--------|
| 401 并发怎么处理的？ | `isRefreshing` + `pendingQueue`，只刷新一次，排队重发 |
| 怎么防家长伪造 childId？ | Token 里是家长 id，后端用 bind 表查 ACCEPTED，不信任前端传的任意 id |
| WS 怎么鉴权？ | upgrade 时 query.token 验 Access JWT，非法 401 断连 |
| 坐标为什么偏？ | WGS84 直接标高德会偏；我转 GCJ-02 并过滤 500m |
| AI Key 怎么保密？ | 只在后端 `.env`，前端只调 `/api/ai/chat` |
| 聊天和信令怎么不混？ | 同连接，按 `type` 分支：TEXT 入库，CALL_* 只转发 |

---

## 附：十二项亮点 · 代码速查表

| # | 亮点 | 核心文件 |
|---|------|----------|
| 1 | 验证码登录 | `LoginPage.tsx` `smsService.js` `auth.js` |
| 2 | 双 Token | `jwt.js` `request.ts` |
| 3 | 绑定授权 | `bindCheck.js` `bindable.js` |
| 4 | 地图定位 | `coord.ts` `MapComponent.tsx` `location.js` |
| 5 | WebSocket 聊天 | `chatService.ts` `websocket/chat.js` `ChatPanel.tsx` |
| 6 | WebRTC | `useWebRTC.ts` `VoiceVideoCallModal.tsx` |
| 7 | AI 助手 | `aiService.js` `AiChatPanel.tsx` |
| 8 | 语音转文字 | `useSpeechRecognition.ts` |
| 9 | i18n | `i18n/index.ts` `locales/*.json` |
| 10 | 主题 | `ThemeContext.tsx` `App.tsx` |
| 11 | 移动端 | `index.css` `apiConfig.ts` `MOBILE.md` |
| 12 | Vite 分包 | `vite.config.ts` |

---

*不限时长；每项先 3W1H 再展开实现。细节以源码及文件头 `【答辩要点】` 为准。流程图使用 [Mermaid](https://mermaid.js.org/) 语法，答辩时可投屏预览或导出 PNG。原理对比表见 [DEFENSE_SCRIPT.md](./DEFENSE_SCRIPT.md)。*
