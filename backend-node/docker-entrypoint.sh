#!/bin/sh
set -e

# 挂载 volume 后目录属主可能是 root，启动前修正以便 node 用户可写 SQLite
if [ "$(id -u)" = "0" ]; then
  mkdir -p /repo/backend-node/data
  chown -R node:node /repo/backend-node/data
  exec su-exec node "$@"
fi

exec "$@"
