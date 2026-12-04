FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e
RUN apt-get update && apt-get install -y --no-install-recommends libssl3 libstdc++6 && rm -rf /var/lib/apt/lists/*
ARG NODE_SHA256
COPY --chmod=0555 silt-sdk-node /usr/local/bin/silt-sdk-node
RUN test -n "$NODE_SHA256" && echo "$NODE_SHA256  /usr/local/bin/silt-sdk-node" | sha256sum -c - && silt-sdk-node --version
USER 10001:10001
CMD ["silt-sdk-node","--version"]
