FROM node:24 AS build

WORKDIR /usr/local/app
COPY frontend/ ./frontend/
COPY shared/ ./shared/

WORKDIR /usr/local/app/frontend
RUN npm ci
RUN npm run build

FROM nginx:alpine

COPY --from=build usr/local/app/frontend/dist/ usr/share/nginx/html/
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

RUN apk add --no-cache openssl

COPY frontend/generate-certs.sh /docker-entrypoint.d/40-generate-certs.sh
RUN chmod +x /docker-entrypoint.d/40-generate-certs.sh