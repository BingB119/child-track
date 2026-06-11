# 儿童定位管控系统 — 讲解稿（新版）

> **演示地址**：http://39.96.41.232  
> **流程图**：各亮点第 2 节「具体操作」下方已嵌入 `docs/diagrams/01`～`10`（认证含 03、05 两张）  
> **旧版讲解稿（保留）**：[`DEFENSE_READ_ALOUD.md`](./DEFENSE_READ_ALOUD.md)  
> **核查总表**：[`DEFENSE_MASTER.md`](./DEFENSE_MASTER.md)

---

## 每个亮点固定讲法（六段 + 附录）

| 顺序 | 章节 | 讲什么 |
|------|------|--------|
| **1** | 是什么 | **定义** + **怎么实现（链路）** + **用了哪些 API/工具** + 核心概念 + 生活类比 |
| **2** | 实现流程与操作步骤 | 表格 + 落地顺序 + **具体操作**（可照着做/演示）+ **流程图** |
| **3** | 代码片段与讲解 | 每个片段标注 **文件路径** + 带注释代码 + 逐行/逐段中文讲解 |
| **4** | 文件地图 | 本亮点涉及哪些文件、各干什么 |
| **5** | 常见疑惑 | 评委可能追问 |
| **6** | 讲解稿 | 可直接念的一段话 |
| **附** | 讲解稿之后 | 数据流、流程图、技术选型表等 |

**九大亮点顺序**：Docker → CI/CD → 认证（短信+双令牌）→ 国际化与主题 → AI → 语音 → 移动端 → 地图 → 实时通信

---

## 项目如何运行（Docker / npm 二选一）

本项目提供 **两条等价运行路径**：开发调试用 **npm**，生产部署用 **Docker**。业务代码同一套，只是「进程怎么起、端口怎么暴露」不同。

| 场景 | 常用命令 | 访问地址 | 说明 |
|------|----------|----------|------|
| **本地开发（PC）** | 根目录 `npm run dev` | 前端 `http://localhost:5173`，后端 `http://localhost:8080` | 前后端分离，Vite 热更新 |
| **手机局域网联调** | 根目录 `npm run mobile:dev` | 终端打印 `http://电脑IP:5173` | 同步 IP + 后端 8080 + Vite `--host 0.0.0.0` |
| **生产 / 服务器** | `npm run docker:up` 或 `docker compose --env-file .env.docker up -d --build` | `http://服务器IP`（默认 80） | Nginx 托管前端并反代 `/api`、`/ws` |
| **停止 Docker** | `npm run docker:down` | — | 不删 Volume 则数据保留 |
| **CI 冒烟** | `npm run docker:smoke` | 本机 `8088` 端口 | 与 GitHub Actions 同一脚本 |

**怎么实现的**：根目录 `package.json` 用 `concurrently` 并发启动 `backend-node` 与 `frontend`；Docker 则用 `docker-compose.yml` 描述 `backend` + `web` 双容器，详见亮点 1。

---

# 亮点 1：Docker 容器化部署

## 1. 是什么

### 定义

**Docker 容器化**：把「程序 + 运行环境 + 启动方式」打成**镜像**，在任何机器上用同一套命令运行，解决「我电脑能跑、服务器不能跑」的环境不一致问题。

### 容器化部署怎么实现（整体链路）

```
开发者提交源码
  ① backend-node/Dockerfile → docker build → Node 镜像（含 SQLite 数据目录）
  ② frontend/Dockerfile 多阶段 → npm run build → dist 打进 Nginx 镜像
  ③ docker-compose.yml 声明 backend + web、Volume、healthcheck、depends_on
  ④ docker compose up --build 启动
       → backend 先起，healthcheck 访问 /api/health
       → backend healthy 后 web(Nginx) 再起
  ⑤ 用户访问 :80 → Nginx 静态页 / 反代 /api、/ws → backend:8080
  ⑥ SQLite 写在 Volume childtrack-data，删容器不删库
```

### 用了哪些文件 / 命令 / 机制

| 类别 | 名称 | 作用 |
|------|------|------|
| **编排** | `docker-compose.yml` | 双服务、环境变量、Volume、`depends_on: service_healthy` |
| **后端镜像** | `backend-node/Dockerfile` | 固定 Node 版本、`npm ci`、非 root 用户 |
| **前端镜像** | `frontend/Dockerfile` | 多阶段：`node:22-alpine` 构建 + `nginx:alpine` 托管 |
| **反向代理** | `deploy/nginx-docker.conf` | `try_files` SPA；`proxy_pass` `/api/`、`/ws/` + Upgrade 头 |
| **权限** | `backend-node/docker-entrypoint.sh` | `chown` 数据目录后 `su-exec node` 启动 |
| **健康检查** | compose `healthcheck` + `wget /api/health` | 保证 API 就绪再开 Nginx |
| **持久化** | Docker Volume `childtrack-data` | SQLite 文件外挂存储 |
| **启动命令** | `docker compose --env-file .env.docker up -d --build` | 一键构建并后台运行 |
| **npm 封装** | 根目录 `npm run docker:up` / `docker:down` | 与 compose 命令等价，便于记忆 |

### 核心概念

| 概念 | 中文解释 |
|------|----------|
| **镜像** | 只读模板，像做好的「自热饭」配方，含系统、依赖、代码 |
| **容器** | 镜像运行起来的实例，像正在吃的那一盒饭 |
| **数据卷 Volume** | 外挂硬盘，删容器不删数据；本项目用来存 SQLite |
| **编排 Compose** | 一份说明书，描述要起几个容器、谁先谁后、端口怎么映射 |
| **健康检查** | 定时问后端「你还活着吗」，活了才让网页容器启动 |
| **反向代理** | 门口接待员：用户只敲 80 端口，静态页自己给，接口转给后端 |

### 生活类比

- 镜像 = 自热饭（菜、饭、加热包固定）  
- 容器 = 你加热正在吃的那一盒  
- 数据卷 = 外置 U 盘存照片，饭盒扔了照片还在  
- 本项目 = **两个盒子**：一个装 Nginx（网页+转发），一个装 Node（业务+数据库）

### 解决什么问题

本地开发正常，上传到服务器可能 Node 版本不对、依赖没装、反代没配、数据库没权限。**根因是环境不一致**；Docker 把环境锁进镜像，换机器只需 `compose up`。

### 与 npm 启动的关系

- **开发**：`npm run dev` / `npm run mobile:dev` — 直接跑 Node + Vite，改代码即时生效  
- **部署**：`npm run docker:up` — 打镜像、起容器，与现网 39.96.41.232 一致  
- 两条路径**不冲突**，同一套源码；Docker 是 npm 构建结果的「打包运行态」

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里做 | 做什么 | 为什么 |
|------|----------|--------|--------|
| 1 | 项目根目录 | 复制 `.env.docker.example` 为 `.env.docker`，填密钥 | 密钥不进 Git，每台机器一份 |
| 2 | `docker-compose.yml` | 定义 `backend`、`web` 两个服务 | 静态与动态分离，安全又好维护 |
| 3 | `backend-node/Dockerfile` | 基于 Node 镜像装依赖、复制源码 | 后端运行环境固定 |
| 4 | `frontend/Dockerfile` | 第一阶段编译前端，第二阶段只留 Nginx+静态文件 | 生产镜像小，不含开发依赖 |
| 5 | `deploy/nginx-docker.conf` | 配置 `/` 静态、`/api` 和 `/ws` 转发 | 浏览器同源访问，不跨域 |
| 6 | `docker-entrypoint.sh` | 启动前把数据目录属主改成 node 用户 | 否则 SQLite 只读会启动失败 |
| 7 | 服务器执行 | `docker compose --env-file .env.docker up -d --build` | 构建并后台启动 |
| 8 | 验证 | `docker compose ps` 两容器 healthy | 确认 API 就绪后再对外提供网页 |

**操作步骤（落地顺序）**：

1. 服务器或本机安装 Docker Engine 与 Compose 插件  
2. 复制 `.env.docker.example` → `.env.docker`，填写 JWT、手机号盐、Spug、高德等密钥  
3. 编写 `backend-node/Dockerfile`：固定 Node 版本、`npm ci`、非 root 用户、`ENTRYPOINT` 指向启动脚本  
4. 编写 `frontend/Dockerfile`：多阶段构建，最终镜像只含 Nginx + `dist` 静态资源  
5. 编写 `deploy/nginx-docker.conf`：配置 `/`、`/api/`、`/ws/` 三条规则  
6. 编写 `docker-compose.yml`：声明双服务、Volume、healthcheck、`depends_on`  
7. 本地或服务器执行 `docker compose --env-file .env.docker up -d --build`  
8. `docker compose ps` 确认两容器 healthy；浏览器访问首页并试登录、聊天  
9. 后续发版：改代码后重复第 7 步，**不要**随意 `down -v` 以免删数据  

### 具体操作

**本地首次部署**

1. 打开终端，进入项目根目录  
2. 执行 `cp .env.docker.example .env.docker`，用编辑器填入 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`PHONE_SALT` 等  
3. 执行 `docker compose --env-file .env.docker up -d --build`，等待构建完成（首次约 3～10 分钟）  
4. 执行 `docker compose ps`，确认 `backend`、`web` 状态均为 **healthy**  
5. 浏览器打开 `http://localhost`（或服务器 IP），应看到登录页  

**验证接口与长连接**

6. 打开开发者工具 → Network，刷新页面，确认静态资源 200  
7. 尝试登录，观察请求走 `http://IP/api/...`（与页面同源，无跨域报错）  
8. 登录后进入聊天，Network 里应出现 `ws://IP/ws/chat` 且状态为 **101 Switching Protocols**  

**服务器发版（不丢数据）**

9. SSH 登录服务器，`git pull` 拉最新代码  
10. 再次执行 `docker compose --env-file .env.docker up -d --build`  
11. **禁止**随意执行 `docker compose down -v`（`-v` 会删 Volume，用户数据丢失）  

**排错**

12. 网页能开、接口 502：先看 `docker compose logs backend`，确认健康检查已通过  
13. 聊天连不上：检查 `deploy/nginx-docker.conf` 中 `/ws/` 是否配置了 Upgrade 头  

### 演示（命令速查）

**Docker Desktop 怎么看状态**

| 界面元素 | 含义 |
|----------|------|
| **绿色圆点** | 容器**正在运行**（你截图里 `childtrack-web`、`childtrack-backend` 两个绿点 = 双容器已起来） |
| **灰色空心圆** | 容器已停止 |
| **Compose 组名 `project-myself`** | 同一 `docker-compose.yml` 拉起的多个服务归为一组 |
| **端口 `8088:80`** | 宿主机 8088 → 容器内 Nginx 80；浏览器访问 `http://localhost:8088` |
| **Actions 列方块图标** | 正在跑的容器显示「停止」；已停的显示「启动」 |

**演示顺序（约 3 分钟）**：讲 `docker-compose.yml` → 执行启动命令 → Docker Desktop 指绿点 → 浏览器开 `http://localhost:8088` → `docker compose ps` 看 healthy。

**首次准备环境（一次性）**

```powershell
# 进入项目根目录
cd d:\zg666\project\project-myself

# 复制环境变量模板
Copy-Item .env.docker.example .env.docker

# 用编辑器打开 .env.docker，至少填写：
# JWT_ACCESS_SECRET、JWT_REFRESH_SECRET、PHONE_SALT（各 ≥32 位）
# HTTP_PORT=8088（Windows 上 80 常被占用，示例默认已是 8088）
# ALLOW_DEV_LOGIN=true（本地演示用虚拟登录，无需真短信）
```

**日常启动 / 验证 / 停止**

```powershell
# 构建镜像并后台启动（= npm run docker:up）
docker compose --env-file .env.docker up -d --build

# 查看容器状态（两容器应为 Up / healthy）
docker compose --env-file .env.docker ps

# 看实时日志
docker compose --env-file .env.docker logs -f

# 健康检查（应返回 code:200）
curl http://localhost:8088/api/health

# 浏览器访问前端
# http://localhost:8088

# 停止容器（不删数据卷，SQLite 保留）
npm run docker:down
# 或：docker compose --env-file .env.docker down
```

**npm 封装（与上面 compose 命令等价）**

| 命令 | 作用 |
|------|------|
| `npm run docker:up` | 构建并启动 |
| `npm run docker:down` | 停止（不删 Volume） |
| `npm run docker:logs` | 跟踪日志 |

**概括**：两个绿点代表 `web`（Nginx+前端）和 `backend`（Node+SQLite）都在跑；对外只暴露 8088，API 和 WebSocket 经 Nginx 反代到内网后端。

### 流程图

**请求路径**：浏览器 → Nginx:80 → 静态页 / 反代 `/api` → backend:8080

