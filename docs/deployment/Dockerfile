ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS base
WORKDIR /app
ENV LANG=C.UTF-8

FROM base AS system
ARG TARGETARCH
# Split fetching and installation. Retry failed downloads without fetching the other packages again.
RUN --mount=type=cache,target=/var/cache/apt,id=fc1216-apt-${TARGETARCH},sharing=locked \
    set -eu; export DEBIAN_FRONTEND=noninteractive; \
    apt-get -o Acquire::Retries=3 -o APT::Update::Error-Mode=any update; \
    packages="ca-certificates ffmpeg fontconfig fonts-dejavu-core fonts-noto-cjk"; \
    for pass in 1 2 3 4; do \
      apt-get -o Acquire::Retries=3 -y --no-install-recommends --download-only install $packages && break; \
      test "$pass" -lt 4; sleep 3; \
    done; \
    apt-get -y --no-download --no-install-recommends install $packages; \
    fc-cache -f; ffmpeg -version >/dev/null; ffprobe -version >/dev/null; \
    test -n "$(fc-list :lang=zh-cn)"; \
    rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit

FROM deps AS build
COPY . ./
RUN --network=none npm run build && test -s dist/public/index.html && test -s dist/server/index.js && rm -rf dist

FROM system AS runtime
COPY --from=build /app/ /app/
RUN mkdir -p /app/.demo-data && chown node:node /app/.demo-data
ENV NODE_ENV=production PORT=8080 FC_RUNTIME=gateway FC_MODE=preview \
    FC_CREATION_DIR=/app/.demo-data/creation FLOW_VIDEO_DATA_DIR=/app/.demo-data/video-generation \
    FC_VIDEO_LAB_DATA_DIR=/app/.demo-data/video-lab TMPDIR=/tmp XDG_CACHE_HOME=/tmp/fc-cache
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","local.mjs"]
