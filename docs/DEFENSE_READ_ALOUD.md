# 儿童定位管控系统 — 讲解稿（超详细版）

> **推荐讲解主文档（新版六段结构）**：[`DEFENSE_PRESENTATION.md`](./DEFENSE_PRESENTATION.md)  
> **本文档**：保留作详细参考，结构与新版不同。

> **文档定位**：零基础也能顺着读懂「是什么 → 为什么 → 怎么一步步实现」。  
> **每个亮点统一结构**（**严格按此顺序**讲，其它内容一律放最后）：  
> 1. **一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题**（生活类比 + 技术栈/依赖 + 安装配置步骤 + 痛点逻辑）  
> 2. **二、难懂知识点详解**  
> 3. **三、实现逻辑**（越详细越好；遇难懂词当场解释，如 JWT 是什么、双 Token 是什么）  
> 4. **四、关键代码片段**（段前讲什么、段后总结、代码内 `// 注释`）  
> 5. **附：本亮点补充材料**（数据流、文件地图、常见疑惑、讲解稿、流程图）  
> **流程图 PNG**：`docs/diagrams/01-docker.png` … `10-websocket.png`  
> **演示地址**：http://39.96.41.232

---

# 第 0 章：读之前，先建立整体地图

## 0.1 这个系统到底是什么？

想象两个 App 角色：

| 角色 | 谁在用 | 能干什么 |
|------|--------|----------|
| **家长** | 爸爸妈妈 | 看孩子在哪、看轨迹、聊天、问 AI、导航过去 |
| **儿童** | 孩子 | 上报位置、跟家长聊天、语音转文字、问 AI |

技术上分三层：

```
┌─────────────────────────────────────────────────────────┐
│  前端（React）— 浏览器/App 里看到的界面                      │
│  LoginPage / DashboardPage / Map / Chat / AI 面板        │
└───────────────────────────┬─────────────────────────────┘
                            │ HTTP API（登录、查位置…）
                            │ WebSocket（实时聊天）
┌───────────────────────────▼─────────────────────────────┐
│  后端（Node.js + Express）— 业务逻辑、鉴权、调外部服务        │
│  auth / location / chat / ai / websocket                 │
└───────────────────────────┬─────────────────────────────┘
                            │ SQL
┌───────────────────────────▼─────────────────────────────┐
│  数据库（SQLite）— 用户、消息、位置、Refresh 会话             │
└─────────────────────────────────────────────────────────┘
```

## 0.2 必懂词汇（后面会反复出现）

| 词汇 | 用最白的话解释 | 在本项目中的例子 |
|------|----------------|------------------|
| **前端** | 用户看得见、点得着的界面 | 登录页、地图、聊天气泡 |
| **后端** | 在服务器里跑、用户看不见的逻辑 | 验证验证码对不对、存聊天记录 |
| **API / 接口** | 前端找后端「要服务」的固定地址 | `POST /api/auth/login` |
| **请求 Request** | 前端发给后端的一包数据 | `{ phone, code, role }` |
| **响应 Response** | 后端还给前端的一包数据 | `{ accessToken, user }` |
| **数据库** | 持久化存数据的地方 | `childtrack.db` |
| **Token / 令牌** | 登录后发的加密「通行证」 | 每次请求 Header 里带 `Bearer xxx` |
| **JWT** | 一种 Token 格式，里面用 JSON 存 userId、过期时间 | Access Token / Refresh Token |
| **Docker 容器** | 把程序+环境打包成标准箱子 | `childtrack-web`、`childtrack-backend` |
| **Nginx 反代** | 门口接待员：静态页自己给，API 转给 Node | `/api` → backend:8080 |
| **WebSocket** | 长期保持的电话线，双方随时说话 | 聊天实时推送 |
| **CORS 跨域** | 浏览器安全限制：A 网站不能随便调 B 网站 | 同源部署后不存在此问题 |

## 0.3 推荐的讲解顺序

```
Docker → CI/CD → 认证与授权（短信+双Token）→ i18n+主题
   ↓ 工程化与安全
AI → 语音 → 移动端 → 地图 → WebSocket
   ↓ 业务功能
```

每个亮点内部顺序：**一是什么/用什么实现/实现步骤 → 二难懂知识点 → 三实现逻辑 → 四代码 → 附补充材料**。

---

# 亮点 1：Docker 容器化部署

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

Docker 就像**标准化外卖套餐**：

- **镜像 Image** = 做好的「自热饭」：饭、菜、加热包配方固定，在哪加热都一样。  
- **容器 Container** = 你按下加热键、正在吃的那一盒。  
- **Volume 数据卷** = 外置硬盘：饭盒扔了，硬盘上的照片还在。  
- **docker-compose.yml** = 说明书：先热 backend，等 health 好了再热 web。

本项目的 Docker 方案 = **两个容器**：`web`（Nginx 托管网页 + 转发 API）+ `backend`（Node.js 业务 + SQLite）。

### 用什么实现

| 类别 | 技术/文件 | 作用 |
|------|-----------|------|
| 编排 | **Docker Compose** + `docker-compose.yml` | 定义 backend、web 两服务、Volume、healthcheck |
| 后端镜像 | `backend-node/Dockerfile` + `node:22-alpine` | 装依赖、`npm ci`、非 root 运行 |
| 前端镜像 | `frontend/Dockerfile` 多阶段 | builder 用 Node 打 `dist`，运行阶段 `nginx:alpine` |
| 反代 | `deploy/nginx-docker.conf` | `/` 静态、`/api` `/ws` 转发 |
| 启动脚本 | `backend-node/docker-entrypoint.sh` | Volume 权限 chown + `su-exec node` |
| 部署 | `deploy/docker-deploy.sh` | 一键 compose up + curl 健康检查 |
| 环境变量 | `.env.docker`（从 `.env.docker.example` 复制） | JWT、Spug、DeepSeek 等密钥 |

**环境要求**：本机或服务器安装 **Docker Engine** + **Docker Compose V2**（无需单独装 Node/Nginx/PM2）。

### 实现步骤（从零到跑起来）

1. **准备环境文件**：`cp .env.docker.example .env.docker`，填入 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`PHONE_SALT` 等（至少 32 位随机串）。  
2. **编写/确认编排**：`docker-compose.yml` 里 `backend` 挂 Volume `childtrack-data`，`web` `depends_on` backend `service_healthy`。  
3. **编写后端 Dockerfile**：`COPY backend-node/` → `npm ci --omit=dev` → `ENTRYPOINT` 指向 `docker-entrypoint.sh` → `CMD node src/app.js`。  
4. **编写前端 Dockerfile**：阶段 1 `npm run build`；阶段 2 拷贝 `dist/` 和 `nginx-docker.conf` 进 Nginx 镜像。  
5. **配置 Nginx 反代**：`location /api/`、`location /ws/` 加 `proxy_pass` 和 WebSocket `Upgrade` 头。  
6. **构建并启动**：`docker compose --env-file .env.docker up -d --build`。  
7. **验证**：`docker compose ps` 两容器 **healthy**；浏览器访问 `http://localhost`（或服务器 IP）。  
8. **更新版本**：改代码后重新 `compose up -d --build`；Volume 不删则 SQLite 数据保留。

### 解决什么问题（有逻辑的痛点链）

**痛点**：你在 Windows 开发机 `npm run dev` 一切正常；代码上传到 Ubuntu 服务器后，却可能出现：

1. 服务器 Node 是 18、本地是 22 → 构建失败  
2. 忘了 `npm ci` → 缺依赖  
3. Nginx 没配反代 → 页面能开、API 全 404  
4. SQLite 权限不对 → 后端启动就崩  

根因叫 **「环境不一致」**——运行的不只是你的代码，还有 Node 版本、系统库、启动方式、反代配置。

**解法逻辑**：把「程序 + 运行环境 + 启动命令」打进**镜像**，用 Compose 描述「起几个容器、谁先谁后、数据放哪」。换机器 = 同一条 `compose up`，不再手工装环境。

## 二、难懂知识点详解

### 概念 1：为什么要拆成 `web` 和 `backend` 两个容器？

| 容器 | 里面跑什么 | 对外端口 | 职责 |
|------|------------|----------|------|
| **web** | Nginx | 80（公网访问） | 返回 HTML/JS/CSS；把 `/api`、`/ws` 转发给 backend |
| **backend** | Node.js | 8080（仅 Docker 内网） | 业务 API、WebSocket、SQLite |

**好处**：

1. **安全**：8080 不暴露公网，外面只能打到 Nginx。  
2. **职责清晰**：静态资源和动态 API 分开，/nginx 擅长发文件，Node 擅长算逻辑。  
3. **同源**：用户浏览器只访问 `http://IP/`，API 是 `http://IP/api/...`，**同域名不同路径**，没有跨域。

### 概念 2：什么是「反向代理」？

用户访问 `http://39.96.41.232/api/health`：

```
浏览器以为在跟「39.96.41.232:80」说话
        ↓
    Nginx（web 容器）收到
        ↓ 发现路径以 /api/ 开头
    悄悄转给 backend:8080/api/health（Docker 内网 DNS 名 backend）
        ↓
    Node 返回 JSON
        ↓
    Nginx 原样还给浏览器
```

浏览器**不知道**后面还有 Node，它以为 API 和网页在同一个网站。

### 概念 3：Volume 为什么必须有？

SQLite 是一个文件 `backend-node/data/childtrack.db`。

- 若数据库写在容器**内部文件系统**：`docker compose down` 删容器 → **数据全丢**。  
- 写在 **Volume**：数据存在 Docker 管理的磁盘块，容器删了重建，**数据库还在**。

### 概念 4：healthcheck 和 depends_on 干什么？

`docker-compose.yml` 里 web 依赖 backend **healthy** 才启动：

- 避免用户打开网页时 backend 还没起来 → 全站 API 502。  
- healthcheck 每 15 秒 wget 一次 `/api/health`，返回 200 才算 healthy。

## 三、实现逻辑（从敲命令到容器 running，尽量跟着念）

### 阶段 A：构建镜像

1. 你执行 `docker compose --env-file .env.docker up -d --build`  
2. Docker 读 `docker-compose.yml`，发现要 build 两个服务  
3. **Backend 构建**（`backend-node/Dockerfile`）：  
   - 基础镜像 `node:22-alpine`  
   - `npm ci --omit=dev` 只装生产依赖  
   - `COPY backend-node/` 复制源码  
   - `chown node:node` + `chmod +x docker-entrypoint.sh`  
4. **Web 构建**（`frontend/Dockerfile`）：  
   - 阶段 1 builder：`npm ci` → `npm run build` → 产出 `dist/`  
   - 阶段 2：`nginx:alpine`，只拷贝 `dist/` 和 nginx 配置  
   - **最终镜像里没有 Node**，只有 Nginx + 静态文件，体积小  

### 阶段 B：启动容器

5. 创建 Volume `childtrack-data`（若不存在）  
6. 启动 `childtrack-backend` 容器：  
   - entrypoint 以 root 执行 `chown -R node:node /repo/backend-node/data`  
   - 然后 `su-exec node node src/app.js`  
   - Node 监听 `0.0.0.0:8080`，初始化 SQLite  
7. healthcheck 开始探测，约 15～30 秒内变 **healthy**  
8. 启动 `childtrack-web`，映射 `0.0.0.0:80->80`  
9. 用户可访问  

### 阶段 C：我们踩过的坑（可主动说）

| 坑 | 原因 | 解决 |
|----|------|------|
| backend 启动后 SQLite 只读 | 容器用 `USER node`，Volume 属主是 root | entrypoint 启动前 chown |
| 页面能开 API 全挂 | Nginx 没配 `/api` 反代 | `nginx-docker.conf` |
| WebSocket 连不上 | 没配 `Upgrade` 头 | `proxy_set_header Upgrade $http_upgrade` |

## 四、关键代码片段

### 代码段 1：Compose 编排 — 数据持久化 + 启动顺序

**讲什么**：向评委说明「数据库不丢、API 先就绪再开网页」两条工程保障。

```yaml
# docker-compose.yml（节选）
services:
  backend:
    build:
      context: .
      dockerfile: backend-node/Dockerfile
    volumes:
      - childtrack-data:/repo/backend-node/data
      # ↑ Volume：SQLite 写在宿主机管理的卷里，删容器不删数据
    expose:
      - '8080'
      # ↑ 只暴露给 Docker 内网，公网打不进来
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:8080/api/health']
      interval: 15s
      start_period: 25s
      # ↑ 启动后 25 秒内失败不算 unhealthy，给 Node 初始化 SQLite 留时间

  web:
    ports:
      - '${HTTP_PORT:-80}:80'   # ↑ 唯一对外的公网端口
    depends_on:
      backend:
        condition: service_healthy
        # ↑ web 必须等 backend 探活通过，避免用户看到「页面有、API 全挂」

volumes:
  childtrack-data:   # ↑ 具名卷，compose down 不加 -v 时数据保留
```

