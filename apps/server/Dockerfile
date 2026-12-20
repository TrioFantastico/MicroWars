# Sunucu imajı. Derleme bağlamı depo köküdür:
#   docker build -f apps/server/Dockerfile -t microwars-server .
FROM node:24-slim AS base
# Prisma'nın migration motoru openssl ister.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# Sürüm kökteki package.json "packageManager" ile aynı olmalı.
RUN npm install -g pnpm@12.30.1
# İmajda git deposu yok, hook kurulmaz.
ENV SKIP_INSTALL_SIMPLE_GIT_HOOKS=1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/sim/package.json packages/sim/
COPY apps/server/package.json apps/server/prisma.config.ts apps/server/
COPY apps/server/prisma apps/server/prisma

FROM base AS build
# Kök paket de gerekir: typescript ve @types/node orada.
RUN pnpm install --frozen-lockfile --filter microwars --filter "@microwars/server..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
RUN pnpm --filter "@microwars/server..." build

FROM base
RUN pnpm install --frozen-lockfile --prod --filter "@microwars/server..."
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/packages/shared/data packages/shared/data
COPY --from=build /app/packages/sim/dist packages/sim/dist
COPY --from=build /app/apps/server/dist apps/server/dist
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/server
# Ortam denetimi → migration → sunucu. PORT'u barındırma ortamı verir (yoksa 2567).
# `exec` ile sunucu SIGTERM'i doğrudan alır, odalar düzgün kapanır.
CMD ["sh", "-c", "node dist/checkEnv.js && node_modules/.bin/prisma migrate deploy && exec node dist/index.js"]
