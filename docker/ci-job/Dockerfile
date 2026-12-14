# Local CI only (scripts/ci-local): the tools GitHub's ubuntu runner gives the laravel job —
# PHP 8.4 (shivammathur/setup-php: pdo_pgsql, pgsql), Composer 2, Node 22 with pnpm (corepack,
# version from package.json), psql and bash. The job's ci.yml steps run in it unchanged.
FROM node:22-bookworm-slim AS node
FROM php:8.4-cli
RUN apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends git unzip libpq-dev libzip-dev postgresql-client ca-certificates \
  && docker-php-ext-install -j"$(nproc)" pdo_pgsql pgsql zip \
  && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
  && ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack \
  && corepack enable
# Caches only (a named volume at /cache): never test data.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 COREPACK_HOME=/cache/corepack COMPOSER_CACHE_DIR=/cache/composer \
  npm_config_store_dir=/cache/pnpm-store
WORKDIR /ci
