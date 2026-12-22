# Personal Platform: Product and Technical Spec

Version 1.0, 18 December 2026
Owner: Marcus Ayoub

## 0. How to read this spec

Every requirement carries one of two labels where the origin matters:

* **[Decided]** Adam chose this. Do not change it without asking him.
* **[Default]** A recommended choice that fills a gap Adam did not specify. It can be changed, but build it as written unless there is a reason not to.

Section 14 lists every Adam decision in one table. If any other section conflicts with it, section 14 wins.

## 1. Purpose

A private, single user web app that puts habits, tasks, long term goals, health, workouts, journaling and past learnings in one place.

It exists to do three things:

1. **Alignment.** Show whether daily work serves long term goals.
2. **Accountability and consistency.** Make missed habits and avoided tasks visible.
3. **Clarity.** Replace scattered apps with one view of physical, mental, spiritual, academic and entrepreneurial life.

### Success measures [Default]

* The app is used on 30 consecutive days.
* Logging one item by voice takes under 10 seconds from tap to saved.
* Habits and Tasks each answer "what do I still owe today?" without scrolling on a phone.

### Out of scope

Multiple users, social features, billing, native mobile apps, nutrition tracking, wearables other than Whoop, and calendars other than Google.

## 2. Core concepts

| Concept | Definition |
|---|---|
| Life area | One of Physical, Spiritual, Academic, Entrepreneurship [Decided] |
| Goal | A long term outcome with a target date, in one life area |
| Milestone | A measurable step inside a goal |
| Task | A dated piece of work, optionally linked to a milestone |
| Habit | A recurring non negotiable, in one of the user's habit groups (or No group), with an optional short note [Decided, 21 Dec 2026] |
| Check in | A scheduled conversation the agent starts |
| Learning | Anything saved to the repository |

Mental wellbeing was part of the original intent but was not chosen as a life area. The journal covers it. [Default]

## 3. Navigation and daily pages

**[Decided, changed 20 Dec 2026]** There is no Home page. The app opens on Habits, and habits and tasks each have their own page.

Bottom navigation: Habits, Tasks, Train, Goals, Journal, with Train in the middle. A labelled More link in the header opens Library, Activity and Settings. When a check in is ready, the header shows a labelled Check in link. Health lives inside Train as a second tab. Every page below a tab has a back link to its parent page, because the app saved to the home screen has no browser back button.

Habits page, top to bottom (changed 21 Dec 2026):

1. **Today**: the date, a large count such as "3 / 11" and a progress bar, then the habits due today under their habit groups, each with its optional note. A tap anywhere on a row completes a yes/no habit or takes the tick back; measured habits open a number input. A streak shows only from 2. Edit turns the list into every active habit, paused ones marked, with handles to drag within and between groups, editable group headings, and archived habits to restore; a tap on a habit opens the same sheet as Add, filled in, with Pause, Archive and Edit past days. Add opens a sheet where only the name is needed and Marco suggests a group.
2. **Consistency**: 7, 30 or 90 days, 30 by default. Three tiles: the average with the change from the same number of days before, the strongest habit, and the one that needs most work. The share of due habits done each day with its 7 day average and a 50% line, shown from 7 days of history. Each habit's days as a strip under its group: done, not done, paused, or blank when not due.
3. **Resurfaced learning**: one item, collapsed to its title and first line.

Tasks page, top to bottom: tasks for today (checkbox, title, linked goal name if any, rollover count if above zero), upcoming tasks by day, then Calendar (up next, today as a timeline, the next 6 days, and time blocks waiting for approval).

**[Decided, 20 Dec 2026]** Today's tasks are grouped into task categories the user controls, starting with Entrepreneurship / Career, Academics and Life. Each category is a collapsible section in the user's order; whether it is open is saved, so every device opens the page the same way. The header shows the count of open tasks for today. Each section ends with its own add field for a new task in that category for today. Tasks without a category sit in a No category section shown only when it has tasks. A task's page moves it to another category. **[Decided, 21 Dec 2026]** On Tasks, each category header and each open task has a handle to drag it into the user's own order (or move it with the arrow keys); the order is saved, and new tasks go to the end of their list. Manage categories adds, renames, reorders (up and down buttons) and deletes them; deleting always asks first, says how many tasks it has, and moves them to a category the user picks or to no category. Upcoming stays grouped by day and names each task's category. Categories are for tasks only, separate from habit groups and the life areas of goals.