![Docker 双容器部署与请求转发](./diagrams/01-docker.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**编排文件定结构** → **Dockerfile 定镜像** → **Nginx 定入口** → **entrypoint 定权限**。  
> 下文每个代码块均标注 **文件路径**（相对项目根目录）。

### 片段 1：编排文件（数据不丢 + 有序启动）

**这段代码在干什么**：用 YAML 描述「要起几个容器、谁先谁后、数据放哪、密钥从哪来」。

**文件路径**：`docker-compose.yml`

```yaml
# docker-compose.yml（节选）
services:
  backend:
  # ── 构建：用 backend-node/Dockerfile 打镜像 ──
    build:
      context: .
      dockerfile: backend-node/Dockerfile
    container_name: childtrack-backend
    restart: unless-stopped          # 服务器重启后容器自动拉起

    environment:
      NODE_ENV: production
      PORT: 8080
      # ${VAR:?提示} 表示变量缺失时 compose 直接报错，避免带着空密钥启动
      JWT_ACCESS_SECRET: ${JWT_ACCESS_SECRET:?请设置 JWT_ACCESS_SECRET}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET:?请设置 JWT_REFRESH_SECRET}
      PHONE_SALT: ${PHONE_SALT:?请设置 PHONE_SALT}
      ALLOW_DEV_LOGIN: ${ALLOW_DEV_LOGIN:-false}   # 生产默认关虚拟登录

    volumes:
      - childtrack-data:/repo/backend-node/data
      # ↑ 命名卷：SQLite 库文件写在这里，删容器不删卷 → 用户数据保留

    expose:
      - '8080'   # 只在内网暴露，不直接映射到宿主机（安全）

    healthcheck:
      # 每 15 秒 wget 一次健康接口，连续 5 次成功才算 healthy
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:8080/api/health']
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 25s   # 刚启动给 25 秒宽限期（数据库初始化）

  web:
    build:
      context: .
      dockerfile: frontend/Dockerfile
      args:
        VITE_AMAP_KEY: ${VITE_AMAP_KEY:-}      # 构建时注入前端环境变量
        VITE_AMAP_SECRET: ${VITE_AMAP_SECRET:-}
    ports:
      - '${HTTP_PORT:-80}:80'   # 唯一对外端口，用户只访问 80

    depends_on:
      backend:
        condition: service_healthy
        # ↑ 关键：必须等 backend 健康检查通过，web 才启动
        #   否则用户打开首页时接口可能还没就绪

volumes:
  childtrack-data:   # 声明命名卷，Docker 统一管理存储路径
```

**逐行要点**：
- `volumes` 把 SQLite 从容器可写层挪到持久卷，更新镜像不会丢用户。
- `healthcheck` 让 Compose 知道「Node 真的在响应」，而不只是「进程启动了」。
- `depends_on: service_healthy` 解决「网页能开、接口全 502」的竞态问题。

---

### 片段 2：前端多阶段构建（镜像瘦身）

**这段代码在干什么**：第一阶段用 Node 编译 React；第二阶段只把 `dist` 静态文件放进 Nginx，生产镜像不含开发依赖。

**文件路径**：`frontend/Dockerfile`

```dockerfile
# frontend/Dockerfile（节选）
# ── 阶段 1：builder — 编译前端 ──
FROM node:22-alpine AS builder
WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci                              # 按 lock 文件装依赖，可复现
COPY frontend/ .
ARG VITE_AMAP_KEY=                      # compose build.args 传入
ARG VITE_AMAP_SECRET=
ENV VITE_AMAP_KEY=$VITE_AMAP_KEY        # Vite 构建时读取
ENV DOCKER_BUILD=1
RUN npm run build                       # 产出 dist/

# ── 阶段 2：runtime — 只留 Nginx + 静态文件 ──
FROM nginx:alpine
COPY deploy/nginx-docker.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/frontend/dist /usr/share/nginx/html
EXPOSE 80
```

**逐行要点**：最终镜像里没有 `node_modules`、没有源码，体积通常只有几十 MB；高德 Key 在**构建时**打进 JS，运行时容器里看不到后端密钥。

---

### 片段 3：Nginx 反向代理（同源 + 长连接）

**这段代码在干什么**：对外只开 80 端口，按 URL 前缀分流到「静态网页 / REST 接口 / WebSocket」。

**文件路径**：`deploy/nginx-docker.conf`

```nginx
# deploy/nginx-docker.conf（节选）
server {
    listen 80;
    root /usr/share/nginx/html;       # 前端 dist 挂载位置
    index index.html;

    # ── 规则 1：单页应用路由 ──
    location / {
        try_files $uri $uri/ /index.html;
        # 用户刷新 /dashboard 时，磁盘上没有 dashboard 文件
        # try_files 找不到就回退到 index.html，由 React Router 接管
    }

    # ── 规则 2：REST API 反代 ──
    location /api/ {
        proxy_pass http://backend:8080/api/;
        # backend = compose 服务名，Docker 内网 DNS 自动解析
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        # 浏览器访问 http://IP/api/... 与 http://IP/ 同源 → 无跨域
    }

    # ── 规则 3：WebSocket 升级 ──
    location /ws/ {
        proxy_pass http://backend:8080/ws/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;      # 告诉后端要升级协议
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 86400;                    # 长连接读超时 24h
        # 不配 Upgrade 头，聊天会在 Nginx 层被掐断
    }
}
```

**逐行要点**：三条 `location` 对应三种流量；`/ws/` 的 Upgrade 头是 WebSocket 能否在 Docker 里工作的关键。

---

### 片段 4：启动前修正数据库权限

**这段代码在干什么**：容器以 root 启动时，先把数据目录属主改成 `node`，再降权运行 Node 进程。

**文件路径**：`backend-node/docker-entrypoint.sh`

```sh
#!/bin/sh
# backend-node/docker-entrypoint.sh
set -e

if [ "$(id -u)" = "0" ]; then
  mkdir -p /repo/backend-node/data          # 确保目录存在
  chown -R node:node /repo/backend-node/data
  # ↑ Volume 挂载后属主常为 root，而 Dockerfile 里 USER node
  #   不改属主则 SQLite 报 readonly database
  exec su-exec node "$@"                    # 降权后执行 CMD（node src/app.js）
fi

exec "$@"                                   # 已是 node 用户则直接执行
```

**逐行要点**：这是 Docker + SQLite 的经典坑；entrypoint 在真正跑业务前把权限理顺。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `docker-compose.yml` | 双服务、数据卷、健康检查、端口 |
| `backend-node/Dockerfile` | 后端镜像构建 |
| `frontend/Dockerfile` | 前端多阶段构建 + Nginx |
| `deploy/nginx-docker.conf` | 静态资源与接口转发 |
| `backend-node/docker-entrypoint.sh` | 数据目录权限 + 降权启动 |
| `deploy/docker-deploy.sh` | 服务器一键部署脚本 |
| `.env.docker` | 密钥与环境变量（不提交 Git） |

---

## 5. 常见疑惑

**问：为什么不前后端塞一个容器？**  
答：可以，但要一个进程管理器同时管 Nginx 和 Node，排错麻烦；拆两个是常见做法。

**问：更新代码数据会丢吗？**  
答：不会。重新 `compose up --build` 即可，只要不删 Volume。

**问：和 PM2 部署冲突吗？**  
答：不冲突，是两条部署路径，生产用 Docker。

---

## 6. 讲解稿（约 2 分钟）

> 第一个亮点是 Docker 容器化。毕设常见问题是本地能跑、服务器不能跑，根因是环境不一致。我把 Node 版本、依赖、Nginx 反代、启动方式都打进镜像，用 Compose 描述两个容器：web 跑 Nginx 对外 80 端口，托管前端并反代接口和长连接；backend 跑 Node 和 SQLite，只在内网暴露。数据库用 Volume 持久化，entrypoint 修正权限，健康检查保证 API 就绪后再开网页。一条命令 `docker compose up` 即可部署，现网 39.96.41.232 两容器均为 healthy。

---

---

# 亮点 2：CI/CD 持续集成与部署

## 1. 是什么

### 定义

**持续集成（CI）**：每次提交代码，云端自动构建并跑测试。  
**持续部署（CD）**：测试通过后自动部署到服务器（本项目为可选）。

### CI/CD 怎么实现（整体链路）

```
git push / PR → main
  ① GitHub Actions 读取 .github/workflows/ci.yml
  ② checkout 代码 → cp .env.docker.example + 注入测试密钥（ALLOW_DEV_LOGIN、8088 端口）
  ③ docker compose up -d --build（与生产同款双容器）
  ④ 循环 curl http://localhost:8088/api/health 直到 code:200
  ⑤ node scripts/docker-smoke.mjs → 19 项 HTTP + WebSocket 冒烟
  ⑥ 任一项失败 → exit 1 → Actions 红叉
  ⑦ if: always() → compose down -v 释放 runner 磁盘
  （可选 CD）CI 全绿 → cd.yml SSH 到服务器 → git fetch + reset + compose up
```

### 用了哪些工具 / 脚本 / 机制

| 类别 | 名称 | 作用 |
|------|------|------|
| **流水线** | GitHub Actions | 云端 Ubuntu runner 自动执行 |
| **配置** | `.github/workflows/ci.yml` | `on: push`、`concurrency` 取消旧任务 |
| **环境** | `.env.docker` + `ALLOW_DEV_LOGIN=true` | CI 无 Spug，用虚拟登录测流程 |
| **构建** | `docker compose up --build` | 与生产相同镜像构建方式 |
| **健康等待** | shell 循环 `curl` + `grep code:200` | 构建成功 ≠ 服务可用 |
| **冒烟** | `scripts/smoke-test.mjs` | 真实 `fetch` + WebSocket 测 19 项 |
| **CI 入口** | `scripts/docker-smoke.mjs` | 设 `API_BASE=8088` 后 import 主脚本 |
| **npm** | `npm run docker:smoke` | 本地复现 CI 冒烟 |
| **（可选）CD** | `.github/workflows/cd.yml` + SSH Secrets | 自动部署到服务器 |

### 核心概念

| 概念 | 中文解释 |
|------|----------|
| **GitHub Actions** | 代码托管平台自带的「云端流水线工人」 |
| **工作流 YAML** | 描述何时触发、跑哪些步骤的配置文件 |
| **冒烟测试** | 不测每个细节，只测主流程通不通（登录、聊天、地图等） |
| **绿勾/红叉** | 流水线成功或失败的可视化结果 |

### 生活类比

- CI = 工厂质检：零件下线先量尺寸  
- CD = 质检合格自动发货  
- 冒烟测试 = 点根烟看有没有着火——核心功能能不能跑

### 解决什么问题

改一行代码以为没问题，push 后服务器才崩。CI 在合并前用**与生产相同的 Docker** 自动验证，失败就红叉，不能假装通过。

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里做 | 做什么 | 为什么 |
|------|----------|--------|--------|
| 1 | `.github/workflows/ci.yml` | 写 `on: push: branches: [main]` | 推主分支就自动验 |
| 2 | CI 脚本里 | 复制 `.env.docker.example`，写入测试密钥 | CI 没有真短信，要开虚拟登录 |
| 3 | CI 脚本里 | `docker compose up -d --build` | 与生产同一套构建 |
| 4 | CI 脚本里 | 循环 curl 健康接口直到 200 | 构建成功不等于服务可用 |
| 5 | `scripts/docker-smoke.mjs` | 跑 19 项 HTTP/WebSocket 测试 | 真实调接口，失败 exit 1 |
| 6 | CI 末尾 | `compose down -v` 释放资源 | 不占云端磁盘 |
| 7 | （可选）`cd.yml` | CI 成功后 SSH 到服务器部署 | 减少手工上传失误 |

**操作步骤（落地顺序）**：

1. 在仓库创建 `.github/workflows/ci.yml`，配置 push/PR 触发条件  
2. 在 CI 里写「准备环境」步骤：`cp .env.docker.example` 并追加测试用密钥、`ALLOW_DEV_LOGIN=true`、`HTTP_PORT=8088`  
3. 写「构建启动」步骤：`docker compose --env-file .env.docker up -d --build`  
4. 写「等待健康」步骤：循环 `curl` `/api/health` 直到返回 200  
5. 编写 `scripts/docker-smoke.mjs`（可基于 `smoke-test.mjs` 改端口），覆盖 19 项用例  
6. CI 里调用 `node scripts/docker-smoke.mjs`，失败则流水线标红  
7. 末尾加 `compose down -v`（`if: always()`），释放 runner 资源  
8. （可选）新建 `cd.yml`，CI 成功后 SSH 到服务器执行 `git fetch` + `compose up --build`  
9. （可选）在 GitHub 仓库 Settings → Secrets 配置 `DEPLOY_HOST`、`DEPLOY_USER`、`DEPLOY_SSH_KEY`  
10. 日常开发：push 到 main 后打开 Actions 页查看绿勾/红叉  

### 具体操作

**触发 CI**

1. 本地改完代码，`git add` + `git commit` + `git push origin main`  
2. 打开 GitHub 仓库 → **Actions** 标签页  
3. 找到最新一条 **CI** 工作流，点击进入查看实时日志  

**对照日志逐步核对**

4. 步骤 **Prepare env for CI**：确认生成了 `.env.docker` 且含 `ALLOW_DEV_LOGIN=true`、`HTTP_PORT=8088`  
5. 步骤 **Build and start containers**：确认 `docker compose up --build` 成功  
6. 步骤 **Wait for backend health**：确认循环 curl 直到 `http://localhost:8088/api/health` 返回 `code:200`  
7. 步骤 **Smoke test**：确认 `node scripts/docker-smoke.mjs` 输出 19 项 ✓  
8. 步骤 **Tear down**：确认无论成败都执行了 `compose down -v`  

**本地复现冒烟（可选）**

9. 本机执行 `npm run docker:smoke`（或 `node scripts/docker-smoke.mjs`）  
10. 与 CI 使用同一套脚本，本地绿 = 云端大概率也绿  

**判断结果**

11. Actions 显示 **绿勾** → 本次提交已通过「生产同款 Docker + 全量冒烟」  
12. 显示 **红叉** → 点开失败步骤，看是构建失败、健康超时还是某一冒烟用例 ✗  

**（可选）CD 自动部署**

13. 配置 `cd.yml` 与 GitHub Secrets（`DEPLOY_HOST` 等）  
14. CI 全绿后，SSH 到服务器自动 `git fetch` + `reset` + `compose up --build`  

### 演示（命令速查）

**两种演示方式**

| 方式 | 适用场景 | 怎么做 |
|------|----------|--------|
| **A. GitHub Actions** | 有网、已 push 过 | 打开仓库 **Actions** → 点最新 **CI** 绿勾 → 逐步展开 6 个 Step 日志 |
| **B. 本地复现 CI** | 现场不能开 GitHub | 在终端跑下面精简版命令，与云端同一套脚本 |

**已配好 `.env.docker` 时的精简版（现场常用）**

```powershell
cd d:\zg666\project\project-myself
npm run docker:up
npm run docker:smoke
docker compose --env-file .env.docker down -v
```

**触发云端 CI（推送前做，现场只展示绿勾，不要临时 push 干等）**

```powershell
git add .
git commit -m "chore: trigger CI"
git push origin main
# 然后打开 GitHub → Actions 查看流水线（约 10～20 分钟）
```

**本地命令与 Actions 步骤对照**

| GitHub Actions Step | 本地等价命令 |
|---------------------|--------------|
| Prepare env for CI | `Copy-Item .env.docker.example .env.docker` + 写入测试密钥 |
| Build and start containers | `npm run docker:up` |
| Wait for backend health | `curl http://localhost:8088/api/health` |
| Smoke test | `npm run docker:smoke` |
| Tear down | `docker compose --env-file .env.docker down -v` |

**冒烟通过时长什么样**：终端输出多行 `✓`（健康检查、虚拟登录、绑定、位置、WebSocket 聊天、Token 刷新等），最后 summary 全绿；任一项 `✗` 则 exit 1，CI 会标红叉。

**概括（CI）**：push 后云端用和生产相同的 `docker compose` 起容器，等 health 200，再跑 `smoke-test.mjs` 共 19 项；本地 `npm run docker:smoke` 是同一脚本，绿勾代表「按生产方式已验过一遍」。

**CD 演示（持续部署，可选）**

| 方式 | 适用场景 | 怎么做 |
|------|----------|--------|
| **C. GitHub Actions CD** | 已配 Secrets | Actions → **CD** 工作流 → 点开 Deploy via SSH 日志 |
| **D. 手动触发 CD** | 演示自动部署 | Actions → CD → **Run workflow** → 选 main |
| **E. 服务器等价命令** | 未配 Secrets | SSH 登录服务器，执行下面 bash 命令（与 `cd.yml` 内 script 一致） |

**CD 和 CI 的关系**

```
push main → CI 绿勾 → 自动触发 CD（workflow_run）
              ↓
SSH 连服务器 → git fetch + reset 到 CI 那次 commit → docker compose up --build → curl health
              ↓
现网可访问（如 http://39.96.41.232）
```

**GitHub Secrets（启用 CD 前在仓库 Settings → Secrets 配置）**

| Secret | 含义 | 示例 |
|--------|------|------|
| `DEPLOY_HOST` | 服务器 IP | `39.96.41.232` |
| `DEPLOY_USER` | SSH 用户名 | `root` |
| `DEPLOY_SSH_KEY` | SSH 私钥全文 | `-----BEGIN OPENSSH PRIVATE KEY-----...` |
| `DEPLOY_SSH_PORT` | 可选，SSH 端口 | 默认 `22` |
| `DEPLOY_PATH` | 可选，项目目录 | 默认 `/opt/childtrack` |

**未配 `DEPLOY_HOST` 时**：CD 工作流会输出 notice「跳过 CD」，**不影响 CI 绿勾**。可向老师说明：CI 已完整实现，CD 配置文件 `cd.yml` 已写好，配 Secrets 即可一键部署。

**服务器上 CD 等价命令**

```bash
cd /opt/childtrack   # 或你的 DEPLOY_PATH

git fetch origin
git reset --hard <本次要部署的 commit SHA>

docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps

HTTP_PORT=$(grep -E '^HTTP_PORT=' .env.docker | cut -d= -f2 || echo 80)
curl -sf "http://127.0.0.1:${HTTP_PORT}/api/health"
```

**Windows 手工部署（与 CD 不冲突，开发期常用）**

```powershell
# 本机上传代码到服务器
.\deploy\upload-from-windows.ps1 -Server root@39.96.41.232

# SSH 登录服务器后一键部署
bash deploy/docker-deploy.sh
```

**概括（CD）**：CI 负责「验能不能部署」，CD 负责「验过了就自动上去」；现网 `http://39.96.41.232` 两容器 healthy 即是部署结果。

### 流程图

![CI/CD 流水线：push → Docker 构建 → 健康检查 → 冒烟 → 清理](./diagrams/02-cicd.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**触发条件** → **准备与生产一致的环境** → **等健康** → **冒烟断言** → **无论成败都清理**。

### 片段 1：触发与并发控制

**这段代码在干什么**：定义「什么时候跑 CI」以及「同一分支连续 push 时怎么处理」。

**文件路径**：`.github/workflows/ci.yml`

```yaml
# .github/workflows/ci.yml（节选）
name: CI

on:
  push:
    branches: [main, master]       # 推主分支 → 自动验
  pull_request:
    branches: [main, master]       # PR 合并前也验，防止坏代码进 main

concurrency:
  group: ci-${{ github.ref }}      # 同一分支共用一个「并发组」
  cancel-in-progress: true         # 新 push 来了就取消还在跑的旧任务
  # 场景：你 1 分钟内 push 了 3 次，只跑最后一次，省 runner 时间

jobs:
  docker-smoke:
    runs-on: ubuntu-latest         # GitHub 提供的 Ubuntu 虚拟机
    timeout-minutes: 30            # 超时自动失败，防止卡死
```

**逐行要点**：`concurrency` 避免「第 1 次 push 的 CI 还在跑、第 3 次已经 merge」时资源浪费；可说「只验证最新代码」。

---

### 片段 2：准备与生产一致的测试环境

**这段代码在干什么**：在 runner 上生成 `.env.docker`，用和生产相同的 compose 启动，但打开虚拟登录、换端口。

**文件路径**：`.github/workflows/ci.yml`（Prepare env / Build 步骤）

```yaml
      - name: Prepare env for CI
        run: |
          cp .env.docker.example .env.docker
          cat >> .env.docker << EOF
          JWT_ACCESS_SECRET=ci-test-access-secret-32chars-min
          JWT_REFRESH_SECRET=ci-test-refresh-secret-32chars-min
          PHONE_SALT=ci-test-phone-salt
          ALLOW_DEV_LOGIN=true          # CI 无 Spug 短信，必须开虚拟登录
          HTTP_PORT=8088                # 避开 runner 上可能占用的 80 端口
          PUBLIC_URL=http://localhost:8088
          DEEPSEEK_API_KEY=${{ secrets.DEEPSEEK_API_KEY }}
          EOF

      - name: Build and start containers
        run: docker compose --env-file .env.docker up -d --build
        # 与服务器部署命令一致，保证「CI 绿 = 生产能起」
```

**逐行要点**：密钥用 CI 专用测试值，不泄露真密钥；`ALLOW_DEV_LOGIN=true` 让冒烟脚本能走登录流程而不真发短信。

---

### 片段 3：等待健康（构建成功 ≠ 服务可用）

**这段代码在干什么**：循环访问健康接口，确认后端真的在响应，再跑功能测试。

**文件路径**：`.github/workflows/ci.yml`（Wait for backend health 步骤）

```yaml
      - name: Wait for backend health
        run: |
          for i in $(seq 1 40); do
            if curl -sf http://localhost:8088/api/health | grep -q '"code":200'; then
              echo "Backend healthy"
              exit 0
            fi
            echo "Waiting... ($i/40)"
            sleep 3
          done
          docker compose --env-file .env.docker logs   # 失败时打印日志便于排错
          exit 1
```

**逐行要点**：`compose up` 返回只代表容器起了，SQLite 初始化、迁移可能还要几秒；不等待就直接冒烟会偶发失败。

---

### 片段 4：冒烟测试与清理

**这段代码在干什么**：用脚本像真实用户一样调接口；结束后销毁容器释放 runner 磁盘。

**文件路径**：`.github/workflows/ci.yml` + `scripts/docker-smoke.mjs` + `scripts/smoke-test.mjs`

```yaml
      - name: Smoke test
        run: node scripts/docker-smoke.mjs
        env:
          SKIP_AI_TEST: ${{ secrets.DEEPSEEK_API_KEY != '' && '0' || '1' }}
          # 没配 DeepSeek 密钥时跳过 AI 用例，其余 18 项仍要过

      - name: Tear down
        if: always()    # 无论冒烟成功还是失败，都要清理
        run: docker compose --env-file .env.docker down -v
```

**`docker-smoke.mjs` → `smoke-test.mjs` 内部逻辑（节选，带注释）**：

**文件路径**：`scripts/docker-smoke.mjs`、`scripts/smoke-test.mjs`

```javascript
// docker-smoke.mjs 只做一件事：把端口改成 8088 再 import 主脚本
process.env.API_BASE = process.env.API_BASE || 'http://localhost:8088/api';
await import('./smoke-test.mjs');

// smoke-test.mjs 核心思路
const BASE = process.env.API_BASE || 'http://localhost:8080/api';

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(ok ? `✓ ${name}` : `✗ ${name}`);
}

async function login(phone, role) {
  const { status, json } = await req('POST', '/auth/dev-login', { body: { phone, role } });
  // CI 里 ALLOW_DEV_LOGIN=true，不走真实短信
  if (status !== 200) throw new Error('dev-login failed');
  return json.data;  // 含 accessToken、refreshToken
}

// 典型用例链：健康检查 → 双角色 dev-login → 绑定 → 位置 → WebSocket 聊天 → AI（可选）
// 末尾若有 ✗，process.exit(1) → GitHub Actions 红叉
```

**逐行要点**：冒烟不是「编译过了就行」，而是**真实 HTTP + WebSocket**；`exitCode = 1` 会让 GitHub Actions 显示失败，可点开日志逐项展示。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `.github/workflows/ci.yml` | 持续集成流水线 |
| `.github/workflows/cd.yml` | 可选的持续部署 |
| `scripts/smoke-test.mjs` | 本地/服务器冒烟（8080） |
| `scripts/docker-smoke.mjs` | CI 用冒烟（8088） |

---

## 5. 常见疑惑

**问：绿勾是不是假的？**  
答：不是。脚本真实发 HTTP 和 WebSocket，失败会标红，可点开日志看每一项。

**问：CD 和 Windows 上传脚本冲突吗？**  
答：不冲突，可以 scp 上传，也可以配 CD 自动部署。

---

## 6. 讲解稿（约 2 分钟）

> 第二个亮点是 CI/CD。我在 GitHub Actions 配置流水线：每次 push 到 main，云端自动 Docker 构建、等待健康检查、跑 19 项冒烟，覆盖双角色登录、绑定、位置、聊天和 AI。失败则红叉，保证可部署性。CD 在 CI 通过后可选 SSH 自动部署；可展示 Actions 绿色记录作为自动化测试证据。

---

---

# 亮点 3：认证与授权（短信登录 + 双令牌）

> **一条链路**讲：短信证明身份 → 登录发双令牌 → 日常访问 → 过期刷新 → 登出吊销。

## 1. 是什么

### 定义

**认证**：证明「你是谁」。本项目用手机号+短信验证码，适合儿童不必记密码。  
**授权**：证明「你能干什么」。登录后发**令牌**，后续接口和聊天都带令牌访问；按「家长/儿童」角色区分权限。

### 认证授权怎么实现（整体链路）

```
【进门 — 短信】
  ① POST /api/auth/sms/send → smsService.generateCode + Spug HTTPS 发码
  ② 验证码存内存 Map（冷却 60s、错误 5 次锁定）
  ③ POST /api/auth/login → verifyCode → loginOrRegisterByPhone
  ④ phoneEncrypt 哈希入库，同一手机号+角色 = 独立账号

【进门之后 — 双令牌 JWT】
  ⑤ jwt.generateTokenPair → access（2h）+ refresh（7d），双密钥、payload.type 区分
  ⑥ tokenService.registerRefreshSession → refresh 哈希写入 refresh_sessions 表
  ⑦ 日常请求 → middleware authenticate 验 Bearer accessToken → req.user
  ⑧ authorize('PARENT'|'CHILD') 限制接口角色

【无感刷新 / 登出】
  ⑨ 前端 request.ts 拦截 401 → POST /api/auth/refresh → 更新 localStorage → 重试原请求
  ⑩ chatWs.ensureConnected 用新 token 重连 WebSocket
  ⑪ POST /api/auth/logout → 吊销 refresh 会话 + 前端清本地
```

### 用了哪些 API / 模块 / 库

| 环节 | 文件 / API | 作用 |
|------|------------|------|
| **发码** | `smsService.js`、`crypto.randomInt` | 6 位安全随机码 |
| **短信** | Spug 推送助手 HTTPS GET | 生产发真实短信 |
| **登录** | `routes/auth.js`：`/sms/send`、`/login`、`/refresh`、`/logout` | 认证 REST 入口 |
| **手机号** | `phoneEncrypt.js` 哈希 + 后四位展示 | 不明文存库 |
| **JWT** | `jsonwebtoken` + `jwt.js` | `sign` / `verify`，accessSecret ≠ refreshSecret |
| **会话** | `tokenService.js` + `refresh_sessions` 表 | 刷新轮转、登出吊销 |
| **鉴权** | `middleware/auth.js` 的 `authenticate`、`authorize` | 业务路由保护 |
| **前端** | `request.ts` Axios 拦截器 + `AuthContext` 分角色存 token | 自动带证、401 排队刷新 |
| **虚拟登录** | `POST /auth/dev-login`（`ALLOW_DEV_LOGIN`） | 开发/CI 无短信 |

### 核心概念

| 概念 | 中文解释 |
|------|----------|
| **短信验证码** | 6 位数字，证明手机号在你手里；经 Spug 发到手机 |
| **令牌 Token** | 登录后发的加密「通行证」，代替反复验短信 |
| **JWT** | 一种**轻量级身份令牌**格式：把用户编号、角色、过期时间等放进一段字符串，并用服务器密钥**签名**，防止篡改 |
| **访问令牌 Access** | 短期通行证（约 2 小时），每次调接口、连聊天都带它 |
| **刷新令牌 Refresh** | 长期兑换券（约 7 天），**只用来换新的访问令牌**，不直接调业务接口 |
| **双令牌** | 短期+长期两张证：既不用每次发短信，又能在泄露时缩小风险、支持登出作废 |
| **刷新轮转** | 每次换证时旧刷新令牌立即作废，偷了旧证也用不了 |
| **会话表** | 数据库存刷新令牌的哈希，支持登出吊销 |

### 生活类比（进小区）

1. 短信码 = 门卫发一次性密码，证明你是业主  
2. 登录成功 = 发**门禁手环**（访问令牌）+ **兑换券**（刷新令牌）  
3. 平时 = 只刷手环，不用每天收短信  
4. 手环过期 = 前台自动用兑换券换新手环，用户无感  
5. 登出 = 挂失兑换券，偷了也作废  

### JWT 是什么（必讲一句）

**JWT（JSON Web 令牌）** 是通行证的**数据格式**：分三段——头、载荷、签名。载荷里明文可见用户编号和角色，但**改一个字签名就对不上**，服务器会拒绝。所以防篡改、不防被偷看，故访问令牌要短期。

### 双令牌是什么（必讲一句）

若只有一张 7 天有效的证，被偷后攻击者能用很久。  
**双令牌**：访问令牌短期、刷新令牌长期且仅能换证；刷新令牌在数据库登记哈希，可登出吊销、每次刷新作废旧的。

---

## 2. 实现流程与操作步骤

| 阶段 | 在哪里做 | 做什么 | 为什么 |
|------|----------|--------|--------|
| **发码** | `smsService.js` | 随机 6 位码，调 Spug 发送，存内存表 | 证明手机号主人；60 秒冷却、5 次错误锁定 |
| **登录** | `auth.js` | 校验验证码 → 按手机号哈希+角色查或注册用户 | 同一手机号可当家长或儿童两个账号 |
| **签发** | `jwt.js` + `tokenService.js` | 生成访问+刷新令牌，刷新令牌哈希入库 | 进入无状态+可吊销体系 |
| **日常访问** | `middleware/auth.js` | 从请求头取访问令牌，验签后挂 `req.user` | 业务接口知道当前是谁 |
| **过期刷新** | `request.ts` | 收到 401 时用刷新令牌调 `/auth/refresh`，重试原请求 | 用户不用反复登录 |
| **登出** | `auth.js` | 刷新令牌标记吊销，前端清本地存储 | 主动作废长期证 |

**操作步骤（落地顺序）**：

1. 后端安装 `jsonwebtoken` 包，配置双密钥环境变量  
2. 写 `smsService.js` 发码、验码  
3. 写 `jwt.js` 生成与验证，载荷里加 `type` 区分访问/刷新  
4. 写 `tokenService.js` 和 `refresh_sessions` 表  
5. 写 `auth.js` 四个接口：发码、登录、刷新、登出  
6. 业务路由前加 `authenticate` 中间件  
7. 前端 `request.ts` 拦截器自动带令牌、处理 401  
8. 登录页对接发码与登录，令牌按角色分 key 存本地  

### 具体操作

**短信登录（生产环境）**

1. 打开 `http://39.96.41.232`，选择角色（家长 / 儿童）  
2. 输入手机号 → 点「获取验证码」→ 手机收到 6 位短信  
3. 输入验证码 → 点「登录」→ 进入对应 Dashboard  
4. 开发者工具 → Application → localStorage，应看到 `parent_accessToken` / `child_accessToken` 等（按角色分 key）  

**虚拟登录（开发 / CI，无短信）**

5. 确保 `.env.docker` 中 `ALLOW_DEV_LOGIN=true`  
6. 调用 `POST /api/auth/dev-login`，body `{ "phone": "13800000001", "role": "PARENT" }`  
7. 响应中拿到 `accessToken`、`refreshToken`，后续请求头带 `Authorization: Bearer <accessToken>`  

**日常访问（自动，无需手工）**

8. 打开任意需登录页面，Network 里每个 `/api` 请求应自动带 `Authorization` 头  
9. 正常使用 2 小时内无需再收短信  

**验证无感刷新**

10. 开发者工具手动删掉 localStorage 中的 `accessToken`（保留 `refreshToken`）  
11. 刷新页面或点任意功能（如地图、聊天）  
12. 应自动调 `/api/auth/refresh` 并重试原请求，用户不被踢回登录页  
13. 同时 WebSocket 会用新 token 重连（`chatService.ensureConnected`）  

**登出**

14. 点退出 → 前端调 `POST /api/auth/logout` 并清除本地令牌  
15. 再次访问受保护接口应返回 401  

**同一手机号双角色**

16. 用同一手机号分别以「家长」「儿童」登录 → 得到两个独立账号（`phone_hash + role` 联合唯一）  

### 流程图

**登录链路**（短信 → 验码 → 签发双令牌）：

![短信登录流程](./diagrams/03-sms-login.png)

**令牌刷新与登出**：

![双令牌刷新轮转与登出](./diagrams/05-dual-token.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**发码验码** → **登录查/建用户** → **签发双令牌** → **中间件验签** → **前端 401 无感刷新**。

### 片段 1：安全随机发码与验码（`smsService.js`）

**这段代码在干什么**：生成 6 位验证码、调 Spug 发短信、在内存里记码和限频状态；登录时再验码。

**文件路径**：`backend-node/src/services/smsService.js`

```javascript
// backend-node/src/services/smsService.js（节选）
const crypto = require('crypto');
const codeStore = new Map();           // key=手机号, value={ code, expireAt, sentAt, failCount }
const MAX_VERIFY_ATTEMPTS = 5;         // 连续错 5 次 → 锁定，须重新发码

function generateCode() {
  // crypto.randomInt 是密码学安全随机数，比 Math.random 难被暴力猜中
  return String(crypto.randomInt(100000, 1000000));  // 100000~999999
}

async function sendVerificationCode(phone) {
  cleanExpired();                      // 先清理过期条目，防 Map 无限涨

  const existing = codeStore.get(phone);
  if (existing) {
    const elapsed = Date.now() - existing.sentAt;
    if (elapsed < config.sms.cooldownSeconds * 1000) {
      // 60 秒冷却：防止短信轰炸
      return { success: false, message: `请${wait}秒后再试` };
    }
  }

  const code = generateCode();
  if (config.spug.templateId) {
    await sendSmsViaSpug(phone, code); // 生产：HTTPS 调 Spug 推送助手
  } else if (process.env.NODE_ENV === 'production') {
    return { success: false, message: '短信服务未配置' };
  } else {
    console.warn('[DEV] SMS code:', code);  // 开发：控制台打印，接口返回 devCode
  }

  codeStore.set(phone, {
    code,
    expireAt: Date.now() + config.sms.expireSeconds * 1000,  // 通常 5 分钟有效
    sentAt: Date.now(),
    failCount: 0,
  });
  return { success: true, message: '验证码已发送' };
}

async function verifyCode(phone, inputCode) {
  const entry = codeStore.get(phone);
  if (!entry) return 'invalid';
  if (Date.now() > entry.expireAt) { codeStore.delete(phone); return 'expired'; }
  if (entry.failCount >= MAX_VERIFY_ATTEMPTS) return 'locked';
  if (entry.code === inputCode) { codeStore.delete(phone); return 'ok'; }  // 验对即删，防重用
  entry.failCount++;
  return entry.failCount >= MAX_VERIFY_ATTEMPTS ? 'locked' : 'invalid';
}
```

**逐行要点**：验证码不落库、只在内存，适合「一次性、短时效」场景；冷却 + 错误锁定是防刷的两道闸。

---

### 片段 2：登录查/建用户并签发双令牌（`auth.js`）

**这段代码在干什么**：验证码通过后，按「手机号哈希 + 角色」查找或创建用户，然后签发令牌并把刷新令牌登记入库。

**文件路径**：`backend-node/src/routes/auth.js`

```javascript
// backend-node/src/routes/auth.js（节选）
const { encryptPhone, getPhoneTail } = require('../utils/phoneEncrypt');

function issueTokensForUser(user) {
  const tokens = generateTokenPair(user);           // 同时生成 access + refresh
  tokenService.registerRefreshSession(
    user.id,
    tokens.refreshToken,                          // 只存 refresh 的哈希，不存明文
    getRefreshExpiresAt(tokens.refreshToken)
  );
  return tokens;                                  // 明文令牌只在这一刻返回给前端
}

function loginOrRegisterByPhone(phone, role) {
  const phoneHash = encryptPhone(phone);          // 手机号不明文入库
  const phoneTail = getPhoneTail(phone);          // 只留后四位用于展示 ***1234

  // 同一手机号 + 不同角色 = 两条独立用户（家长账号、儿童账号）
  let user = db.prepare(
    'SELECT * FROM users WHERE phone_hash = ? AND role = ?'
  ).get(phoneHash, role);

  if (!user) {
    const nickname = (role === 'PARENT' ? '家长' : '宝贝') + phoneTail;
    db.prepare(
      'INSERT INTO users (phone_hash, phone_tail, nickname, role) VALUES (?, ?, ?, ?)'
    ).run(phoneHash, phoneTail, nickname, role);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }

  const tokens = issueTokensForUser(user);
  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: { ... } };
}
```

**逐行要点**：`phone_hash + role` 联合唯一是「一机双角色」的基础；`registerRefreshSession` 让登出和刷新轮转有据可查。

---

### 片段 3：双密钥、双类型 JWT（`jwt.js`）

**这段代码在干什么**：用两套密钥签发两种令牌，载荷里用 `type` 区分，验证时互相不能混用。

**文件路径**：`backend-node/src/utils/jwt.js`

```javascript
// backend-node/src/utils/jwt.js（节选）
function generateAccessToken(user) {
  return jwt.sign(
    { userId: user.id, role: user.role, nickname: user.nickname, type: 'access' },
    config.jwt.accessSecret,                      // 密钥 A，约 2 小时过期
    { expiresIn: config.jwt.accessExpiresIn }
  );
}

function generateRefreshToken(user) {
  return jwt.sign(
    { userId: user.id, type: 'refresh', jti: crypto.randomUUID() },  // jti 用于会话唯一标识
    config.jwt.refreshSecret,                     // 密钥 B，约 7 天过期
    { expiresIn: config.jwt.refreshExpiresIn }
  );
}

function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret);
    if (payload.type !== 'access') return null;   // 拿 refresh 令牌调业务 → 拒绝
    return payload;
  } catch { return null; }                        // 过期或签名不对 → null → 上层返回 401
}
```

**逐行要点**：访问令牌带 `role` 供授权；刷新令牌信息最小化；`type` + 双密钥防止「长期证冒充短期证」。

---

### 片段 4：接口鉴权中间件（`middleware/auth.js`）

**这段代码在干什么**：每个受保护的路由前挂 `authenticate`，从请求头取 Bearer 令牌并挂到 `req.user`。

**文件路径**：`backend-node/src/middleware/auth.js`

```javascript
// backend-node/src/middleware/auth.js（节选）
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ code: 401, message: '未登录', data: null });
  }

  const payload = verifyAccessToken(token);       // 验签 + 检查 type === 'access'
  if (!payload) {
    return res.status(401).json({ code: 401, message: '令牌无效或已过期', data: null });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  if (!user) {
    return res.status(401).json({ code: 401, message: '用户不存在', data: null });
  }

  req.user = user;                                // 后续路由直接用 req.user.id / .role
  next();
}
```

**逐行要点**：业务路由只写 `authenticate, authorize('CHILD')`，不用每个接口重复解析 JWT。

---

### 片段 5：401 无感刷新与并发排队（`request.ts`）

**这段代码在干什么**：Axios 响应拦截器发现 401 时，自动用 refresh 换证并重发原请求；多个请求同时 401 只刷新一次。

**文件路径**：`frontend/src/utils/request.ts`

```typescript
// frontend/src/utils/request.ts（节选，已简化注释）
let isRefreshing = false;
let pendingQueue: Array<{ resolve: (t: string) => void; reject: (e: unknown) => void }> = [];

request.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  const { token } = getAuthConfig();              // 按当前标签页角色取 token
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

request.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status !== 401 || originalRequest._retried) {
      return Promise.reject(error);
    }

    // 登录/刷新接口本身 401 → 凭证彻底失效，清本地并 reload
    if (originalRequest.url?.includes('/auth/login') ||
        originalRequest.url?.includes('/auth/refresh')) {
      clearAuth(role);
      return Promise.reject(error);
    }
    originalRequest._retried = true;              // 防止同一请求无限重试

    if (isRefreshing) {
      // 已有请求在刷新 → 当前请求入队，等新 token 后统一重发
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
    const refreshToken = localStorage.getItem(getAuthStorageKey(role, 'refreshToken'));
    try {
      const res = await axios.post(`${getApiBaseUrl()}/auth/refresh`, { refreshToken });
      const newAccessToken = res.data?.data?.accessToken;
      const newRefreshToken = res.data?.data?.refreshToken;
      localStorage.setItem(getAuthStorageKey(role, 'accessToken'), newAccessToken);
      if (newRefreshToken) {
        localStorage.setItem(getAuthStorageKey(role, 'refreshToken'), newRefreshToken);
      }
      chatWs.ensureConnected(newAccessToken);     // WebSocket 也要用新令牌重连
      processQueue(newAccessToken);               // 唤醒排队中的请求
      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return request(originalRequest);            // 重发最初失败的那个请求
    } catch {
      clearAuth(role);
      return Promise.reject(error);
    } finally {
      isRefreshing = false;
    }
  }
);
```

**逐行要点**：业务页面只调 `request.post('/api/...')`，不用手写刷新；`pendingQueue` 是常问的「并发 401 怎么办」的标准答案。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `smsService.js` | 发码、验码、限频 |
| `phoneEncrypt.js` | 手机号哈希入库 |
| `routes/auth.js` | 发码/登录/刷新/登出路由 |
| `jwt.js` | 双令牌生成与验证 |
| `tokenService.js` | 会话登记、吊销、轮转 |
| `middleware/auth.js` | 接口鉴权 |
| `request.ts` | 前端自动带令牌、401 刷新 |
| `LoginPage.tsx` | 登录界面 |

---

## 5. 常见疑惑

**问：短信和双令牌为什么要一起讲？**  
答：短信解决「第一次证明身份」；令牌解决「之后怎么安全、省事地访问」，是一条链。

**问：同一手机号能既当家长又当儿童吗？**  
答：可以，手机号哈希+角色联合唯一，两条用户记录。

**问：刷新令牌被盗怎么办？**  
答：登出吊销；每次刷新旧证作废；访问令牌短期减小窗口。

---

## 6. 讲解稿（约 4 分钟）

> 第三个亮点是认证与授权。儿童不适合记密码，我用手机号加短信验证码，经 Spug 发出，内存存码并限频锁定。登录成功后签发双令牌：JWT 是带签名的轻量身份令牌；访问令牌短期用于接口和聊天，刷新令牌长期仅用于换证，且刷新令牌哈希入库支持吊销和轮转。日常请求带访问令牌，过期时前端拦截器自动刷新并重试，聊天同步重连。登出时吊销刷新令牌。手机号哈希存储，生产关闭虚拟登录。短信与双令牌是一条完整认证链路。

---

---

# 亮点 4：国际化与主题切换

## 1. 是什么

### 定义

**国际化（i18n）**：界面中英文切换，文案与代码分离。  
**主题切换**：亮/暗模式、自定义主题色，刷新后保持。

### 国际化与主题怎么实现（整体链路）

```
【语言 i18n】
  ① main.tsx import './i18n' → i18next.init 加载 zh-CN.json / en-US.json
  ② getInitialLang 读 localStorage(app_lang) 或 navigator.language
  ③ 页面 useTranslation().t('键') 取文案 → 切换语言 React 重渲染
  ④ useAntdLocale → ConfigProvider locale 同步 Ant 分页/日期中英文
  ⑤ ThemeSettings 调 setAppLanguage → localStorage + i18n.changeLanguage

【主题 Theme】
  ⑥ ThemeProvider 读 localStorage(themeMode / themePrimaryColor)
  ⑦ setIsDark → document.documentElement data-theme + Ant darkAlgorithm
  ⑧ setPrimaryColor → CSS 变量 --color-primary + ConfigProvider token
  ⑨ 地图/聊天等非 Ant 区域读 CSS 变量，与 Ant 组件同色
```

### 用了哪些库 / API / 组件

| 类别 | 名称 | 作用 |
|------|------|------|
| **i18n 核心** | `i18next` + `react-i18next` | 文案资源、`useTranslation`、`changeLanguage` |
| **文案文件** | `i18n/locales/zh-CN.json`、`en-US.json` | 键值对，改文案不改 TSX |
| **初始化** | `i18n/index.ts` 的 `init`、`setAppLanguage` | 启动加载 + 持久化 |
| **Ant 语言** | `antd/locale/zh_CN`、`en_US` + `useAntdLocale` | 分页「条/页」等与界面语言一致 |
| **主题状态** | `store/ThemeContext.tsx` | `isDark`、`primaryColor` Context |
| **Ant 主题** | `ConfigProvider` 的 `theme.algorithm`、`token.colorPrimary` | 按钮/链接/表单随主题变 |
| **全局 CSS** | `document.documentElement` 的 `data-theme`、CSS 变量 | 地图 Marker 气泡、聊天等非 Ant 区域 |
| **入口 UI** | `components/ThemeSettings.tsx` | 齿轮统一切换语言/明暗/色板 |
| **（可选）** | `i18n/translateApi.ts` | 后端中文错误映射到 i18n 键 |

### 核心概念

| 概念 | 解释 |
|------|------|
| **键值文案** | 不写死「登录」，写 `t('login.submit')`，到 JSON 里查表 |
| **组件库语言包** | 分页、日期等 Ant 组件有独立中文/英文包，需同步切换 |
| **主题上下文** | 全局存明暗、主色，写本地存储 |
| **接口错误翻译** | 后端中文错误映射成英文界面文案 |

### 生活类比

- 国际化 = 双语菜单，厨房（逻辑）不变  
- 主题 = 换墙纸颜色，家具（组件）还是那些  

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 前端安装 | `i18next`、`react-i18next` | 成熟国际化方案 |
| 2 | `i18n/locales/` | 建中英文 JSON 文案文件 | 改文案不改代码 |
| 3 | `i18n/index.ts` | 初始化，读本地存储决定初始语言 | 刷新记住用户选择 |
| 4 | `main.tsx` | 顶部 `import './i18n'` | 应用启动前加载文案 |
| 5 | 各页面 | `useTranslation()` 的 `t('键')` 替换硬编码 | 切换语言即重渲染 |
| 6 | `App.tsx` | `ConfigProvider` 绑 `locale` 和 `theme` | Ant 组件与全局一致 |
| 7 | `ThemeContext.tsx` | 明暗、主色写 `data-theme` 和 CSS 变量 | 地图、聊天等非 Ant 区域也变 |
| 8 | `ThemeSettings.tsx` | 齿轮里切换语言/明暗/色板 | 统一入口 |

**操作步骤（落地顺序）**：

1. 前端安装 `i18next`、`react-i18next`（已在 `package.json`）  
2. 新建 `src/i18n/locales/zh-CN.json`、`en-US.json`，按模块整理文案键  
3. 编写 `src/i18n/index.ts`：`init` 加载资源、`getInitialLang` 读本地存储  
4. 在 `main.tsx` 最顶部 `import './i18n'`，保证启动前完成初始化  
5. 逐页把硬编码中文改为 `const { t } = useTranslation()` + `t('键')`  
6. 新建 `hooks/useAntdLocale.ts`，根据 `i18n.language` 返回 Ant 中英文包  
7. 编写 `store/ThemeContext.tsx`：明暗、主色 state，写 localStorage 和 `data-theme`  
8. 在 `App.tsx` 用 `ThemeProvider` 包裹，内层 `ConfigProvider` 绑定 `locale` + `theme`  
9. 编写 `components/ThemeSettings.tsx`：齿轮里调 `setAppLanguage`、`setIsDark`、`setPrimaryColor`  
10. （可选）编写 `translateApi.ts`，映射后端中文错误到 i18n 键  

### 具体操作

**切换语言**

1. 登录后点右上角 **齿轮（设置）**  
2. 在「语言」下拉选 **English** → 全站按钮、菜单、登录文案应变英文  
3. 打开带分页的列表页，确认分页器显示 “items/page” 而非「条/页」（`ConfigProvider locale` 生效）  
4. 刷新浏览器 → 语言应保持英文（`localStorage` 键 `app_lang`）  
5. 切回 **简体中文** → 文案恢复  

**切换明暗主题**

6. 设置面板打开 **暗色模式** 开关  
7. 观察：侧栏、卡片、地图区域、聊天气泡背景应变暗（`data-theme="dark"` + Ant 暗色算法）  
8. 刷新页面 → 暗色应保持（`localStorage` 键 `themeMode`）  

**切换主题色**

9. 在设置里点色板（如绿色、紫色）  
10. 观察：主按钮、链接、聊天气泡主色应同步变化（CSS 变量 `--color-primary`）  
11. 刷新页面 → 主色应保持（`localStorage` 键 `themePrimaryColor`）  

**开发者自检**

12. Elements 面板查看 `<html>`：应有 `lang="zh-CN"` 或 `en`，暗色时有 `data-theme="dark"`  
13. 修改 `frontend/src/i18n/locales/en-US.json` 中某个键 → 热更新后英文界面应即时变化  

### 流程图

![国际化与主题切换：JSON 文案 + ThemeContext + ConfigProvider](./diagrams/04-i18n-theme.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**i18n 初始化** → **页面用 t() 取文案** → **ThemeContext 写 CSS 变量** → **App.tsx 注入 Ant 语言包和主题**。

### 片段 1：国际化初始化（`i18n/index.ts`）

**这段代码在干什么**：应用启动时加载中英文 JSON，决定初始语言，并提供切换函数。

**文件路径**：`frontend/src/i18n/index.ts`

```typescript
// frontend/src/i18n/index.ts（节选）
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import zhCN from './locales/zh-CN.json';
import enUS from './locales/en-US.json';

export const LANG_STORAGE_KEY = 'app_lang';

function getInitialLang(): 'zh-CN' | 'en-US' {
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  if (stored === 'zh-CN' || stored === 'en-US') return stored;  // 优先用户上次选择
  if (navigator.language.toLowerCase().startsWith('zh')) return 'zh-CN';
  return 'en-US';
}

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },   // 键如 login.submit → "登录"
    'en-US': { translation: enUS },   // 键如 login.submit → "Sign in"
  },
  lng: getInitialLang(),
  fallbackLng: 'zh-CN',               // 缺键时回退中文，避免显示裸键名
  interpolation: { escapeValue: false }, // React 已防 XSS，无需二次转义
});

export function setAppLanguage(lang: 'zh-CN' | 'en-US') {
  localStorage.setItem(LANG_STORAGE_KEY, lang);  // 刷新后记住
  document.documentElement.lang = lang.startsWith('zh') ? 'zh-CN' : 'en';
  void i18n.changeLanguage(lang);                // 触发所有 useTranslation 组件重渲染
}
```

**页面里怎么用**：

**文件路径**：任意页面组件（示例）

```tsx
// 任意页面组件（节选）
const { t } = useTranslation();
return <Button>{t('login.submit')}</Button>;  // 切换语言后按钮文字自动变
```

**逐行要点**：`main.tsx` 顶部 `import './i18n'` 保证首屏前完成初始化；改文案只动 JSON，不动业务逻辑。

---

### 片段 2：主题状态与 CSS 变量（`ThemeContext.tsx`）

**这段代码在干什么**：全局保存明暗和主色，写入 localStorage，并同步到 `html` 的 `data-theme` 和 CSS 变量。

**文件路径**：`frontend/src/store/ThemeContext.tsx`

```tsx
// frontend/src/store/ThemeContext.tsx（节选）
export const ThemeProvider = ({ children }) => {
  const [isDark, setIsDarkState] = useState(
    () => localStorage.getItem('themeMode') === 'dark'
  );
  const [primaryColor, setPrimaryColorState] = useState(
    () => localStorage.getItem('themePrimaryColor') || '#1890ff'
  );

  const applyThemeColorVars = (color: string) => {
    document.documentElement.style.setProperty('--color-primary', color);
    document.documentElement.style.setProperty('--color-chat-self', color);
    // 地图气泡、聊天等非 Ant 组件读这些变量，也能跟着变色
  };

  const setIsDark = (dark: boolean) => {
    setIsDarkState(dark);
    localStorage.setItem('themeMode', dark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    // CSS 里可写 [data-theme="dark"] .map-panel { background: #141414; }
  };

  useEffect(() => { applyThemeColorVars(primaryColor); }, [primaryColor]);
  // ...
};
```

**逐行要点**：Ant 组件走 `ConfigProvider`；地图、聊天等自定义区域走 `data-theme` + CSS 变量，两套一起才「全站一致」。

---

### 片段 3：Ant Design 全局注入（`App.tsx`）

**这段代码在干什么**：把语言包和主题算法传给 Ant，让分页、日期、按钮等内置组件与全局设置同步。

**文件路径**：`frontend/src/App.tsx`

```tsx
// frontend/src/App.tsx（节选）
import { ConfigProvider, theme } from 'antd';
import { useAntdLocale } from './hooks/useAntdLocale';
import { useTheme } from './store/ThemeContext';

function AppInner() {
  const antdLocale = useAntdLocale();       // i18n.language → zhCN / enUS 语言包
  const { isDark, primaryColor } = useTheme();

  return (
    <ConfigProvider
      locale={antdLocale}                   // 分页「条/页」、日期「月」等 Ant 内置文案
      theme={{
        algorithm: isDark
          ? theme.darkAlgorithm             // 暗色算法：背景、边框、文字色一并切换
          : theme.defaultAlgorithm,
        token: { colorPrimary: primaryColor },  // 主色：按钮、链接、选中态
      }}
    >
      <RouterProvider router={router} />
    </ConfigProvider>
  );
}
```

**`useAntdLocale` 逻辑（节选）**：

**文件路径**：`frontend/src/hooks/useAntdLocale.ts`

```typescript
// frontend/src/hooks/useAntdLocale.ts
export function useAntdLocale() {
  const { i18n } = useTranslation();
  return i18n.language.startsWith('zh') ? zhCN : enUS;
  // 只改 i18next 不够：Ant 分页等组件有独立 locale，必须单独传
}
```

**逐行要点**：应强调「双层国际化」——业务文案用 `t()`，Ant 内置文案用 `ConfigProvider locale`。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `i18n/index.ts` | 初始化与切换语言 |
| `i18n/locales/zh-CN.json`、`en-US.json` | 文案 |
| `i18n/translateApi.ts` | 接口错误映射 |
| `store/ThemeContext.tsx` | 明暗、主色 |
| `components/ThemeSettings.tsx` | 设置面板 |
| `hooks/useAntdLocale.ts` | 语言→Ant 语言包 |
| `App.tsx` | 全局注入 |

---

## 5. 常见疑惑

**问：只改 i18next 够吗？**  
答：不够，Ant 分页等要单独 `ConfigProvider locale`。

**问：主题刷新会丢吗？**  
答：不会，写 localStorage。

---

## 6. 讲解稿（约 2 分钟）

> 第四个亮点是国际化和主题。i18next 把文案放中英文 JSON，组件用 t 函数查键；同时切换 Ant 语言包。主题用 Context 管明暗和主色，ConfigProvider 和 CSS 变量全局生效，齿轮统一入口，刷新不丢。

---

---

# 亮点 5：AI 对话

## 1. 是什么

### 定义

家长/儿童向 **AI 安全助手**提问（出行安全、防拐、功能说明）。**API 密钥只放服务器**，前端不直连大模型。

### AI 对话怎么实现（整体链路）

```
用户 AiChatPanel 输入问题
  ① 前端 aiService.ts → POST /api/ai/chat（只带 message + history，无 Key）
  ② routes/ai.js：authenticate + authorize(PARENT|CHILD)
  ③ sanitizeHistory：最多 10 条、单条 2000 字、仅 user/assistant 角色
  ④ aiService.js：buildSystemPrompt(req.user.role) + 服务器真实日期时间
  ⑤ Node https.request → DeepSeek OpenAI 兼容 POST /chat/completions
  ⑥ 解析 choices[0].message.content → 返回 { reply }
  ⑦ 无 DEEPSEEK_API_KEY → getFallbackResponse 本地兜底，演示不挂
```

### 用了哪些 API / 模块

| 类别 | 名称 | 作用 |
|------|------|------|
| **前端** | `services/aiService.ts` | 封装 `POST /ai/chat` |
| **UI** | `components/AiChatPanel.tsx` | 气泡、本地 history 维护 |
| **路由** | `routes/ai.js` | 鉴权、校验、`sanitizeHistory` |
| **服务** | `services/aiService.js` | `buildDateContext`、`buildSystemPrompt`、`chatWithAI` |
| **外部 API** | DeepSeek `https://api.deepseek.com/chat/completions` | OpenAI 兼容 Chat Completions |
| **HTTP 客户端** | Node 内置 `https` 模块 | `Authorization: Bearer ${apiKey}` 仅在后端 |
| **配置** | 环境变量 `DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL` | 密钥不进前端 bundle |
| **兜底** | `getFallbackResponse()` | 无 Key 或 API 失败时预设回复 |

### 核心概念

| 概念 | 解释 |
|------|------|
| **后端代理** | 前端只调自己的 `/api/ai/chat`，由 Node 再去调 DeepSeek |
| **系统提示词** | 告诉模型「你是谁、怎么回答」；家长/儿童人设不同 |
| **对话历史** | 多轮上下文；后端清洗防注入 |
| **兜底回复** | 没配密钥时返回预设句，演示不挂 |

### 生活类比

前端是顾客，后端是服务员（密钥在抽屉），DeepSeek 是厨房。顾客 never 进厨房。

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 环境变量 | 配置 `DEEPSEEK_API_KEY` | 密钥不进前端 |
| 2 | `aiService.js` | 拼系统提示词（含真实日期、角色） | 模型知道今天几号、对谁说话 |
| 3 | `aiService.js` | Node 内置 https 发 POST 请求 | OpenAI 兼容接口 |
| 4 | `routes/ai.js` | 鉴权 + 清洗 history + 调服务 | 防伪造角色、超长注入 |
| 5 | `app.js` | 挂载 `/api/ai` 路由 | 对外提供接口 |
| 6 | `AiChatPanel.tsx` | 维护历史、展示气泡 | 用户界面 |
| 7 | `aiService.ts`（前端） | 封装 POST 请求 | 页面不碰密钥 |

**操作步骤（落地顺序）**：

1. 在 DeepSeek 控制台申请 API Key，写入 `.env.docker` 的 `DEEPSEEK_API_KEY`  
2. 新建 `backend-node/src/services/aiService.js`：`buildDateContext`、`buildSystemPrompt`、`chatWithAI`  
3. 用 Node 内置 `https` 模块 POST 到 `/chat/completions`，解析 `choices[0].message.content`  
4. 实现 `getFallbackResponse`：无 Key 时返回预设回复，保证演示不挂  
5. 新建 `backend-node/src/routes/ai.js`：`sanitizeHistory` + `authenticate` + `authorize`  
6. 在 `app.js` 挂载 `app.use('/api/ai', aiRouter)`  
7. 前端新建 `services/aiService.ts`，封装 `POST /api/ai/chat`  
8. 编写 `components/AiChatPanel.tsx`：维护 `history`、渲染气泡、调前端 service  
9. 在家长/儿童 Dashboard 放入 AI 面板入口  
10. 验证：有 Key 时真连网回复；无 Key 时兜底文案；切换角色看 prompt 差异  

### 具体操作

**家长端使用**

1. 家长账号登录 → 进入 Dashboard → 打开 **AI 安全助手** 面板  
2. 输入「今天几号？孩子出门要注意什么？」→ 发送  
3. 应收到中文回复，且日期与服务器当天一致（非模型胡编）  
4. 开发者工具 → Network → 找到 `POST /api/ai/chat`，确认请求体**不含** API Key  
5. 在 Sources / 打包 JS 中搜索 `DEEPSEEK`，应**搜不到**密钥  

**儿童端使用**

6. 儿童账号登录 → 打开 AI 面板 → 问「陌生人给我糖怎么办？」  
7. 回复语气应更简短亲切（儿童专用 system prompt）  

**验证后端代理**

8. Network 中 `/api/ai/chat` 的 Request Headers 应带 `Authorization: Bearer ...`  
9. Response 结构为 `{ code: 200, data: { reply: "..." } }`  

**无密钥兜底（演示不断线）**

10. 临时清空服务器 `.env.docker` 中的 `DEEPSEEK_API_KEY`，重启 backend  
11. 再发一条 AI 消息 → 应返回预设兜底文案，页面不白屏、不 500  

**恢复生产**

12. 重新填入 `DEEPSEEK_API_KEY` 并 `compose up --build`  

### 流程图

![AI 对话：前端 → 后端鉴权 → DeepSeek API](./diagrams/06-ai-chat.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**路由鉴权+清洗** → **拼系统提示词** → **HTTPS 调 DeepSeek** → **前端只调自己的 API**。

### 片段 1：路由鉴权与历史清洗（`routes/ai.js`）

**这段代码在干什么**：只有已登录的家长/儿童能调 AI；清洗前端传来的 history，防注入和超长文本。

**文件路径**：`backend-node/src/routes/ai.js`

```javascript
// backend-node/src/routes/ai.js（节选）
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-10)                                    // 只保留最近 10 轮，控制 token 用量
    .filter((item) => item && typeof item === 'object')
    .filter((item) => ['user', 'assistant'].includes(item.role))  // 丢弃 system 等非法角色
    .map((item) => ({
      role: item.role,
      content: String(item.content || '').slice(0, 2000),  // 单条最多 2000 字
    }))
    .filter((item) => item.content.length > 0);
}

router.post('/chat', [
  body('message').trim().isLength({ min: 1, max: 2000 }),
  body('history').optional().isArray({ max: 20 }),
], handleValidationErrors,
  authenticate,                    // 必须带有效 accessToken
  authorize('PARENT', 'CHILD'),    // 角色白名单，管理员等不能调
  async (req, res) => {
    const { message, history } = req.body;
    const safeHistory = sanitizeHistory(history);
  // req.user.role 来自 JWT，前端无法伪造「我是家长」
    const reply = await chatWithAI(message.trim(), safeHistory, req.user.role);
    res.json({ code: 200, data: { reply, timestamp: new Date().toISOString() } });
  }
);
```

**逐行要点**：`req.user.role` 从令牌解析，不信任请求体里的 role；清洗是防有人塞几万字 history 搞坏提示词。

---

### 片段 2：按角色拼系统提示词（`aiService.js`）

**这段代码在干什么**：根据家长/儿童注入不同人设，并把服务器**真实日期**写进 system prompt。

**文件路径**：`backend-node/src/services/aiService.js`

```javascript
// backend-node/src/services/aiService.js（节选）
function buildDateContext() {
  const now = new Date();
  const weekDays = ['星期日', '星期一', /* ... */];
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${weekDays[now.getDay()]}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return { dateStr, timeStr };
}

function buildSystemPrompt(role = 'PARENT') {
  const { dateStr, timeStr } = buildDateContext();
  const dateBlock = `【当前真实日期时间】${dateStr} ${timeStr}（中国标准时间）
注意：用户问"今天几号"时，务必依据上面的真实日期作答。`;

  if (role === 'CHILD') {
    return `你是儿童安全助手...${dateBlock}...语气亲切，200 字以内`;
  }
  return `你是家长端安全助手...${dateBlock}...解答定位、导航、聊天等功能`;
}
```

**逐行要点**：大模型训练数据有截止日期，不注入真实日期容易胡编「今天是 2023 年」；儿童版 prompt 更短更口语。

---

### 片段 3：HTTPS 调 DeepSeek + 无 Key 兜底（`aiService.js`）

**这段代码在干什么**：用 Node 内置 `https` 发 OpenAI 兼容请求；没配密钥时返回本地预设句，演示不白屏。

**文件路径**：`backend-node/src/services/aiService.js`

```javascript
function chatWithAI(userMessage, history = [], role = 'PARENT') {
  return new Promise((resolve, reject) => {
    const { apiKey, model, apiUrl } = config.deepseek;
    if (!apiKey) {
      console.warn('[AI] DEEPSEEK_API_KEY 未配置，使用离线兜底回复');
      resolve(getFallbackResponse(userMessage, role));  // 如「你好！我是安全小助手…」
      return;
    }

    const messages = [
      { role: 'system', content: buildSystemPrompt(role) },
      ...history.slice(-10),
      { role: 'user', content: userMessage },
    ];

    const body = JSON.stringify({ model, messages, max_tokens: 500, temperature: 0.7 });
    const url = new URL(`${apiUrl}/chat/completions`);

    const req = https.request({
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,           // 密钥只出现在服务端内存，不进前端 bundle
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        const json = JSON.parse(data);
        if (json.choices?.[0]?.message?.content) {
          resolve(json.choices[0].message.content.trim());
        } else {
          resolve(getFallbackResponse(userMessage, role));
        }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}
```

**逐行要点**：`Authorization: Bearer` 只在 Node 进程里出现；应强调 F12 网络面板看不到 DeepSeek Key。

---

### 片段 4：前端封装（`aiService.ts` + `AiChatPanel.tsx`）

**这段代码在干什么**：前端只维护自己的对话气泡和 history，通过统一 `request` 实例调后端。

**文件路径**：`frontend/src/services/aiService.ts`、`frontend/src/components/AiChatPanel.tsx`

```typescript
// frontend/src/services/aiService.ts（节选）
export async function sendAiMessage(message: string, history: AiMessage[]) {
  const res = await request.post('/ai/chat', { message, history });
  // request 会自动带 Authorization，401 时自动刷新
  return res.data.reply as string;
}

// frontend/src/components/AiChatPanel.tsx（思路）
const [history, setHistory] = useState<AiMessage[]>([]);
const handleSend = async () => {
  const reply = await sendAiMessage(input, history);
  setHistory([...history,
    { role: 'user', content: input },
    { role: 'assistant', content: reply },
  ]);
};
```

**逐行要点**：`AiChatPanel` 不 import 任何 DeepSeek SDK；换模型只改后端 `aiService.js`。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `routes/ai.js` | 路由、清洗、鉴权 |
| `services/aiService.js` | 调 DeepSeek、提示词 |
| `components/AiChatPanel.tsx` | 聊天 UI |
| `services/aiService.ts`（前端） | 请求封装 |

---

## 5. 常见疑惑

**问：Key 放前端行吗？**  
答：不行，浏览器 F12 能看见。

**问：没网能演示吗？**  
答：能，无 Key 时走本地兜底回复。

---

## 6. 讲解稿（约 2 分钟）

> 第五个亮点是 AI 对话。密钥放后端环境变量，前端只调 /api/ai/chat。按家长或儿童注入不同系统提示词和真实日期，历史经清洗防注入，HTTPS 调 DeepSeek；无密钥时兜底，儿童端也可用。

---

---

# 亮点 6：语音转文字

## 1. 是什么

### 定义

儿童聊天时**说话变文字**填入输入框，改完再发送。**识别在手机/浏览器本地完成**，音频不上传服务器。

### 语音转文字怎么实现（整体链路）

```
ChatPanel 点麦克风
  ① useSpeechRecognition：Capacitor.isNativePlatform() 判断环境
  ② 【App】@capacitor-community/speech-recognition
       → requestPermissions → SpeechRecognition.start({ partialResults: true })
       → partialResults 回调 → setTranscript → 同步 inputText
  ③ 【浏览器】webkitSpeechRecognition / SpeechRecognition
       → getUserMedia 先要麦克风 → recognition.start()
       → onresult + interimResults → setTranscript
  ④ getRecognitionLang() 读 i18n.language → zh-CN / en-US
  ⑤ 用户点「发送」→ 仍走 chatService WebSocket，与语音模块解耦
  （音频不上传 Node 服务器）
```

### 用了哪些 API / 插件

| 环境 | API / 插件 | 作用 |
|------|------------|------|
| **Android App** | `@capacitor-community/speech-recognition` | `SpeechRecognition.start/stop`、`addListener('partialResults')` |
| **浏览器** | Web Speech API：`SpeechRecognition` / `webkitSpeechRecognition` | `continuous`、`interimResults`、`onresult` |
| **环境检测** | `@capacitor/core` 的 `Capacitor.isNativePlatform()` | 运行时分支，一套 UI |
| **麦克风** | `navigator.mediaDevices.getUserMedia`（`mediaAccess.ts`） | 浏览器侧授权 |
| **语言** | `i18n.language` → `getRecognitionLang()` | 界面语言与识别语言一致 |
| **Hook** | `hooks/useSpeechRecognition.ts` | 统一 `startListening` / `stopListening` / `transcript` |
| **UI** | `components/ChatPanel.tsx` | 麦克风按钮 + `useEffect` 写 inputText，**不**自动 send |

### 核心概念

| 概念 | 解释 |
|------|------|
| **语音转文字 STT** | Speech To Text，说话变文本 |
| **混合方案 Hybrid** | App 用原生插件，浏览器用网页语音识别 API |
| ** partial 实时结果** | 边说边出字，不等说完 |
| **先入框再发送** | 不自动发消息，方便改错字 |

### 生活类比

像微信语音转文字，但**不自动发送**，先让你看一眼。

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 前端依赖 | 安装 Capacitor 语音识别社区插件 | Android 原生识别更稳 |
| 2 | `useSpeechRecognition.ts` | 判断原生还是浏览器，分支启动 | 一套 UI 覆盖两端 |
| 3 | 同上 | 读 i18n 语言设识别语言 | 英文界面用英文识别 |
| 4 | `ChatPanel.tsx` | 麦克风按钮绑 start/stop | 用户入口 |
| 5 | 同上 | `transcript` 同步到 `inputText` | 实时显示 |
| 6 | 发送按钮 | 仍走普通 WebSocket 聊天 | 语音模块与发送解耦 |

**操作步骤（落地顺序）**：

1. 前端安装 `@capacitor-community/speech-recognition`（已在 `package.json`）  
2. 新建 `hooks/useSpeechRecognition.ts`：检测环境、封装 start/stop、维护 `transcript`  
3. 实现 `startNativeListening`：调 Capacitor 插件，`partialResults: true`  
4. 实现 `startWebListening`：`new webkitSpeechRecognition()`，绑定 `onresult`  
5. 实现 `getRecognitionLang()`：读 `i18n.language` 返回 `zh-CN` 或 `en-US`  
6. 在 `ChatPanel.tsx` 引入 Hook，麦克风按钮绑 `startListening` / `stopListening`  
7. `useEffect` 把 `transcript` 同步到 `inputText`，**不**在识别结束自动 `sendMessage`  
8. （App）执行 `npx cap sync android`，确认 Android 权限清单含麦克风  
9. 页面需 HTTPS 或 localhost，否则浏览器可能拒绝麦克风  
10. 验证：边说边出字 → 改字 → 点发送 → 走原有 WS 聊天  

### 具体操作

**浏览器端（Chrome / Edge，推荐演示）**

1. 儿童账号登录 → 进入 **聊天** 页  
2. 确认地址为 `https://...` 或 `http://localhost`（非 HTTPS 的公网 IP 可能无法开麦）  
3. 浏览器弹出麦克风授权 → 点 **允许**  
4. 点输入框旁的 **麦克风** 按钮 → 按钮变红/显示「聆听中」  
5. 对着麦克风说「妈妈我到了」→ 输入框应 **边说边出字**  
6. **不要**等自动发送——手动改错字（如有）  
7. 点 **发送** → 消息走 WebSocket 发出，家长端应即时收到  

**验证 Web Speech 通道**

8. 开发者工具 Console 不应有 `[SpeechRecognition] native` 日志（浏览器走 web 分支）  
9. 设置里切 **English** 后再识别 → 应使用 `en-US` 语言包  

**Android App 端（Capacitor）**

10. `npm run mobile:build` → `npx cap sync android` → Android Studio 安装到真机  
11. 儿童端聊天页点麦克风 → 走 `@capacitor-community/speech-recognition`  
12. 系统请求录音权限 → 允许后识别，同样 **只填输入框、不自动发送**  

**确认与聊天解耦**

13. Network 面板：**不应**出现上传音频到 `/api` 的请求  
14. 发送后只有 WebSocket `send`，与手动打字发送路径相同  

**不支持的环境**

15. Firefox 打开聊天页 → 麦克风按钮应禁用或提示不支持（无 Web Speech API）  

### 流程图

![语音转文字：Capacitor 原生 / Web Speech 双通道](./diagrams/07-speech.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**环境检测** → **原生/浏览器分支启动** → **实时写入 transcript** → **ChatPanel 同步到输入框** → **发送仍走 WS**。

### 片段 1：双通道入口与环境检测（`useSpeechRecognition.ts`）

**这段代码在干什么**：同一套 Hook 对外暴露 `startListening` / `stopListening`，内部按 App 或浏览器走不同识别引擎。

**文件路径**：`frontend/src/hooks/useSpeechRecognition.ts`

```typescript
// frontend/src/hooks/useSpeechRecognition.ts（节选）
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import i18n from '../i18n';

function getRecognitionLang(): string {
  return i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  // 英文界面用 en-US 识别，避免「界面英文、识别中文」
}

export function useSpeechRecognition() {
  const isNative = Capacitor.isNativePlatform();  // true = Android/iOS 壳
  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const baseTextRef = useRef('');                 // 保留输入框里已有的字

  const startListening = (baseText = '') => {
    baseTextRef.current = baseText;               // 例如输入框已有「妈妈」→ 识别结果接在后面
    setTranscript(baseText);
    setError(null);
    if (isNative) {
      void startNativeListening();
    } else {
      void startWebListening();
    }
  };
  // ...
}
```

**逐行要点**：`isNative` 在**运行时**判断，不是写两套 ChatPanel；`baseText` 让用户可以在已有文字后面继续语音输入。

---

### 片段 2：Android 原生识别（Capacitor 插件）

**这段代码在干什么**：调系统语音识别，开启 `partialResults` 实现边说边出字。

**文件路径**：`frontend/src/hooks/useSpeechRecognition.ts`（`startNativeListening`）

```typescript
async function startNativeListening() {
  const perm = await SpeechRecognition.requestPermissions();
  if (perm.speechRecognition !== 'granted') {
    setError(i18n.t('speech.micDenied'));
    return;
  }

  await SpeechRecognition.start({
    language: getRecognitionLang(),
    partialResults: true,           // 关键：边说边回调，不等整句结束
    popup: false,                   // Android 不弹系统全屏识别 UI
  });

  nativeListenerRef.current = await SpeechRecognition.addListener(
    'partialResults',
    (data) => {
      const text = data.matches?.[0] ?? '';
      setTranscript(baseTextRef.current + text);  // 拼到 baseText 后面
    }
  );
  setIsListening(true);
}
```

**逐行要点**：音频在设备本地识别，不上传我们的服务器；`partialResults` 是「实时出字」的关键参数。

---

### 片段 3：浏览器识别（Web Speech API）

**这段代码在干什么**：Chrome 等浏览器用 `webkitSpeechRecognition`，先要麦克风权限再 `start()`。

**文件路径**：`frontend/src/hooks/useSpeechRecognition.ts`（`startWebListening`）

```typescript
async function startWebListening() {
  const mic = await ensureWebMicPermission();  // getUserMedia 先要权限，再 stop 释放
  if (!mic.ok) { setError(mic.message); return; }

  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognition = new Ctor();
  recognition.lang = getRecognitionLang();
  recognition.continuous = true;       // 持续听，直到 stop
  recognition.interimResults = true;   // 中间结果也回调 → 边说边出字

  recognition.onresult = (event) => {
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      finalText += event.results[i][0].transcript;
    }
    setTranscript(baseTextRef.current + finalText);
  };

  recognition.onerror = (e) => setError(mapWebSpeechError(e.error));
  recognition.start();
  recognitionRef.current = recognition;
  setIsListening(true);
}
```

**逐行要点**：Firefox 多数不支持 Web Speech API，Hook 里 `isSupported` 会为 false，麦克风按钮禁用。

---

### 片段 4：与聊天发送解耦（`ChatPanel.tsx`）

**这段代码在干什么**：把 `transcript` 同步到输入框，但**不**在识别结束时自动 `sendMessage`。

**文件路径**：`frontend/src/components/ChatPanel.tsx`

```tsx
// frontend/src/components/ChatPanel.tsx（节选）
const { transcript, startListening, stopListening, isListening } = useSpeechRecognition();

useEffect(() => {
  if (transcript) setInputText(transcript);   // 实时更新输入框
}, [transcript]);

<Button
  icon={<AudioOutlined />}
  onClick={() => isListening ? stopListening() : startListening(inputText)}
/>
<Button onClick={handleSend}>发送</Button>
// handleSend 仍走 chatService.sendMessage → WebSocket，与语音模块无关
```

**逐行要点**：故意不自动发送——孩子可以先看字、改错字再点发送，避免误发；可对比「微信语音转文字自动发」的差异。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `hooks/useSpeechRecognition.ts` | 核心混合逻辑 |
| `components/ChatPanel.tsx` | 麦克风与输入框 |
| `utils/mediaAccess.ts` | 权限与 HTTPS 检测 |

---

## 5. 常见疑惑

**问：Firefox 能用吗？**  
答：多数不支持网页语音识别，按钮会禁用。

**问：为什么不用服务器识别？**  
答：要传音频、要密钥、有延迟；客户端零后端成本。

---

## 6. 讲解稿（约 2 分钟）

> 第六个亮点是语音转文字。App 用 Capacitor 插件调原生引擎，浏览器用网页语音识别，运行时分支。开启实时 partial 结果写入输入框，不自动发送。语言随国际化切换。发送仍走 WebSocket 聊天，模块解耦。

---

---

# 亮点 7：移动端适配

## 1. 是什么

### 定义

**同一套 React 页面**适配电脑浏览器、手机浏览器、Android 应用壳；窄屏自动切换布局。

### 移动端适配怎么实现（整体链路）

```
【开发联调】
  ① npm run mobile:dev → sync-mobile-env.mjs 扫描局域网 IP
  ② 写入 .env.mobile.local、capacitor.config server.url
  ③ concurrently 同时起 backend:8080 + vite --host 0.0.0.0:5173
  ④ 手机 WiFi 访问 http://电脑IP:5173，apiConfig 开发模式走同源代理

【响应式布局】
  ⑤ useIsMobile → matchMedia(max-width: 991.98px) 监听断点
  ⑥ DashboardPage 等：isMobile ? 底栏+全屏地图 : 侧栏桌面布局

【生产 / App】
  ⑦ Docker 部署：apiConfig 读 window.location.origin，手机零配置
  ⑧ （可选）Capacitor：npm run mobile:build → cap sync → Android WebView 装 dist
  ⑨ WebView 内仍跑同一套 React，需原生能力时调 Capacitor 插件（如语音）
```

### 用了哪些工具 / API / 配置

| 类别 | 名称 | 作用 |
|------|------|------|
| **联调脚本** | `scripts/sync-mobile-env.mjs` | 自动写 IP 到 env 与 Capacitor |
| **npm 命令** | `mobile:dev`、`mobile:sync`、`mobile:build` | 一键同步 + 双进程启动 / 打 App |
| **Vite** | `vite --mode mobile --host 0.0.0.0` | 局域网可访问 dev server |
| **断点** | `hooks/useIsMobile.ts` + `MOBILE_BREAKPOINT` | 与 Ant Design lg(992px) 对齐 |
| **API 地址** | `utils/apiConfig.ts` 的 `getApiOrigin/getApiBaseUrl/getWsBaseUrl` | 开发/生产/手动配置优先级 |
| **Capacitor** | `@capacitor/core`、`@capacitor/android`、`capacitor.config.ts` | Android 壳、`appId`、`webDir` |
| **布局** | `DashboardPage.tsx` 等按 `useIsMobile()` 分支 | 同一组件两套排布 |

### 核心概念

| 概念 | 解释 |
|------|------|
| **Capacitor** | 用网页技术打包原生 App，WebView 加载你的 React |
| **局域网调试** | 手机与电脑同 WiFi，访问电脑 IP 上的开发服务 |
| **响应式断点** | 屏宽小于约 992px 时用移动版布局 |
| **同源部署** | 生产环境页面和接口同一域名，手机不用填端口 |

### 生活类比

同一剧本，大剧场（PC）和小剧场（手机）座位排布不同，台词一样。

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 安装 Capacitor | `@capacitor/core`、`android`、`cli` | 打 Android 壳 |
| 2 | `sync-mobile-env.mjs` | 扫描局域网 IP 写入配置 | 手机能连电脑 Vite |
| 3 | `package.json` | `mobile:dev` 同时起后端和 `--host 0.0.0.0` 前端 | 局域网可访问 |
| 4 | `useIsMobile.ts` | 监听屏宽断点 | 切换底栏/侧栏 |
| 5 | `apiConfig.ts` | 生产用 `window.location.origin` | Docker 同源零配置 |
| 6 | （可选） | `cap sync` + Android Studio 运行 | 真机 App 调试 |

**操作步骤（落地顺序）**：

1. 安装 Capacitor 相关包：`@capacitor/core`、`@capacitor/android`、`@capacitor/cli`  
2. 初始化或维护 `frontend/capacitor.config.ts`（`appId`、`webDir`、开发时 `server.url`）  
3. 编写 `scripts/sync-mobile-env.mjs`：扫描局域网 IP，写入 `.env.mobile.local` 和 Capacitor 配置  
4. 根 `package.json` 增加 `mobile:sync`、`mobile:dev`（同步 IP + 并发启后端与 Vite）  
5. 前端 `package.json` 配置 `dev:mobile`：`vite --mode mobile --host 0.0.0.0`  
6. 编写 `hooks/useIsMobile.ts`：`matchMedia(max-width: 991.98px)` 监听断点  
7. 在 Dashboard 等页面根据 `useIsMobile()` 切换移动版/桌面版布局  
8. 完善 `utils/apiConfig.ts`：生产读 `window.location.origin`，开发读 IP:8080  
9. 手机与电脑同 WiFi，运行 `npm run mobile:dev`，浏览器开终端打印的地址  
10. （可选）`npm run mobile:build` → `cap sync` → Android Studio 安装到真机  

### 具体操作

**手机浏览器联调（局域网）**

1. 电脑与手机连接 **同一 WiFi**  
2. 项目根目录执行 `npm run mobile:dev`  
3. 终端会打印 `手机浏览器打开: http://192.168.x.x:5173`，用手机浏览器访问该地址  
4. 分别用家长/儿童账号登录，确认接口正常（开发模式走 Vite 同源代理）  

**验证响应式布局**

5. 电脑浏览器打开 `http://localhost:5173`，窗口拉宽 → 应显示 **左侧栏** 桌面布局  
6. 按 F12 → 切换设备模拟（如 iPhone 14），或把窗口缩到 < 992px  
7. 应切换为 **底部导航栏**、地图全屏等移动版布局  
8. 旋转模拟器横竖屏 → 布局应自动更新  

**生产环境手机访问（零配置）**

9. 手机浏览器直接打开 `http://39.96.41.232`  
10. 无需填写 `:8080`，`apiConfig` 自动用 `window.location.origin` 同源访问 `/api`  
11. 登录、地图、聊天均应正常  

**（可选）Android App 真机**

12. `npm run mobile:build` → `npx cap sync android`  
13. Android Studio 打开 `frontend/android`，USB 连接真机 → Run  
14. App 内功能与手机浏览器一致，且可调 Capacitor 原生插件（如语音）  

**排错**

15. 手机打不开 `http://电脑IP:5173`：检查防火墙、确认 Vite 用了 `--host 0.0.0.0`  
16. 手机能开页但接口全挂：不要用 `http://IP:8080` 硬填，开发时应走 `5173` 同源  

### 流程图

![移动端适配：局域网联调 + 断点布局 + 生产同源](./diagrams/08-mobile.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**API 地址解析** → **局域网同步脚本** → **断点 Hook** → **Dashboard 按屏宽切换布局**。

### 片段 1：API 地址解析（`apiConfig.ts`）

**这段代码在干什么**：根据开发/生产/用户手动配置，算出后端 Origin，派生出 REST 和 WebSocket 地址。

**文件路径**：`frontend/src/utils/apiConfig.ts`

```typescript
// frontend/src/utils/apiConfig.ts（节选）
const STORAGE_KEY = 'mobile_api_origin';

export function getApiOrigin(): string {
  // 开发模式：走 Vite 同源代理，避免手机 HTTPS 页面请求 HTTP 8080 被拦截
  if (import.meta.env.DEV) {
    return window.location.origin;   // 如 http://192.168.1.5:5173
  }

  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) return stored.replace(/\/+$/, '');  // 优先级 1：登录页「服务器设置」

  const envOrigin = import.meta.env.VITE_API_ORIGIN;
  if (envOrigin?.trim()) return envOrigin.trim(); // 优先级 2：构建时注入

  if (import.meta.env.PROD) {
    return window.location.origin;   // 优先级 3：Docker 同源，http://39.96.41.232
  }

  const { hostname } = window.location;
  if (hostname && hostname !== 'localhost') {
    return `http://${hostname}:8080`;  // 局域网直连后端
  }
  return 'http://localhost:8080';
}

export function getApiBaseUrl(): string {
  return `${getApiOrigin()}/api`;    // request.ts 的 baseURL
}

export function getWsBaseUrl(): string {
  if (import.meta.env.DEV) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}/ws/chat`;  // Vite 代理 /ws
  }
  const origin = getApiOrigin();
  const url = new URL(origin);
  const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${url.host}/ws/chat`;
}
```

**逐行要点**：生产 Docker 下页面和 `/api`、`/ws` 同域名，手机不用记 `:8080`；开发时 `DEV` 分支走 Vite 代理解决混合内容问题。

---

### 片段 2：局域网 IP 同步（`sync-mobile-env.mjs` + `mobile:dev`）

**这段代码在干什么**：启动前扫描电脑局域网 IP，写入前端环境变量和 Capacitor 配置，让手机能连上 Vite。

**文件路径**：`scripts/sync-mobile-env.mjs`、`package.json`（根目录）、`frontend/package.json`

```javascript
// scripts/sync-mobile-env.mjs（思路节选）
const ip = pickLanIPv4();  // 如 192.168.1.100
writeFileSync('.env.mobile.local', `VITE_API_ORIGIN=http://${ip}:8080\n`);
// 更新 capacitor.config.ts 的 server.url → http://${ip}:5173
console.log(`手机浏览器打开: http://${ip}:5173`);
```

```json
// 根 package.json（节选）
{
  "scripts": {
    "mobile:sync": "node scripts/sync-mobile-env.mjs",
    "mobile:dev": "npm run mobile:sync && concurrently \"npm run dev --prefix backend-node\" \"npm run dev:mobile --prefix frontend\""
  }
}
```

```json
// frontend/package.json（节选）
"dev:mobile": "vite --mode mobile --host 0.0.0.0"
// --host 0.0.0.0 监听所有网卡，手机才能用局域网 IP 访问，不能只绑 127.0.0.1
```

**逐行要点**：`mobile:dev` 一条命令同时起后端和「对外可访问」的前端；演示手机联调时先跑这个。

---

### 片段 3：移动断点检测（`useIsMobile.ts`）

**这段代码在干什么**：监听视口宽度是否 ≤ 991.98px（Ant Design `lg` 断点），驱动布局切换。

**文件路径**：`frontend/src/hooks/useIsMobile.ts`

```typescript
// frontend/src/hooks/useIsMobile.ts
import { MOBILE_BREAKPOINT, readMobileViewport } from '../constants/layout';
// MOBILE_BREAKPOINT = '(max-width: 991.98px)'

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(readMobileViewport);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_BREAKPOINT);
    const sync = () => setIsMobile(mq.matches);
    sync();                                    // 挂载时先算一次
    mq.addEventListener('change', sync);       // 旋转屏幕、拉窗口都会触发
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
}
```

**Dashboard 里怎么用**：

**文件路径**：`frontend/src/pages/DashboardPage.tsx`（布局分支示例）

```tsx
const isMobile = useIsMobile();
return isMobile ? <MobileDashboard /> : <DesktopDashboard />;
// 窄屏：底栏导航 + 地图全屏；宽屏：左侧栏 + 多列布局
```

**逐行要点**：不是 UA 嗅探「是不是手机」，而是**看屏幕有多宽**——平板竖屏也会走移动布局。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `scripts/sync-mobile-env.mjs` | 同步局域网 IP |
| `frontend/capacitor.config.ts` | App 配置 |
| `hooks/useIsMobile.ts` | 断点检测 |
| `utils/apiConfig.ts` | API 地址 |
| 根 `package.json` | `mobile:dev` 脚本 |

---

## 5. 常见疑惑

**问：为什么要 0.0.0.0？**  
答：默认只监听本机，手机访问不到；监听所有网卡才能用局域网 IP。

---

## 6. 讲解稿（约 2 分钟）

> 第七个亮点是移动端适配。一套 React 覆盖 PC、手机浏览器和 Capacitor Android。mobile:dev 同步 IP 并暴露局域网服务，useIsMobile 控制布局，生产 Docker 同源 apiConfig 零配置。

---

---

# 亮点 8：地图

## 1. 是什么

### 定义

家长端在地图上查看**儿童当前位置、历史轨迹**，并规划路线。儿童端定时**上报坐标**到服务器。

**实时定位**在本项目中指「儿童位置每隔约 30 秒更新一次，家长地图随之刷新」——属于**定时上报 + 定时拉取 + 同浏览器即时通知**的准实时，不是高德自带的「持续追踪 SDK」单独完成，也不是 WebSocket 推送坐标。

### 实时定位怎么实现（整体链路）

```
儿童端（每 30 秒）
  ① 取坐标：优先 AMap.Geolocation.getCurrentPosition → GCJ-02
            失败则 navigator.geolocation → wgs84ToGcj02 转火星坐标
  ② 上报：POST /api/location/report → SQLite 入库
  ③ 通知：BroadcastChannel 广播 LOCATION_UPDATE（同浏览器多标签页即时刷新）

家长端
  ④ 拉取：GET /api/location/child/:childId（选中儿童后立即拉 + 每 30 秒轮询）
  ⑤ 轨迹：GET /api/location/child/:childId/history → 折线点集
  ⑥ 展示：MapComponent 收到 childLocation prop 变化 → Marker.setPosition + map.setCenter
  ⑦ 同浏览器收到 BroadcastChannel → 立刻 refreshChildLocation（不必等 30 秒）
```

### 用了哪些 API / 方法（按端划分）

| 端 | 技术 / API | 作用 |
|----|------------|------|
| **儿童取点** | `@amap/amap-jsapi-loader` 的 `AMapLoader.load` + 插件 `AMap.Geolocation` | 加载高德 JS API，`getCurrentPosition` 直接得到 **GCJ-02** 坐标 |
| **儿童取点（备胎）** | 浏览器 `navigator.geolocation.getCurrentPosition` + `coord.ts` 的 `wgs84ToGcj02` | 高德加载失败时用 GPS，再转火星坐标 |
| **儿童定时** | `setInterval(doReport, 30000)`（`DashboardPage.tsx`） | 每 30 秒重复取点并上报 |
| **儿童上报** | `locationService.reportLocation` → `POST /api/location/report` | REST 写入后端 SQLite |
| **儿童通知** | `broadcastService.sendLocationUpdate`（**BroadcastChannel**） | 同一台电脑家长标签页可秒级刷新 |
| **后端** | `routes/location.js`：`report` / `GET child/:id` / `GET history` | 儿童可写、家长可读；限流 + 精度校验 |
| **家长拉取** | `getChildLocation` + `setInterval(refreshChildLocation, 30000)` | 每 30 秒轮询最新点 |
| **家长地图** | `AMapLoader.load` → `new AMap.Map` | 初始化高德 Web 地图 |
| **儿童标记** | `new AMap.Marker` + `marker.setPosition` + `map.setCenter` | 坐标变化时移动红色 pin |
| **历史轨迹** | `new AMap.Polyline` + `polyline.setPath` | 多点连成折线 |
| **路线导航** | `AMap.Driving` / `AMap.Walking` 的 `search` | 家长当前位置 → 儿童 Marker 驾车/步行路线 |
| **家长自身位置** | 地图上 `AMap.Geolocation` 控件 + `getCurrentPosition` | 导航起点 |

### 核心概念

| 概念 | 解释 |
|------|------|
| **GCJ-02 火星坐标** | 国内地图法定坐标系；GPS 原始坐标要转换，否则标点偏几百米 |
| **标记点 Marker** | 地图上代表儿童位置的图钉（`AMap.Marker`） |
| **折线 Polyline** | 历史轨迹多点连线（`AMap.Polyline`） |
| **准实时** | 30 秒定时 + BroadcastChannel 同页即时；非毫秒级 GPS 流 |
| **精度 accuracy** | 定位误差米数，后端 0～500m 校验，过大拒绝写入 |

### 生活类比

儿童手机是 **GPS 信标每 30 秒报一次坐标**；服务器是 **中转站存记录**；家长手机是 **每隔一会儿看地图上的 pin**，同一浏览器里还能 **听广播立刻更新**。

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 高德开放平台 | 申请 Web 端 Key 和安全密钥 | 加载地图 SDK |
| 2 | 前端依赖 | `@amap/amap-jsapi-loader` | 动态加载高德脚本 |
| 3 | `MapComponent.tsx` | 初始化地图、Marker、折线、导航 | 家长可视化 |
| 4 | `coord.ts` | GPS 坐标转火星坐标 | 与高德一致 |
| 5 | 儿童 Dashboard | 定时 `geolocation` 上报 | 持续更新位置 |
| 6 | `location.js` | 仅儿童可上报，家长可查询，限流+30天归档 | 安全与存储 |
| 7 | 家长 Dashboard | 轮询 latest、拉 trail | 驱动地图更新 |

**操作步骤（落地顺序）**：

1. 高德开放平台申请 Web 端 Key + 安全密钥，写入 `.env.docker` 的 `VITE_AMAP_KEY`、`VITE_AMAP_SECRET`  
2. 前端安装 `@amap/amap-jsapi-loader`  
3. 编写 `utils/coord.ts`：WGS-84 → GCJ-02 转换函数  
4. 编写 `services/locationService.ts`：封装 report、getLatest、getTrail  
5. 后端编写 `routes/location.js`：儿童 `POST /report`（限流+精度校验）、家长 `GET /latest`、`GET /trail`  
6. 在 `app.js` 挂载 `app.use('/api/location', locationRouter)`  
7. 儿童 `DashboardPage`：定时 `geolocation` → 转坐标 → 调用 report  
8. 编写 `components/MapComponent.tsx`：`AMapLoader.load`、Marker、Polyline、驾车/步行导航  
9. 家长 Dashboard：轮询或进入地图 Tab 时拉 latest/trail，传入 MapComponent  
10. 验证：儿童端上报后家长地图 Marker 移动；轨迹折线、导航按钮可用  

### 具体操作

**儿童端上报位置**

1. 儿童账号登录 → 进入 Dashboard  
2. 浏览器弹出定位授权 → 点 **允许**（室外 GPS 信号更好）  
3. 打开开发者工具 Console，应周期性出现 `[位置上报] source=amap ... (GCJ-02)` 或 `source=browser ... (GCJ-02)`  
4. Network 中应看到 `POST /api/location/report` 返回 `code:200`  

**家长端查看地图**

5. 家长账号登录（已与该儿童 **绑定且已接受**）→ 进入 **地图** Tab  
6. 等待几秒，地图上应出现红色 **儿童位置** Marker  
7. 儿童移动后（或刷新儿童端），家长地图 Marker 应跟着移动  
8. 轨迹折线应显示儿童历史路径（有上报记录时）  

**导航功能**

9. 在地图页选择 **驾车** 或 **步行** 模式  
10. 点 **开始导航** → 地图上应画出从家长当前位置到儿童 Marker 的路线  

**验证坐标系修复（偏东南问题）**

11. 对比修复前：Marker 稳定偏离真实位置几百米  
12. 修复后：Marker 应落在道路/建筑物上，与高德地图 App 同位置大致一致  
13. 若仍偏：检查 Console 是否未经 `wgs84ToGcj02` 就上报（`source=browser` 时必须有 GCJ-02 日志）  

**接口权限验证**

14. 用家长 token 调 `POST /api/location/report` → 应返回 403（仅儿童可写）  
15. 未绑定儿童时家长拉位置 → 应无数据或提示未绑定  

### 流程图

![地图：儿童上报 GCJ-02 → 家长拉取 → 高德 Marker/轨迹](./diagrams/09-map.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**GPS→火星坐标** → **儿童上报** → **后端校验入库** → **家长拉取** → **地图 Marker 更新**。

### 片段 1：坐标转换（`coord.ts`）

**这段代码在干什么**：把浏览器 GPS 的 WGS-84 经纬度转成高德地图使用的 GCJ-02（火星坐标）。

**文件路径**：`frontend/src/utils/coord.ts`

```typescript
// frontend/src/utils/coord.ts（节选）
export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  if (outOfChina(lng, lat)) return [lng, lat];  // 中国境外：不做偏移

  // 国测局 GCJ-02 公开算法（椭球参数 A、偏心率 EE）
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  // 按纬度换算偏移量为度数后叠加到原坐标
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lng + dLng, lat + dLat];  // 返回 [GCJ-02 经度, GCJ-02 纬度]
}
```

**逐行要点**：纯前端数学运算，不调接口；境外坐标原样返回。

---

### 片段 2：儿童端上报（优先高德定位 + 浏览器备胎）

**这段代码在干什么**：儿童 Dashboard 定时取位置；**优先**用高德定位（已是 GCJ-02），失败则浏览器 GPS + `wgs84ToGcj02` 转换后再上报。

**文件路径**：`frontend/src/pages/DashboardPage.tsx`

```typescript
// frontend/src/pages/DashboardPage.tsx（节选）
import { wgs84ToGcj02 } from '../utils/coord';