**段后总结**：双容器 + Volume + healthcheck 三件事一起，解决「环境一致、数据不丢、启动有序」。

---

### 代码段 2：Nginx 反代 — 同源 + SPA + WebSocket

**讲什么**：解释为什么用户只访问 `:80`，却能同时拿到静态页、REST API 和长连接。

```nginx
# deploy/nginx-docker.conf
server {
    listen 80;
    root /usr/share/nginx/html;

    location / {
        try_files $uri $uri/ /index.html;
        # ↑ SPA 路由：/dashboard 等路径不存在物理文件时，仍返回 index.html
    }

    location /api/ {
        proxy_pass http://backend:8080/api/;
        # ↑ backend 是 Compose 服务名，Docker 内置 DNS 解析到 backend 容器 IP
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        # ↑ 让 Node 知道真实域名和协议（日志、重定向用）
    }

    location /ws/ {
        proxy_pass http://backend:8080/ws/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        # ↑ WebSocket 握手必须 Upgrade；普通 HTTP/1.0 无法升级
        proxy_read_timeout 86400;
        # ↑ 聊天长连接 24h 不超时，否则 Nginx 会主动断开
    }
}
```

**段后总结**：浏览器眼里全是 `http://IP/...` 同源请求，没有跨域；`/ws` 和 `/api` 由 Nginx 分流到 Node。

---

### 代码段 3：前端多阶段构建 — 最终镜像不含 Node

**讲什么**：说明为什么生产 web 镜像体积小、只含静态文件。

```dockerfile
# frontend/Dockerfile（结构示意）
FROM node:22-alpine AS builder
WORKDIR /repo/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build          # ↑ 产出 dist/ 静态资源

FROM nginx:alpine          # ↑ 第二阶段：抛弃 builder，只保留 Nginx
COPY deploy/nginx-docker.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/frontend/dist /usr/share/nginx/html
# ↑ 最终镜像 ≈ Nginx + HTML/JS/CSS，没有 node_modules
```

**段后总结**：多阶段构建 = 用 Node 编译，用 Nginx 服务；生产环境不跑 `npm run dev`。

---

### 代码段 4：entrypoint 修正 Volume 权限

**讲什么**：可主动提的「踩坑修复」——SQLite 写失败。

```sh
# backend-node/docker-entrypoint.sh
#!/bin/sh
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p /repo/backend-node/data
  chown -R node:node /repo/backend-node/data
  # ↑ Volume 挂载后属主常为 root，而进程以 node 用户运行 → 必须 chown
  exec su-exec node "$@"   # ↑ 降权后再启动 node src/app.js
fi
exec "$@"
```

**段后总结**：安全（非 root 运行）与可写（Volume 属主正确）通过 entrypoint 在启动前一次性解决。

---

## 附：本亮点补充材料

### 完整数据流（用户打开首页）

以访问 `http://39.96.41.232/` 为例：

| 步骤 | 位置 | 发生什么 |
|------|------|----------|
| 1 | 用户浏览器 | `GET http://39.96.41.232/` |
| 2 | web 容器 Nginx | `location /` → `try_files` → 返回 `index.html` |
| 3 | 浏览器 | 请求 `assets/main-xxx.js` 等静态资源 |
| 4 | React 启动 | 检查 Token，显示登录页或主页 |
| 5 | 调 API | `http://39.96.41.232/api/...`（同源，不带 :8080） |
| 6 | Nginx | `proxy_pass` → `backend:8080` |
| 7 | Node | 查 SQLite，返回 JSON |

### 文件地图

| 文件 | 一句话职责 |
|------|------------|
| `docker-compose.yml` | 定义 backend + web、Volume、健康检查 |
| `backend-node/Dockerfile` | 后端镜像 |
| `backend-node/docker-entrypoint.sh` | 启动前 chown + 降权 |
| `frontend/Dockerfile` | 多阶段构建 + Nginx |
| `deploy/nginx-docker.conf` | 静态 + `/api` `/ws` 反代 |
| `deploy/docker-deploy.sh` | 服务器一键部署 |
| `.env.docker` | 密钥（不提交 Git） |

### 常见疑惑

**Q：为什么不把前后端塞一个容器？**  
A：可以，但 Nginx+Node 同容器要 supervisord 管两个进程，故障排查难；拆两个是常见最佳实践。

**Q：Docker 和 PM2 部署冲突吗？**  
A：不冲突。项目保留 PM2 方式，汇报时强调「两种都支持，生产用 Docker」。

### 完整讲解稿（约 2～3 分钟）

> 第一个亮点是 Docker 容器化部署。毕设常见问题是本地能跑、服务器不能跑，根因是环境不一致。Docker 把运行环境固化成镜像，实现一次构建、到处运行。我采用双容器：web 跑 Nginx 对外 80，反代 `/api` 和 `/ws`；backend 跑 Node 监听 8080 仅内网。SQLite 用 Volume 持久化。entrypoint 修正权限，healthcheck 保证 API 就绪后再开网页。已部署在 39.96.41.232，两容器 healthy。

📊 流程图：`docs/diagrams/01-docker.png`

---

# 亮点 2：CI/CD

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

- **CI（持续集成）** = 工厂流水线质检：每个零件下流水线前先量尺寸。  
- **CD（持续部署）** = 质检合格后自动装车发货。  
- **冒烟测试** = 点一根烟看有没有着火——不测每个螺丝，只测**核心功能通不通**。

技术实现：在 GitHub 仓库放 `.github/workflows/ci.yml`，每次 `git push`，GitHub 云端开虚拟机帮你 **build Docker → 探活 → 跑 19 项脚本**。

### 用什么实现

| 类别 | 技术/文件 | 作用 |
|------|-----------|------|
| CI 平台 | **GitHub Actions** | 云端 `ubuntu-latest` runner 执行流水线 |
| CI 配置 | `.github/workflows/ci.yml` | push/PR 触发 build + health + smoke |
| CD 配置 | `.github/workflows/cd.yml` | CI 成功后 SSH 部署（可选） |
| 冒烟脚本 | `scripts/smoke-test.mjs`、`scripts/docker-smoke.mjs` | 19 项 HTTP/WebSocket 自动化测试 |
| 构建环境 | 与生产相同的 **Docker Compose** + `.env.docker` | 保证 CI 与线上一致 |
| CD 密钥 | GitHub Secrets：`DEPLOY_HOST`、`DEPLOY_USER`、`DEPLOY_SSH_KEY` | SSH 连服务器（未配则 CD 跳过） |

### 实现步骤（从零到绿勾）

1. **创建 workflow 文件**：在仓库 `.github/workflows/ci.yml` 写 `on: push: branches: [main]`。  
2. **准备 CI 环境**：步骤里 `cp .env.docker.example .env.docker`，追加测试用 JWT、`ALLOW_DEV_LOGIN=true`、`HTTP_PORT=8088`。  
3. **构建容器**：`docker compose --env-file .env.docker up -d --build`（runner 需预装 Docker）。  
4. **等待健康**：循环 `curl localhost:8088/api/health` 直到 `code:200`。  
5. **跑冒烟**：`node scripts/docker-smoke.mjs`；失败 `exit 1` 让 Actions 标红。  
6. **清理资源**：`compose down -v`（`if: always()` 保证释放）。  
7. **（可选）配置 CD**：仓库 Settings → Secrets 填部署密钥；`cd.yml` 用 `workflow_run` 在 CI 成功后 SSH 执行 `git reset` + `compose up --build`。  
8. **日常使用**：开发者 `git push` 即可，无需本地跑全套 Docker 测试。

### 解决什么问题（逻辑链）

**痛点**：改一行代码以为没问题，push 后服务器才崩——缺少**自动化验证**，只能靠人肉点页面。

**解法逻辑**：

1. 每次提交用**与生产相同的 Docker Compose** 构建，避免「CI 过、生产挂」  
2. 构建后必须 **health 200** 才开始测业务  
3. **19 项冒烟**真实调 HTTP/WebSocket，失败 `exit 1` → GitHub 红叉，不能假绿  
4. （可选）CI 通过后 CD 自动部署，减少手工 scp 失误  

## 二、难懂知识点详解

### 概念 1：GitHub Actions 是什么？

GitHub 提供的**云端虚拟机**。你在仓库里放 YAML 文件描述步骤，每次 `git push`，GitHub 开一台 Ubuntu 虚拟机帮你执行：

```
checkout 代码 → 装 Docker → compose build → 启动 → 跑测试脚本
```

你本地不用开着电脑，push 就行。

### 概念 2：CI 和 CD 的触发关系

```
push 到 main
    → 触发 CI（workflow: ci.yml）
    → CI 成功
        → 触发 CD（workflow: cd.yml，workflow_run 触发）
        → SSH 到服务器 docker compose up
```

若没配 `DEPLOY_HOST` 等 Secret，CD **跳过**，不影响 CI 绿勾。

### 概念 3：19 项冒烟测试测什么？

脚本：`scripts/smoke-test.mjs`（Docker 里用 `scripts/docker-smoke.mjs`，端口改为 8088）。

| 类别 | 测什么 |
|------|--------|
| 基础 | `/api/health` |
| 登录 | 虚拟登录家长/儿童、Token 刷新、/auth/me |
| 绑定 | 自动发绑定申请、儿童同意 |
| 位置 | 儿童上报、家长查询、轨迹 |
| 聊天 | WebSocket 发消息、历史记录 |
| AI | DeepSeek 对话（有 Key 时真连网） |
| 其他 | 错误监控、更新资料 |

**意义**：演示时 GitHub Actions 绿勾 = 「云端有人帮我把全流程测过一遍」。

## 三、实现逻辑（一次 push 的 5 步，尽量跟着念）

1. **触发**：push 到 `main` → GitHub 分配 `ubuntu-latest` runner  
2. **准备环境**：从 `.env.docker.example` 复制，注入 CI 专用 JWT、开 `ALLOW_DEV_LOGIN`、改端口 `8088`  
3. **构建启动**：`docker compose up -d --build`，与生产同一套 Compose  
4. **等待健康**：循环 curl `/api/health` 直到 `code:200`  
5. **冒烟 + 清理**：`docker-smoke.mjs` 跑 19 项 → 无论成败 `compose down -v` 释放资源  

**为什么 CI 要开 `ALLOW_DEV_LOGIN`？**  
CI 环境没有真实 Spug 短信，冒烟脚本需要用 `/dev-login` 虚拟登录家长/儿童，否则登录相关用例全挂。生产环境该开关为 `false`，`/dev-login` 返回 404。

## 四、关键代码片段

### 代码段 1：CI 触发与并发控制

**讲什么**：说明「什么时候跑、如何避免同一分支重复跑浪费资源」。

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main, master]
  pull_request:
    branches: [main, master]
    # ↑ PR 也会跑 CI，合并前就能发现问题

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
  # ↑ 同一分支新 push 会取消旧任务，只保留最新一次
```

**段后总结**：CI 与仓库绑定，push 即验；并发组避免排队堆积。

---

### 代码段 2：注入测试环境变量

**讲什么**：CI 里没有真实 Spug 短信，要靠 `ALLOW_DEV_LOGIN` 让冒烟脚本虚拟登录。

```yaml
- name: Prepare env for CI
  run: |
    cp .env.docker.example .env.docker
    cat >> .env.docker << EOF
    JWT_ACCESS_SECRET=ci-test-access-secret-32chars-min
    JWT_REFRESH_SECRET=ci-test-refresh-secret-32chars-min
    PHONE_SALT=ci-test-phone-salt
    ALLOW_DEV_LOGIN=true
    HTTP_PORT=8088
    PUBLIC_URL=http://localhost:8088
    EOF
    # ↑ 端口 8088 避免与 runner 上其它服务冲突
```

**段后总结**：CI 环境与生产结构相同，只是密钥和端口是测试值。

---

### 代码段 3：健康等待 + 冒烟

**讲什么**：构建成功 ≠ 服务可用，必须探活后再测业务。

```yaml
- name: Wait for backend health
  run: |
    for i in $(seq 1 40); do
      if curl -sf http://localhost:8088/api/health | grep -q '"code":200'; then
        exit 0
      fi
      sleep 3
    done
    docker compose --env-file .env.docker logs
    exit 1

- name: Smoke test
  run: node scripts/docker-smoke.mjs
  # ↑ 19 项：登录、绑定、位置、WS 聊天、AI 等
