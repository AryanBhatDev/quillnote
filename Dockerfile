# syntax=docker/dockerfile:1
# Web app image (@quillnote/web). Build from the repo root:
#   docker build -t quillnote-web .
#   docker run -p 3000:3000 quillnote-web

ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# 1. Prune the workspace down to the web app and its workspace dependencies.
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@^2.11.14 prune @quillnote/web --docker

# 2. Install dependencies (cached on the pruned lockfile), then build.
FROM base AS builder
COPY --from=pruner /repo/out/json/ ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ ./
RUN pnpm turbo run build --filter=@quillnote/web

# 3. Runtime: standalone server, static assets and public/ only, as a non-root user.
FROM node:${NODE_VERSION} AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs \
 && rm -rf /usr/local/lib/node_modules/corepack /usr/local/bin/corepack \
           /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next-server/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next-server/static ./apps/web/.next-server/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/public ./apps/web/public
USER nextjs
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
