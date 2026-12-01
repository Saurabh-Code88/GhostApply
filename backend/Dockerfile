FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
# Native ONNX inference needs glibc; no browser or model download at build time.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates openssl dumb-init && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production DATA_DIR=/app/data
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --omit=dev && npx prisma generate && npm cache clean --force
COPY src ./src
RUN mkdir -p /app/data/models /app/uploads && chown -R node:node /app/data /app/uploads
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "src/production.js"]
