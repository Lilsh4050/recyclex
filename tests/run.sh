#!/usr/bin/env bash
# Builds a throwaway database, serves it through PostgREST and runs the security tests.
# Usage: tests/run.sh [last_migration_number]   (needs local PostgreSQL 16 and .tools/postgrest)
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL="psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q"
export PGPASSWORD=local-test-only
$PSQL -d postgres -c 'drop database if exists rx_test with (force)' -c 'create database rx_test'
$PSQL -d rx_test -f supabase/tests/local_stub.sql
for f in supabase/migrations/*.sql; do
  n=$((10#$(basename "$f" | cut -d_ -f1)))
  if [ "$n" -le "${1:-9999}" ]; then $PSQL -d rx_test -f "$f"; fi
done
export JWT_SECRET="local-test-secret-not-used-anywhere-else-0123456789"
PGRST_DB_URI="postgres://authenticator:local-test-only@127.0.0.1:5432/rx_test" PGRST_DB_SCHEMAS=public \
  PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$JWT_SECRET" PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3999 \
  .tools/postgrest > /tmp/postgrest.log 2>&1 &
PID=$!; trap 'kill $PID' EXIT
for _ in $(seq 50); do curl -s -o /dev/null --noproxy '*' http://127.0.0.1:3999/ && break; sleep 0.2; done
if [ -n "${RUN:-}" ]; then bash -c "$RUN"; else node --test --test-concurrency=1 --test-reporter=spec tests/security.test.mjs; fi
