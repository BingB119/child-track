# 移动端访问指南

本项目已支持 **手机浏览器** 与 **Android 原生壳（Capacitor）** 两种方式。

## 方式一：手机浏览器（推荐，最快）

1. 电脑与手机连接 **同一 WiFi**。
2. 在项目根目录执行：

```powershell
npm run mobile:sync
npm run mobile:dev
```

3. 看终端里打印的地址，在手机浏览器打开，例如：`http://192.168.1.100:5173`
4. 若无法登录，在登录页点 **「服务器设置」**，填入 `192.168.1.100:8080` 并测试连接。

> 前端会自动把 API 指向同 IP 的 `8080` 端口，一般无需手动配置。

### Windows 防火墙

若手机打不开，在「Windows  Defender 防火墙」中为 **Node.js** 放行专用/公用网络的 **8080、5173** 端口。

---

## 方式二：安装 Android App（Capacitor）

**前置：** 已安装 [Android Studio](https://developer.android.com/studio) 与 JDK 17+。

```powershell
# 1. 同步局域网 IP
npm run mobile:sync

# 2. 安装依赖（首次）
cd frontend
npm install
npx cap add android

# 3. 构建并打开 Android Studio
npm run build:mobile
npx cap sync android
npx cap open android
```

在 Android Studio 中连接真机或模拟器，点击 Run。

- **开发热更新：** `npm run mobile:sync` 后 `npm run mobile:dev` 保持 Vite 运行，App 通过 `capacitor.config.ts` 里的 `server.url` 加载电脑上的页面。
- **打包进 App：** 去掉 `capacitor.config.ts` 中的 `server` 段，执行 `npm run build:mobile` + `npx cap sync`，在登录页配置服务器 IP。

---

## 脚本说明

| 命令 | 说明 |
|------|------|
| `npm run mobile:sync` | 检测局域网 IP，写入 `.env.mobile.local` |
| `npm run mobile:dev` | 同时启动后端 + 前端（监听 0.0.0.0） |
| `frontend` 内 `npm run dev:mobile` | 仅前端，局域网可访问 |
| `frontend` 内 `npm run build:mobile` | 移动端构建（相对路径资源） |

---

## 方式三：不同 WiFi / 手机用 4G 访问（跨网络）

手机和电脑**不在同一局域网**时，`192.168.x.x` 无效，必须让电脑上的服务有一个 **公网地址**。常用三种做法：

### 方案 A：内网穿透（开发调试最快，推荐先试）

用 [ngrok](https://ngrok.com/) 把本机端口映射到公网（免费版会换域名，每次重启可能变）。

**1. 安装 ngrok**（官网注册后拿到 authtoken）

```powershell
ngrok config add-authtoken 你的token
```

**2. 本机先启动项目**

```powershell
npm run mobile:dev
```

**3. 再开两个终端，分别穿透前端和后端**

```powershell
# 终端 1：后端 API + WebSocket
ngrok http 8080

# 终端 2：前端页面
ngrok http 5173
```

**4. 记下 ngrok 给出的 HTTPS 地址**，例如：

- 前端：`https://a1b2c3.ngrok-free.app`
- 后端：`https://d4e5f6.ngrok-free.app`

**5. 手机用 4G 或任意 WiFi 打开「前端」地址**  
登录页 → **服务器设置** → 填后端地址（**不要带 `/api`**）：

```text
https://d4e5f6.ngrok-free.app
```

点「测试连接」成功后再登录。

**6. 后端允许跨域（穿透域名每次不同）**

启动后端前设置环境变量（PowerShell）：

```powershell
$env:CORS_ALLOW_ALL="1"
npm run dev --prefix backend-node
```

或同一终端里先 `$env:CORS_ALLOW_ALL="1"` 再 `npm run mobile:dev`（需改根脚本时可手动分两个终端启动）。

> WebSocket 会自动用 `wss://`（与后端 HTTPS 一致）。  
> ngrok 免费版首次打开可能有验证页，点一次 Continue 即可。

**其它穿透工具（原理相同）：**

| 工具 | 说明 |
|------|------|
| [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/) | 免费、可绑自己的域名，较稳 |
| [frp](https://github.com/fatedier/frp) | 需自己有公网服务器 |
| 花生壳 / .natapp | 国内常用，有免费档 |

---

### 方案 B：部署到云服务器（最接近正式环境）

把 `backend-node` 部署到阿里云 / 腾讯云 / 轻量 VPS，前端 `npm run build:mobile` 后：

- 用 Nginx 托管 `frontend/dist`（HTTPS）
- 反代 `/api` 和 `/ws` 到 Node 8080

手机浏览器或 App 里 **服务器设置** 填：`https://你的域名.com`（同样不要带 `/api`）。

优点：域名固定、可备案、适合长期用；缺点：要花钱买服务器并配置 HTTPS。

---

### 方案 C：只穿透后端 + 手机装 App（少开一个隧道）

1. 只 `ngrok http 8080` 穿透后端。  
2. `cd frontend` → `npm run build:mobile` → `npx cap sync android`，打包进手机的页面走静态资源。  
3. 登录页 **服务器设置** 填后端 ngrok 的 `https://xxx.ngrok-free.app`。

这样只需维护一个公网地址，但改前端代码要重新 build + sync。

---

### 跨网络时注意

| 项目 | 说明 |
|------|------|
| 服务器设置 | 穿透/云部署后**必须**在登录页配置后端公网地址（自动识别只对局域网 IP 有效） |
| HTTPS | 公网建议用 `https`，WebSocket 对应 `wss://` |
| CORS | 穿透域名多变时设 `CORS_ALLOW_ALL=1`；上线后改为固定域名白名单 |
| 电脑要开机 | 穿透只是转发到你电脑，电脑关机手机就访问不了；云部署则无此问题 |
| 地图 / 通话 | 部分能力在纯 HTTP 公网下受限，正式环境务必 HTTPS |

---

## 常见问题

**Q: 必须用内网穿透吗？**  
A: **同一 WiFi 不需要**。手机用 4G、或和电脑不在同一网络时，才需要穿透或云部署。

**Q: iOS？**  
A: 在 macOS 上执行 `npx cap add ios` 与 `npx cap open ios`，步骤与 Android 类似。

**Q: 地图/通话在手机上？**  
A: 地图仍为高德 Web JS（浏览器内可用）；WebRTC/定位需 HTTPS 或 localhost，局域网 HTTP 下部分浏览器功能可能受限，正式环境建议 HTTPS。

**Q: 聊天语音转文字？**  
A: **Android App** 使用系统原生语音识别（聊天页麦克风按钮）。手机浏览器可用 **Chrome** 的 Web Speech；首次需允许麦克风权限。说完点一下麦克风停止，文字会填入输入框再发送。