const submit = async (lng, lat, accuracy, source) => {
  const location = { latitude: lat, longitude: lng, accuracy: Math.round(accuracy || 0) };
  console.info(`[位置上报] source=${source} 获取成功(GCJ-02):`, location);
  await reportLocation(location);  // → POST /api/location/report
};

// 备胎：浏览器 navigator.geolocation 返回 WGS-84，必须手工转 GCJ-02
const fallbackBrowserGeo = () => {
  navigator.geolocation.getCurrentPosition((pos) => {
    const [gcjLng, gcjLat] = wgs84ToGcj02(
      pos.coords.longitude,
      pos.coords.latitude
    );
    submit(gcjLng, gcjLat, pos.coords.accuracy || 0, 'browser');
  }, onError, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
};

// 优先：高德 AMap.Geolocation 在国内精度更好，且直接返回 GCJ-02
const doReport = () => {
  if (amapGeo) {
    amapGeo.getCurrentPosition((status, result) => {
      if (status === 'complete' && result.position) {
        const lng = result.position.lng ?? result.position.getLng?.();
        const lat = result.position.lat ?? result.position.getLat?.();
        submit(lng, lat, result.accuracy ?? 0, 'amap');  // 无需 wgs84ToGcj02
      } else {
        fallbackBrowserGeo();  // 高德失败再回退浏览器
      }
    });
  } else {
    fallbackBrowserGeo();
  }
};
```

**逐行要点**：全链路约定「入库坐标 = GCJ-02」；控制台 `source=amap|browser` 和 `(GCJ-02)` 日志可用来确认是否走了转换。

---

### 片段 3：后端校验入库（`location.js`）

**这段代码在干什么**：仅儿童可写入；限流 + 精度校验 + 30 天自动清理旧点（不负责坐标系转换）。

**文件路径**：`backend-node/src/routes/location.js`

```javascript
// backend-node/src/routes/location.js（节选）
const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,   // 每分钟最多 12 次，防刷接口
  message: { code: 429, message: '位置上报过于频繁，请稍后再试', data: null },
});

