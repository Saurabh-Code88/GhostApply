FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS base
# Keep glibc/OpenSSL for Prisma and native CPU ONNX; apply Debian security updates.
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends libgomp1 ca-certificates openssl dumb-init && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production DATA_DIR=/app/data EMBEDDING_CACHE_DIR=/opt/ghostapply-models ONNXRUNTIME_NODE_INSTALL_CUDA=skip
WORKDIR /app

# Explicit operator target: migrations remain separate from application startup.
FROM base AS operator
COPY package*.json ./
COPY prisma ./prisma
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --omit=dev && npx prisma generate && npm cache clean --force
COPY models ./models
RUN node models/download.mjs /opt/ghostapply-models
COPY src ./src
RUN mkdir -p /app/data/models /app/uploads && chown -R node:node /app/data /app/uploads
USER node
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/production.js"]

# Final Render image contains no package manager, migration CLI or build headers.
FROM base AS runtime
COPY --from=operator /app/package.json ./package.json
COPY --from=operator /app/node_modules ./node_modules
COPY --from=operator /app/prisma ./prisma
COPY --from=operator /app/src ./src
COPY --from=operator /app/models ./models
COPY --from=operator /opt/ghostapply-models /opt/ghostapply-models
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn* /usr/local/include/node /app/node_modules/prisma /app/node_modules/@prisma/engines /app/node_modules/.bin \
    && find / -xdev -type f -perm /6000 -exec chmod a-s {} + \
    && mkdir -p /app/data/models /app/uploads && chown -R node:node /app/data /app/uploads
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=15s --start-period=120s --start-interval=30s --retries=3 CMD ["/usr/bin/timeout", "--kill-after=1s", "4s", "/usr/bin/bash", "src/scripts/healthcheck.sh"]
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/production.js"]