```

**段后总结**：health 保证容器起来；smoke 保证业务链路通。失败时自动打日志方便排错。

---

### 代码段 4：冒烟脚本在测什么（节选）

**讲什么**：向评委证明「绿勾不是假的」，脚本真的在调 HTTP/WebSocket。

```javascript
// scripts/smoke-test.mjs（结构示意）
async function main() {
  await test('health', () => get('/api/health'));
  const parentToken = await devLogin('PARENT');
  const childToken = await devLogin('CHILD');
  await test('token refresh', () => refreshTokens(parentToken));
  await test('location report', () => reportLocation(childToken));
  await test('websocket chat', () => wsSendAndReceive(parentToken, childToken));
  // ... 共 19 项，任一 throw → process.exit(1)
}
```

**段后总结**：每项是真实请求；`exit 1` 让 GitHub 标红，不能「假装通过」。

---

## 附：本亮点补充材料

### 完整数据流（一次 push 之后）

| 时间 | 发生的事 |
|------|----------|
| T+0s | `git push origin main` |
| T+10s | GitHub 启动 runner |
| T+2min | `docker compose up -d --build` |
| T+4min | `docker-smoke.mjs` 19 项 |
| T+5min | 绿勾或红叉 |
| T+6min | （可选）CD SSH 部署 |

### 文件地图

| 文件 | 职责 |
|------|------|
| `.github/workflows/ci.yml` | CI |
| `.github/workflows/cd.yml` | CD |
| `scripts/smoke-test.mjs` | 本地冒烟 |
| `scripts/docker-smoke.mjs` | CI 冒烟（8088） |

### 常见疑惑

**Q：CI 失败了怎么查？** → Actions → 展开 `Smoke test` 看 ✗  
**Q：CD 和 scp 上传冲突吗？** → 不冲突，可并存  

### 完整讲解稿（约 2 分钟）

> 第二个亮点是 CI/CD。push 到 main 后云端自动 compose build、等 health、跑 19 项冒烟。绿勾表示全流程测过。CD 可选 SSH 自动部署。

📊 流程图：`docs/diagrams/02-cicd.png`

---

# 亮点 3：认证与授权体系（短信验证码登录 + 双 Token）

> **与 PPT 第 3 页对应**：短信 + 双 Token **一条链路**讲，不要拆成两个无关功能。

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比 — 进小区）

把整套认证想成**进小区**：

1. **短信验证码** = 门卫给你手机发一次性密码，证明你是业主  
2. **登录成功** = 门卫发两张卡：  
   - **Access Token** = 当日门禁手环（约 2 小时过期，每次进楼刷卡）  
   - **Refresh Token** = 兑换券（约 7 天有效，**只用来换新手环**，不直接进门）  
3. **平时用 App** = 只刷手环（Access），不用每天收短信  
4. **手环过期** = 前端自动拿兑换券换新手环（`/auth/refresh`），用户无感  
5. **登出** = 前台挂失兑换券，偷了也作废  

### 用什么实现

| 层级 | 技术/依赖 | 作用 |
|------|-----------|------|
| 短信 | **Spug 推送助手**（HTTPS GET 发模板短信） | 生产真发验证码；`SPUG_TEMPLATE_ID` 配在 `.env.docker` |
| 发码/验码 | `smsService.js` + Node 内置 `crypto.randomInt` | 内存 Map 存码、60s 冷却、5 次锁定 |
| 手机号隐私 | `phoneEncrypt.js`（`PHONE_SALT` 哈希） | 库中只存 `phone_hash` |
| 双 Token | npm 包 **`jsonwebtoken`** + `jwt.js` | 生成/验证 Access、Refresh；双密钥 |
| 会话吊销 | `tokenService.js` + SQLite 表 `refresh_sessions` | Refresh 哈希入库、轮转、revoke |
| 路由 | `routes/auth.js` + `express-validator` | `/sms/send`、`/login`、`/refresh`、`/logout` |
| API 鉴权 | `middleware/auth.js` | 业务接口 `authenticate` 验 Access |
| 前端续期 | `axios` + `utils/request.ts` 响应拦截器 | 401 自动 refresh + 请求队列 |
| 前端存储 | `localStorage`（按角色分 key） | `parent_accessToken`、`child_refreshToken` 等 |

### 实现步骤（从零到登录可用）

1. **安装后端依赖**：`backend-node` 下已有 `jsonwebtoken`、`express-validator`（`npm install` 时自动装）。  
2. **配置环境变量**：`.env` / `.env.docker` 设置 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`PHONE_SALT`、`SPUG_TEMPLATE_ID`；生产 `ALLOW_DEV_LOGIN=false`。  
3. **实现发码**：`smsService.js` 写 `generateCode`、`sendVerificationCode`、对接 Spug URL。  
4. **实现登录路由**：`auth.js` 挂 `POST /login` → `verifyCode` → `loginOrRegisterByPhone` → `issueTokensForUser`。  
5. **实现 JWT 工具**：`jwt.js` 写 `generateTokenPair`、`verifyAccessToken`、`verifyRefreshToken`，payload 带 `type` 字段。  
6. **建会话表**：数据库迁移含 `refresh_sessions`；`tokenService` 实现 `register` / `revoke` / `rotate`。  
7. **挂鉴权中间件**：各业务路由 `router.post(..., authenticate, ...)`；`app.js` 里 `app.use('/api/auth', authRouter)`。  
8. **前端封装请求**：`request.ts` 请求拦截器附加 `Authorization`；响应拦截器处理 401 调 `/auth/refresh`。  
9. **登录页对接**：`LoginPage.tsx` 调 `sendSms`、`login`，把返回的双 Token 写入 `AuthContext` / localStorage。

### 解决什么问题（两阶段逻辑）

| 阶段 | 痛点 | 解法 |
|------|------|------|
| **第一次进门** | 儿童记不住密码；要证明「手机号主人」 | 短信验证码（Spug 真短信 + 限频锁定） |
| **进门之后** | 不能每次操作都发短信；也不能一张证用 7 天（泄露风险大） | 双 Token：Access 短期访问 + Refresh 长期无感续期 + 可吊销 |

**一条链**：短信证明身份 → 登录发 Token → 日常带 Access → 过期自动 refresh → 登出 revoke。

## 二、难懂知识点详解

### A. 短信登录

| 概念 | 说明 |
|------|------|
| 验证码存哪 | 后端内存 `Map`：`phone → { code, expireAt, attempts }`（毕设够用；生产可换 Redis） |
| 为何 `crypto.randomInt` | 比 `Math.random` 安全，6 位码不可预测 |
| 手机号存库 | 不明文：`phone_hash = hash(PHONE_SALT + 手机号)`，界面只显示 `***后四位` |
| 5 次错误锁定 | 防暴力猜码，须重新获取验证码 |
| 60 秒冷却 | 防短信轰炸 |
| `ALLOW_DEV_LOGIN` | 本地开发一键登录；**生产 false** → `/dev-login` 返回 404 |

### B. 双 Token 相关

| 概念 | 说明 |
|------|------|
| Access Token | 短期「门禁手环」，带 userId/role，调 API/WS 都用它 |
| Refresh Token | 长期「兑换券」，**只能**调 `/auth/refresh` 换新手环 |
| `refresh_sessions` 表 | 存 Refresh 的哈希，支持登出吊销、刷新轮转 |
| 401 拦截器 | Access 过期时前端自动 refresh，用户无感 |
| `chatWs.ensureConnected` | 换 Access 后 WebSocket 必须用新 Token 重连 |

## 三、实现逻辑（超详细，含 JWT / 双 Token 当场解释）

### 先搞懂：JWT 是什么？

**JWT（JSON Web Token）** 是一种「通行证」的**数据格式**，长这样：

```
eyJhbGciOiJIUzI1NiIs...   ← 一长串，分三段用点号连接
```

拆开其实是三块（用 Base64 编码，**不是加密**）：

| 段 | 叫什么 | 装什么 |
|----|--------|--------|
| 第 1 段 | header | 算法说明，如 HS256 |
| 第 2 段 | payload | **JSON 业务数据**：`userId`、`role`、`type`、`exp` 过期时间等 |
| 第 3 段 | signature | 用**服务器密钥**对前两段签名 |

**关键**：任何人都能 Base64 解码看 payload，但**改一个字节签名就对不上**，服务器 `jwt.verify` 会拒绝。所以 JWT 防篡改，不防「被偷看」——因此 Access 要短期，Refresh 要单独保管。

### 再搞懂：双 Token 是什么？为什么要两个？

如果只有一张「7 天有效」的证：

- 被偷一次，攻击者 7 天内都能冒充你  
- 想提前作废，服务器无状态 JWT 很难办（除非维护黑名单）

**双 Token 策略**：

| | Access Token | Refresh Token |
|--|--------------|---------------|
| 有效期 | 短（约 2 小时） | 长（约 7 天） |
| 用途 | 每次调 API、连 WebSocket | **仅**调 `/auth/refresh` |
| 携带信息 | userId + role + nickname | 只有 userId + type |
| 密钥 | `JWT_ACCESS_SECRET` | `JWT_REFRESH_SECRET`（另一个密钥） |
| 泄露后果 | 窗口小，很快过期 | 可登出吊销 + 每次 refresh 轮转作废旧的 |

**用户感受**：平时只「刷手环」（Access）；手环过期了，App 悄悄拿「兑换券」（Refresh）去换新的，用户不用重新收短信。

### 阶段 1：发验证码（`/auth/sms/send`）

1. 用户输入手机号 → 前端 `POST /api/auth/sms/send`  
2. 后端校验格式（11 位、1 开头）  
3. 查 `codeStore`：若 60 秒内发过 → 拒绝（防轰炸）  
4. `crypto.randomInt(100000, 1000000)` 生成 6 位码（比 `Math.random` 安全）  
5. 调 Spug 发到手机；开发环境无 Spug 则打日志  
6. 码写入内存 `Map`：`phone → { code, expireAt: 5分钟, failCount: 0 }`  

### 阶段 2：验证码登录（`/auth/login`）

1. 用户提交 `{ phone, code, role }`，role 为 `PARENT` 或 `CHILD`  
2. `verifyCode`：过期 → `expired`；错 5 次 → `locked`；对 → `ok` 并删码  
3. `encryptPhone(phone)` 得哈希，**数据库不存明文手机号**  
4. 查 `users` 表：`WHERE phone_hash=? AND role=?`，没有则自动注册  
5. 调用 `issueTokensForUser` → 进入双 Token（阶段 3）  
6. 返回 `{ accessToken, refreshToken, user }`，前端写入 `localStorage`（家长/儿童分 key）  

### 阶段 3：签发双 Token（登录成功瞬间）

1. `generateTokenPair(user)` 同时生成 Access 和 Refresh  
2. Access payload：`{ userId, role, nickname, type:'access' }`，用 accessSecret 签名  
3. Refresh payload：`{ userId, type:'refresh', jti:随机UUID }`，用 refreshSecret 签名  
4. `registerRefreshSession`：把 Refresh 的 **SHA256 哈希**写入 `refresh_sessions` 表（库泄露也拿不到明文 Refresh）  
5. 前端保存双 Token，之后登录页不再出现直到登出  

### 阶段 4：日常请求（带 Access）

1. 前端 `request.ts` 请求拦截器：从 localStorage 取 Access，加头 `Authorization: Bearer xxx`  
2. 后端 `authenticate` 中间件：`verifyAccessToken` 验签 + 检查 `type==='access'`  
3. 再查数据库确认用户仍存在 → `req.user = user` → 进入业务路由  
4. WebSocket 握手同样在 URL 里带 Access Token 验签  

### 阶段 5：Access 过期 → 无感刷新

1. 某 API 返回 **401**（Access 过期或无效）  
2. `request.ts` 响应拦截器捕获，且不是 `/login`、`/refresh` 本身  
3. 若已有别的请求在刷新 → 当前请求**进队列** `pendingQueue`，等新 Token 后重发（防 10 个接口同时刷 10 次）  
4. 否则 `POST /auth/refresh` 带上 Refresh Token  
5. 后端：`verifyRefreshToken` + 查 `refresh_sessions` 是否 `revoked=0` 且未过期  
6. `generateTokenPair` 发新的双 Token，`rotateRefreshSession`：**旧 Refresh 立刻作废**，登记新的  
7. 前端更新 localStorage，`chatWs.ensureConnected(新Access)`，重发失败请求  
8. 用户通常感觉不到——页面不会跳登录  

### 阶段 6：登出

1. 用户点退出 → 前端把 `refreshToken` 传给 `POST /auth/logout`  
2. 后端 `revokeRefreshSession`：`refresh_sessions` 里该哈希标 `revoked=1`  
3. 前端清除 localStorage 中该角色 Token  
4. 即使有人偷了 Refresh，也无法再换 Access  

### 6 步总览（背这个就行）

发码 → 验码登录 → 签发双 Token → 日常带 Access → 401 无感 refresh → 登出 revoke

---

## 四、关键代码片段

### 代码段 1：发码 + 限频（`smsService.js`）

**讲什么**：验证码如何生成、如何防轰炸、生产如何对接 Spug。

```javascript
const codeStore = new Map();           // 内存存码：phone → { code, expireAt, failCount, sentAt }
const MAX_VERIFY_ATTEMPTS = 5;