function pruneOldLocations(userId) {
  db.prepare(
    `DELETE FROM child_locations
     WHERE user_id = ? AND datetime(reported_at) < datetime('now', 'localtime', '-30 days')`
  ).run(userId);
}

router.post('/report', reportLimiter, [
  body('latitude').isFloat({ min: -90, max: 90 }),
  body('longitude').isFloat({ min: -180, max: 180 }),
  body('accuracy').isFloat({ min: 0, max: 500 }),  // 精度差于 500m 拒绝
], handleValidationErrors,
  authenticate,
  authorize('CHILD'),   // 家长调这个接口 → 403
  (req, res) => {
    const { latitude, longitude, address, accuracy } = req.body;
    const info = db.prepare(
      `INSERT INTO child_locations (user_id, latitude, longitude, address) VALUES (?, ?, ?, ?)`
    ).run(req.user.id, latitude, longitude, address || '');
    pruneOldLocations(req.user.id);
    res.json({ code: 200, data: { id: info.lastInsertRowid, latitude, longitude, ... } });
  }
);
```

**逐行要点**：前端已过滤差精度，后端再校验是「第二道防线」；`pruneOldLocations` 防止 SQLite 无限涨。

---

### 片段 4：高德地图初始化与 Marker（`MapComponent.tsx`）

**这段代码在干什么**：动态加载高德 SDK，把已入库的 GCJ-02 坐标直接画 Marker；**不再做坐标转换**。

**文件路径**：`frontend/src/components/MapComponent.tsx`

```typescript
// frontend/src/components/MapComponent.tsx（节选）
const AMAP_KEY = import.meta.env.VITE_AMAP_KEY;
const AMAP_SECRET = import.meta.env.VITE_AMAP_SECRET;

