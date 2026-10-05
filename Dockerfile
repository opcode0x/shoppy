FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --workspace @shoppy/api --workspace @shoppy/shared --include-workspace-root=false

COPY apps/api/src apps/api/src
COPY apps/api/assets apps/api/assets
COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY packages/shared/src packages/shared/src
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json

# The existing npm scripts load this optional file. Container settings come from the environment.
RUN touch apps/api/.env

WORKDIR /app/apps/api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000

CMD ["sh", "-c", "npm run db:migrate && npm run start"]