function generateCode() {
  return String(crypto.randomInt(100000, 1000000));
  // ↑ 密码学安全随机，比 Math.random 难被猜到
}

async function sendVerificationCode(phone) {
  const existing = codeStore.get(phone);
  if (existing) {
    const elapsed = Date.now() - existing.sentAt;
    if (elapsed < config.sms.cooldownSeconds * 1000) {
      return { success: false, message: `请${wait}秒后再试` };  // 60 秒冷却
    }
  }
  const code = generateCode();
  if (config.spug.templateId) {
    await sendSmsViaSpug(phone, code);   // 生产：真短信
  } else if (process.env.NODE_ENV === 'production') {
    return { success: false, message: '短信服务未配置' };
  } else {
    console.warn('[DEV] SMS code:', code); // 开发：控制台看码
  }
  codeStore.set(phone, { code, expireAt: Date.now() + 5*60*1000, sentAt: Date.now(), failCount: 0 });
}
```

**段后总结**：发码侧三道闸——冷却、真短信/开发码、5 分钟过期。

---

### 代码段 2：验码 + 暴力破解防护（`smsService.js`）

**讲什么**：5 次错误锁定的具体实现。

```javascript
async function verifyCode(phone, inputCode) {
  const entry = codeStore.get(phone);
  if (!entry) return 'invalid';
  if (Date.now() > entry.expireAt) { codeStore.delete(phone); return 'expired'; }
  if ((entry.failCount || 0) >= MAX_VERIFY_ATTEMPTS) { codeStore.delete(phone); return 'locked'; }

  if (entry.code === inputCode) {
    codeStore.delete(phone);   // 验对立即删码，防重复使用
    return 'ok';
  }
  entry.failCount = (entry.failCount || 0) + 1;
  if (entry.failCount >= MAX_VERIFY_ATTEMPTS) { codeStore.delete(phone); return 'locked'; }
  return 'invalid';
}
```

**段后总结**：返回 `'ok'|'invalid'|'expired'|'locked'` 四种状态，路由层映射成用户可读中文。

---

### 代码段 3：登录 + 自动注册 + 签发双 Token（`auth.js`）

**讲什么**：短信验通过后，如何进入 Token 体系。

```javascript
function issueTokensForUser(user) {
  const tokens = generateTokenPair(user);
  tokenService.registerRefreshSession(
    user.id,
    tokens.refreshToken,
    getRefreshExpiresAt(tokens.refreshToken)
  );
  return tokens;   // { accessToken, refreshToken }
}

function loginOrRegisterByPhone(phone, role) {
  const phoneHash = encryptPhone(phone);  // 不明文存库
  let user = db.prepare('SELECT * FROM users WHERE phone_hash = ? AND role = ?').get(phoneHash, role);
  if (!user) {
    // 同一手机号 + 不同 role → 两条用户（家长/儿童各一条）
    db.prepare('INSERT INTO users (phone_hash, phone_tail, nickname, role) VALUES (?, ?, ?, ?)')
      .run(phoneHash, getPhoneTail(phone), nickname, role);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  const tokens = issueTokensForUser(user);
  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: { ... } };
}

router.post('/login', [...], async (req, res) => {
  const verifyResult = await smsService.verifyCode(phone, code);
  if (verifyResult !== 'ok') return res.status(400).json({ message: VERIFY_MESSAGES[verifyResult] });
  const data = loginOrRegisterByPhone(phone, role);
  return res.json({ code: 200, data });
});
```

**段后总结**：登录接口只做「验短信 + 发 Token」；手机号哈希、角色分表都在 `loginOrRegisterByPhone` 内完成。

---

### 代码段 4：双 Token 生成与类型隔离（`jwt.js`）

**讲什么**：为什么 Access 和 Refresh 要不同密钥、不同 `type` 字段。

```javascript
function generateAccessToken(user) {
  return jwt.sign(
    { userId: user.id, role: user.role, nickname: user.nickname, type: 'access' },
    config.jwt.accessSecret,                    // 密钥 A
    { expiresIn: config.jwt.accessExpiresIn }   // 约 2 小时
  );
}

function generateRefreshToken(user) {
  return jwt.sign(
    { userId: user.id, type: 'refresh', jti: crypto.randomUUID() },
    config.jwt.refreshSecret,                   // 密钥 B（与 Access 分离）
    { expiresIn: config.jwt.refreshExpiresIn }  // 约 7 天
  );
}

function verifyAccessToken(token) {
  const payload = jwt.verify(token, config.jwt.accessSecret);
  if (payload.type !== 'access') return null;   // 禁止用 Refresh 调业务 API
  return payload;
}
```

**段后总结**：`type` + 双密钥 = 即使一种 Token 泄露，另一种仍安全；Refresh 载荷最小化。

---

### 代码段 5：业务 API 如何验 Access（`middleware/auth.js`）

**讲什么**：除登录外的接口怎么知道「你是谁」。

```javascript
function authenticate(req, res, next) {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : req.query.token;

  if (!token) return res.status(401).json({ message: '未提供认证 token' });

  const payload = verifyAccessToken(token);
  if (!payload) return res.status(401).json({ message: 'Access Token 无效或已过期，请刷新' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  if (!user) return res.status(401).json({ message: '用户不存在' });

  req.user = user;   // 后续路由可直接用 req.user.role
  next();
}
```

**段后总结**：JWT 无状态，但每次仍查库确认用户存在；401 触发前端 refresh 流程。

---

### 代码段 6：Refresh 轮转 + 登出吊销（`tokenService.js` + `auth.js`）

**讲什么**：Refresh 为何能吊销、刷新时旧 Token 为何立即作废。

```javascript
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
  // ↑ 库里只存哈希，泄露数据库也拿不到明文 Refresh
}

function rotateRefreshSession(userId, oldRefresh, newRefresh, expiresAt) {
  revokeRefreshSession(oldRefresh);              // 旧 Refresh 标记 revoked=1
  registerRefreshSession(userId, newRefresh, expiresAt);
}

router.post('/refresh', [...], (req, res) => {
  const payload = verifyRefreshToken(refreshToken);
  if (!payload || !tokenService.isRefreshSessionActive(refreshToken)) {
    return res.status(401).json({ message: '请重新登录' });
  }
  const tokens = generateTokenPair(user);
  tokenService.rotateRefreshSession(user.id, refreshToken, tokens.refreshToken, ...);
  return res.json({ data: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken } });
});
```

**段后总结**：Refresh 既要 JWT 验签通过，又要在 `refresh_sessions` 里 `revoked=0`；轮转让盗用的旧 Refresh 一次性失效。

---

### 代码段 7：前端 401 无感刷新 + 并发排队（`request.ts`）

**讲什么**：用户无感知续期；多个接口同时 401 只刷新一次。

```typescript
// 响应拦截器核心逻辑（简化）
if (error.response?.status === 401 && !originalRequest._retried) {
  originalRequest._retried = true;

  if (isRefreshing) {
    // 已有请求在刷新 → 当前请求进队列，等新 Token 后统一重发
    return new Promise((resolve, reject) => {
      pendingQueue.push({
        resolve: (newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          resolve(request(originalRequest));
        },
        reject,
      });
    });
  }

  isRefreshing = true;
  const res = await axios.post('/auth/refresh', { refreshToken });
  const newAccess = res.data.data.accessToken;
  localStorage.setItem(getAuthStorageKey(role, 'accessToken'), newAccess);
  localStorage.setItem(getAuthStorageKey(role, 'refreshToken'), res.data.data.refreshToken);
  chatWs.ensureConnected(newAccess);   // WS 也要换 Token 重连
  flushPendingQueue(newAccess);
  isRefreshing = false;
  return request(originalRequest);       // 重发最初失败的那个请求
}
```

**段后总结**：业务组件只调 `request.get/post`，不用自己写 refresh；`isRefreshing + pendingQueue` 防并发风暴。

---

## 附：本亮点补充材料

### 完整认证链路图

```
发码 → 登录验码 → 签发双Token → 日常带Access → 401刷新 → 登出吊销
```

### 登录成功响应示例

```json
{
  "code": 200,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
    "user": { "id": 1, "role": "PARENT", "phone": "***5678" }
  }
}
```

### 文件地图

| 文件 | 职责 |
|------|------|
| `LoginPage.tsx` | 登录 UI |
| `smsService.js` | 发码、校验 |
| `auth.js` | 登录/刷新/登出路由 |
| `jwt.js` | 双 Token 生成与验证 |
| `tokenService.js` | 会话吊销、轮转 |
| `middleware/auth.js` | API 鉴权 |
| `request.ts` | 401 无感刷新 |

### 常见疑惑

**Q：为什么短信和双 Token 一起讲？** → 一条链：验身份 + 持续访问  
**Q：同号能当家长又当儿童吗？** → 可以，`(phone_hash, role)` 两条用户  
**Q：Refresh 被盗？** → 登出吊销 + refresh 轮转 + Access 短期  

### 完整讲解稿（约 4 分钟）

> 第三个亮点是认证与授权。短信证明手机号主人；登录后发 Access 和 Refresh 双 Token。JWT 是带签名的通行证格式；双 Token 让 Access 短期降风险、Refresh 长期无感续期且可吊销。日常带 Access，401 自动 refresh，登出 revoke。

📊 流程图：`docs/diagrams/03-sms-login.png` + `docs/diagrams/05-dual-token.png`

---

# 亮点 4：国际化 + 主题切换

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

- **国际化 i18n** = 餐厅双语菜单：同一道菜，中文「宫保鸡丁」、英文「Kung Pao Chicken」，厨房（业务逻辑）不变。  
- **主题切换** = 换装修风格：家具（组件）还是那些，墙纸颜色（CSS token）变了。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| 国际化 | npm **`i18next`** + **`react-i18next`** | 文案键值查表、`useTranslation()` |
| 文案文件 | `src/i18n/locales/zh-CN.json`、`en-US.json` | 中英文分离，改 JSON 不改逻辑 |
| 初始化 | `src/i18n/index.ts` | `initReactI18next`、读 localStorage 初始语言 |
| Ant 语言包 | `antd/locale/zh_CN`、`en_US` + `useAntdLocale.ts` | 分页、日期组件与 i18n 同步 |
| API 错误翻译 | `src/i18n/translateApi.ts` | 后端中文 message → i18n key |
| 主题状态 | `src/store/ThemeContext.tsx` | `isDark`、`primaryColor`、写 localStorage |
| Ant 主题 | `antd` 的 **`ConfigProvider`** + `theme.darkAlgorithm` | 组件库明暗与主色 |
| 自定义样式 | `index.css` 的 `[data-theme=dark]` + CSS 变量 `--color-primary` | 地图、聊天等非 Ant 区域 |
| UI 入口 | `src/components/ThemeSettings.tsx` | 齿轮 Popover：语言 / 明暗 / 色板 |

### 实现步骤（从零到可切换）

1. **安装依赖**：`cd frontend && npm install i18next react-i18next`（已在 `package.json`）。  
2. **建文案 JSON**：在 `src/i18n/locales/` 新建 `zh-CN.json`、`en-US.json`，按模块组织 key。  
3. **初始化 i18n**：`i18n/index.ts` 里 `import` 两个 JSON，`i18n.use(initReactI18next).init({ resources, lng })`。  
4. **入口引入**：`main.tsx` 顶部 `import './i18n'`，保证应用启动前完成初始化。  
5. **组件使用**：页面里 `const { t } = useTranslation()`，把硬编码中文改成 `t('login.submit')`。  
6. **Ant locale**：`useAntdLocale` 根据 `i18n.language` 返回 `zhCN`/`enUS`；`App.tsx` 包一层 `<ConfigProvider locale={antdLocale}>`。  
7. **主题 Context**：`ThemeProvider` 包在 `App` 外层；`setIsDark` 时写 `data-theme` + localStorage。  
8. **ConfigProvider theme**：`token.colorPrimary`、`algorithm` 绑定 `useTheme()` 的 state。  
9. **设置面板**：`ThemeSettings` 调 `setAppLanguage`、`setIsDark`、`setPrimaryColor`。  
10. **API 错误**：在 axios 错误处理或 `translateApiMessage` 里映射后端中文提示。

### 解决什么问题

| 痛点 | 解法 |
|------|------|
| 界面写死中文，无法演示展示国际化 | i18next + 中英文 JSON，组件用 `t('login.submit')` |
| Ant 组件语言与自定义文案不一致 | `ConfigProvider locale` 与 i18n 同步切换 |
| API 错误 message 是中文，英文界面突兀 | `translateApi` 映射到 i18n key |
| 暗色/主题色刷新丢失 | ThemeContext + localStorage + `data-theme` |

## 二、难懂知识点详解

### 概念 1：i18next 的「键值查表」

组件里不写死 `"登录"`，写 `t('login.submit')`：

```json
// zh-CN.json
{ "login": { "submit": "登录" } }