useEffect(() => {
  AMapLoader.load({
    key: AMAP_KEY,
    version: '2.0',
    plugins: ['AMap.Geolocation', 'AMap.Driving', 'AMap.Walking'],
  }).then((AMap) => {
    const map = new AMap.Map(mapRef.current, { zoom: 15, viewMode: '2D' });
    mapInstance.current = map;
    setMapReady(true);
  });
}, []);

const updateChildMarker = useCallback((location) => {
  const position = new AMap.LngLat(location.longitude, location.latitude);
  if (childMarkerRef.current) {
    childMarkerRef.current.setPosition(position);  // 已有标记 → 只移动
  } else {
    childMarkerRef.current = new AMap.Marker({
      position,
      content: `<div>📍 ${t('map.childLocation')}</div>`,  // 自定义红色气泡
    });
    map.add(childMarkerRef.current);
  }
  map.setCenter(position);
}, []);

useEffect(() => {
  if (!mapReady || !childLocation) return;
  updateChildMarker(childLocation);   // 父组件轮询到新坐标 → prop 变 → 标记动
}, [childLocation, mapReady]);
```

**轨迹折线（思路）**：

**文件路径**：`frontend/src/components/MapComponent.tsx`

```typescript
// locationTrail prop 变化时
const path = locationTrail.map((p) => [p.longitude, p.latitude]);
trailPolylineRef.current?.setPath(path);  // Polyline 连点成线
```

**逐行要点**：地图不自己轮询 API，是家长 Dashboard 定时 `getLatest` / `getTrail` 更新 props；`LngLat` 入参默认按 GCJ-02 解释。

---

### 测试踩坑：儿童上报坐标在地图上稳定偏东南几百米（已解决）

> **结论**：本项目在联调阶段**确实遇到过**这个问题，根因是 **WGS-84 与 GCJ-02 坐标系混用**；已通过 `coord.ts` 转换 + 高德原生定位双路径**解决**。下面按「现象 → 原因 → 修复 → 验证」说明，可作为工程问题排查案例讲。

#### 1. 测试时看到的现象

| 表现 | 说明 |
|------|------|
| 偏差稳定 | 儿童站在原地不动，家长地图上红色 Marker **总是**偏出去，不是随机乱跳 |
| 偏差量级 | 大约 **300～500 米**（视城市纬度略有差异） |
| 偏差方向 | 你观察到 **偏东南**；不同参照系下描述可能是东南/西南，但关键是 **方向固定、距离固定** |
| 易误判 | 第一反应常是「GPS 不准」「高德 Key 错了」「室内信号差」——换网络、换手机往往**依旧偏** |

早期版本儿童端若直接用 `navigator.geolocation` 拿到经纬度就 `reportLocation`，不做任何处理，就会稳定复现上述现象。

#### 2. 根因：不是定位坏了，是两套坐标叠在一起

国内地图与 GPS 使用**两套不同的经纬度数值**：

```
真实地理位置（地面上同一个点）
        │
        ├─ GPS / 浏览器 geolocation  →  WGS-84 坐标（国际标准）
        │
        └─ 高德 / 腾讯 / 国内地图   →  GCJ-02 坐标（国测局加密，俗称「火星坐标」）
