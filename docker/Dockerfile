# The Fhish relayer image: the tfhe-rs engine (Rust) plus the Node services that drive it.
# One image; FHISH_SERVICE picks the role: devchain | coprocessor | node | watchtower | setup.
# Layout follows the published Fhish core's deploy/ (vendor/fhish-core, credited in the README).
# Keys are never baked in: docker-compose.yml mounts each service's own key files read-only.

FROM rust:1.94-bookworm AS engine
WORKDIR /src
COPY packages/engine/Cargo.toml packages/engine/Cargo.lock ./
COPY packages/engine/src ./src
# one job: tfhe's compile peaks above 1 GB per job, and a 3 GB VM runs out with two
RUN CARGO_BUILD_JOBS=1 cargo build --release --locked && strip target/release/fhish-engine

FROM node:22.18-bookworm-slim
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@10.20.0 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/node/package.json packages/node/
COPY packages/devchain/package.json packages/devchain/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter @fhish/node --filter @fhish/devchain
COPY packages/node packages/node
COPY packages/devchain packages/devchain
# contract ABIs and bytecode (run `forge build` in packages/contracts first; scripts/docker-up.sh does)
COPY packages/contracts/out packages/contracts/out
COPY --from=engine /src/target/release/fhish-engine /usr/local/bin/fhish-engine
ENV FHISH_ENGINE=/usr/local/bin/fhish-engine FHISH_HOST=0.0.0.0 NODE_ENV=production
CMD ["sh", "-c", "umask 077; case \"$FHISH_SERVICE\" in \
  devchain) exec node packages/devchain/src/server.mjs ;; \
  coprocessor) exec node packages/node/src/coprocessor.mjs ;; \
  node) exec node packages/node/src/kms-node.mjs ;; \
  watchtower) exec node packages/node/bin/fhish-watch.mjs watch --network \"${FHISH_NETWORK:-local}\" --coprocessor \"${FHISH_COPROCESSOR}\" ;; \
  setup) node packages/node/src/setup.mjs --network \"${FHISH_NETWORK:-local}\" && exec node packages/node/src/deploy.mjs --network \"${FHISH_NETWORK:-local}\" ;; \
  *) echo 'FHISH_SERVICE must be devchain, coprocessor, node, watchtower or setup' >&2; exit 1 ;; esac"]