// en-US.json
{ "login": { "submit": "Sign in" } }
```

切换语言 = 换一张表，React 重新 render。

### 概念 2：Ant Design locale 为什么要同步？

Ant Design 内置组件（日期选择器、分页「条/页」）有自己的文案。只改 i18next 不够，还要：

```tsx
<ConfigProvider locale={zhCN}>  // 或 enUS
```

### 概念 3：ThemeContext 和 ConfigProvider 分工

| 层 | 管什么 |
|----|--------|
| `ThemeContext` | 存 isDark、primaryColor；写 localStorage；设 `data-theme` |
| `ConfigProvider theme` | 把颜色/算法传给 Ant 组件 |
| `index.css [data-theme=dark]` | 地图、聊天等非 Ant 区域的自定义样式 |

### 概念 4：translateApi 干什么？

后端错误常是中文 `"验证码错误或已过期"`。英文界面需要显示 `"Invalid or expired code"`。  
`translateApi.ts` 维护「中文原文 → i18n key」映射。

## 三、实现逻辑（语言 + 主题，分步细讲）

### 语言切换 4 步

1. 用户点齿轮选 English → `ThemeSettings` 调 `setAppLanguage('en-US')`  
2. 写 `localStorage.app_lang`，调 `i18n.changeLanguage`  
3. 所有用了 `useTranslation()` 的组件自动 re-render，读 en-US.json  
4. `useAntdLocale()` 返回 `enUS`，`App.tsx` 里 `ConfigProvider locale={enUS}`，分页「条/页」也变英文  
5. （若此时 API 报错）`translateApiMessage` 把中文 message 转成英文 key  

### 主题切换 4 步

1. 用户点暗色 → `setIsDark(true)`  
2. `document.documentElement.setAttribute('data-theme','dark')`，自定义 CSS 生效  
3. `localStorage.themeMode = 'dark'`，刷新不丢  
4. `ConfigProvider` 的 `algorithm: darkAlgorithm` 让 Ant 按钮/卡片变暗色  
5. 用户点色块 → 改 `--color-primary` CSS 变量 + `token.colorPrimary`，聊天气泡颜色跟着变  

## 四、关键代码片段

### 代码段 1：i18next 初始化 — 文案从 JSON 加载（`i18n/index.ts`）

**讲什么**：为什么组件里不写死中文，启动时如何决定语言。

```typescript
export const LANG_STORAGE_KEY = 'app_lang';

function getInitialLang(): AppLang {
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  if (stored === 'zh-CN' || stored === 'en-US') return stored;
  // 用户没选过 → 看浏览器语言
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
}

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },   // import 自 zh-CN.json
    'en-US': { translation: enUS },
  },
  lng: getInitialLang(),
  fallbackLng: 'zh-CN',               // 缺 key 时回退中文
});

export function setAppLanguage(lang: AppLang) {
  localStorage.setItem(LANG_STORAGE_KEY, lang);
  document.documentElement.lang = lang === 'en-US' ? 'en' : 'zh-CN';
  void i18n.changeLanguage(lang);     // 触发所有 useTranslation() 重渲染
}
```

**段后总结**：文案与代码分离；刷新页面仍记住用户上次语言。

---

### 代码段 2：组件里怎么用 — `t('键')` 查表

**讲什么**：演示时可打开任意页面指一行 `t(...)`。

```tsx
// LoginPage.tsx（示意）
const { t } = useTranslation();
<Button>{t('login.submit')}</Button>
// zh-CN.json: "login.submit": "登录"
// en-US.json: "login.submit": "Sign in"
```

**段后总结**：换语言 = 换 JSON，不改 TSX 逻辑。

---

### 代码段 3：API 中文错误转英文（`translateApi.ts`）

**讲什么**：后端 message 常是中文，英文界面如何对齐。

```typescript
const API_MSG_TO_KEY: Record<string, string> = {
  '验证码错误或已过期': 'api.invalidCode',
  '未绑定关系，无法通信': 'api.notBound',
  // ...
};

export function translateApiMessage(msg: string): string {
  const key = API_MSG_TO_KEY[msg];
  return key ? i18n.t(key) : msg;   // 有映射就翻译，没有就原样显示
}
```

**段后总结**：i18n 不只管 UI 文案，也管接口错误提示。

---

### 代码段 4：主题持久化 + CSS 变量（`ThemeContext.tsx`）

**讲什么**：暗色和主题色如何存、如何作用于非 Ant 区域（地图、聊天）。

```typescript
const [isDark, setIsDarkState] = useState(() => localStorage.getItem('themeMode') === 'dark');

const setIsDark = useCallback((dark: boolean) => {
  setIsDarkState(dark);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  // ↑ index.css 里 [data-theme=dark] { --bg: ... } 控制自定义区域
  localStorage.setItem('themeMode', dark ? 'dark' : 'light');
}, []);

const applyThemeColorVars = (color: string) => {
  document.documentElement.style.setProperty('--color-primary', color);
  document.documentElement.style.setProperty('--color-primary-rgb', hexToRgbString(color));
};
```

**段后总结**：Ant 组件走 ConfigProvider；地图/聊天气泡走 CSS 变量 + `data-theme`。

---

### 代码段 5：App 根节点汇总（`App.tsx`）

**讲什么**：一处把 i18n 语言和 Ant 主题绑在一起。

```tsx
const { isDark, primaryColor } = useTheme();
const antdLocale = useAntdLocale();   // zh-CN → zhCN, en-US → enUS

