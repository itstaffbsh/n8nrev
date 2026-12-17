# Production image. Build:  docker build -t villa-dashboard .
# Run (see docs/DEPLOYMENT.md for all variables):
#   docker run -p 3000:3000 -v villa-data:/app/.data -e BOOTSTRAP_ADMIN_EMAIL=you@company.com villa-dashboard

FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    PGLITE_DATA_DIR=/app/.data/pglite
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/next.config.ts ./
COPY --from=build --chown=node:node /app/db ./db
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
VOLUME ["/app/.data"]
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