```

- **WGS-84**：手机芯片、浏览器 `navigator.geolocation` 输出的坐标系。  
- **GCJ-02**：高德 Web 地图底图、Marker、`LngLat`、路线规划使用的坐标系。  

在中国大陆，同一点位的 WGS-84 与 GCJ-02 数值不同。若把 WGS-84 **当作** GCJ-02 画在高德地图上：

- 偏移量由国测局算法决定，**全国大部分地区几百米量级**；  
- 偏移**方向相对固定**（你测试中表现为向东南滑移）；  
- 与卫星信号强弱无关，所以表现为「**永远偏**」。

用生活类比：两套地图用两套「地址编号」描述同一个门牌号，把 A 套编号直接填进 B 套地图，钉图钉的位置必然歪。

#### 3. 本项目的解决办法（已落地代码）

约定：**从儿童上报 → 数据库存储 → 家长地图展示，全链路统一使用 GCJ-02**。

| 环节 | 文件路径 | 做法 |
|------|----------|------|
| **转换算法** | `frontend/src/utils/coord.ts` | `wgs84ToGcj02(lng, lat)` 实现公开 GCJ 偏移算法 |
| **上报（优先）** | `frontend/src/pages/DashboardPage.tsx` | `AMap.Geolocation.getCurrentPosition` → 返回已是 GCJ-02，直接上报 |
| **上报（备胎）** | 同上 `fallbackBrowserGeo` | 浏览器 GPS 得 WGS-84 → **必须先** `wgs84ToGcj02` 再 `reportLocation` |
| **展示** | `frontend/src/components/MapComponent.tsx` | `new AMap.LngLat(lng, lat)` 直接使用库中 GCJ-02 坐标，**不再二次转换** |
| **后端** | `backend-node/src/routes/location.js` | 原样存经纬度；约定前端已统一坐标系 |

**注意避免两个常见误修**：

1. **只转展示、不转上报** —— 库里的点仍是 WGS-84，换设备仍偏。  
2. **GCJ 坐标再转一次** —— 双重转换会偏到另一个方向，问题依旧。

#### 4. 修复前后数据流对比

**修复前（会偏）**：

```
儿童手机 GPS (WGS-84)
    → 原样 POST /api/location/report
    → SQLite 存 WGS-84
    → 家长 MapComponent 按 GCJ-02 画 Marker
    → 系统性偏移 ~300–500m（你看到的偏东南）
