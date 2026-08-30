FROM node:20-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS builder
COPY tsconfig.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:20-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
# Cambridge Mocks crea su SQLite con modo 0660 y GID 1001. La API sigue
# ejecutándose sin privilegios, pero necesita pertenecer a ese grupo para leer
# el bind mount de solo lectura (/mocks/database.db).
ARG MOCKS_DB_GID=1001
RUN addgroup -S -g "${MOCKS_DB_GID}" mocks_reader \
    && addgroup node mocks_reader
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./package.json
USER node
EXPOSE 3010
CMD ["node", "dist/main.js"]
