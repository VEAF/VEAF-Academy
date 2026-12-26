FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The app shows it: the copy above leaves the history of Git out.
ARG COMMIT=
RUN COMMIT="$COMMIT" npm run build

FROM nginx:alpine
LABEL org.opencontainers.image.source="https://github.com/VEAF/VEAF-Academy"
LABEL org.opencontainers.image.licenses="MIT"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ || exit 1