```

**修复后（已对齐）**：

```
儿童手机
    ├─ 路径 A：AMap.Geolocation → GCJ-02 ─┐
    └─ 路径 B：geolocation → wgs84ToGcj02 → GCJ-02 ─┤
                                                    ↓
                              POST /api/location/report（GCJ-02）
                                                    ↓
                              家长 MapComponent 画 Marker（GCJ-02）
                                                    ↓
                              标记与真实位置对齐（只剩 GPS 正常误差，约十余米级）
```

#### 5. 如何自行验证已修好

1. 儿童端打开浏览器控制台，看上报日志：应出现 `[位置上报] source=amap ... (GCJ-02)` 或 `source=browser ... (GCJ-02)`。  
2. 儿童站定，家长地图刷新后 Marker 应落在建筑物/道路上，而不是稳定偏出去几百米。  
3. 可与高德地图 App 同位置对比，误差应回到正常 GPS 精度范围，而非固定几百米。  
4. 若仍偏：检查是否误把 GCJ 当 WGS 又转了一次，或 Key/安全密钥未配导致走了异常分支。

#### 6. 一句话总结

> 测试时儿童端 WGS-84 坐标直接画在高德 GCJ-02 底图上，会稳定偏几百米；我们通过 `coord.ts` 统一转换，并优先使用高德定位直出火星坐标，全链路 GCJ-02 对齐后问题已解决。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `MapComponent.tsx` | 高德地图 UI |
| `locationService.ts` | 前端位置接口 |
| `routes/location.js` | 上报/查询/轨迹 |
| `utils/coord.ts` | 坐标转换 |
| `DashboardPage.tsx` | 定时上报与拉取 |

---

## 5. 常见疑惑

**问：为什么用 Web 地图不用原生 SDK？**  
答：与 React 同栈，一套代码；避免维护 Android 双份。

**问：标点偏了？**  
答：先确认儿童端是否已转 GCJ-02（看控制台 `source=amap|browser` 与 `(GCJ-02)` 日志）；常见根因是 WGS-84 直接上报，表现为稳定偏几百米而非随机抖动。

**问：为什么测试时偏东南？**  
答：WGS-84 与 GCJ-02 混用的系统性偏移，方向随地区略有差异；修复方式是全链路统一火星坐标，而非调高德 Key。

**问：实时定位是靠 WebSocket 吗？**  
答：不是。坐标走 **REST**：儿童 `POST /report`，家长 `GET /child/:id` 每 30 秒轮询；同浏览器多标签页用 **BroadcastChannel** 秒级刷新。WebSocket 在本项目只用于聊天/通话信令（亮点 9）。

**问：必须用 Docker 才能看地图吗？**  
答：不必。开发用 `npm run dev` 或 `npm run mobile:dev` 即可；Docker 是生产部署方式，见文首「项目如何运行」。

---

## 6. 讲解稿（约 2.5 分钟）

> 第八个亮点是地图。儿童定时上报，后端校验精度与限流；家长端高德 Web API 展示 Marker 和轨迹折线，支持驾车步行路线。联调时我们遇到过 WGS-84 直接画在 GCJ 地图上稳定偏几百米的问题，通过 coord.ts 转换并优先用高德定位直出火星坐标解决。选 Web API 是为与 React 同栈。

---

---

# 亮点 9：WebSocket 实时通信

## 1. 是什么

### 定义

**WebSocket** 是浏览器与服务器之间的**长连接**：握手一次后，双方可随时互发消息，适合聊天。本项目还用同一条连接传**音视频通话信令**（真正声音走点对点，不过服务器）。

### 实时通信怎么实现（整体链路）

```
登录后 ChatWsBridge 挂载
  ① chatService.connect(accessToken) → new WebSocket('/ws/chat?token=...')
  ② 后端 server.on('upgrade') → verifyAccessToken(query.token) → wss.handleUpgrade
  ③ 连接成功 → onlineClients Map 登记 userId → ws

