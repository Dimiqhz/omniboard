ARG NODE_IMAGE=node:22.22.3-bookworm-slim@sha256:e21fc383b50d5347dc7a9f1cae45b8f4e2f0d39f7ade28e4eef7d2934522b752
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.31.7-alpine3.24@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e

FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/admin/package.json apps/admin/
COPY apps/workspace/package.json apps/workspace/
COPY packages/contracts/package.json packages/contracts/
COPY packages/tokens/package.json packages/tokens/
COPY services/api/package.json services/api/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --include-workspace-root -w apps/workspace -w packages/contracts -w packages/tokens
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/tokens packages/tokens
RUN npm run build -w packages/tokens
COPY apps/workspace apps/workspace
ARG VITE_API_ORIGIN
ENV VITE_API_ORIGIN=${VITE_API_ORIGIN}
RUN npm run build -w apps/workspace

FROM ${NGINX_IMAGE} AS runtime
USER root
RUN apk upgrade --no-cache
USER 101
ENV API_ORIGIN=""
COPY deploy/nginx/spa.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/workspace/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
