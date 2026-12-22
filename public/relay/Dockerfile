# Vision Relay in a container, for example next to MediaMTX on the VPS.
# Build in this folder (vision-relay.mjs, face-check.mjs, package.json, Dockerfile):
#   docker build -t vision-relay .
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /relay
# Face check / arrivals log packages (pure JavaScript and WebAssembly, no build tools).
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY vision-relay.mjs face-check.mjs ./
# The SFace model is downloaded into models/ on first start (checksums verified).
RUN mkdir -p models && chown node:node models
USER node
ENTRYPOINT ["node", "/relay/vision-relay.mjs"]
CMD ["/config/vision-relay.json"]
