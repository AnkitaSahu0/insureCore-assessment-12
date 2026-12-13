FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --workspace=@insurecore/api --include-workspace-root
COPY database ./database
COPY docs/openapi.yaml ./docs/openapi.yaml
COPY apps/api ./apps/api
RUN npm --workspace=@insurecore/api run build
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://localhost:4000/health || exit 1
CMD ["node", "apps/api/dist/server.js"]
