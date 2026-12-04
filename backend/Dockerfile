FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
# Native ONNX inference needs glibc. Only pinned public q8 model assets are bundled.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates openssl dumb-init curl && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends --only-upgrade zlib1g libzstd1 libpam0g libpam-modules libpam-modules-bin libpam-runtime && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production DATA_DIR=/app/data EMBEDDING_CACHE_DIR=/opt/ghostapply-models ONNXRUNTIME_NODE_INSTALL_CUDA=skip
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --omit=dev && npx prisma generate && npm cache clean --force
COPY src ./src
COPY models ./models
RUN node models/download.mjs /opt/ghostapply-models
RUN mkdir -p /app/data/models /app/uploads && chown -R node:node /app/data /app/uploads
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --start-interval=30s --retries=3 CMD curl --fail --silent --max-time 4 "http://127.0.0.1:${PORT:-3001}/health" > /dev/null
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/production.js"]
