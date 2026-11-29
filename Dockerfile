# Multi-stage production Dockerfile for NANDI Framework
# Minimal Alpine footprint, zero unnecessary dependencies, <40MB RAM

# 1. Builder Stage
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install

COPY . .
RUN npm run build

# 2. Production Runner Stage
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

RUN addgroup -S nandi && adduser -S nandi -G nandi

COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/config ./config
COPY --from=builder /app/modules ./modules
COPY --from=builder /app/schema ./schema

RUN mkdir -p /app/data && chown -R nandi:nandi /app

USER nandi
EXPOSE 8080

CMD ["node", "dist/core/index.js"]
