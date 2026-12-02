ARG NODE_IMAGE=node:22.22.3-bookworm-slim@sha256:e21fc383b50d5347dc7a9f1cae45b8f4e2f0d39f7ade28e4eef7d2934522b752

FROM ${NODE_IMAGE} AS manifests
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/admin/package.json apps/admin/
COPY apps/workspace/package.json apps/workspace/
COPY packages/contracts/package.json packages/contracts/
COPY packages/tokens/package.json packages/tokens/
COPY services/api/package.json services/api/prisma.config.ts services/api/
COPY services/api/prisma services/api/prisma
COPY tsconfig.base.json ./
COPY services/api/tsconfig.json services/api/

FROM manifests AS deps
ENV PRISMA_CLI_BINARY_TARGETS=debian-openssl-3.0.x
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include-workspace-root -w services/api -w packages/contracts

FROM deps AS build
COPY packages/contracts packages/contracts
COPY services/api/tsconfig.build.json services/api/nest-cli.json services/api/
COPY services/api/src services/api/src
RUN npm run build -w packages/contracts && npm run build -w services/api

FROM manifests AS prod-deps
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts -w services/api -w packages/contracts \
    && node -e "const fs=require('node:fs');for(const [path,entry] of Object.entries(require('./package-lock.json').packages)){if(entry.devOptional&&path.startsWith('node_modules/'))fs.rmSync(path,{recursive:true,force:true})}" \
    && find node_modules/.bin -xtype l -delete

FROM deps AS migrate-deps
RUN node -e "const fs=require('node:fs');for(const [path,entry] of Object.entries(require('./package-lock.json').packages)){if(entry.dev&&path.startsWith('node_modules/'))fs.rmSync(path,{recursive:true,force:true})}" \
    && find node_modules/.bin -xtype l -delete

FROM ${NODE_IMAGE} AS node-runtime
# hadolint ignore=DL3005
RUN apt-get update \
    && apt-get -y upgrade \
    && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

FROM node-runtime AS migrate
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app/services/api
COPY --from=migrate-deps --chown=node:node /app/node_modules /app/node_modules
COPY --from=deps --chown=node:node /app/services/api/package.json /app/services/api/prisma.config.ts ./
COPY --from=deps --chown=node:node /app/services/api/prisma ./prisma
USER 1000:1000
CMD ["node", "/app/node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM node-runtime AS api
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3000
WORKDIR /app/services/api
COPY --from=prod-deps --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/packages/contracts/package.json /app/packages/contracts/package.json
COPY --from=build --chown=node:node /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build --chown=node:node /app/services/api/package.json ./package.json
COPY --from=build --chown=node:node /app/services/api/dist ./dist
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.API_PORT+'/health',{signal:AbortSignal.timeout(3000)}).then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
