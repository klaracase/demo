# Multi-stage Bay-deployable container for demo.klaracase.de (100% browser-local PWA).
# Zero server-side ML inference: serves built PWA assets, COOP/COEP headers, /healthcheck,
# and optional local GGUF weights with HTTP Range (206 Partial Content).

FROM node:24-alpine AS builder
RUN npm i -g pnpm@11.5.1

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY index.html tsconfig.json vite.config.ts ./
COPY scripts ./scripts
COPY public ./public
COPY src ./src
RUN pnpm build

FROM node:24-alpine AS runtime
RUN apk add --no-cache tini curl \
    && addgroup -S -g 10001 demo \
    && adduser -S -u 10001 -G demo -H demo \
    && mkdir -p /app /models \
    && chown -R demo:demo /app /models

WORKDIR /app
COPY --from=builder --chown=demo:demo /app/dist /app/dist
COPY --chown=demo:demo server /app/server
COPY --chown=demo:demo package.json /app/package.json

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3800 \
    DIST_DIR=/app/dist \
    MODEL_DIR=/models \
    MODEL_BASE_URL=/models

USER demo
EXPOSE 3800

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/healthcheck" >/dev/null || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server/server.mjs"]
