FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
RUN npm ci --workspace=apps/api --workspace=apps/worker --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY apps/api ./apps/api
COPY apps/worker ./apps/worker
COPY infra/init.sql ./infra/init.sql
EXPOSE 3001
USER node
CMD ["node", "apps/api/src/index.js"]
