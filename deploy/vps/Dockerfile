FROM node:24-alpine
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/node/package.json packages/node/
RUN corepack pnpm --filter @fhish/node install --frozen-lockfile --prod --ignore-scripts && rm -rf /root/.local/share/pnpm/store
COPY cosmos/package*.json cosmos/
RUN cd cosmos && npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY cosmos/wallet.mjs cosmos/transport.mjs cosmos/window.mjs cosmos/
COPY packages/node/src packages/node/src
COPY packages/contracts/out packages/contracts/out
COPY deploy/vps/worker.mjs deploy/vps/
COPY scripts/privacy/custody-node.mjs scripts/privacy/
COPY fhish-engine /usr/local/bin/fhish-engine
ENV FHISH_ENGINE=/usr/local/bin/fhish-engine
USER node
CMD ["node","deploy/vps/worker.mjs"]
