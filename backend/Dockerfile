FROM php:8.4-cli-alpine

# Install system dependencies & PostgreSQL PDO extensions
RUN apk add --no-cache \
    postgresql-dev \
    libzip-dev \
    oniguruma-dev \
    icu-dev \
    bash \
    curl \
    && docker-php-ext-install -j$(nproc) pdo pdo_pgsql pgsql mbstring bcmath zip intl opcache

# Install Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

# Install PHP dependencies first for Docker layer caching
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --optimize-autoloader --no-scripts

# Copy application source
COPY . .

# Run package discovery and ensure storage directories are writable
RUN mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs storage/app/private/clock-proofs bootstrap/cache \
    && chmod -R 775 storage bootstrap/cache \
    && chmod +x /var/www/html/docker-entrypoint.sh \
    && php artisan package:discover --ansi

EXPOSE 8000

ENTRYPOINT ["/var/www/html/docker-entrypoint.sh"]
