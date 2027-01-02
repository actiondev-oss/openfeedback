FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/mcp-schema/package.json packages/mcp-schema/
COPY packages/server/package.json packages/server/
COPY packages/widget/package.json packages/widget/

RUN pnpm install --no-frozen-lockfile

COPY packages ./packages
RUN pnpm -r build

ENV NODE_ENV=production
ENV PORT=8787
EXPOSE 8787

USER node

CMD ["node", "packages/server/dist/adapters/node.js"]
