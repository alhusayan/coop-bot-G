FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY account-erasure.mjs design-billing.mjs availability.mjs stock.mjs server.mjs plan-reader.mjs floor-plan.mjs engine.mjs matching.mjs adaptation.mjs identity.mjs room-function.mjs sourcing.mjs shopify.mjs findzia-engine.mjs original-client.mjs search-scheduler.mjs inventory.mjs inventory-pipeline.mjs inventory-stream.mjs original-page.mjs product-details.mjs ./
COPY public ./public
COPY scripts ./scripts
RUN node scripts/apply-credit-copy.mjs && node scripts/version-result-assets.mjs
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server.mjs"]

