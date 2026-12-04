FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54
WORKDIR /app
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
COPY history/ ./history/
COPY vendor/ ./vendor/
USER node
ENV SILT_HISTORY_DB=/data/history.sqlite \
    SILT_HISTORY_HOST=127.0.0.1 \
    SILT_HISTORY_PORT=8796 \
    SILT_HISTORY_RPC=http://127.0.0.1:9944
CMD ["node", "history/server.mjs"]
