# Backend (apps/hulp-api) — container voor AWS eu-west-1 (App Runner / ECS Fargate).
# Bouwen vanuit de repo-root:  docker build -f apps/hulp-api/Dockerfile -t mentes-hulp-api .

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/hulp-api/package.json apps/hulp-api/package.json
RUN npm ci --workspace @mentes/hulp-api --include-workspace-root
COPY apps/hulp-api apps/hulp-api
RUN npm run build --workspace @mentes/hulp-api

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/hulp-api/package.json apps/hulp-api/package.json
RUN npm ci --omit=dev --workspace @mentes/hulp-api --include-workspace-root
COPY --from=build /app/apps/hulp-api/dist apps/hulp-api/dist
EXPOSE 4100
ENV PORT=4100
CMD ["node", "apps/hulp-api/dist/index.js"]
