FROM golang:1.26-bookworm AS cli
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /diffquay .

FROM node:24-bookworm-slim AS deps
WORKDIR /app/dashboard
ENV NEXT_TELEMETRY_DISABLED=1
COPY dashboard/package*.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY dashboard/app app
COPY dashboard/next.config.mjs .
RUN npm run build

FROM node:24-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production DIFFQUAY_DB=/data/diffquay.db DIFFQUAY_BROWSER=/usr/bin/chromium
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-core ca-certificates && rm -rf /var/lib/apt/lists/* && mkdir /data && chown node:node /data
WORKDIR /app
COPY --from=cli /diffquay .
COPY contracts ./contracts
COPY demo.cjs before.json after.json ./
WORKDIR /app/dashboard
COPY --from=deps /app/dashboard/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dashboard/.next ./.next
COPY dashboard/package.json dashboard/next.config.mjs ./
COPY dashboard/app/*.mjs ./app/
USER node
EXPOSE 4310
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","4310"]
