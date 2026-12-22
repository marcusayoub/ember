#!/usr/bin/env bash
# Starts a fresh demo server for the end to end tests: clean data folder, seeded, fixed clock.
set -euo pipefail
cd "$(dirname "$0")/.."
export DATA_DIR="$PWD/test-data/e2e"
export DEMO_MODE=true
export ENCRYPTION_KEY=1f2e3d4c5b6a79881f2e3d4c5b6a79881f2e3d4c5b6a79881f2e3d4c5b6a7988
export APP_NOW=2026-12-16T09:00:00Z
export COOKIE_SECURE=false
export DISABLE_SCHEDULER=true
export APP_URL=http://localhost:3399
# Never let real keys from .env reach the test server: any key present selects the live service,
# even in demo mode. Empty values win over .env, so every service runs as its local fake.
export ANTHROPIC_API_KEY= TRANSCRIPTION_BASE_URL= TRANSCRIPTION_API_KEY=
export GOOGLE_CLIENT_ID= GOOGLE_CLIENT_SECRET= WHOOP_CLIENT_ID= WHOOP_CLIENT_SECRET=
export VAPID_PUBLIC_KEY= VAPID_PRIVATE_KEY= VAPID_SUBJECT=
rm -rf "$DATA_DIR"
if [ "${E2E_SKIP_BUILD:-}" != "1" ]; then npx next build; fi
npx tsx scripts/seed.ts
exec node scripts/start.mjs -p 3399
