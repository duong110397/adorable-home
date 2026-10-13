# syntax=docker/dockerfile:1

# ---- Build: chạy test rồi build web + API ----
FROM node:20-alpine AS build
WORKDIR /app
# better-sqlite3 cần công cụ biên dịch nếu không có bản dựng sẵn cho nền tảng.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY src ./src
COPY server ./server
RUN npm test && npm run build && npm prune --omit=dev

# ---- API: Node chạy bằng user không phải root ----
FROM node:20-alpine AS api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=6003 DB_PATH=/data/game.db
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 6003
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:6003/api/health || exit 1
CMD ["node", "dist-server/index.js"]

# ---- Web: nginx phục vụ file tĩnh và chuyển /api sang service api ----
FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