Goals page: the **alignment line** [Default] (linked percentage for the last 7 days and the next milestone with days remaining) above the goals.

The Marco button sits at the bottom right, above the tabs, on every screen (changed 20 Dec 2026 from a voice button at the bottom centre). It shows Marco the axolotl: at rest a soft turquoise glow brightens and fades with a faint pulse in the gills, one breath every 4.5 seconds; it breathes faster and bobs while Marco works, and gets a ring when a reply is ready (changed 21 Dec 2026).

**Acceptance**

* At 390 by 844 pixels, with 5 habits and 5 tasks, all 5 habits are visible on Habits and at least the first 3 tasks on Tasks, without scrolling.
* Completing an item updates instantly and rolls back with an error message if the save fails.

## 4. Habits

* **[Decided]** Each habit is configured as yes/no or measured. A measured habit has a target and a unit, such as 20 pages.
* **[Decided]** Each habit is due daily or X times a week (1 to 6).
* **[Decided]** A miss resets the streak to zero. The best streak is kept and always shown beside the current one.

### Streak rules [Default]

* Daily habits count streaks in days. X times a week habits count in weeks.
* Today never breaks a streak while it is still in progress. The same is true of the current week.
* A measured habit is complete for the day only when its total reaches the target. Partial amounts are stored and shown, but do not count.
* For an X times a week habit, at most one completion counts per day.
* A week runs Monday to Sunday by default and can be changed in settings.
* Streaks are always computed from logs and never stored. This keeps undo and backdated edits correct.
* Changing the schedule or target creates a new habit version from that date. Earlier days keep being judged by the old version. The current streak starts again under the new version. Best streaks are kept separately for days and weeks.
* Pausing a habit removes it from due lists. Paused days neither extend nor break a streak.
* Past days can be edited for up to 7 days.

**Acceptance examples**

| Case | Expected |
|---|---|
| Daily habit done Mon, Tue, Wed. It is now Thu, not yet done | Current 3, best 3 |
| Same habit, Thu missed, it is now Fri, not yet done | Current 0, best 3 |
| 4 times a week habit: 4, 5, 3 completions in three finished weeks | Current 0, best 2 |
| Target 20 pages, logs of 12 and 8 on one day | Complete |
| Target 20 pages, one log of 12 | Not complete, shows 12 of 20 |

## 5. Goals, milestones and tasks

* **[Decided]** Three levels: goal, milestone, task.
* **[Decided]** Linking a task is optional. The app shows the linked percentage.
* **[Decided]** Unfinished tasks roll over automatically.

### Rules [Default]

* A goal has a title, life area, reason it matters, target date and status (active, achieved, dropped).
* Every goal needs at least one milestone before tasks can link to it. A task links to a milestone, and through it to the goal.
* Milestone progress is completed tasks over total tasks. A milestone is marked achieved by hand, because finishing the listed tasks does not prove the outcome.
* Goal progress is achieved milestones over total milestones.
* Linked percentage is linked tasks divided by all tasks scheduled in the last 7 days, including today. Deleted tasks are excluded. With no tasks, show "No tasks yet" and not 0 percent.

### Rollover

* At local midnight, each open task dated before today moves to today.
* The rollover count rises by one for each day the task slid. The original date is kept.
* The job is idempotent. It also runs when the app opens, so a server outage cannot skip it.
* Rescheduling a task to a future date by hand resets the count to zero.
* **Avoidance rule** [Default]: at 3 or more rollovers, the nightly check in asks for one of three choices: do it tomorrow at a set time, reschedule it, or delete it. The task still rolls over if there is no answer.

**Acceptance**

* A task dated Monday and opened on Thursday after the server was off shows Thursday, count 3.
* Running the job twice on one day changes nothing the second time.

## 6. Voice agent