发消息（ChatPanel 点发送）
  ④ ws.send(JSON) → handleMessage
  ⑤ areUsersBound 校验亲子绑定
  ⑥ 普通聊天：INSERT chat_messages → sendToUser 推在线对端
  ⑦ CALL_* 信令：只转发不存库（WebRTC 用）
  ⑧ 离线消息：GET /api/chat/history 补拉

保活与重连
  ⑨ 前端 setInterval 发 PING → 服务端回 PONG
  ⑩ 断线 scheduleReconnect；token 刷新后 ensureConnected 用新 token 重连
  ⑪ Docker：Nginx /ws/ 配 Upgrade + Connection upgrade
```

### 用了哪些包 / API / 模块

| 类别 | 名称 | 作用 |
|------|------|------|
| **服务端 WS** | npm 包 `ws` 的 `WebSocketServer({ noServer: true })` | 与 Express 共用 8080 |
| **握手** | `http.Server` 的 `upgrade` 事件 + `verifyAccessToken` | URL 参数带 JWT |
| **业务** | `websocket/chat.js` 的 `handleMessage`、`sendToUser` | 绑定校验、聊天/信令分流 |
| **在线表** | 内存 `Map<userId, WebSocket>` | 推送目标查找 |
| **持久化** | SQLite `chat_messages` + `routes/chat.js` GET `/history` | 离线可查 |
| **绑定** | `utils/bindCheck.js` 的 `areUsersBound` | 与 HTTP 同一套规则 |
| **前端** | `services/chatService.ts` | connect、心跳、重连、globalMessageBus |
| **挂载** | `components/ChatWsBridge.tsx` | 登录后建立连接 |
| **UI** | `components/ChatPanel.tsx` | 收消息、ws.send 发送 |
| **反代** | `deploy/nginx-docker.conf` 的 `/ws/` | 协议升级，Docker 必配 |
| **信令** | `CALL_OFFER/ANSWER/ICE/HANGUP/REJECT` | WebRTC 信令透传，媒体不走服务器 |

### 核心概念

| 概念 | 解释 |
|------|------|
| **长连接** | 不像普通 HTTP 一问一答就断，而是一直通着 |
| **协议升级 Upgrade** | 先用 HTTP 握手，再升级为 WebSocket |
| **在线表** | 内存里记「哪个用户编号对应哪条连接」，好推送 |
| **信令** | 通话前交换的连接信息，不存数据库 |
| **绑定校验** | 只有已绑定亲子才允许发消息 |

### 生活类比

- HTTP = 发短信，发一条等一条  
- WebSocket = 打电话，线一直通  
- 信令 = 交换号码；声音本身不经过你家服务器  

---

## 2. 实现流程与操作步骤

| 步骤 | 在哪里 | 做什么 | 为什么 |
|------|--------|--------|--------|
| 1 | 后端 `ws` 包 | 创建 WebSocket 服务，挂到 HTTP 服务器 | 与 Express 同端口 |
| 2 | `chat.js` | 监听 upgrade，验访问令牌 | 未登录不能连 |
| 3 | 连接建立 | 写入 onlineClients 表 | 知道推给谁 |
| 4 | 收消息 | 先 areUsersBound，再分聊天/信令 | 安全+分类处理 |
| 5 | 聊天 | INSERT 数据库再推送 | 离线可查历史 |
| 6 | 信令 | 只转发不存库 | 临时数据 |
| 7 | 前端 `chatService.ts` | 连接、心跳、断线重连 | 长连接要保活 |
| 8 | Nginx | `/ws/` 配 Upgrade 头 | Docker 环境必需 |

**操作步骤（落地顺序）**：

1. 后端确认已安装 `ws` 包（已在 `package.json`）  
2. 新建 `websocket/chat.js`：`WebSocketServer({ noServer: true })`  
3. 在 `setupWebSocket(server)` 里监听 `server.on('upgrade')`，验 URL 中访问令牌  
4. 连接建立后写入 `onlineClients` Map；处理 `message`、PING/PONG、close  
5. 实现 `handleMessage`：`areUsersBound` → 信令只转发 / 聊天 INSERT 后推送  
6. 在 `app.js` 用 `http.createServer(app)`，启动前调用 `setupWebSocket(server)`  
7. 编写 `routes/chat.js` 提供 `GET /history` 补离线消息  
8. 前端编写 `services/chatService.ts`：connect、心跳、重连、`ensureConnected`  
9. 编写 `components/ChatWsBridge.tsx`：登录后在 Dashboard 挂载连接  
10. `ChatPanel.tsx` 通过 `globalMessageBus` 收消息；发送走 `ws.send`  
11. `deploy/nginx-docker.conf` 配置 `/ws/` 反代与 Upgrade 头（Docker 必做）  
12. 验证：双浏览器双角色互发消息；一方离线后上线能拉历史  

### 具体操作

**双端实时聊天**

1. 浏览器 A：家长账号登录 → 进入聊天页  
2. 浏览器 B（或隐身窗口）：儿童账号登录 → 进入聊天页  
3. 确认双方已完成 **绑定** 且儿童端已 **接受**  
4. 开发者工具 → Network → WS，两端应各有一条 `ws://.../ws/chat?token=...` 状态 **101**  
5. 儿童端输入「你好」→ 点发送  
6. 家长端 **无需刷新**，聊天气泡应立即出现该消息  
7. 家长回复 → 儿童端同样即时显示  

**验证消息持久化（离线补偿）**

8. 关闭家长端浏览器（模拟离线）  
9. 儿童再发一条消息  
10. 重新打开家长端并登录 → 进入聊天页，应能通过 `GET /api/chat/history` 拉到离线期间的消息  

**验证心跳与重连**

11. WS 连接建立后，Frames 面板应周期性出现 `{"type":"PING"}` / `{"type":"PONG"}`  
12. 后端重启（`docker compose restart backend`）后，前端应自动重连（几秒内 WS 恢复）  

**验证鉴权**

13. 未登录直接访问 `ws://IP/ws/chat`（无 token）→ 应连接失败  
14. 未绑定用户之间发消息 → 应收到 `ERROR` 类型提示  

**Docker 环境必查**

15. 若 WS 一直 pending 或失败：检查 `deploy/nginx-docker.conf` 的 `/ws/` 是否含 `Upgrade`、`Connection: upgrade`  

### 流程图

**A 发「你好」**：ChatPanel → WS → 服务端入库 → 推给 B → B 界面追加气泡

![WebSocket 实时聊天与信令分流](./diagrams/10-websocket.png)

---

## 3. 代码片段与讲解

> 读代码顺序建议：**HTTP 升级握手验令牌** → **在线表登记** → **消息分流（聊天 vs 信令）** → **前端连接+心跳**。

### 片段 1：挂载 WebSocket 与握手验令牌（`websocket/chat.js`）

**这段代码在干什么**：与 Express 共用 8080 端口；在 HTTP 升级为 WebSocket 之前验证 URL 里的 accessToken。

**文件路径**：`backend-node/src/websocket/chat.js`

```javascript
// backend-node/src/websocket/chat.js（节选）
const { WebSocketServer } = require('ws');
const onlineClients = new Map();  // userId → WebSocket 实例

function setupWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });
  // noServer: true → 不单独 listen 端口，由下面 upgrade 事件手动接管

  server.on('upgrade', (req, socket, head) => {
    const { pathname, query } = url.parse(req.url, true);

    if (pathname !== '/ws/chat') {
      socket.destroy();              // 非聊天路径一律拒绝
      return;
    }

    const token = query.token;       // 浏览器 WS 不便带 Authorization 头，故放 query
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const payload = verifyAccessToken(token);  // 与 HTTP 接口同一套 JWT 验证
    if (!payload) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    if (!user) { socket.destroy(); return; }

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.user = user;                // 后续消息处理直接用 ws.user，不用再查库
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const userId = ws.user.id;
    const prev = onlineClients.get(userId);
    if (prev && prev.readyState === 1) prev.close();  // 同用户新连接踢掉旧连接
    onlineClients.set(userId, ws);
    // ...
  });
}
```

**逐行要点**：鉴权发生在 `upgrade` 阶段，未登录根本建不成长连接；`ws.user` 避免每条消息重复验 JWT。

---

### 片段 2：聊天入库 vs 信令透传（`handleMessage`）

**这段代码在干什么**：先校验亲子绑定，再按消息类型分流——聊天写库+推送，通话信令只转发。

**文件路径**：`backend-node/src/websocket/chat.js`（`handleMessage`）

```javascript
const SIGNAL_TYPES = ['CALL_OFFER', 'CALL_ANSWER', 'CALL_ICE', 'CALL_HANGUP', 'CALL_REJECT'];

function handleMessage(ws, msg) {
  const receiverId = Number(msg.receiverId);
  const senderId = ws.user.id;

  if (!areUsersBound(senderId, receiverId)) {
    ws.send(JSON.stringify({ type: 'ERROR', message: '未绑定关系，无法通信' }));
    return;                          // 与 HTTP 接口同一套绑定规则
  }

  // ── 分支 A：WebRTC 信令，不存库 ──
  if (SIGNAL_TYPES.includes(msg.type)) {
    const ok = sendToUser(receiverId, {
      type: msg.type, senderId, receiverId, data: msg.data, callType: msg.callType,
    });
    if (!ok) ws.send(JSON.stringify({ type: 'CALL_UNAVAILABLE', receiverId }));
    return;
  }

  // ── 分支 B：普通聊天，先 INSERT 再推送 ──
  const content = String(msg.content || '').trim();
  if (!content || content.length > 2000) return;

  const info = db.prepare(
    `INSERT INTO chat_messages (sender_id, receiver_id, content, msg_type) VALUES (?, ?, ?, ?)`
  ).run(senderId, receiverId, content, msg.type || 'TEXT');

  const payload = { id: String(info.lastInsertRowid), senderId, content, ... };
  sendToUser(receiverId, payload);   // 推给在线对端
  sendToUser(senderId, payload);       // 回显给发送方，列表实时更新
}
```

**逐行要点**：聊天必须先入库——对方离线时靠 `GET /api/chat/history` 补消息；信令是临时的，落库没意义。

---

### 片段 3：前端连接、心跳与重连（`chatService.ts`）

**这段代码在干什么**：登录后建立 WS，定时 PING 保活，令牌刷新后 `ensureConnected` 用新 token 重连。

**文件路径**：`frontend/src/services/chatService.ts`

```typescript
// frontend/src/services/chatService.ts（节选）
const HEARTBEAT_INTERVAL_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 60_000;

function connect(accessToken: string) {
  const wsUrl = `${getWsBaseUrl()}?token=${encodeURIComponent(accessToken)}`;
  const ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    heartbeatTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'PING' }));  // 服务端回 PONG
      }
    }, HEARTBEAT_INTERVAL_MS);
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'PONG') { lastPongAt = Date.now(); return; }
    if (SIGNAL_TYPES.has(msg.type)) signalBus.emit(msg);
    else globalMessageBus.emit(msg);                // ChatPanel 订阅此总线
  };

  ws.onclose = () => scheduleReconnect();           // 断线指数退避重连
}

ensureConnected(newToken) {
  if (this.token !== newToken) {
    this.disconnect();
    this.connect(newToken);                          // request.ts 刷新 token 后调用
  }
}
```

**`ChatWsBridge` 挂载时机**：

**文件路径**：`frontend/src/components/ChatWsBridge.tsx`

```tsx
// 登录进入 Dashboard 后挂载，保证有 token 才 connect
<ChatWsBridge accessToken={accessToken} />
```

**逐行要点**：HTTP 负责拉历史，WS 负责「在线即时」；心跳防 NAT/代理静默断连；`ensureConnected` 把认证链路和聊天链路接在一起。

---

## 4. 文件地图

| 文件 | 职责 |
|------|------|
| `websocket/chat.js` | WS 服务端 |
| `app.js` | 挂载 upgrade |
| `services/chatService.ts` | 前端连接与心跳 |
| `components/ChatWsBridge.tsx` | 登录后建立连接 |
| `components/ChatPanel.tsx` | 聊天 UI |
| `deploy/nginx-docker.conf` | `/ws/` 反代 |

---

## 5. 常见疑惑

**问：对方离线消息呢？**  
答：已 INSERT；上线后 HTTP 拉历史，WS 只管实时。

**问：音频过服务器吗？**  
答：不过，只传信令；复杂网络可能要 TURN（后续改进）。

---

## 6. 讲解稿（约 3 分钟）

> 第九个亮点是 WebSocket 实时通信。长连接地址 /ws/chat，升级阶段验访问令牌，维护在线表。消息先校验亲子绑定：聊天入库再推送，通话信令只转发。前端心跳与令牌刷新后重连。WebRTC 媒体点对点，服务器不传音频。离线靠 HTTP 历史补偿。

---

---

# 附录：现场演示顺序（5 分钟）

1. 打开 http://39.96.41.232  
2. 短信登录家长 → 地图看位置  
3. 齿轮切换英文 + 暗色  
4. AI 问一句话  
5. 儿童端发聊天 → 家长端即时收到  
6. （可选）展示 GitHub Actions 绿勾  

---

# 附录：九亮点一句话背诵

| # | 是什么 | 核心实现 |
|---|--------|----------|
| 1 | 环境打包运行 | Compose 双容器 + Nginx 反代 + Volume |
| 2 | 提交自动验 | GitHub Actions + 19 项冒烟 |
| 3 | 短信+双令牌 | Spug + JWT + 刷新轮转 |
| 4 | 中英文与主题 | i18next + ThemeContext |
| 5 | AI 安全问答 | 后端代理 DeepSeek |
| 6 | 说话变文字 | Capacitor/浏览器双通道 |
| 7 | 一套代码多端 | Capacitor + 断点 + 同源 |
| 8 | 儿童位置可视化 | 高德 Web + 上报拉取 |
| 9 | 实时聊天 | WebSocket + 信令透传 |
