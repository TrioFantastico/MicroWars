# İstemcinin statik yayını. Derleme bağlamı depo köküdür:
#   docker build -f deploy/client.Dockerfile --build-arg VITE_SERVER_URL=wss://<sunucu> -t microwars-client .
FROM node:24-slim AS build
# Sürüm kökteki package.json "packageManager" ile aynı olmalı.
RUN npm install -g pnpm@12.30.1
# İmajda git deposu yok, hook kurulmaz.
ENV SKIP_INSTALL_SIMPLE_GIT_HOOKS=1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/sim/package.json packages/sim/
COPY apps/client/package.json apps/client/
RUN pnpm install --frozen-lockfile --filter microwars --filter "@microwars/client..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/client apps/client
# Adres derleme sırasında pakete gömülür; değişirse yeniden derlemek gerekir.
ARG VITE_SERVER_URL
RUN test -n "$VITE_SERVER_URL" || { echo "VITE_SERVER_URL tanımlı değil" >&2; exit 1; }
RUN VITE_SERVER_URL="$VITE_SERVER_URL" pnpm --filter @microwars/client build

FROM caddy:2-alpine
COPY deploy/client.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/client/dist /srv
