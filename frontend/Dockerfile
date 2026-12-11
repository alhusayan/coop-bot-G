# Docker Official Images on ECR avoid Docker Hub pull limits on shared builders.
FROM public.ecr.aws/docker/library/node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json trial.json ./
RUN npm ci --no-audit --no-fund
COPY scripts ./scripts
COPY source ./source
COPY test-version ./test-version
RUN npm run build

FROM public.ecr.aws/docker/library/node:22-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node package.json server.mjs spaces-proxy.mjs ./
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
