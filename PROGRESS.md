# Progress

Resume from the first unchecked phase. Each phase ends with typecheck, lint, tests and build passing, then a local commit.

- [x] Phase 1. Foundation
- [x] Phase 2. Habits, goals, tasks, home
- [x] Phase 3. Agent and voice
- [x] Phase 4. Workouts and journal
- [x] Phase 5. Calendar and health
- [x] Phase 6. Library
- [x] Phase 7. Hardening
- [x] Finish. Clean install check, spec walk through, Docker restart check, report

## Notes for a new session

Read CLAUDE.md first, then DECISIONS.md.

Phase 3 delivered: agent tools (`src/agent/tools.ts`, later phases call `registerTool` from `src/agent/toolset.ts`), runner with the journal bypass, check ins with template fallback, scheduler (`src/server/jobs.ts`, later phases call `registerJob`), API routes for agent, voice, undo, note and push, the voice dock, the activity log and `/checkin/[kind]`. Calendar proposals have a minimal service in `src/server/services/proposals.ts` that phase 5 extends.

Phase 7 delivered: export (`/api/export`), delete everything (Settings), nightly backup job, standalone start script, Dockerfile and compose file, README and `.env.example`, accessibility fixes, and the Playwright suite in `e2e/` (`npm run test:e2e`).

Finish checks (2026-12-19): a fresh clone ran in demo mode with no keys using only the README; sections 14 and 15 were walked through and every acceptance example has an automated test; the Docker image built, and data survived a container restart.

Still needs real accounts, checked by hand: Google Calendar, Whoop, Claude, transcription and web push have only been run against fakes and recorded responses.
