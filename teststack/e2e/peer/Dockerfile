# e2e-peer: a Playwright browser server whose network can be cut (see server.mjs).
# Build context is teststack/e2e, so it installs the same @playwright/test as the runner.
# Tag must equal the @playwright/test version pinned in package.json.
FROM mcr.microsoft.com/playwright:v1.65.2-noble
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends iptables \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/peer
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY peer/server.mjs ./
# Root, because iptables needs it (the rules live in this container's namespace only).
USER root
CMD ["node", "server.mjs"]
