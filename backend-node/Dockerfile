# 儿童定位管控系统 — Node.js 后端镜像
FROM node:22-alpine

RUN apk add --no-cache wget su-exec

WORKDIR /repo
# 满足 package.json 中 "child-track": "file:.." 依赖
COPY package.json ./

COPY backend-node/package.json backend-node/package-lock.json ./backend-node/
WORKDIR /repo/backend-node
RUN npm ci --omit=dev

COPY backend-node/ .

RUN mkdir -p data \
  && chown -R node:node /repo \
  && chmod +x docker-entrypoint.sh

# entrypoint 以 root 修正 volume 权限后降权为 node

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/api/health 2>/dev/null | grep -q '"code":200' || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "src/app.js"]
