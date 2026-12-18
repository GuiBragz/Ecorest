FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=3340 DB_PATH=/data/ecorest.sqlite WEB_ROOT=/app/web
WORKDIR /app
COPY server/index.mjs ./index.mjs
COPY web ./web
RUN mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 3340
CMD ["node", "index.mjs"]
