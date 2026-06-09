# GitHub Actions CI/CD 一键配置清单
# 按顺序完成即可启用自动测试 + 自动部署

## 第一步：把代码推到 GitHub

```powershell
cd d:\zg666\project\project-myself
git init
git add .
git commit -m "feat: Docker 容器化与 CI/CD 流水线"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

推送后打开 GitHub 仓库 → **Actions**，应看到 **CI** 工作流自动运行。

---

## 第二步：CI 会自动做什么

| 步骤 | 说明 |
|------|------|
| 1 | 复制 `.env.docker.example` 并注入 CI 测试密钥 |
| 2 | `docker compose build` 构建前后端镜像 |
| 3 | 启动容器，等待 `/api/health` |
| 4 | 运行 `scripts/docker-smoke.mjs`（自动绑定 + 聊天 + 位置等） |

**可选 Secret**（Settings → Secrets → Actions）：

| Secret | 作用 |
|--------|------|
| `DEEPSEEK_API_KEY` | CI 中跑真 AI 测试；不配则跳过 AI 用例 |

---

## 第三步：配置 CD 自动部署（可选）

在 GitHub **Settings → Secrets and variables → Actions** 添加：

| Secret | 必填 | 示例 |
|--------|------|------|
| `DEPLOY_HOST` | 是 | `60.205.179.23` |
| `DEPLOY_USER` | 是 | `ubuntu` |
| `DEPLOY_SSH_KEY` | 是 | SSH 私钥全文（`-----BEGIN...`） |
| `DEPLOY_PATH` | 否 | `/opt/childtrack` |
| `DEPLOY_SSH_PORT` | 否 | `22` |

### 服务器一次性准备

```bash
# 安装 Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# 克隆项目
sudo mkdir -p /opt/childtrack
sudo chown $USER:$USER /opt/childtrack
git clone https://github.com/你的用户名/你的仓库名.git /opt/childtrack
cd /opt/childtrack

# 配置环境变量
cp .env.docker.example .env.docker
nano .env.docker   # 填 JWT、DeepSeek、高德、Spug 等

# 首次部署
bash deploy/docker-deploy.sh
```

### 触发 CD 的方式

1. **自动**：`main` 分支 CI 成功后自动触发 CD
2. **手动**：Actions → **CD** → **Run workflow**

---

## 第四步：本地验证（与 CI 相同）

```powershell
docker compose --env-file .env.docker up -d --build
npm run docker:smoke
```

应看到 **18/18 或 17/18 通过**（无 DeepSeek Key 时 AI 跳过）。

---

## 流水线架构

```
git push main
    ↓
┌─────────────────────────┐
│  CI (ci.yml)            │
│  Docker build + up      │
│  smoke-test (全 API)    │
└───────────┬─────────────┘
            │ success
            ↓
┌─────────────────────────┐
│  CD (cd.yml)            │  ← 需 DEPLOY_* Secrets
│  SSH → git pull         │
│  docker compose up      │
└─────────────────────────┘
```

---

## 答辩话术

> 项目采用 Docker Compose 容器化部署，GitHub Actions 实现 CI/CD：推送代码后自动构建镜像、启动容器并执行全量 API 冒烟测试；main 分支 CI 通过后，通过 SSH 自动部署到云服务器，实现持续集成与持续交付。
