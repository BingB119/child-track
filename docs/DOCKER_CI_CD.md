# Docker 容器化 + CI/CD 部署指南

本项目支持 **Docker Compose 一键运行**，以及 **GitHub Actions** 自动构建与部署。

---

## 一、架构说明

```
浏览器 :80
    ↓
┌─────────────┐     /api  /ws
│  web (Nginx)│ ──────────────→ ┌─────────────────┐
│  前端静态    │                 │ backend (Node)  │
└─────────────┘                 │ SQLite 数据卷    │
                                └─────────────────┘
```

| 容器 | 作用 |
|------|------|
| `web` | Nginx 托管 `frontend/dist`，反代 `/api`、`/ws` |
| `backend` | Node.js API + WebSocket，数据持久化到 Docker Volume |

与传统 `deploy/bootstrap-ubuntu.sh`（Nginx + PM2）**并存**，可任选一种。

---

## 二、本地 Docker 部署（Windows / Mac / Linux）

### 1. 安装 Docker

- Windows：安装 [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Linux：`curl -fsSL https://get.docker.com | sh`

### 2. 准备环境变量

```powershell
cd d:\zg666\project\project-myself
copy .env.docker.example .env.docker
```

编辑 `.env.docker`，至少修改：

```env
JWT_ACCESS_SECRET=随机32位以上字符串
JWT_REFRESH_SECRET=另一段随机字符串
PHONE_SALT=随机盐

# 与 backend-node/.env 中相同
SPUG_TEMPLATE_ID=你的Spug模板ID
DEEPSEEK_API_KEY=sk-你的DeepSeek密钥
VITE_AMAP_KEY=你的高德Key
VITE_AMAP_SECRET=你的高德安全密钥

# 本地调试可开虚拟登录
ALLOW_DEV_LOGIN=true
```

### 3. 启动

```powershell
docker compose --env-file .env.docker up -d --build
```

或使用 npm 脚本：

```powershell
npm run docker:up
```

### 4. 访问与验证

- 浏览器：`http://localhost`
- 冒烟测试：

```powershell
npm run docker:smoke
```

### 5. 常用命令

```powershell
docker compose --env-file .env.docker ps          # 状态
docker compose --env-file .env.docker logs -f     # 日志
npm run docker:down                               # 停止并删除容器
```

---

## 三、云服务器 Docker 部署

### 方式 A：脚本部署（推荐）

```bash
# 服务器上
sudo apt-get install -y docker.io docker-compose-plugin
sudo usermod -aG docker $USER   # 重新登录生效

cd /opt/childtrack
git clone <你的仓库> .          # 或 scp 上传
cp .env.docker.example .env.docker
nano .env.docker                # 填密钥、PUBLIC_URL=http://公网IP

bash deploy/docker-deploy.sh
```

安全组放行 **80**（和 443 若上 HTTPS）。

### 方式 B：沿用旧脚本

仍可使用 `deploy/bootstrap-ubuntu.sh`（Nginx + PM2，非 Docker）。

---

## 四、CI/CD（GitHub Actions）

详细配置步骤见 **[docs/GITHUB_CICD_SETUP.md](./GITHUB_CICD_SETUP.md)**。

### CI（自动测试）

触发：`push` / `pull_request` 到 `main` 或 `master`。

流程：

1. `docker compose build`
2. 启动容器
3. 等待 `/api/health`
4. 运行 `node scripts/docker-smoke.mjs`（含自动绑定、WebSocket 聊天）

配置文件：`.github/workflows/ci.yml`

### CD（自动部署）

触发：CI 在 `main`/`master` **成功后**自动执行，或 Actions 页手动 Run。

需在 GitHub **Settings → Secrets** 配置：

| Secret | 说明 |
|--------|------|
| `DEPLOY_HOST` | 服务器 IP |
| `DEPLOY_USER` | SSH 用户名 |
| `DEPLOY_SSH_KEY` | SSH 私钥 |
| `DEPLOY_PATH` | 可选，默认 `/opt/childtrack` |

可选：`DEEPSEEK_API_KEY`（CI 真 AI 测试）

未配置 `DEPLOY_HOST` 时 CD 自动跳过，不影响 CI。

---

## 五、答辩 / 简历怎么写

> 采用 Docker Compose 将前端 Nginx 与 Node 后端容器化部署；GitHub Actions 实现 push 后自动构建镜像、健康检查与 API 冒烟测试，main 分支 CI 通过后 SSH 触发服务器 `docker compose up` 持续部署。

---

## 六、故障排查

| 现象 | 处理 |
|------|------|
| `JWT_ACCESS_SECRET` 报错 | `.env.docker` 未创建或变量为空 |
| 页面能开，API 全挂 | 检查 `docker compose logs backend` |
| 地图空白 | 构建时 `VITE_AMAP_KEY` 未传入，需 `--build` 重建 web 镜像 |
| AI 离线回复 | `DEEPSEEK_API_KEY` 未写入 `.env.docker` 或未重启 backend |
| 虚拟登录 404 | 生产需 `ALLOW_DEV_LOGIN=true` 或用手机号+短信登录 |
| 端口占用 | `.env.docker` 改 `HTTP_PORT=8088` |

---

## 七、相关文件

| 文件 | 说明 |
|------|------|
| `docker-compose.yml` | 编排 web + backend |
| `backend-node/Dockerfile` | 后端镜像 |
| `frontend/Dockerfile` | 前端构建 + Nginx |
| `deploy/nginx-docker.conf` | 容器内 Nginx 配置 |
| `.env.docker.example` | 环境变量模板 |
| `.github/workflows/ci.yml` | CI 流水线 |
| `.github/workflows/cd.yml` | CD 流水线 |
| `deploy/docker-deploy.sh` | 服务器一键部署脚本 |
