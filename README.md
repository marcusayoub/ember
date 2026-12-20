# Personal Platform

A private, single user web app for habits, tasks, goals, a voice agent, Google Calendar time blocks, Whoop health data, workouts, a journal and a library.

It runs as one Node process with a SQLite file. Every outside service is optional. A service without keys shows "Not connected", and the rest of the app keeps working.

## Requirements

* Node 24 or newer (26 recommended) and npm
* Docker, only if you want to run it in a container

## Try it with demo data, no keys needed

```sh
npm ci
cp .env.example .env
# put a key in .env: ENCRYPTION_KEY=<output of the next command>
openssl rand -hex 32
# then set DEMO_MODE=true in .env
npm run db:seed
npm run build
npm start
```

Open http://localhost:3000, choose a passphrase of at least 12 characters, and you are in. Demo data is marked "Demo data" on every screen. The demo agent, calendar and transcription are fakes that run locally.

For development, use `npm run dev` instead of build and start.

## Run it for real

1. Copy `.env.example` to `.env` and set `ENCRYPTION_KEY` (64 hex characters) and `APP_URL` (the address you open the app at). Keep `DEMO_MODE=false`.
2. Add the keys you have:
   * `ANTHROPIC_API_KEY` for the agent, check ins and library questions
   * `TRANSCRIPTION_BASE_URL` and `TRANSCRIPTION_API_KEY` for voice (any OpenAI compatible transcription endpoint)
   * `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, an OAuth client of type Web application with redirect URI `APP_URL/api/oauth/google/callback`. The app asks for read access to your calendar list, free and busy times, and the events it creates.
   * `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`, with redirect URI `APP_URL/api/oauth/whoop/callback` and the scopes `read:recovery read:sleep read:cycles offline`
   * `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` for push notifications (`npx web-push generate-vapid-keys`)
3. `npm run build` and `npm start`, then connect Google and Whoop under Settings.

Run exactly one instance: scheduled jobs (rollover, check ins, Whoop sync, the nightly backup) run inside the server process.

`npm start` serves a private copy of the build from `.next-run/`, so rebuilding while the app runs is safe. Restart to pick up a new build; pages left open reload themselves onto it.

## Docker

```sh
cp .env.example .env   # set ENCRYPTION_KEY and any keys
docker compose up -d --build
```

Data lives in the `app-data` volume, mounted at `/data`, and survives restarts and rebuilds. The container serves plain http on port 3000. Put it behind a TLS proxy for anything beyond your own machine, or set `COOKIE_SECURE=false` to sign in over plain http on a home network.

## Your data

* Everything is in `DATA_DIR`: `app.db` (SQLite), `files/` (uploaded PDFs) and `backups/`.
* A copy of the database is made every night after 03:00 in your time zone. The newest seven are kept.
* Settings has Export everything (a zip with every table as JSON plus your files; never the passphrase hash, sessions or tokens) and Delete everything.
* OAuth tokens are encrypted with AES 256 GCM using `ENCRYPTION_KEY`. If you lose the key, reconnect Google and Whoop.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` then `npm start` | Production build and server |
| `npm run check` | Typecheck, lint, unit and integration tests, build |
| `npm run test:e2e` | Playwright end to end tests in demo mode (builds and starts its own server) |
| `npm run db:seed` | Demo data, needs `DEMO_MODE=true` and refuses a database with real data |
| `npm run db:migrate` | Applies migrations (the server also does this on start) |
| `npm run db:generate` | New migration from `src/server/db/schema.ts` |

The first `npm run test:e2e` may need `npx playwright install chromium`.

## Privacy

* Journal entries are private unless you switch on sharing for an entry. The agent reads the journal only through a query that returns shared entries.
* Saying or typing "journal" first saves the rest as a private entry without any model call.
* The agent can only propose calendar time blocks. Nothing reaches Google until you approve.
* Journal text, transcripts, tokens and health values are never logged.
