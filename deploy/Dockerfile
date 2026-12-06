# The game as one small image: the room server, serving the built pages too.
# Built from the root of the repository:  docker build -f deploy/Dockerfile .

# ── 1. build the pages ───────────────────────────────────────────────────
FROM node:26-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/client/package.json packages/client/
COPY packages/server/package.json packages/server/
RUN npm ci --workspace @pocket-palette/client --include-workspace-root=false
COPY tsconfig.base.json ./
COPY packages/core packages/core
COPY packages/client packages/client
RUN npm run build

# ── 2. the server, with the pages it serves ──────────────────────────────
FROM node:26-alpine
ENV NODE_ENV=production \
    PORT=8080 \
    STATIC_DIR=/app/packages/client/dist \
    DATA_DIR=/data \
    TRUST_PROXY=1
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/client/package.json packages/client/
COPY packages/server/package.json packages/server/
# Only what the server needs to run: one package (ws).
RUN npm ci --omit=dev --workspace @pocket-palette/server --include-workspace-root=false && npm cache clean --force
COPY packages/core/src packages/core/src
COPY packages/server/src packages/server/src
COPY --from=build /src/packages/client/dist packages/client/dist
# Rooms are written here, so that a restart does not end them. A volume mounted on it keeps them across updates.
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz | grep -qx ok || exit 1
# On SIGTERM the server saves its rooms and tells every device to come back: give it its ten seconds.
STOPSIGNAL SIGTERM
CMD ["node", "packages/server/src/main.ts"]
