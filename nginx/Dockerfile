FROM node:24-slim AS frontend-build
WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/index.html frontend/tsconfig.json frontend/tsconfig.app.json frontend/tsconfig.node.json frontend/vite.config.ts ./
COPY frontend/public ./public
COPY frontend/src ./src
COPY frontend/test ./test

RUN npm run build

FROM nginx:1.27-alpine AS runtime

RUN rm -f /etc/nginx/conf.d/default.conf \
    && mkdir -p /etc/nginx/snippets

COPY --from=frontend-build /app/dist /usr/share/nginx/html
COPY nginx/snippets/ /etc/nginx/snippets/
COPY nginx/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
