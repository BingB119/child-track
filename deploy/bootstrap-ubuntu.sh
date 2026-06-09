#!/bin/bash
# 儿童定位管控系统 — 阿里云 Ubuntu 一键部署
# 用法（在服务器上）：
#   cd /opt/childtrack && sudo bash deploy/bootstrap-ubuntu.sh
#
# 环境变量（可选）：
#   PUBLIC_HOST=60.205.179.23   公网 IP 或域名（不要带 http://）
#   APP_DIR=/opt/childtrack       项目目录

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/childtrack}"
PUBLIC_HOST="${PUBLIC_HOST:-60.205.179.23}"
NODE_PORT=8080

echo "=========================================="
echo "  儿童定位管控系统 — 开始部署"
echo "  目录: $APP_DIR"
echo "  访问: http://${PUBLIC_HOST}"
echo "=========================================="

if [ ! -f "$APP_DIR/frontend/package.json" ] || [ ! -f "$APP_DIR/backend-node/package.json" ]; then
  echo "[错误] 未找到项目文件，请先把代码放到 $APP_DIR"
  echo "  示例: scp -r project-myself/* ubuntu@${PUBLIC_HOST}:$APP_DIR/"
  exit 1
fi

echo "[1/7] 安装系统依赖..."
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -qq
sudo apt-get install -y -qq curl git nginx

# Vite 8 需要 Node 20.19+（服务器若已是 18.x 也必须升级）
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if ! command -v node &>/dev/null || [ "$NODE_MAJOR" -lt 20 ]; then
  echo "  安装 Node.js 20 LTS（当前: $(node -v 2>/dev/null || echo 无)）..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y -qq nodejs
  hash -r
  echo "  Node 版本: $(node -v)"
fi

sudo npm install -g pm2 2>/dev/null || true

echo "[2/7] 构建前端..."
cd "$APP_DIR/frontend"
cat > .env.production << EOF
VITE_API_ORIGIN=http://${PUBLIC_HOST}
VITE_AMAP_KEY=${VITE_AMAP_KEY:-YOUR_AMAP_KEY}
VITE_AMAP_SECRET=${VITE_AMAP_SECRET:-YOUR_AMAP_SECRET}
EOF
npm ci
npm run build

echo "[3/7] 发布静态文件..."
sudo mkdir -p /var/www/childtrack
sudo rm -rf /var/www/childtrack/*
sudo cp -r dist/* /var/www/childtrack/
sudo chown -R www-data:www-data /var/www/childtrack

echo "[4/7] 安装并启动后端..."
cd "$APP_DIR/backend-node"
npm ci --omit=dev

if [ ! -f .env ]; then
  JWT_A=$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | xxd -p)
  JWT_R=$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | xxd -p)
  SALT=$(openssl rand -hex 16 2>/dev/null || head -c 16 /dev/urandom | xxd -p)
  cat > .env << EOF
PORT=${NODE_PORT}
HOST=127.0.0.1
JWT_ACCESS_SECRET=${JWT_A}
JWT_REFRESH_SECRET=${JWT_R}
PHONE_SALT=${SALT}
SPUG_TEMPLATE_ID=${SPUG_TEMPLATE_ID:-}
DEEPSEEK_API_KEY=${DEEPSEEK_API_KEY:-}
EOF
  echo "  已生成 backend-node/.env（请稍后编辑短信/AI Key）"
fi

pm2 delete childtrack-api 2>/dev/null || true
pm2 start "$APP_DIR/deploy/ecosystem.config.cjs"
pm2 save

echo "[5/7] 配置 Nginx..."
sudo cp "$APP_DIR/deploy/nginx-childtrack.conf" /etc/nginx/sites-available/childtrack
sudo sed -i "s/childtrack.example.com/${PUBLIC_HOST}/g" /etc/nginx/sites-available/childtrack
sudo ln -sf /etc/nginx/sites-available/childtrack /etc/nginx/sites-enabled/childtrack
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl reload nginx

echo "[6/7] 配置防火墙（若已启用 ufw）..."
if command -v ufw &>/dev/null && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 22/tcp
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  echo "  ufw 已放行 22/80/443"
fi

echo "[7/7] 健康检查..."
sleep 2
if curl -sf "http://127.0.0.1:${NODE_PORT}/api/health" | grep -q '"code":200'; then
  echo "  后端 API: OK"
else
  echo "  [警告] 后端健康检查未通过，请执行: pm2 logs childtrack-api"
fi

echo ""
echo "=========================================="
echo "  部署完成"
echo "  浏览器/手机访问: http://${PUBLIC_HOST}"
echo "  服务器设置填:   http://${PUBLIC_HOST}"
echo ""
echo "  常用命令:"
echo "    pm2 status"
echo "    pm2 logs childtrack-api"
echo "    pm2 restart childtrack-api"
echo ""
echo "  请编辑: $APP_DIR/backend-node/.env"
echo "  填入 SPUG_TEMPLATE_ID、DEEPSEEK_API_KEY、高德 Key"
echo "=========================================="
