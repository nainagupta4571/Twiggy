FROM node:22-slim

WORKDIR /app

# Copy manifests
COPY package.json tsconfig.json ./
COPY web/package.json ./web/

# Install server and web dependencies
RUN npm ci && npm --prefix web ci

# Copy source & dataset
COPY data ./data
COPY server ./server
COPY web ./web

# Build backend and frontend
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
ENV HOST=0.0.0.0
EXPOSE 3001

CMD ["node", "server/dist/index.js"]
