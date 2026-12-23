# Production web server: builds the website, then serves it with Caddy.
# Compose passes the shared taxonomy as a named build context.
FROM node:24-alpine AS build
WORKDIR /app/frontend
COPY package.json package-lock.json ./
RUN npm ci
COPY --from=taxonomy clothing.json /app/taxonomy/clothing.json
COPY . .
RUN npm run build

FROM caddy:2.11.9-alpine
COPY --from=build /app/frontend/dist /srv
