FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json .release-please-manifest.json CHANGELOG.md ./
COPY packages/mcp-schema/package.json packages/mcp-schema/
COPY packages/db/package.json packages/db/
COPY packages/server/package.json packages/server/
COPY packages/widget/package.json packages/widget/
COPY packages/app/package.json packages/app/

RUN pnpm install --frozen-lockfile --ignore-scripts

COPY packages ./packages
RUN pnpm -r build

RUN mkdir -p /data && chown -R node:node /data

ENV NODE_ENV=production
ENV PORT=8787
ENV DATA_DIR=/data
EXPOSE 8787
VOLUME ["/data"]

USER node

CMD ["node", "packages/server/dist/adapters/node.js"]