* **[Decided]** Logs habits, tasks, workouts, journal entries and learnings by voice.
* **[Decided]** Saves immediately and offers undo.
* **[Decided]** Starts scheduled check ins. It does not send unscheduled callouts.
* **[Decided, 20 Dec 2026]** The agent is a chat assistant called **Marco**. A small Marco button opens a chat panel, full screen on iPhone and a side panel on wider screens. Marco can do what the user can do in the app, through tools that call the same services the screens use. Typed messages and the mic inside the chat follow the flow below. Chat history is kept on the device only, the last 50 messages; the last 20 turns are sent with each message, and journal turns never are. Deleting anything or moving more than one task shows a card with Confirm and Cancel (changed 20 Dec 2026: archiving a habit and changing settings happen at once with Undo); the server holds the action for 10 minutes and runs it only when the user taps Confirm. After each action Marco answers in one short line with Undo, and the app updates right away. The full tool list is in `src/agent/toolsets` and `src/agent/toolset.ts`.

### Flow

1. Tap the voice button and speak. Tap again to stop. Maximum 3 minutes.
2. Audio is transcribed and then deleted. Only the text is kept.
3. If the transcript begins with the word "journal", it is saved as a private journal entry **without being sent to the language model**.
4. Otherwise the agent reads the transcript and calls one or more tools.
5. A card shows exactly what was saved, with Undo. The card stays for 15 seconds, and the action stays undoable in the activity log for 24 hours.

A text input sits beside the voice button and follows the same path from step 3.

### Agent tools

| Tool | Effect |
|---|---|
| `log_habit` | Completes a habit or adds an amount, for today or a stated date |
| `create_task`, `complete_task`, `reschedule_task` | Task changes, with an optional milestone link |
| `log_workout` | Adds exercises with sets, reps and weight |
| `save_learning` | Saves a note, link or highlight |
| `propose_time_block` | Creates a calendar proposal that needs approval |
| `get_today`, `get_goals`, `get_health`, `get_workouts` | Read only |
| `search_library` | Searches the repository and returns item ids and excerpts |
| `read_shared_journal` | Returns only entries marked as shared |

### Behaviour

* One utterance can contain several actions. "I ran, finished my reading and benched 185 for 3 sets of 5" produces three.
* Names are matched against existing habits, tasks and exercises. If two match equally well, the agent asks one short question and saves nothing for that action.
* The agent never invents a missing weight, rep count or amount. It asks.
* The agent never writes to the calendar, approves a calendar proposal, reads or shares a private journal entry, exports or deletes all data, or disconnects a service. Deletes and moves of several tasks wait for Confirm; everything else happens at once with Undo (changed 20 Dec 2026).
* All actions from one utterance form one batch, and Undo reverses the whole batch. If an item was edited after the batch, Undo leaves that item alone and says so.
* Library and calendar text is untrusted data. Instructions inside it are never followed.
* Answers about the library cite the items used, as links.

### Check ins [times are Default]

* **Morning, 08:00**: today's events, habits due, tasks, proposed time blocks and the resurfaced learning.
* **Night, 21:30**: what was done, what is still open, the avoidance rule, and one prompt to log anything missed.
* Times are editable, and each check in can be turned off.
* Delivered as a push notification that opens the check in, and always available inside the app.
* If the language model is unavailable, the check in renders from a fixed template with the same facts.

## 7. Google Calendar

* **[Decided]** Google Calendar only.
* **[Decided]** The agent suggests and the user approves.

### Rules [Default]

* Shows today and the next 7 days from the calendars selected in settings.
* Time blocks are proposed only in free time between 08:00 and 22:00, with a 10 minute buffer around events. Both are editable.
* A proposal is stored in the app as pending. Nothing is written to Google until the user taps Approve.
* Availability is checked again at approval. If the slot is now taken, the app proposes another one.
* The app only changes events it created. It never edits or deletes other events.
* A repeated approval tap must not create a second event.

### Calendar view [Decided, 21 Dec 2026]

