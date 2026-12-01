# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared packages/shared
# --ignore-scripts: skips building better-sqlite3 (dev only; production uses Postgres)
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY --from=build /app/packages/shared/dist packages/shared/dist
# Drop the postinstall that rebuilds @swu/shared (already built in the build stage, tsc not available here).
RUN npm pkg delete scripts.postinstall && \
    npm ci --omit=dev --workspace=@swu/api --include-workspace-root=false
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY apps/api/data apps/api/data
RUN chown -R node:node apps/api/data
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]
