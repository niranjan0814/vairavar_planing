#!/usr/bin/env bash
set -e

echo "==> Running database migrations..."
php artisan migrate --force

echo "==> Syncing roles & permissions..."
php artisan db:seed --class=RolePermissionSeeder --force

if [ "${RUN_DEMO_SEED:-false}" = "true" ]; then
  USER_COUNT=$(php artisan tinker --execute="echo \App\Models\User::count();" 2>/dev/null | tr -dc '0-9')
  if [ "${USER_COUNT:-0}" = "0" ]; then
    echo "==> Database has 0 users; seeding initial demo accounts..."
    php artisan db:seed --class=DemoDataSeeder --force
  else
    echo "==> Users already exist (${USER_COUNT}); skipping DemoDataSeeder."
  fi
fi

echo "==> Caching Laravel config & routes..."
php artisan config:cache
php artisan route:cache

PORT_TO_USE="${PORT:-8000}"
echo "==> Starting Laravel server on 0.0.0.0:${PORT_TO_USE}..."
exec php artisan serve --host=0.0.0.0 --port="${PORT_TO_USE}"