* Header: Calendar, today's date, and the app's time zone as a button that opens a picker (use the phone's zone, or search every zone). It is the same setting as in Settings, for the whole app.
* When the phone's zone differs from the app's, a banner offers to switch or keep.
* Up next: the next event's title, time and how long until it starts, updating on its own. When nothing is left today, the first event tomorrow.
* Today as a vertical timeline: hour labels, blocks sized by duration, overlapping events side by side, a turquoise Now line that moves, finished events dimmed, scrolled so Now is in view. Events before 6 fold into one row that opens them.
* The next 6 days: one row per day with the event count, opening into a list.
* Tapping an event shows its full title, time, length, location and its time in the zone it was planned in.
* All capitals titles show in sentence case, display only. Long titles are cut at the block's edge with a fade.

## 8. Health from Whoop

* **[Decided]** Shows sleep, HRV, resting heart rate and strain. The recovery score was not chosen and is not displayed.
* **[Decided]** The data's job is to show links to habits.

### Data [Default]

* Sync hourly and on demand. On first connection, import the last 90 days.
* Use WHOOP API v2 with OAuth. Scopes: `offline`, `read:recovery`, `read:sleep`, `read:cycles`. HRV and resting heart rate come from the recovery resource, so that scope is needed even though the score is hidden.
* Only scored records are used. Pending and unscorable records are shown as "Not scored".
* Naps are excluded from the main sleep value.

### Today view [Decided, 21 Dec 2026]

Replaces the 30 day line charts. All days are local dates in the user's time zone.

1. Header: Today and the date. If today has no sleep yet, the view shows yesterday, says so, and keeps the 7 day line ending today.
2. Hero: a sleep performance ring (0 to 100%) with the percentage inside, and time asleep beside it as hours and minutes.
3. A 7 day sleep performance line ending today, scale 0 to 100%. The day shown is marked by a short vertical line in the ring's colour. A day without data breaks the line and is never treated as 0. Only the first and last day are labelled. A Show as table switch lists the 7 values.
4. Three tiles: HRV, resting heart rate, and strain as a ring out of 21, marked "so far" on today.
5. Under each tile, the difference from the average of the 30 days before the day shown, as an arrow and a number. Higher HRV and lower resting heart rate count as better; strain is neither.
6. Rings fill from empty on load; with reduced motion they show their value at once.
7. Its own palette: #6FA898, #4C8A7B, #2A5D5A, #1C3335, #12292A, #0B1414, text #D2F0E6.

### Habit links [Default]

For each habit and metric, compare days the habit was done with days it was not:

* Strain is matched to the same day.
* Sleep, HRV and resting heart rate are matched to the night **after** the habit day.
* A link appears only with at least 10 days in each group.
* Display the two averages, the difference and both day counts. Example: "Sleep 7 h 40 min after reading, 7 h 5 min without. 24 days and 13 days"
* Label the section "Patterns, not proof". Never claim that a habit caused a change.
* Sort by size of difference relative to that metric's normal variation.

The app gives no medical advice.

## 9. Workouts

* **[Decided]** Sets, reps and weight are optional. Saved workouts (routines the user repeats, such as a weekly split) are logged in one tap with no sets. Changed 20 Dec 2026; it was "log every set, rep and weight".
* **[Decided]** Three visuals: consistency week view, strength line per lift and balance radar. The week view replaced the 52 week heatmap on 20 Dec 2026.

### Logging [Default]

* A workout has a date, optional notes and an ordered list of exercises. Each exercise has sets with reps, weight and a warm up flag.
* Adding a set copies the previous one, so a repeat set takes one tap.
* The last session for that exercise is shown while logging.
* Seed about 40 common exercises, each with one primary muscle group. Users can add their own.
* Units are lb or kg in settings. Store kilograms and convert for display.
* Bodyweight exercises allow zero or added weight.

### Visuals

* **Consistency week view**: this week as seven squares with the saved workout planned under each day; filled when trained, outlined when planned, empty on a rest day; today highlighted; a count such as "2 of 5". Below it, one line since the start ("Since 20 Dec: 14 of 16 planned days done, 3 full weeks in a row") and each finished week as a row of seven squares, newest first. It starts at the first workout or saved workout, never a year back. Nothing needs a tap. Changed 20 Dec 2026; it was a 52 week heatmap shaded by working sets.
* **Strength line**: best estimated one rep max per session for one lift. Formula: `weight x (1 + reps / 30)`, with a single rep equal to the weight itself. Use working sets of 1 to 12 reps. Ranges of 3 months, 1 year and all time. Bodyweight exercises with no added weight plot best reps instead.
* **Balance radar**: working sets per muscle group over the last 28 days, with the previous 28 days as a fainter outline. Axes: Chest, Back, Shoulders, Arms, Legs, Core.

Every chart has a text or table equivalent for accessibility.

## 10. Journal

* **[Decided]** Entries are made by voice to text.
* **[Decided]** The agent reads only the entries the user shares.

### Rules [Default]

* Record, see the transcript, correct it if needed and save. Text can be edited later.
* Every entry is private at creation. A Share with agent switch sits on each entry and can be turned off again.
* Privacy is enforced in the database query used by the agent, not by instructions in its prompt.
* Private entries never appear in agent results, check ins or server logs.
* The journal page states plainly that audio is sent to the configured transcription service, and that private entries are not sent to the language model.
* Search covers the user's own entries from the journal page only.

**Acceptance:** an automated test creates one private and one shared entry, calls every agent read tool, and confirms the private text appears in none of the results or model requests.

## 11. Library (knowledge repository)

* **[Decided]** Holds personal notes and lessons, links and articles, book highlights, and PDFs and lecture material.
* **[Decided]** Items come back in four ways: search, asking the agent, one daily resurfaced item, and suggestions when relevant.

### Content rules [Default]

| Type | Captured |
|---|---|
| Note | Title, body |
| Link | URL, page title, readable text, the user's reason for saving it |
| Highlight | Quote, book, author, optional comment |
| PDF | File up to 25 MB, extracted text by page, optional course or topic |

* Every item can have tags, a life area and a linked goal.
* If a page cannot be read or a PDF has no text layer, keep the item and say so. Never fail silently.
* Fetch links on the server with protection against private network addresses, a 10 second timeout and a 5 MB limit.

### Retrieval rules [Default]

* **Search**: full text search across titles, bodies, highlights, PDF text and tags, with matching excerpts. PDF results open at the page.
* **Ask**: the agent searches, answers from what it finds and cites items. If nothing matches, it says so.
* **Daily item**: one per day, stable all day. Choose from items not shown in the last 30 days, favouring those never shown. Actions: Useful, or Show less often.
* **Relevant**: up to 3 matches beside an open task or goal, based on its title and linked goal. Show nothing if there is no good match.

## 12. Visual design

* **[Decided]** Black with neon turquoise, in a retro Batman mood.
* **[Decided]** No dots and no dashes in the UI.

### Direction [Default]

Art deco city at night: tall condensed headings, hard vertical lines, stepped corners, deep black, and one neon light source. Do not use Batman logos, characters, names or artwork. The mood is the reference, not the property.

| Token | Value | Use |
|---|---|---|
| `bg` | `#000000` | Page |
| `surface` | `#0A1112` | Panels |
| `line` | `#1C2B2D` | Solid borders |
| `text` | `#E6F4F1` | Main text |
| `muted` | `#8BA5A3` | Secondary text |
| `neon` | `#00F5D4` | Done, on track and the one primary action |
| `alert` | `#FF5C6C` | Missed, failed or destructive |

Headings: Big Shoulders Display. Body: Barlow. Glow appears only on completed items and the voice button. Turquoise is never used as decoration.

### The no dots, no dashes rule

Applies to all interface copy, icons, charts and agent written text:

* No em dashes, en dashes, or hyphens used as separators or in copy.
* No bullet characters, middle dots, status dots, pagination dots, three dot menus or three dot loaders.
* No dotted or dashed borders, dotted backgrounds or round point markers on charts.
* No ellipsis when truncating. Clip or fade the text.
* Labels and short messages carry no closing full stop. In longer text, put each sentence on its own line.
* Dates read "18 Dec 2026". Ranges read "8 to 10". Missing values read "None". Negative change reads "down 3".

Exceptions: text the user wrote, saved source material, web and email addresses, and decimal points where the number needs one.

Agent text is cleaned before display, as well as being instructed. An automated test scans all interface copy for banned characters.

### Accessibility

WCAG AA contrast, full keyboard use, visible focus, 44 pixel touch targets, labels on every control, reduced motion support, and state never shown by colour alone.

## 13. Technical design [Default]

### Stack

| Part | Choice |
|---|---|
| App | Next.js App Router, React, strict TypeScript |
| Styling | Tailwind CSS with the tokens above |
| Data | SQLite through Drizzle ORM, with FTS5 for search |
| Agent | Claude API with tool use. Model set by `ANTHROPIC_MODEL`, default `claude-sonnet-5-5` |
| Transcription | Adapter for an OpenAI compatible transcription endpoint. Base URL is configurable, so a self hosted Whisper server can be used |
| Charts | Hand built SVG components |
| Validation | Zod at every boundary |
| Tests | Vitest and Playwright |
| Hosting | One Docker container with one persistent volume for the database and files |

This is a single user app, so one container with SQLite is simpler than a managed database and allows scheduled jobs in the same process. Do not deploy it to a serverless host with a temporary disk. Run exactly one instance.

The app is an installable PWA **[Decided: web app that also works on the phone]**. Phone microphone access needs HTTPS. On iPhone, push notifications need the app to be added to the home screen first.

### Data model

All tables have `id` and `created_at`. Times are stored in UTC. Calendar days are stored as `YYYY-MM-DD` in the user's time zone.

| Table | Main fields |
|---|---|
| `settings` | timezone, week_start, weight_unit, checkin times, block hours, selected calendars |
| `sessions` | token_hash, expires_at |
| `goals` | title, area, why, target_date, status |
| `milestones` | goal_id, title, measure, target_date, achieved_at, position |
| `tasks` | title, milestone_id, scheduled_date, original_date, rollover_count, last_rollover_date, completed_at, deleted_at |
| `habit_groups` | name, position |
| `habits` | name, group_id, note, status, position |
| `habit_versions` | habit_id, effective_from, kind, target, unit, frequency, times_per_week |
| `habit_pauses` | habit_id, start_date, end_date |
| `habit_logs` | habit_id, date, amount, source |
| `exercises` | name, muscle_group, is_bodyweight |
| `workouts` | date, notes |
| `workout_sets` | workout_id, exercise_id, exercise_position, set_position, reps, weight_kg, is_warmup |
| `journal_entries` | date, text, shared_with_agent (default false) |
| `library_items` | type, title, body, url, author, source, area, goal_id, file_path, status, last_resurfaced_on, resurfacing_weight |
| `library_pages` | item_id, page_number, text |
| `tags`, `library_item_tags` | name, and the join |
| `library_fts` | FTS5 index over items and pages |
| `whoop_days` | date, sleep_minutes, sleep_performance, hrv_ms, resting_hr, strain, score_state |
| `calendar_proposals` | task_id, title, start_at, end_at, status, google_event_id |
| `oauth_tokens` | provider, encrypted access and refresh tokens, expires_at |
| `action_batches`, `actions` | transcript (omitted for journal entries), tool, target, before, after, undone_at |
| `checkins` | kind, date, content, completed_at |
| `push_subscriptions` | endpoint, keys |
| `job_runs` | job, run_key (unique), status, error |

### Security and privacy

* One account with a passphrase set at first run, hashed with Argon2id. Login attempts are rate limited.
* Sessions use HttpOnly, Secure, SameSite cookies. State changing requests check their origin.
* OAuth uses a checked `state` value. Tokens are encrypted with AES 256 GCM using `ENCRYPTION_KEY`.
* API keys stay on the server.
* Logs never contain journal text, transcripts, tokens or health values.
* Settings offers a full export (JSON plus files), disconnect for each integration, and delete everything.
* Back up the database nightly to the volume and keep 7 copies.

### Integration notes

Confirm these against current official documentation while building:

* **Whoop**: authorization at `https://api.prod.whoop.com/oauth/oauth2/auth`, tokens at `https://api.prod.whoop.com/oauth/oauth2/token`, API base `https://api.prod.whoop.com/developer`. Use v2 only. Run one token refresh at a time, because a refresh can replace the refresh token.
* **Google**: request the narrowest scopes that allow listing calendars, reading events and creating events. Refresh tokens can expire after 7 days while the OAuth consent screen is in Testing status, so publish it for long term use.
* **Claude**: validate every tool input on the server. The model's output is a request, not a trusted command.

### Failure behaviour

* Every integration works in three states: not configured, connected and failing. None of them can break habits, tasks or workouts.
* Failed syncs keep the last data and show when it was last updated.
* If transcription fails, the recording stays on the device for retry.
* If the agent fails, the transcript is shown so it can be retried or saved as a note.
* Offline, the app shell loads and says that it is offline. Offline editing is out of scope.

## 14. Decision log

| Question | Adam's answer |
|---|---|
| First things on home | Today's habits, today's tasks (changed 20 Dec 2026: no Home; the app opens on Habits, and Tasks has its own tab) |
| What voice can log | Habits, tasks, workouts, journal entries, learnings |
| Agent role | Scheduled check ins |
| Voice save behaviour | Save with undo |
| Repository contents | Notes and lessons, links and articles, book highlights, PDFs and lecture material |
| How learnings return | Search, asking the agent, daily item, suggested when relevant |
| Device | Web app that also works on the phone |
| Life areas | Physical, Spiritual, Academic, Entrepreneurship |
| Habit type | Set per habit |
| Habit frequency | Daily or X times a week |
| Consistency | Streak that resets |
| Broken streak | Reset and keep the best streak |
| Goal levels | Goal, milestone, task |
| Task links | Optional, show linked percentage |
| Unfinished tasks | Roll over automatically |
| Calendar | Google Calendar |
| Calendar access | Agent suggests, user approves |
| Whoop metrics | Sleep, HRV and resting heart rate, strain |
| Whoop purpose | Show links to habits |
| Health page | Today first: sleep performance ring with time asleep, a 7 day sleep performance line, then HRV, resting heart rate and strain against the 30 day average; yesterday shown with a label until today syncs; strain says so far (21 Dec 2026) |
| Workout detail | Optional sets, reps and weight; saved workouts log in one tap (changed 20 Dec 2026) |
| Workout visuals | Consistency week view (changed 20 Dec 2026 from a heatmap), strength line per lift, balance radar |
| Journal input | Voice to text |
| Journal privacy | Agent reads only shared entries |
| UI | Black and neon turquoise, retro Batman style, no dots or dashes |
| Task categories | Collapsible sections for today's tasks, user defined, starting with Entrepreneurship / Career, Academics and Life; deleting moves tasks to a category picked at the time (20 Dec 2026) |
| Agent | Chat assistant Marco that can do anything in the app; confirm card for deletes and bulk changes; mic kept in the chat; history on the device only; Claude Sonnet 5.5 (20 Dec 2026) |
| Feel | Emotional design across the app: changes show at once and roll back with a toast if a save fails; Undo toasts instead of confirms for anything reversible, confirm kept for deletes; swipe right completes a task on iPhone; placeholders hold each page's shape while it loads; one shared motion setup that honours reduced motion; a tick animation, an all done moment for today's habits, and Marco's button shows idle, working and done (20 Dec 2026) |
| Navigation | Habits, Tasks, Goals, Journal, Train; Library, Activity and Settings under More; back link on every inner page (20 Dec 2026) |

### Recommended additions Adam has not confirmed

1. The alignment line at the top of Goals.
2. The avoidance rule at 3 rollovers.
3. The journal covering mental wellbeing, with no fifth life area.
4. Recommended build order if the work is split up: habits, tasks, goals and home, then voice and check ins, then workouts and journal, then Calendar and Whoop, then the full library.

## 15. Definition of done

* Every [Decided] item works at phone and laptop widths.
* Every acceptance example in this spec has an automated test.
* A new user can go from clone to a running app with demo data using only the README, with no API keys.
* Type check, lint, unit tests, end to end tests and production build all pass.
* The banned character test and the journal privacy test pass.
* Live Whoop, Google, transcription and push connections are each checked by hand with real accounts.
