FROM golang:1.25-bookworm AS tools

RUN go install github.com/boyter/scc/v3@latest \
  && go install github.com/zricethezav/gitleaks/v8@latest

FROM node:22-bookworm-slim AS deps

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY worker/package.json worker/package.json

RUN pnpm install --filter @repomon/worker... --frozen-lockfile

FROM node:22-bookworm-slim AS runner

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NODE_ENV=production

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

COPY --from=tools /go/bin/scc /usr/local/bin/scc
COPY --from=tools /go/bin/gitleaks /usr/local/bin/gitleaks
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/worker/node_modules ./worker/node_modules
COPY worker ./worker

WORKDIR /app/worker

ENTRYPOINT ["pnpm", "analyze"]
