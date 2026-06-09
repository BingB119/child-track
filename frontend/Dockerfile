# 儿童定位管控系统 — 前端构建 + Nginx 静态托管
# Vite 8 需 Node 20.19+ / 推荐 22（Alpine 上 undici 与 Node20 有兼容问题）
FROM node:22-alpine AS builder

WORKDIR /repo
# 满足 package.json 中 "child-track": "file:.." 依赖
COPY package.json ./

WORKDIR /repo/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ .

ARG VITE_AMAP_KEY=
ARG VITE_AMAP_SECRET=
ARG VITE_API_ORIGIN=
ENV VITE_AMAP_KEY=$VITE_AMAP_KEY
ENV VITE_AMAP_SECRET=$VITE_AMAP_SECRET
ENV VITE_API_ORIGIN=$VITE_API_ORIGIN
ENV DOCKER_BUILD=1

RUN npm run build

FROM nginx:alpine

COPY deploy/nginx-docker.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
