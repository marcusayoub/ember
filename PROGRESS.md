# Progress

Resume from the first unchecked phase. Each phase ends with typecheck, lint, tests and build passing, then a local commit.

- [x] Phase 1. Foundation
- [x] Phase 2. Habits, goals, tasks, home
- [x] Phase 3. Agent and voice
- [ ] Phase 4. Workouts and journal
- [ ] Phase 5. Calendar and health
- [ ] Phase 6. Library
- [ ] Phase 7. Hardening
- [ ] Finish. Clean install check, spec walk through, Docker restart check, report

## Notes for a new session

Read CLAUDE.md first, then DECISIONS.md.

Phase 3 delivered: agent tools (`src/agent/tools.ts`, later phases call `registerTool` from `src/agent/toolset.ts`), runner with the journal bypass, check ins with template fallback, scheduler (`src/server/jobs.ts`, later phases call `registerJob`), API routes for agent, voice, undo, note and push, the voice dock, the activity log and `/checkin/[kind]`. Calendar proposals have a minimal service in `src/server/services/proposals.ts` that phase 5 extends.
