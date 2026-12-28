FROM node:22-slim AS frontend
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared ./shared
COPY apps/patient ./apps/patient
COPY apps/nurse ./apps/nurse
RUN pnpm install --frozen-lockfile --config.strict-dep-builds=false || pnpm install --config.strict-dep-builds=false
RUN VITE_BASE=/patient/ pnpm --filter @blinkbridge/patient build
RUN VITE_BASE=/nurse/ pnpm --filter @blinkbridge/nurse build

FROM python:3.13-slim
WORKDIR /app
COPY server/requirements.txt ./server/requirements.txt
RUN pip install --no-cache-dir -r ./server/requirements.txt
COPY shared ./shared
COPY server ./server
COPY --from=frontend /app/apps/patient/dist ./apps/patient/dist
COPY --from=frontend /app/apps/nurse/dist ./apps/nurse/dist
ENV BLINKBRIDGE_DEMO_MODE=true
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --app-dir server --host 0.0.0.0 --port ${PORT:-8000}"]

