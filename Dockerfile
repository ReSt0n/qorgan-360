FROM node:24-bookworm-slim AS project
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.32.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm db:generate

FROM project AS web-build
ENV NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM nginx:alpine AS web
COPY --from=web-build /app/out/ /usr/share/nginx/html/
