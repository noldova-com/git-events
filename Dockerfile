FROM index.docker.io/library/node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS dependencies
WORKDIR /relay
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts

FROM index.docker.io/library/node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb
ARG VERSION=0.0.0-dev
ENV NODE_ENV=production GIT_EVENTS_VERSION=${VERSION} GIT_EVENTS_PORT=8080
WORKDIR /relay
COPY --from=dependencies /relay/node_modules ./node_modules
COPY package.json ./
COPY src ./src
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
CMD ["node", "--max-old-space-size=1400", "src/main.ts"]
