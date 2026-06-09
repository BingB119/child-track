# 儿童定位管控系统

家长端 + 儿童端：实时定位、即时通讯、AI 安全助手、语音/视频通话。

## 快速启动（本机 + 手机同 WiFi）

```powershell
# 1. 安装依赖
cd backend-node && npm install && cd ../frontend && npm install && cd ..

# 2. 配置高德 Key（复制 frontend/.env.example 为 .env 并填写）
copy frontend\.env.example frontend\.env

# 3. 一键启动（后端 8080 + 前端 5173，局域网可访问）
npm install
npm run mobile:dev
```

手机浏览器打开终端里显示的 `http://192.168.x.x:5173`。

开发模式验证码：看**后端终端**打印的 `[DEV] SMS code` 或 `[SMS] code`。

## 功能清单

| 功能 | 说明 |
|------|------|
| 登录 | 手机号 + 短信验证码；家长/儿童双角色 |
| 绑定 | 家长发起 → 儿童同意（PENDING → ACCEPTED） |
| 定位 | 儿童 30s 上报；家长高德地图查看 |
| 聊天 | WebSocket 实时 + 历史记录 |
| 通话 | WebRTC 语音/视频（需 HTTPS 或局域网） |
| AI | DeepSeek 儿童安全助手 |
| 主题 | 亮/暗 + 主题色 |
| 通知 | 铃铛 + 浏览器通知 |
| 移动端 | 响应式 UI；Capacitor Android；服务器设置 |

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run mobile:dev` | 局域网开发（推荐） |
| `npm run mobile:sync` | 同步 IP 到 `.env.mobile.local` |
| `npm run mobile:build` | 构建移动端 + Capacitor sync |
| `npm run docker:up` | Docker 一键启动 |
| `npm run docker:down` | Docker 停止 |
| `npm run docker:smoke` | Docker 环境冒烟测试（CI 同款） |
| `backend-node` 内 `npm run dev` | 仅后端 |
| `frontend` 内 `npm run dev` | 仅前端 |

## 云服务器部署

| 方式 | 文档 |
|------|------|
| 传统脚本（Nginx + PM2） | [deploy/DEPLOY_ALIYUN.md](deploy/DEPLOY_ALIYUN.md) |
| **Docker + CI/CD** | [docs/DOCKER_CI_CD.md](docs/DOCKER_CI_CD.md) · [docs/GITHUB_CICD_SETUP.md](docs/GITHUB_CICD_SETUP.md) |

```powershell
copy .env.docker.example .env.docker   # 编辑密钥
docker compose --env-file .env.docker up -d --build
```

部署后手机访问 `http://你的公网IP`，登录页「服务器设置」填同一地址。

## 文档

- [MOBILE.md](MOBILE.md) — 手机访问 / 内网穿透 / App
- [FEATURES_GUIDE.md](FEATURES_GUIDE.md) — 功能实现说明
- [docs/ACCEPTANCE_TEST.md](docs/ACCEPTANCE_TEST.md) — 功能验收测试清单（逐步点击）
- [docs/DEFENSE_MASTER.md](docs/DEFENSE_MASTER.md) — **答辩总索引（四步法：技术栈·流程·话术·简历·面试·Q&A）**
- [docs/DEFENSE_READ_ALOUD.md](docs/DEFENSE_READ_ALOUD.md) — **答辩/面试照着读**（3W1H + 实现详解 + 流程图）
- [docs/DEFENSE_GUIDE.md](docs/DEFENSE_GUIDE.md) — **答辩全攻略**（亮点、原理、优化、简历、面试）
- [docs/DEFENSE_SCRIPT.md](docs/DEFENSE_SCRIPT.md) — 分模块备课（3W1H + 原理对比表）
