FROM node:24-slim

WORKDIR /app

# Copy manifests and lockfiles (required for npm ci)
COPY package.json package-lock.json tsconfig.json ./
COPY web/package.json web/package-lock.json ./web/

# Install server and web dependencies (including devDependencies for build)
RUN npm ci --include=dev && npm --prefix web ci --include=dev

# Copy source & dataset
COPY data ./data
COPY server ./server
COPY web ./web

# Build backend and frontend
RUN npm run build

# Ensure runtime data directory exists and remove stale sqlite files
RUN mkdir -p /app/data && rm -f /app/data/*.sqlite /app/data/*.sqlite-shm /app/data/*.sqlite-wal

ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
EXPOSE 3001

CMD ["node", "server/dist/index.js"]
