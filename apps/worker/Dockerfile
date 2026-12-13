FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/worker/package.json ./apps/worker/package.json
RUN npm ci --workspace=@insurecore/worker --include-workspace-root
COPY apps/worker ./apps/worker
RUN npm --workspace=@insurecore/worker run build
CMD ["node", "apps/worker/dist/worker.js"]
