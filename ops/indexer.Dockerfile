# siltapp market indexer (E9). Follows a Silt v2 node's finalized blocks; serves read-only JSON.
FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54
WORKDIR /app
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
COPY indexer/ ./indexer/
COPY portal/lib/ ./portal/lib/
COPY chain/xxhash.mjs ./chain/xxhash.mjs
COPY vendor/address.mjs ./vendor/address.mjs
USER node
ENV SILTAPP_INDEX_DB=/data/indexer.sqlite \
    SILTAPP_INDEX_HOST=127.0.0.1 \
    SILTAPP_INDEX_PORT=8798 \
    SILTAPP_INDEX_RPC=http://127.0.0.1:9944
CMD ["node", "indexer/server.mjs"]
