#!/bin/bash
# 清空本项目中上次部署的痕迹（不格式化整台服务器）
# 用法: sudo bash deploy/clean-server.sh
#
# ⚠️ 会删除：/opt/childtrack、/var/www/childtrack、nginx 站点、pm2 进程
# 不会删除：系统其它软件、其它目录里的你自己的文件

set -euo pipefail

echo "=========================================="
echo "  将清理以下与本项目相关的内容："
echo "    - /opt/childtrack"
echo "    - /var/www/childtrack"
echo "    - nginx 站点 childtrack"
echo "    - pm2 进程 childtrack-api"
echo "=========================================="
read -r -p "确认继续? 输入 yes: " CONFIRM
if [ "$CONFIRM" != "yes" ]; then
  echo "已取消"
  exit 0
fi

pm2 delete childtrack-api 2>/dev/null || true
pm2 save 2>/dev/null || true

sudo rm -rf /opt/childtrack
sudo rm -rf /var/www/childtrack

sudo rm -f /etc/nginx/sites-enabled/childtrack
sudo rm -f /etc/nginx/sites-available/childtrack

if [ -f /etc/nginx/sites-available/default ]; then
  sudo ln -sf /etc/nginx/sites-available/default /etc/nginx/sites-enabled/default 2>/dev/null || true
fi

sudo nginx -t && sudo systemctl reload nginx

echo ""
echo "清理完成。可以重新上传代码到 /opt/childtrack 后执行 bootstrap-ubuntu.sh"
echo "查看磁盘: df -h"
echo "查看还在运行的服务: pm2 list; sudo systemctl list-units --type=service --state=running | head -20"