return (
  <ConfigProvider
    locale={antdLocale}
    theme={{
      algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token: { colorPrimary: primaryColor },
    }}
  >
    <RouterProvider router={router} />
  </ConfigProvider>
);
```

**段后总结**：齿轮改语言/主题，只动 Context；整棵组件树自动跟着变。

---

## 附：本亮点补充材料

### 数据流、文件地图、讲解稿、流程图

**数据流**：齿轮 → `setAppLanguage` → i18n + ConfigProvider → 全局重渲染  
**文件**：`i18n/index.ts`、`locales/*.json`、`ThemeContext.tsx`、`App.tsx`、`ThemeSettings.tsx`  
**口播**：i18next 中英文 JSON + ConfigProvider 同步 + ThemeContext 持久化明暗与主色。  
📊 `docs/diagrams/04-i18n-theme.png`

---

# 亮点 5：AI 对话

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

前端 = **顾客**，后端 = **前台服务员**（Key 在抽屉里），DeepSeek = **厨房**。  
顾客点菜 → 服务员转达厨房 → 端菜给顾客，顾客 never 进厨房、看不到 Key。

家长和儿童都可向 **AI 安全助手**问：出行安全、防拐骗、系统功能怎么用。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| 大模型 | **DeepSeek Chat API**（OpenAI 兼容 `/chat/completions`） | 云端推理；`DEEPSEEK_API_KEY` 仅后端 |
| 后端调用 | Node 内置 **`https`** 模块 | `aiService.js` 发 POST，解析 `choices[0].message.content` |
| 路由 | `routes/ai.js` + `authenticate` + `authorize` | `POST /api/ai/chat` |
| 校验 | `express-validator` + `sanitizeHistory` | message 长度、history 防注入 |
| 前端 UI | `components/AiChatPanel.tsx` | 气泡、本地 history 状态 |
| 前端请求 | `services/aiService.ts` → 统一 `request.ts` | 只调自家 `/api/ai/chat`，不直连 DeepSeek |

### 实现步骤（从零到能对话）

1. **申请 API Key**：DeepSeek 控制台创建 Key，写入 `.env.docker` 的 `DEEPSEEK_API_KEY`（可选 `DEEPSEEK_MODEL`、`DEEPSEEK_API_URL`）。  
2. **后端服务层**：新建 `services/aiService.js`，写 `buildSystemPrompt(role)`、`buildDateContext()`、`chatWithAI()`。  
3. **HTTPS 请求**：用 `https.request` 拼 `messages` 数组（system + history + user），POST JSON body。  
4. **注册路由**：`routes/ai.js` 导出 router；`app.js` 里 `app.use('/api/ai', aiRouter)`。  
5. **加鉴权**：路由上加 `authenticate, authorize('PARENT','CHILD')`，role 从 `req.user` 取。  
6. **无 Key 兜底**：`if (!apiKey) return getFallbackResponse(...)`，无网也能演示。  
7. **前端面板**：`AiChatPanel` 维护 `history` state，发送时 `POST { message, history }`。  
8. **前端 service**：`aiService.ts` 封装 `chat(message, history)`，内部用项目 axios 实例。

### 解决什么问题

| 痛点 | 解法 |
|------|------|
| API Key 放前端会被 F12 抄走 | 后端代理，Key 只在 `DEEPSEEK_API_KEY` 环境变量 |
| 大模型不知道「今天几号」 | 服务器真实日期写入 system prompt |
| 前端篡改 history 注入攻击 | `sanitizeHistory` 截断、过滤 role |
| 没 Key 时演示挂掉 | `getFallbackResponse` 离线兜底 |

## 二、难懂知识点详解

### 概念 1：Chat Completions API 的请求长什么样？

后端 POST `https://api.deepseek.com/chat/completions`：

```json
{
  "model": "deepseek-chat",
  "messages": [
    { "role": "system", "content": "你是儿童安全助手..." },
    { "role": "user", "content": "陌生人给我糖吃怎么办？" },
    { "role": "assistant", "content": "..." },
    { "role": "user", "content": "那我今天该注意什么？" }
  ],
  "max_tokens": 500,
  "temperature": 0.7
}
```

返回 `choices[0].message.content` 即 AI 回复。

### 概念 2：system prompt 为什么分家长/儿童？

同一问题，家长需要「监控建议、导航功能说明」；儿童需要「更简单、更亲切、强调找家长帮忙」。  
`buildSystemPrompt(role)` 根据 `req.user.role` 切换。

### 概念 3：为什么要注入「真实日期」？

大模型训练数据有截止时间，直接问「今天几号」可能胡说。  
服务器把 `2026年6月9日 星期二 15:30` 写进 system，模型就按真实时间答。

### 概念 4：sanitizeHistory 防什么？

前端传的 history 若被篡改：塞入超长文本、非法 role → 可能拖垮 API 或 prompt 注入。  
后端只保留 `user/assistant`、截断长度、最多 10 条。

## 三、实现逻辑（5 步细讲）

1. **前端**：`AiChatPanel` 把用户输入 + 本地 history 打包，`POST /api/ai/chat`，Header 带 Access Token  
2. **鉴权**：`authenticate` 解析出 `req.user.role`；`authorize('PARENT','CHILD')` 两角色都允许  
3. **清洗**：`sanitizeHistory` 去掉非法 role、截断单条 2000 字、最多 10 条——**后端不信任前端传的 history**  
4. **拼 prompt**：`buildSystemPrompt(role)` 注入家长/儿童人设 + **服务器当前日期时间**  
5. **调模型**：有 Key → Node `https.request` 调 DeepSeek `/chat/completions`；无 Key → 本地兜底文案，演示不挂  
6. **返回**：`{ reply }` → 前端追加到 history 并渲染气泡  

**LLM 是什么（当场可一句话）**：大语言模型，根据「system + 历史 + 用户问题」预测下一段文字；本项目用 DeepSeek，接口兼容 OpenAI 格式。

## 四、关键代码片段

### 代码段 1：路由层 — 鉴权 + 清洗（`routes/ai.js`）

**讲什么**：Key 不经过前端；谁能调 AI；history 如何防篡改。

```javascript
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-10)                                          // 最多 10 条
    .filter((item) => ['user', 'assistant'].includes(item.role))
    .map((item) => ({
      role: item.role,
      content: String(item.content || '').slice(0, 2000),  // 单条截断
    }))
    .filter((item) => item.content.length > 0);
}

router.post('/chat', [...], authenticate, authorize('PARENT', 'CHILD'), async (req, res) => {
  const safeHistory = sanitizeHistory(req.body.history);
  const reply = await chatWithAI(req.body.message.trim(), safeHistory, req.user.role);
  res.json({ code: 200, data: { reply, timestamp: new Date().toISOString() } });
});
```

**段后总结**：前端可传 history，但后端不信任；角色从 `req.user` 取，不能伪造。

---

### 代码段 2：按角色构建 system prompt（`aiService.js`）

**讲什么**：家长/儿童同一模型、不同「人设」；日期为何写进 prompt。

```javascript
function buildSystemPrompt(role = 'PARENT') {
  const { dateStr, timeStr } = buildDateContext();
  const dateBlock = `【当前真实日期时间】${dateStr} ${timeStr}（中国标准时间）`;

  if (role === 'CHILD') {
    return `你是儿童安全助手...\n${dateBlock}\n请语气亲切，回答控制在 200 字以内。`;
  }
  return `你是家长端安全助手...\n${dateBlock}\n帮助家长理解定位、导航、聊天等功能。`;
}
```

**段后总结**：`req.user.role` 决定 prompt；服务器时间避免模型胡编「今天几号」。

---

### 代码段 3：HTTPS 调 DeepSeek（`aiService.js`）

**讲什么**：OpenAI 兼容格式；无 Key 时如何不挂演示。

```javascript
function chatWithAI(userMessage, history = [], role = 'PARENT') {
  const { apiKey, model, apiUrl } = config.deepseek;
  if (!apiKey) {
    return Promise.resolve(getFallbackResponse(userMessage, role));  // 离线兜底
  }

  const messages = [
    { role: 'system', content: buildSystemPrompt(role) },
    ...history.slice(-10),
    { role: 'user', content: userMessage },
  ];

  const body = JSON.stringify({ model, messages, max_tokens: 500, temperature: 0.7 });
  // Node https.request → POST ${apiUrl}/chat/completions
  // 解析 choices[0].message.content 作为 reply
}
```

**段后总结**：`DEEPSEEK_API_KEY` 只在服务器环境变量；前端永远看不到 Key。

---

## 附：本亮点补充材料

**数据流**：面板 → POST /api/ai/chat → sanitize → DeepSeek → 气泡  
**文件**：`AiChatPanel.tsx`、`routes/ai.js`、`aiService.js`  
**口播**：后端代理 Key，按角色 prompt，sanitize 防注入，无 Key 兜底。  
📊 `docs/diagrams/06-ai-chat.png`

---

# 亮点 6：语音转文字

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

像微信「语音转文字」，但**不自动发送**——先让你看一眼、改错字，再点发送。

识别在**手机/浏览器本地**完成：麦克风 → 系统识别引擎 → 文字进输入框；**音频不上传你的服务器**。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| App 原生识别 | npm **`@capacitor-community/speech-recognition`** | Android 调系统语音识别 |
| Capacitor 核心 | **`@capacitor/core`** | `Capacitor.isNativePlatform()` 判断环境 |
| 浏览器识别 | **`webkitSpeechRecognition`**（Web Speech API） | Chrome 等桌面/移动浏览器 |
| 自定义 Hook | `hooks/useSpeechRecognition.ts` | Hybrid 分支、transcript 状态 |
| 权限/HTTPS | `utils/mediaAccess.ts` | 麦克风权限、安全上下文检测 |
| UI 绑定 | `components/ChatPanel.tsx` | 麦克风按钮、`transcript` → `inputText` |
| 语言 | 读 **`i18n.language`** | `getRecognitionLang()` → `zh-CN` / `en-US` |

### 实现步骤（从零到麦克风可用）

1. **安装 Capacitor 插件**：`cd frontend && npm install @capacitor-community/speech-recognition`（已在 `package.json`）。  
2. **同步原生工程**：`npx cap sync android`（若用 App 壳，把插件注册进 Android 工程）。  
3. **创建 Hook**：`useSpeechRecognition.ts` 里 `import { SpeechRecognition } from '@capacitor-community/speech-recognition'`。  
4. **检测支持**：`useEffect` 里原生调 `SpeechRecognition.available()`，Web 查 `'webkitSpeechRecognition' in window`。  
5. **实现 startListening**：`isNative` 分支调 `SpeechRecognition.start({ language, partialResults: true })`；Web 分支 `new webkitSpeechRecognition()` 设 `onresult`。  
6. **绑定 ChatPanel**：`import { useSpeechRecognition } from '../hooks/useSpeechRecognition'`；麦克风 onClick 调 `startListening`/`stopListening`。  
7. **同步输入框**：`useEffect(() => setInputText(transcript), [transcript])`，**不自动 sendMessage**。  
8. **权限**：首次调用前走 `mediaAccess` 或浏览器权限弹窗（页面需 **HTTPS** 或 localhost）。

### 解决什么问题

| 痛点 | 解法 |
|------|------|
| 儿童打字慢 | 说话变文字 |
| App 与浏览器 API 不同 | Hybrid：`Capacitor.isNativePlatform()` 分支 |
| 自动发送容易发错 | 先入框再发送 |
| 英文界面识别语言不对 | `getRecognitionLang()` 跟 i18n |

## 二、难懂知识点详解

### 概念 1：识别在客户端，不经过你的服务器

```
麦克风 → 浏览器/Android 系统识别引擎 → 文字 → 你的输入框
                                              ↓
                                    用户点发送 → 普通聊天 API/WS
```

**音频流不上传**你的 Node 服务器，省带宽、省隐私合规麻烦。

### 概念 2：Hybrid 双通道

```typescript
Capacitor.isNativePlatform()
  ? Capacitor SpeechRecognition 插件  // App
  : webkitSpeechRecognition           // Chrome 等
```

### 概念 3：partialResults / interimResults

识别过程中**实时**出字，不是等说完才出。用户体验像「边讲边出字幕」。

### 概念 4：语言跟 i18n

界面英文 → 识别 lang 用 `en-US`；中文 → `zh-CN`。在 `getRecognitionLang()` 里读 `i18n.language`。

## 三、实现逻辑（6 步细讲）

1. **入口**：`ChatPanel` 麦克风 → `startListening(inputText)`，保留已有文字  
2. **环境判断**：`Capacitor.isNativePlatform()`？App 走插件，浏览器走 `webkitSpeechRecognition`  
3. **权限**：`mediaAccess` 检查 HTTPS + 请求麦克风  
4. **识别中**：`partialResults: true`，边说边 `setTranscript`，`useEffect` 同步到 `inputText`  
5. **停止**：再点麦克风 → `stopListening`  
6. **发送**：用户点发送 → `chatService.sendMessage`（WebSocket），**与 STT 模块解耦**  

**STT 是什么**：Speech To Text，语音转文字；本项目用系统/浏览器自带能力，不自建语音识别服务。

## 四、关键代码片段

### 代码段 1：运行时判断用哪套引擎（`useSpeechRecognition.ts`）

**讲什么**：一套 UI，App 和浏览器各走各的识别 API。

```typescript
const isNative = Capacitor.isNativePlatform();

useEffect(() => {
  async function detectSupport() {
    if (isNative) {
      const { available } = await SpeechRecognition.available();
      setIsSupported(available);          // Android 原生引擎是否可用
      return;
    }
    const webOk = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
    setIsSupported(webOk);                // Chrome 等支持；Firefox 多为 false
  }
  void detectSupport();
}, [isNative]);
```

**段后总结**：汇报时强调「Hybrid」= 编译期同一套代码，运行期自动选型。

---

### 代码段 2：启动识别 — 双通道入口（`useSpeechRecognition.ts`）

**讲什么**：`startListening` 是麦克风按钮的唯一入口。

```typescript
const startListening = useCallback((baseText = '') => {
  if (!isSupported) { setError(t('speech.notSupported')); return; }

  baseTextRef.current = baseText;   // 保留输入框已有文字，识别结果追加在后面
  setTranscript(baseText);
  setError(null);

  if (isNative) {
    void startNativeListening();    // Capacitor 插件，partialResults: true
  } else {
    void startWebListening();     // new webkitSpeechRecognition()
  }
}, [isNative, isSupported, ...]);
```

**段后总结**：`baseText` 支持「在已有文字后继续语音输入」；不自动发消息。

---

### 代码段 3：语言跟随 i18n（`getRecognitionLang`）

**讲什么**：界面英文时识别也用 `en-US`，避免中英混杂。

```typescript
function getRecognitionLang(): string {
  return i18n.language === 'en-US' ? 'en-US' : 'zh-CN';
}
// 原生：SpeechRecognition.start({ language: getRecognitionLang(), partialResults: true })
// 浏览器：recognition.lang = getRecognitionLang();
```

**段后总结**：i18n 不只管界面文字，也管语音识别语言。

---

### 代码段 4：ChatPanel 绑定 — 先入框再发送（`ChatPanel.tsx` 示意）

**讲什么**：语音模块与聊天发送如何衔接。

```tsx
const { transcript, startListening, stopListening, isListening } = useSpeechRecognition();

useEffect(() => {
  if (transcript) setInputText(transcript);   // 实时更新输入框
}, [transcript]);

<Button onClick={() => isListening ? stopListening() : startListening(inputText)}>
  <MicIcon />
</Button>
<Button onClick={handleSend}>发送</Button>   // 发送仍是普通 WS，与 STT 无关
```

**段后总结**：识别 ≠ 发送；儿童可改字后再点发送，体验更可控。

---

## 附：本亮点补充材料

**常见疑惑**：Firefox 多不支持 Web Speech；不用后端 Whisper 是为零成本+隐私。  
**口播**：客户端 Hybrid 识别，先入框再发送，发送走 WS。  
📊 `docs/diagrams/07-speech.png`

---

# 亮点 7：移动端适配

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

同一套剧本（React），在**大剧场**（PC）和**小剧场**（手机）座位排布不同，台词一样。  
**Capacitor** = 把网页装进原生 App 壳，能调麦克风等原生能力。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| 跨端壳 | **Capacitor 7**（`@capacitor/core`、`@capacitor/android`、`@capacitor/cli`） | WebView 打包 Android App |
| 构建工具 | **Vite** + `vite --host 0.0.0.0` | 局域网可访问 dev 服务 |
| IP 同步脚本 | `scripts/sync-mobile-env.mjs` | 写 `.env.mobile.local`、`capacitor.config.ts` 的 `server.url` |
| 根脚本 | 根 `package.json` 的 `mobile:dev`、`mobile:sync` | 一键联调 |
| 响应式 | `hooks/useIsMobile.ts` + `matchMedia('max-width:991.98px')` | 对齐 Ant Design `lg` 断点 |
| API 地址 | `utils/apiConfig.ts` | localStorage → 环境变量 → 同源推断 |
| 布局常量 | `constants/layout.ts` 的 `MOBILE_BREAKPOINT` | 991.98px |

### 实现步骤（从零到手机能访问）

1. **初始化 Capacitor**（若新建项目）：`npm install @capacitor/core @capacitor/cli @capacitor/android` → `npx cap init`。  
2. **配置 capacitor.config.ts**：`appId`、`webDir: 'dist'`；开发时 `server.url` 指向电脑 Vite 地址。  
3. **编写 sync 脚本**：`sync-mobile-env.mjs` 扫描局域网 IP，写入 `frontend/.env.mobile.local` 的 `VITE_API_ORIGIN` 和 `capacitor.config.ts`。  
4. **Vite 移动端模式**：`package.json` 加 `"dev:mobile": "vite --mode mobile --host 0.0.0.0"`。  
5. **根脚本串联**：`"mobile:dev": "npm run mobile:sync && concurrently backend + frontend"`。  
6. **实现 useIsMobile**：`useState` + `matchMedia` 监听，导出布尔值给 Dashboard 布局分支。  
7. **apiConfig 优先级**：实现 `getApiOrigin()`，生产读 `window.location.origin`。  
8. **打 Android 包**（可选）：`npm run build:mobile` → `npx cap sync` → `npx cap open android` → Android Studio Run。  
9. **手机浏览器测**：同 WiFi 下访问终端打印的 `http://192.168.x.x:5173`（自签 HTTPS 需点继续访问）。

### 解决什么问题

一套代码覆盖 PC、手机浏览器、App；窄屏用 `useIsMobile` 切底栏布局；API 地址自动推断或同源。

## 二、难懂知识点详解

### 概念 1：三种运行模式

| 模式 | 怎么跑 | API 地址怎么来 |
|------|--------|----------------|
| `npm run dev` | 本机 https://localhost:5173 | localhost:8080 |
| `npm run mobile:dev` | Vite 0.0.0.0 + 局域网 IP | sync 脚本写入 IP |
| Docker 生产 | http://公网IP | 同源 origin，不用 :8080 |

### 概念 2：sync-mobile-env.mjs

扫描本机局域网 IP（如 192.168.0.3），写入 `capacitor.config.ts` 的 `server.url`，Android Studio 跑 App 时 WebView 直接连你电脑 Vite。

### 概念 3：useIsMobile 断点 991.98px

与 Ant Design `lg` 一致：`matchMedia('(max-width: 991.98px)')` 为 true 时用移动端布局组件。

### 概念 4：apiConfig 优先级

```
1. localStorage 用户手动填的服务器地址（服务器设置）
2. VITE_API_ORIGIN 构建注入
3. PROD 下 window.location.origin  ← Docker 同源
4. 开发下 hostname:8080
```

## 三、实现逻辑（4 条链路细讲）

1. **联调启动**：`mobile:sync` 扫描局域网 IP 写入 Capacitor 配置；Vite `--host 0.0.0.0` 让手机能访问电脑  
2. **布局切换**：`useIsMobile` 监听 `max-width:991.98px`（对齐 Ant Design `lg`），true 时渲染移动版 Dashboard（底栏等）  
3. **API 解析**：`getApiOrigin()` 按 localStorage 手动配置 → 构建变量 → 生产 `window.location.origin` → 开发 `hostname:8080`  
4. **生产同源**：Docker 下页面和 API 都是 `http://IP/`，手机不用记 `:8080`  

**Capacitor 是什么（一句话）**：用 Web 技术写 UI，外面套一层原生 WebView 壳，需要时可调原生插件（如麦克风）。

## 四、关键代码片段

### 代码段 1：一条命令启动手机联调（`package.json`）

**讲什么**：为什么演示时手机能连上电脑。

```json
"mobile:dev": "npm run mobile:sync && concurrently \"npm run dev:backend\" \"npm run dev:mobile --prefix frontend\""
```

`mobile:sync` 会把本机 `192.168.x.x` 写入 Capacitor 配置；`dev:mobile` 里 Vite 带 `--host 0.0.0.0`，局域网可访问。

**段后总结**：不是魔法，是「IP 自动写配置 + 监听所有网卡」。

---

### 代码段 2：响应式断点（`useIsMobile.ts`）

**讲什么**：何时切换移动版布局。

```typescript
const mq = window.matchMedia('(max-width: 991.98px)');  // 与 Ant Design lg 对齐

useEffect(() => {
  const sync = () => setIsMobile(mq.matches);
  sync();
  mq.addEventListener('change', sync);   // 旋转屏幕、缩放窗口都会触发
  return () => mq.removeEventListener('change', sync);
}, []);
```

**段后总结**：CSS 媒体查询管样式；Hook 管「是否渲染移动版组件树」。

---

### 代码段 3：API 地址优先级（`apiConfig.ts`）

**讲什么**：同一套代码如何适配 localhost、局域网、生产同源。

```typescript
export function getApiOrigin(): string {
  const saved = localStorage.getItem('mobile_api_origin');
  if (saved) return saved;                              // 1. 用户手动配置

  const envOrigin = import.meta.env.VITE_API_ORIGIN;
  if (envOrigin) return envOrigin;                      // 2. 构建时注入

  if (import.meta.env.PROD) {
    return window.location.origin;                      // 3. Docker：http://39.96.41.232
  }

  const { hostname } = window.location;
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return `${window.location.protocol}//${hostname}:8080`;  // 4. 手机访问 192.168.x.x:5173
  }
  return 'http://localhost:8080';                       // 5. 兜底
}
```

**段后总结**：生产同源是移动端「零配置」的关键；开发才需要 IP/端口推断。

---

## 附：本亮点补充材料

**数据流**：mobile:dev → 手机开 IP:5173 → useIsMobile 切布局  
**口播**：一套 React 覆盖 PC/手机/App；生产同源零配置。  
📊 `docs/diagrams/08-mobile.png`

---

# 亮点 8：地图

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

儿童手机 = **GPS 信标**每隔一段时间报坐标；家长手机 = 地图上的一颗 **会动的 pin**。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| 地图 SDK | npm **`@amap/amap-jsapi-loader`** | 动态加载高德 Web JS API 2.0 |
| 地图组件 | `components/MapComponent.tsx` | Map、Marker、Polyline、Driving/Walking |
| 坐标转换 | `utils/coord.ts` | WGS-84 → GCJ-02（火星坐标） |
| 前端 API | `services/locationService.ts` | 封装 report / getLatest / getTrail |
| 后端路由 | `routes/location.js` + `express-rate-limit` | 儿童上报、家长查询、30 天归档 |
| 环境变量 | `VITE_AMAP_KEY`、`VITE_AMAP_SECRET`（构建注入） | 高德 Key + 安全密钥 |
| 定位 API | 浏览器 **`navigator.geolocation`** | 儿童端取坐标 |

### 实现步骤（从零到地图显示）

1. **申请高德 Key**：高德开放平台创建 Web 端 Key，配置安全密钥；写入 `.env.docker` 的 `VITE_AMAP_KEY`、`VITE_AMAP_SECRET`。  
2. **安装 loader**：`npm install @amap/amap-jsapi-loader`。  
3. **MapComponent 初始化**：`import AMapLoader from '@amap/amap-jsapi-loader'`；`useEffect` 里设 `_AMapSecurityConfig`，`AMapLoader.load({ key, plugins: [...] })`。  
4. **儿童上报**：Dashboard 定时 `navigator.geolocation.getCurrentPosition` → `coord.ts` 转换 → `locationService.report()`。  
5. **后端接口**：`location.js` 写 `POST /report`（`authorize('CHILD')` + accuracy 校验）、`GET /latest`、`GET /trail`。  
6. **家长拉取**：Dashboard 轮询或进入地图 Tab 时 `getLatest(childId)` → `setChildLocation`。  
7. **更新 Marker**：`childLocation` 变化时 `useEffect` 调 `marker.setPosition`。  
8. **画轨迹**：`getTrail` 返回点数组 → `new AMap.Polyline({ path })`。  
9. **导航**：点按钮调 `AMap.Driving` / `Walking` 规划路线。

### 解决什么问题

家长需要：**现在在哪、去过哪、怎么过去**——用高德 Web API + 后端存点 + Marker/Polyline 展示。

## 二、难懂知识点详解

### 概念 1：坐标系 GCJ-02

GPS 原始是 WGS-84。中国地图法律要求偏移到 **GCJ-02（火星坐标）**。  
高德用 GCJ-02，上报前 `coord.ts` 做转换，否则 Marker 会偏几百米。

### 概念 2：上报 vs 拉取

| 方向 | 接口 | 谁调 |
|------|------|------|
| 儿童 → 服务器 | POST /api/location/report | 儿童 Dashboard 定时 |
| 服务器 → 家长 | GET /api/location/latest | 家长 Map 轮询/进入页 |

### 概念 3：accuracy 字段

定位精度（米）。后端强制 0～500，防止伪造 `accuracy:999999` 或负数。

### 概念 4：轨迹 Polyline

`/api/location/trail` 返回多点数组，Map 上 `AMap.Polyline` 画折线。

### 概念 5：导航 Driving / Walking

高德 `AMap.Driving`、`AMap.Walking`：从**家长当前位置**到**儿童 Marker**，画路线（Web 路线展示，非原生 turn-by-turn）。

## 三、实现逻辑（上报 → 存储 → 展示 → 导航）

1. **儿童取点**：浏览器 `geolocation` 得 WGS-84（GPS 原始坐标）  
2. **坐标转换**：`coord.ts` 转 **GCJ-02（火星坐标）**——高德地图只认这套，不转会偏几百米  
3. **上报**：`POST /api/location/report`，带 latitude/longitude/accuracy；后端只允许 **CHILD** 角色，accuracy 0～500，每分钟最多 12 次  
4. **入库**：`child_locations` 表；超过 30 天 `pruneOldLocations` 删除  
5. **家长拉取**：`GET /api/location/latest?childId=` → React `setChildLocation`  
6. **画地图**：`MapComponent` 里 `AMapLoader.load` 初始化 → `updateChildMarker` 移动 pin  
7. **轨迹**：`GET /api/location/trail` → 多点 `AMap.Polyline` 折线  
8. **导航**：点按钮 → `AMap.Driving` / `Walking` 从家长位置到儿童 Marker  

## 四、关键代码片段

### 代码段 1：儿童上报 — 精度与限流（`routes/location.js`）

**讲什么**：后端如何防伪造坐标、防刷接口。

```javascript
const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,   // 每分钟最多 12 次
  message: { code: 429, message: '位置上报过于频繁，请稍后再试' },
});

router.post('/report', reportLimiter, [
  body('latitude').isFloat({ min: -90, max: 90 }),
  body('longitude').isFloat({ min: -180, max: 180 }),
  body('accuracy').isFloat({ min: 0, max: 500 }),  // 精度过差拒绝写入
], authenticate, authorize('CHILD'), (req, res) => {
  db.prepare(`INSERT INTO child_locations (user_id, latitude, longitude, address) VALUES (?, ?, ?, ?)`)
    .run(req.user.id, latitude, longitude, address || '');
  pruneOldLocations(req.user.id);   // 超 30 天自动删
});
```

**段后总结**：只有儿童角色能上报；家长只能查已绑定儿童的位置。

---

### 代码段 2：高德地图初始化（`MapComponent.tsx`）

**讲什么**：Key、安全密钥、插件加载。

```typescript
useEffect(() => {
  (window as any)._AMapSecurityConfig = { securityJsCode: AMAP_SECRET };
  AMapLoader.load({
    key: AMAP_KEY,
    version: '2.0',
    plugins: ['AMap.Geolocation', 'AMap.Driving', 'AMap.Walking', 'AMap.Polyline', ...],
  }).then((AMap) => {
    const map = new AMap.Map(mapRef.current, { zoom: 14, viewMode: '2D' });
    mapInstance.current = map;
    setMapReady(true);
    if (childLocation) updateChildMarker(childLocation);
  });
}, []);
```

**段后总结**：`AMapLoader` 异步加载脚本；`mapReady` 为 true 后才能画 Marker/折线。

---

### 代码段 3：儿童位置变化 → 更新 Marker（`MapComponent.tsx`）

**讲什么**：家长看到的 pin 如何跟着接口数据动。

```typescript
const updateChildMarker = useCallback((loc: ChildLocation) => {
  const position = new AMap.LngLat(loc.longitude, loc.latitude);
  if (childMarkerRef.current) {
    childMarkerRef.current.setPosition(position);
  } else {
    const marker = new AMap.Marker({ position, title: loc.nickname });
    map.add(marker);
    childMarkerRef.current = marker;
  }
  map.setCenter(position);
}, []);

useEffect(() => {
  if (!mapReady || !childLocation) return;
  updateChildMarker(childLocation);   // childLocation 来自轮询 /api/location/latest
}, [childLocation, mapReady]);
```

**段后总结**：React state 驱动地图对象；不是地图自己轮询，是页面拉 API 后 setState。

---

### 代码段 4：历史轨迹折线（`MapComponent.tsx`）

**讲什么**：多点数组如何变成一条蓝线。

```typescript
useEffect(() => {
  const points = locationTrail?.filter((p) => p.latitude && p.longitude) ?? [];
  if (points.length < 2) return;

  const path = points.map((p) => new AMap.LngLat(p.longitude, p.latitude));
  const polyline = new AMap.Polyline({
    path,
    strokeColor: '#1890ff',
    strokeWeight: 4,
    strokeOpacity: 0.75,
  });
  mapInstance.current.add(polyline);
  mapInstance.current.setFitView([polyline, childMarkerRef.current], false, [40, 40, 40, 40]);
}, [locationTrail, mapReady]);
```

**段后总结**：`setFitView` 自动缩放视野，把轨迹和当前点都框进来。

---

## 附：本亮点补充材料

**数据流示例**：儿童 POST report → 家长 GET latest → Marker 更新  
**文件**：`MapComponent.tsx`、`location.js`、`coord.ts`  
**口播**：GCJ-02 + 高德 Web API + 上报限流 + 轨迹折线。  
📊 `docs/diagrams/09-map.png`

---

# 亮点 9：WebSocket 实时通信

## 一、是什么 · 用什么实现 · 实现步骤 · 解决什么问题

### 是什么（生活类比）

- **HTTP** = 发短信：发一条等一条，发完就断。  
- **WebSocket** = 打电话：线一直通，谁说话立刻听到。  
- **WebRTC 信令** = 打电话前交换号码和线路；**音频本身 P2P**，不经过你的服务器。

### 用什么实现

| 类别 | 技术/依赖 | 作用 |
|------|-----------|------|
| 服务端 WS | npm **`ws`** + `websocket/chat.js` | `WebSocketServer({ noServer: true })` 挂 HTTP upgrade |
| HTTP 服务 | Node **`http.createServer`** + Express 同端口 | `app.js` 里 `setupWebSocket(server)` |
| 鉴权 | `jwt.js` 的 `verifyAccessToken` | upgrade 时验 query `token` |
| 在线表 | 内存 `Map<userId, WebSocket>` | `onlineClients` 路由推送 |
| 持久化 | SQLite 表 `chat_messages` | 普通聊天 INSERT；信令不落库 |
| 前端连接 | `services/chatService.ts` | connect、心跳 PING、重连、`ensureConnected` |
| 前端桥接 | `components/ChatWsBridge.tsx` | Dashboard 挂载时建立连接 |
| UI | `ChatPanel.tsx` + `globalMessageBus` | 收消息更新气泡 |
| 反代 | Nginx `location /ws/` + `Upgrade` 头 | Docker 生产环境必需 |

### 实现步骤（从零到实时聊天）

1. **安装 ws**：`backend-node` 已有 `"ws": "^8.18.0"`。  
2. **创建 chat.js**：`const { WebSocketServer } = require('ws')`；`setupWebSocket(server)` 监听 `server.on('upgrade')`。  
3. **握手鉴权**：解析 `url.parse(req.url).query.token`，`verifyAccessToken` 通过后 `wss.handleUpgrade`。  
4. **消息处理**：`ws.on('message')` → `handleMessage`：先 `areUsersBound`，再分支信令/聊天。  
5. **挂到 app**：`app.js` 用 `http.createServer(app)`，启动前 `setupWebSocket(server)`。  
6. **注册 HTTP 聊天历史**：`routes/chat.js` 提供 `GET /history` 补离线消息。  
7. **前端 chatService**：`new WebSocket(getWsUrl(accessToken))`；`onmessage` 解析 JSON，`emit` 到 bus。  
8. **ChatWsBridge**：在已登录 Dashboard 里 `useEffect` 调 `chatWs.ensureConnected(token)`。  
9. **ChatPanel 发送**：`ws.send(JSON.stringify({ receiverId, content }))`。  
10. **Nginx**：`nginx-docker.conf` 配置 `/ws/` 反代与 `proxy_read_timeout`（Docker 部署时）。

### 解决什么问题

| 痛点 | 解法 |
|------|------|
| 聊天靠刷新延迟高 | WebSocket 长连接双向推送 |
| 通话需要交换 SDP/ICE | 信令走 WS 透传，媒体 P2P |
| 陌生人骚扰 | 每条消息前 `areUsersBound` 校验 |
| 对方离线 | 消息 INSERT 库，上线 HTTP 拉历史 |

## 二、难懂知识点详解

### 概念 1：WebSocket 握手

浏览器发 HTTP Upgrade 请求：

```
GET /ws/chat?token=eyJhbG... HTTP/1.1
Upgrade: websocket
Connection: Upgrade
```

服务器同意后，连接**升级为** WebSocket，之后传 JSON 帧，不是 HTTP 请求/响应了。

### 概念 2：为什么 token 在 URL 里？

浏览器 `new WebSocket(url)` **不能**像 axios 那样方便地设 `Authorization` Header（有 hack 但兼容性差）。  
行业常见做法：query 带 token，服务端 upgrade 时验签。

### 概念 3：onlineClients Map

```javascript
const onlineClients = new Map(); // userId → WebSocket
```

同一 userId 新连接会**踢掉**旧连接，防止多端重复在线逻辑混乱。

### 概念 4：消息两类处理

| type | 例子 | 存库？ |
|------|------|--------|
| 普通聊天 | content 文本 | ✅ INSERT messages |
| CALL_* | CALL_OFFER, CALL_ICE | ❌ 只 forward |

### 概念 5：areUsersBound

必须存在 `bindings` 表 status=ACCEPTED 的记录，否则拒绝，防陌生人发消息。

### 概念 6：心跳 PING/PONG

25 秒发 PING，60 秒没 PONG 认为断线，前端自动 reconnect。

## 三、实现逻辑（连接 → 鉴权 → 路由 → 推送，细讲）

1. **建连**：前端 `new WebSocket('ws://IP/ws/chat?token=' + accessToken)`；Nginx 配 `Upgrade` 头转发到 Node  
2. **握手鉴权**：Node 在 HTTP Upgrade 阶段 `verifyAccessToken(query.token)`，失败直接 401 断开——**还没升级成 WS 就拒绝**  
3. **登记在线**：`onlineClients.set(userId, ws)`；同一用户新标签页会踢掉旧连接  
4. **发消息**：客户端 JSON `{ receiverId, content, type }`  
5. **安全**：`areUsersBound(sender, receiver)` 无绑定则返回 ERROR  
6. **分流**：`CALL_*` 信令 → `sendToUser` 透传，**不写库**；普通聊天 → `INSERT chat_messages` 再推送  
7. **收消息**：对端 `onmessage` → `globalMessageBus` → `ChatPanel` 追加气泡  
8. **心跳**：25s PING / PONG；Token 刷新后 `ensureConnected` 用新 Access 重连  

**WebSocket 和 HTTP 区别（一句话）**：HTTP 一问一答就断；WS 握手一次后长连接，服务器可随时 `push` 给浏览器。

**WebRTC 是什么（一句话）**：浏览器之间直连传音视频；服务器只帮双方交换「怎么连上」的信令（Offer/Answer/ICE），不传声音本身。

## 四、关键代码片段

### 代码段 1：Upgrade 握手验 JWT（`websocket/chat.js`）

**讲什么**：为什么 token 在 URL 里；401 时如何拒绝连接。

```javascript
server.on('upgrade', (req, socket, head) => {
  const { pathname, query } = url.parse(req.url, true);
  if (pathname !== '/ws/chat') { socket.destroy(); return; }

  const token = query.token;
  if (!token) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  const payload = verifyAccessToken(token);   // 与 HTTP API 同一套 Access Token
  if (!payload) { socket.write('HTTP/1.1 401\r\n\r\n'); socket.destroy(); return; }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.user = user;
    wss.emit('connection', ws, req);
  });
});
```

**段后总结**：WebSocket 没有方便的 Bearer Header，query token 是常见做法；验的是短期 Access。

---

### 代码段 2：在线表 + 踢掉旧连接（`websocket/chat.js`）

**讲什么**：同一账号多标签页时如何处理。

```javascript
wss.on('connection', (ws) => {
  const userId = ws.user.id;
  const prev = onlineClients.get(userId);
  if (prev && prev !== ws && prev.readyState === 1) {
    prev.close();                    // 关掉旧标签页的连接
  }
  onlineClients.set(userId, ws);

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === 'PING') {
      ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
      return;
    }
    handleMessage(ws, msg);
  });
});
```

**段后总结**：`Map<userId, ws>` 是在线推送的路由表；心跳用来检测死连接。

---

### 代码段 3：消息分流 — 聊天入库 vs 信令透传（`websocket/chat.js`）

**讲什么**：常问「通话信令和聊天有什么区别」。

```javascript
const SIGNAL_TYPES = ['CALL_OFFER', 'CALL_ANSWER', 'CALL_ICE', 'CALL_HANGUP', 'CALL_REJECT'];

function handleMessage(ws, msg) {
  const senderId = ws.user.id;
  const receiverId = Number(msg.receiverId);

  if (!areUsersBound(senderId, receiverId)) {
    ws.send(JSON.stringify({ type: 'ERROR', message: '未绑定关系，无法通信' }));
    return;
  }

  if (SIGNAL_TYPES.includes(msg.type)) {
    sendToUser(receiverId, { type: msg.type, senderId, data: msg.data });  // 不落库
    return;
  }

  const info = db.prepare(
    `INSERT INTO chat_messages (sender_id, receiver_id, content, msg_type) VALUES (?, ?, ?, ?)`
  ).run(senderId, receiverId, content, type);

  sendToUser(receiverId, { id: String(saved.id), senderId, content, ... });
}
```

**段后总结**：聊天要持久化 + 离线可查历史；WebRTC 信令只是临时转发，不进数据库。

---

### 代码段 4：前端连接与重连（`chatService.ts` 示意）

**讲什么**：Token 从哪来、刷新后如何不换页面继续聊。

```typescript
function buildWsUrl(accessToken: string) {
  const base = getApiOrigin().replace(/^http/, 'ws');
  return `${base}/ws/chat?token=${encodeURIComponent(accessToken)}`;
}

ensureConnected(accessToken: string) {
  if (ws?.readyState === WebSocket.OPEN) {
    if (currentToken !== accessToken) { ws.close(); connect(accessToken); }
    return;
  }
  connect(accessToken);
}

// request.ts 刷新 Token 成功后调用 chatWs.ensureConnected(newAccess)
```

**段后总结**：HTTP 与 WS 共用 Access Token 生命周期；refresh 后必须重连 WS。

---

## 附：本亮点补充材料

### 完整数据流：A 发「你好」给 B

| 步骤 | 发生什么 |
|------|----------|
| 1 | A 点发送 → `ws.send({ content:'你好', receiverId:B })` |
| 2 | 服务端 `areUsersBound` + INSERT |
| 3 | B 在线 → `sendToUser` 推送 |
| 4 | B 的 ChatPanel 追加气泡 |

### 文件地图

`websocket/chat.js`、`chatService.ts`、`ChatPanel.tsx`、`ChatWsBridge.tsx`

### 常见疑惑

**离线消息？** → 已入库，上线 HTTP 拉历史  
**音频过服务器？** → 不过，只传信令  

### 完整讲解稿（约 3 分钟）

> 第九个亮点 WebSocket：长连接实时聊天，upgrade 验 JWT，绑定校验，聊天入库+推送，信令只转发。心跳与 Token 刷新重连。

📊 流程图：`docs/diagrams/10-websocket.png`

---

# 收尾口播（30 秒）

> 以上九大亮点从 Docker 部署、CI/CD、认证与授权、体验优化到 AI、语音、地图、实时通信，形成完整工程闭环。系统部署在 39.96.41.232，GitHub Actions 19 项冒烟测试通过。后续可改进 WebSocket Header 鉴权、WebRTC TURN、验证码 Redis 存储等。谢谢各位老师。

---

# 附录 A：九亮点「一张纸背诵版」

| # | 一句话原理 | 数据从哪来到哪去 | 必记文件 |
|---|------------|------------------|----------|
| 1 Docker | 环境镜像化，Nginx 反代 API | 用户→:80 Nginx→backend→Volume | docker-compose.yml |
| 2 CI/CD | push 自动构建+19项测试 | GitHub runner→compose→smoke | ci.yml |
| 3 认证授权 | 短信验身份→双Token续期 | /sms/send→/login→Token→401 refresh | smsService + jwt + tokenService |
| 4 i18n+主题 | 文案查表+ConfigProvider | 齿轮→localStorage→全局 UI | i18n/, ThemeContext |
| 5 AI | 后端代理 DeepSeek | 面板→/ai/chat→DeepSeek→气泡 | aiService.js |
| 6 语音 | 客户端识别→输入框 | 麦克风→引擎→text→WS发送 | useSpeechRecognition |
| 7 移动端 | Capacitor+断点+同源 | mobile:dev→IP→WebView | useIsMobile |
| 8 地图 | 儿童报点→高德展示 | report→DB→latest→Marker | MapComponent |
| 9 WS | 长连接+信令转发 | send→INSERT/forward→对端 bus | websocket/chat.js |

---

# 附录 B：评委追问「原理版」答案

**Docker 和虚拟机区别？**  
Docker 共享宿主机内核，更轻；虚拟机整套 OS。容器启动秒级，适合微服务。

**CI 19 项怎么保证不是假绿？**  
脚本真实 HTTP+WS 调 API，失败 exit 1，GitHub 标红，可点开日志看每项 ✓/✗。

**Refresh 被盗但未登出？**  
攻击者可用 Refresh 换 Access，直到用户下次 refresh 轮转或管理员清 sessions。可加快 Access 过期、缩短 Refresh 有效期。

**语音识别隐私？**  
音频在客户端处理，服务器只收到文字，不存录音文件。

**为什么 SQLite？**  
零配置、单文件、Docker Volume 备份简单；用户量上万可迁 MySQL，ORM/SQL 改动可控。

---

# 附录 C：建议演示顺序（5 分钟现场）

1. 浏览器打开 http://39.96.41.232  
2. 短信登录家长 → 地图看位置  
3. 齿轮切换英文 + 暗色  
4. 打开 AI 问一句话  
5. 儿童端（或另一浏览器）发聊天 → 家长端即时收到  
6. （可选）GitHub Actions 给评委看 CI 绿勾  
