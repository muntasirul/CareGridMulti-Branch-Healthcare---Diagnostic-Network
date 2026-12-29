#!/usr/bin/env bash
# Vercel build for caregrid-api: build, then migrate + seed the cloud Postgres (Supabase).
set -e
cd ../..
npm run build:shared
npx --workspace=apps/api prisma generate
npm run build:api
URL="${POSTGRES_URL_NON_POOLING:-${DATABASE_URL:-$POSTGRES_URL}}"
if [ -n "$URL" ]; then
  DATABASE_URL="$URL" npx --workspace=apps/api prisma migrate deploy
  DATABASE_URL="$URL" node apps/api/dist/prisma/seed.js
else
  echo "No database URL found; skipping migrate/seed"
fi
