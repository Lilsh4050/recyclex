#!/usr/bin/env bash
# Clicks through a whole repair in all four roles against a local database. Also needs Python Playwright with Chromium.
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p /tmp/e2e
VITE_SUPABASE_URL=http://127.0.0.1:4000 VITE_SUPABASE_ANON_KEY=local-anon npx vite build --outDir /tmp/e2e/dist --emptyOutDir
RUN='python3 tests/e2e/shim.py > /tmp/e2e/shim.log 2>&1 & S=$!; node --experimental-strip-types tests/e2e/auth-server.mjs > /tmp/e2e/auth.log 2>&1 & A=$!; trap "kill $S $A" EXIT; sleep 1; NO_PROXY=127.0.0.1 python3 tests/e2e/flow.py' tests/run.sh
