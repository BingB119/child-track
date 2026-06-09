# 阿里云 Ubuntu 部署指南

> **你的服务器示例：** Ubuntu 22.04，公网 IP `60.205.179.23`  
> **我无法替你登录服务器**，但可按下面「三步走」在本机执行脚本完成部署。

## 最快三步走（推荐）

### 1. 阿里云安全组

入方向放行：**22、80、443**（不要对公网开放 8080）。

### 2. Windows 上传代码

在项目根目录 PowerShell：

```powershell
.\deploy\upload-from-windows.ps1
# 默认上传到 ubuntu@60.205.179.23，用户是 root 则:
.\deploy\upload-from-windows.ps1 -Server root@60.205.179.23
```

### 3. SSH 登录服务器，清理（可选）+ 一键部署

```bash
ssh ubuntu@60.205.179.23

# 若要删掉上次部署的本项目（输入 yes 确认）
sudo bash /opt/childtrack/deploy/clean-server.sh

# 一键部署
cd /opt/childtrack
sudo PUBLIC_HOST=60.205.179.23 bash deploy/bootstrap-ubuntu.sh
```

手机/浏览器访问：**http://60.205.179.23**

---

## 怎么「清空」服务器？

| 目的 | 做法 |
|------|------|
| 只删掉本项目，重装 | 运行 `deploy/clean-server.sh`（见上） |
| 看服务器里有什么 | `ls -la /opt /var/www` `pm2 list` `sudo systemctl list-units --type=service` |
| 整台系统恢复出厂 | 阿里云控制台 → 实例 → **更换系统盘**（会清空所有数据，慎用） |

**不要**随便 `rm -rf /*`；只清理 `/opt/childtrack` 和 nginx/pm2 即可。

---

本项目可以在 **阿里云 ECS（Ubuntu 22.04/24.04）** 上运行，推荐架构：

```
手机浏览器 / App
       ↓ HTTPS (443)
    Nginx（静态前端 + 反代 API/WebSocket）
       ↓
  Node.js 后端 (127.0.0.1:8080) + SQLite 文件
```

同一域名访问页面和接口时，**不会有跨域问题**，手机也不用再填局域网 IP。

---

## 一、服务器要求

| 项目 | 建议 |
|------|------|
| 系统 | Ubuntu 22.04 LTS 或 24.04 LTS |
| 配置 | 1 核 2G 起步（演示/毕设够用） |
| 域名 | 可选；有域名才能免费申请 HTTPS（Let's Encrypt） |
| 安全组 | 放行 **22**（SSH）、**80**、**443**；**不要**对公网开放 8080 |

---

## 二、服务器初始化

SSH 登录后执行：

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git nginx

# Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

node -v   # 应 >= v18
npm -v

# 进程守护
sudo npm install -g pm2
```

---

## 三、上传代码

在**本机**打包上传，或在服务器 `git clone`：

```bash
# 服务器上示例
cd /opt
sudo mkdir -p childtrack && sudo chown $USER:$USER childtrack
cd childtrack
git clone <你的仓库地址> .
# 或 scp -r 整个 project-myself 目录到 /opt/childtrack
```

---

## 四、构建前端（在本机或服务器）

将 `https://你的域名` 写入构建环境（**不要**带 `/api`）：

```bash
cd /opt/childtrack/frontend

cat > .env.production << 'EOF'
VITE_API_ORIGIN=https://你的域名.com
VITE_AMAP_KEY=你的高德Key
VITE_AMAP_SECRET=你的高德Secret
EOF

npm ci
npm run build
# 产物在 frontend/dist
```

> 没有域名、仅用 IP 测试时：`VITE_API_ORIGIN=http://公网IP`（部分手机功能受限，正式请用域名+HTTPS）。

---

## 五、配置并启动后端

```bash
cd /opt/childtrack/backend-node
npm ci --omit=dev

# 生产环境变量（务必改掉默认密钥）
cat > .env << 'EOF'
PORT=8080
HOST=127.0.0.1
JWT_ACCESS_SECRET=请换成随机长字符串
JWT_REFRESH_SECRET=请换成另一段随机字符串
PHONE_SALT=请换成随机盐
SPUG_TEMPLATE_ID=你的短信模板ID
DEEPSEEK_API_KEY=你的DeepSeekKey
EOF

# 用 pm2 守护
pm2 start src/app.js --name childtrack-api
pm2 save
pm2 startup   # 按提示执行生成的 sudo 命令，开机自启
```

数据库文件自动生成在：`backend-node/data/childtrack.db`，注意备份此目录。

---

## 六、Nginx 配置（同域名反代，推荐）

假设域名为 `childtrack.example.com`，将 `deploy/nginx-childtrack.conf` 复制并修改：

```bash
sudo cp /opt/childtrack/deploy/nginx-childtrack.conf /etc/nginx/sites-available/childtrack
sudo sed -i 's/childtrack.example.com/你的域名/g' /etc/nginx/sites-available/childtrack
sudo ln -sf /etc/nginx/sites-available/childtrack /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

静态文件目录：

```bash
sudo mkdir -p /var/www/childtrack
sudo cp -r /opt/childtrack/frontend/dist/* /var/www/childtrack/
sudo chown -R www-data:www-data /var/www/childtrack
```

---

## 七、HTTPS（有域名时必做）

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d 你的域名.com
```

证书自动续期。完成后手机访问：`https://你的域名.com`

**Android App / 跨网访问：** 登录页「服务器设置」填：

```text
https://你的域名.com
```

（不要带 `/api`）

---

## 八、阿里云安全组

在 ECS 控制台 → 安全组 → 入方向：

| 端口 | 协议 | 来源 | 说明 |
|------|------|------|------|
| 22 | TCP | 你的 IP | SSH，尽量限制来源 |
| 80 | TCP | 0.0.0.0/0 | HTTP（certbot 用） |
| 443 | TCP | 0.0.0.0/0 | HTTPS |

**不要**放行 8080 到公网，API 只通过 Nginx 本机反代访问。

---

## 九、高德地图（生产）

控制台 [高德开放平台](https://console.amap.com/) 创建 **Web 端 JS API** Key，白名单加上你的域名。  
构建时的 `VITE_AMAP_KEY` / `VITE_AMAP_SECRET` 与本地 `.env` 一致即可。

---

## 十、更新发布

```bash
cd /opt/childtrack
git pull

cd frontend && npm ci && npm run build
sudo cp -r dist/* /var/www/childtrack/

cd ../backend-node && npm ci --omit=dev
pm2 restart childtrack-api
```

---

## 十一、常见问题

**Q: 只用 IP、没有域名可以吗？**  
A: 可以 HTTP 访问 `http://公网IP`，但浏览器定位/WebRTC/部分能力可能受限；毕设演示建议买域名或用免费二级域名。

**Q: WebSocket 连不上？**  
A: 检查 Nginx 是否配置了 `/ws/` 的 `Upgrade` 头（见 `nginx-childtrack.conf`）。

**Q: 短信发不出？**  
A: 检查服务器 `.env` 里 `SPUG_TEMPLATE_ID`，以及 Spug 是否允许服务器公网 IP 调用。

**Q: SQLite 会丢数据吗？**  
A: 定期备份 `backend-node/data/childtrack.db`；用户量大时可后续换 MySQL（需改代码）。

---

## 十二、与本项目脚本的对应关系

| 本地开发 | 云上生产 |
|----------|----------|
| `npm run mobile:dev` | `pm2` + Nginx |
| `192.168.x.x:5173` | `https://域名` |
| 服务器设置填局域网 IP | 服务器设置填 `https://域名` |
| ngrok 穿透 | 不再需要 |
