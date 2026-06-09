#!/bin/bash
# 服务器上一键 Docker 部署（需已安装 Docker + Docker Compose 插件）
# 用法：
#   cd /opt/childtrack
#   cp .env.docker.example .env.docker   # 首次：编辑密钥与 API Key
#   bash deploy/docker-deploy.sh

set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$APP_DIR"

if [ ! -f .env.docker ]; then
  echo "[错误] 请先创建 .env.docker（可复制 .env.docker.example）"
  exit 1
fi

if ! command -v docker &>/dev/null; then
  echo "[错误] 未安装 Docker，请先: curl -fsSL https://get.docker.com | sh"
  exit 1
fi

echo "=========================================="
echo "  Docker 部署 — $APP_DIR"
echo "=========================================="

# 修正历史 volume 属主，避免 backend 以 node 用户无法写 SQLite
if docker volume inspect childtrack_childtrack-data &>/dev/null; then
  docker run --rm -v childtrack_childtrack-data:/data alpine chown -R 1000:1000 /data 2>/dev/null || true
fi

docker compose --env-file .env.docker up -d --build

echo ""
echo "等待服务就绪..."
sleep 5

HTTP_PORT=$(grep -E '^HTTP_PORT=' .env.docker 2>/dev/null | cut -d= -f2 || echo 80)
HTTP_PORT=${HTTP_PORT:-80}

if curl -sf "http://127.0.0.1:${HTTP_PORT}/api/health" | grep -q '"code":200'; then
  echo "✓ 健康检查通过"
else
  echo "✗ 健康检查失败，查看日志: docker compose logs"
  exit 1
fi

PUBLIC_URL=$(grep -E '^PUBLIC_URL=' .env.docker 2>/dev/null | cut -d= -f2- || true)
echo ""
echo "部署完成。访问: ${PUBLIC_URL:-http://服务器IP:${HTTP_PORT}}"
echo "常用命令:"
echo "  docker compose ps"
echo "  docker compose logs -f backend"
echo "  docker compose logs -f web"
echo "  docker compose down"
