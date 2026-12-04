FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS local-runtime
ENV NODE_ENV=development
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/workspaces && chown -R node:node /app
USER node
EXPOSE 4173
CMD ["node", "dist/dashboard/cli.js", "--web", "--host=0.0.0.0"]

FROM node:22-bookworm-slim AS production
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/workspaces && chown -R node:node /app
USER node
EXPOSE 4173
CMD ["node", "dist/dashboard/cli.js", "--web", "--host=0.0.0.0"]
