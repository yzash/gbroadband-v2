# Multi-stage build for the SDAL demo. Works on Fly.io, Railway, or any
# container host. Mount a persistent volume and set DATA_DIR to its path.

FROM node:22-slim AS deps
WORKDIR /app
# better-sqlite3 is a native module — needs a toolchain to compile at install.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
# App reads/writes SQLite here — mount a persistent volume at this path.
ENV DATA_DIR=/data
COPY --from=build /app/.next ./.next
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.mjs ./next.config.mjs
COPY --from=build /app/data/canned.json ./data/canned.json
EXPOSE 3000
CMD ["npm", "run", "start"]
