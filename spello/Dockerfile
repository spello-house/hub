# web/ is built beforehand (hub/build.sh), so the hub never compiles anything
FROM node:24-alpine
WORKDIR /spello
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && rm -rf /usr/local/lib/node_modules/npm /root/.npm
COPY server ./server
COPY web ./web
ARG BUILD_VERSION=dev
ENV SPELLO_VERSION=$BUILD_VERSION NODE_ENV=production
CMD ["node", "server/index.mjs"]
