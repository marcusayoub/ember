# Ember plan

Turning Ember into a self-improvement agent, one small step at a time. Send the prompts below in order. Each step is tested on the phone before the next. The full reasoning is in the approved plan; this file is the checklist.

Order and why: tests first, so every change is measured. Then honest answers from real data, then neatly structured replies, which everything later reuses. Then cards and full app coverage, skills, memory, drafts, and last, the morning brief, evening check-in and weekly review, which build on all of it.

## Cost and accounts
- **No new account or key.** Your Anthropic key, push keys, Google and Whoop are already set up.
- **Model prices** (Sonnet 5.5): $2 per million input tokens, $0.10 per million cached input tokens, $10 per million output tokens.
  - A typical chat message costs about 1 to 3 cents.
  - Talking to Ember 20 times a day comes to roughly $5 to $15 a month.
  - The morning brief and evening check-in add about $1 a month.
- **Eval runs:** about $1 to $3 per full run of around 60 cases. You decide when to run it. I'll ask before each run.
- **Optional later:** trying Claude Opus 5.5 ($4 / $20, about twice the price) for planning only, if the evals show it plans better.

## Backup before Steps 6 to 13
A full copy of your database and uploaded files was made on 23 Dec 2026, before any of these steps ran:
`~/Backups/personal-platform/2026-12-23-before-ember-steps-6-13/` (app.db and files).

To restore it:
1. Stop the server: `pkill -f "node scripts/start.mjs"`
2. Keep the current data aside: `mv data/app.db data/app.db.replaced; rm -f data/app.db-wal data/app.db-shm`
3. Copy the backup in: `cp ~/Backups/personal-platform/2026-12-23-before-ember-steps-6-13/app.db data/app.db` and, if files are missing, `cp -R ~/Backups/personal-platform/2026-12-23-before-ember-steps-6-13/files data/`
4. Start it again: `nohup node scripts/start.mjs > /tmp/app-server.log 2>&1 &`

To go back to the code of any step, every step has a commit before and after with the step number in its message: `git log --oneline` lists them.

## Decisions for Marcus
Choices I made on my own while doing Steps 6 to 13 without stopping. Each is the simplest and safest option; tell me to change any of them.

1. Step 6: a coaching suggestion reuses the Confirm card, with Accept and Not now. Like a Confirm card, it expires after 10 minutes, then says to ask again.
2. Paid evals: one full run per step (about $1 each), plus single case reruns after fixing a case. Each step's score is in its note below.
3. Paused after Step 5b on 23 Dec 2026 when the API credit ran out; resumed the same day after you added credit.
4. Step 5b: a calendar suggestion with no length said is 60 minutes, rather than Ember asking. You can change it on the Calendar page before approving.
5. Step 7: memories have a topic (routine, preference, goal, people, other), at most 60 of them. A health number is refused when Ember tries to remember it; you can still type anything yourself on the page. What Ember knows was not added to the demo data, so the demo page starts empty.
6. Step 7: Ember refuses to add a task with exactly the same name as one already open on that day, and says it is already on your list.
7. Step 8: a draft lasts until the end of the day. A step can only have its title, name, date, time or minutes edited, and a draft can never hold a delete. While a draft is waiting, Ember may describe the plan ("I put the receipts first"), and the reply adds "Nothing has changed yet, tap Approve all".
8. Step 9: "adjust today's workout" changes the workout for that day only (a new one-day plan, shown on Train as "Changed for today"). The saved workout is changed only when you say "from now on". Draft steps for workouts can be removed but their sets cannot be edited on the card yet. A goal you only mention in a ramble is saved directly; a breakdown happens only when you ask for one.
9. Step 10: the brief's coaching line is checked in code. If it has a number that is not in the facts, it is left out and the brief shows facts only. The check in already made today stays as it was; the new brief starts with the next morning check in. The evening check in is unchanged until Step 11.
10. Step 11: the evening answer is typed on the check in page (Ember's own mic still works in the chat). A memory from the evening is only offered, never kept until you tap Accept; a passing mood like being tired is never offered.
11. Step 12: the Sunday review sends a push that opens the review page, and Ember runs only when you tap Start my weekly review. This way it costs nothing if you skip it, and the numbers are fresh when you look.
12. Step 13: Ember stays on Claude Sonnet 5.5 at effort low, for planning too. Medium and Opus 5.5 scored no higher on these evals, and both cost more and are slower. The evals now pass almost completely, so they no longer tell models apart; harder cases would be needed before trying again. One mistake on my side: a comparison run went wider than meant and hit rate limits, which cost about $3.90 with half of its results unusable. The total spent on paid evals today is roughly $15.

## Steps and prompts
Each step is small, ends with `npm run check` and the browser tests passing, and the live server restarted. Each has a phone test. Send the prompts in order. Every prompt carries this standing rule: *"Follow CLAUDE.md. Don't change other features or saved data. Commit a save point first. When done, tell me how to test on my phone and restart the live server."*

**Step 0: Save the voice work.**
Phone test: none.
> Commit the live transcription work that's not committed yet, with a clear message. Nothing else.

**Step 1: Ember's report card (evals).**
Phone test: none. You'll get a score table.
> Step 1 of EMBER_PLAN.md. Build an eval set for Ember: about 60 realistic messages in evals/cases, grouped by area (logging habits, tasks, several actions in one message, questions about my data, ambiguous names, missing numbers, deletes needing Confirm, journal privacy, calendar rules, honesty). Each case has the correct answer as checks on the database, the tools used and the reply. Add `npm run eval`, which runs them against the real model on a fresh copy of the demo data with a fixed clock, prints a score per area, saves results in evals/results, and compares with the last run. Add a free version on the fake model to `npm test`. Show me the cases before running against the real model, tell me the cost, and run it once to get a baseline.

**Step 2: Honest answers from real data.**
Phone test: ask "how consistent was I with reading this month?" and "what did I bench last time?", then compare with the Habits and Train pages.
> Step 2 of EMBER_PLAN.md. Add a get_stats tool that computes numbers in code (habit consistency and streaks over 7, 30 and 90 days, tasks done, training volume and last sessions, health averages), reusing src/domain. Tell Ember to answer number questions only from tool results, and to say when data is missing. Add a check after each reply that catches any claim that something was saved when no tool saved it, and corrects the reply. Add eval cases for both, and show me the score before and after.

**Step 3: Neatly structured replies.**
Phone test: ask "how was my week?". You get number tiles, a few habit rows and one tip, not a paragraph. Tap a quick reply button.
> Step 3 of EMBER_PLAN.md. Make Ember's replies structured instead of plain text. Ember ends each message with a reply tool whose input is a list of blocks checked with Zod: line, stats (Ember names the statistic, code fills the number from get_stats), rows (habits, tasks or workouts with their real state, tappable), plan (ordered steps with times), tip, choices (up to three quick reply buttons) and links. Draw each block in the chat with the app's styles, with no bullets, dots or dashes, and all labels in src/copy. Plain text and old saved chats still show as a line block. Show me screenshots at phone size, and add eval cases that check questions get the right blocks and that no tile shows a number missing from the data.

**Step 4: Clean action cards with Edit.**
Phone test: say "check off meditation and add call mom tomorrow". You should see two cards, each with Edit going to the right place, and one Undo all.
> Step 4 of EMBER_PLAN.md. Replace the plain saved lines in the Ember chat with clean cards: an icon, what changed, the detail (such as the date or amount), an Edit button that opens that item in the app, and one "Undo all" for the message. Tools return a link and a kind with their summary so the card knows where Edit goes. Keep old saved chats loading.

**Step 5: Ember can do everything I can.**
Phone test: say "make a group called Mind and move reading into it", then "change yesterday's bench to 3 sets of 5", then undo.
> Step 5 of EMBER_PLAN.md. List every action I can take in the app next to Ember's tools and show me the gaps first. Then add tools for the missing ones that are allowed: habit groups (create, rename, move, delete), editing a logged workout, editing or deleting a saved workout's schedule, reordering tasks, restoring a deleted task, the avoided task choices, and finishing a check-in. Deletes and bulk changes need Confirm. No tool may read private journal entries, approve calendar proposals, disconnect services or delete everything. Add eval cases for each.

**Done (23 Dec 2026).** Nine new tools: habit groups (create, rename, move, delete with Confirm), editing a logged workout, task order, restoring a deleted task, the put off task choices and finishing a check in. Clearing a saved workout's days works too. Undo now also removes a group made in the same message. Evals 95 of 98.
Phone test: say "make a group called Mind and move reading into it", then "change yesterday's bench to 3 sets of 5", then tap Undo all on each.

**Step 5b, brain dumps: done (23 Dec 2026).** A brain_dump skill: one rambling message, with um, corrections ("Friday, no wait, Monday") and changes of mind ("forget the mattress"), becomes tasks, logged habits, new habits, goals and calendar suggestions, without adding copies of things you already have. Calendar suggestions can be at a time you say ("Sunday at 4"), default to an hour when you give no length, and still wait for your approval. Evals: 10 of 10 brain dump cases.
Phone test: by voice, say "um so tomorrow I need to call the bank, oh and I want to start flossing every night, and block an hour on Friday morning for my tax return, actually forget the bank". You should get a flossing habit and a Friday block waiting on the Calendar page, and no bank task.

**Step 6: Skills, starting with its voice and habit coaching.**
Phone test: ask "I keep missing my morning run, help" and get coaching that uses your real streak, then a suggestion you can accept.
> Step 6 of EMBER_PLAN.md. Add skills: short Markdown guides in src/agent/skills, opened by an open_skill tool only when needed and listed in the prompt with one line each. Write the voice guide (calm, short, encouraging, no dots or dashes rules, always included) and the habit coaching guide (small habits, cues, streak recovery, using my real data, suggestions offered as changes I can accept). Add eval cases where coaching should and shouldn't happen.

**Done (23 Dec 2026).** Skills live in src/agent/skills as Markdown. The voice guide is in every request; the habit coaching guide is opened with open_skill only when you ask for help. Coaching uses your real streaks and offers one change (a smaller target, fewer days or a cue) as a card with Accept and Not now; nothing changes until you tap Accept, and Undo reverses it. Plain logging and number questions get no coaching. Evals 107 of 108 (10 new coaching cases).
Phone test: ask "I keep missing my morning run, help". You get your real streak, one tip and a suggestion card. Tap Accept, check the habit, then Undo.

**Step 7: Memory I can see and edit.**
Phone test: say "remember I train before work". Find it under What Ember knows, edit it, start a new chat and ask "when do I train?".
> Step 7 of EMBER_PLAN.md. Add memory: a memories table, a remember tool that saves a short fact as a card with Edit and Undo, update_memory, and forget behind Confirm. Ember saves only useful, lasting facts about me, never anything from journal entries or health numbers, and never in a turn where it read the journal. Memories go into each request after the cached instructions. Add a What Ember knows page (from More) to view, edit and delete them, and include memories in data export and delete everything. Add eval cases for when it should and shouldn't remember.

**Done (23 Dec 2026).** Ember keeps short lasting facts about you in a new memories table: remember (a card with Edit and Undo), update_memory when you correct one, and forget behind Confirm. It never keeps passing moods, one off plans, health numbers (refused in code) or anything in a turn where it read the journal (blocked in code). Memories go with every message after the cached instructions. A What Ember knows page (More, then What Ember knows) lists them to edit, delete or add. They are in the data export and removed by delete everything. Ember also no longer adds a second copy of a task already open that day. Evals 128 of 128 counting reruns (10 new memory cases, all passing).
Phone test: say "remember I train before work". Tap Edit on the card, change it on What Ember knows, then start a New chat and ask "when do I train?".

**Step 8: Plan my day, as a draft.**
Phone test: say "plan my day". A draft card appears; remove one step, approve, then Undo.
> Step 8 of EMBER_PLAN.md. Add drafts: a plan saved as one pending item with several steps, shown as a draft card with Approve all, remove a step and edit a step, lasting until the day ends. Approving runs every step in one batch. Add the day planning skill and a plan_day flow using my tasks, habits, calendar free time (src/domain/freeSlots.ts), memories and Whoop recovery. Calendar blocks inside a draft stay calendar proposals that I approve as today. Add eval cases.

**Done (23 Dec 2026).** Ember can now offer a plan as a draft card. Each step can be edited (title, date, time, minutes) or removed, then Approve all runs every step together, and one Undo all reverses them. Drafts last until the end of the day. "Plan my day" uses your tasks (and how often each was put off), habits due, free calendar time, what Ember knows about you and Whoop recovery. Calendar blocks in a draft are still only suggestions you approve on the Calendar page. Evals: 136 cases, 134 pass on the full run (planning 7 of 8, then 8 of 8 after a fix to the honesty check; calendar-04 is left for Step 13).
Phone test: open Ember and say "plan my day". A card titled with your plan appears. Tap the cross on one step (it shows Removed, with Put back), tap the pencil on another and change the time, then tap Approve all. You see a card per change, and the calendar blocks wait on the Calendar page. Tap Undo all and everything goes back.

**Step 9: Goal breakdown and workout changes, as drafts.**
Phone test: say "break down my goal to run a half marathon", then "I'm sore, adjust today's workout".
> Step 9 of EMBER_PLAN.md. Add the goal breakdown skill (milestones, first tasks, a weekly habit if it fits) and the training skill (adjusting sets, weight or the day's workout from recent sessions, soreness and recovery). Both produce drafts using the draft card from step 8. Add eval cases, including never inventing weights.

**Done (23 Dec 2026).** Two new guides. Goal breakdown: asked to break down a goal, Ember offers a draft of milestones, two or three first tasks linked to the first milestone, and a weekly habit only if one fits and you don't already have one. Training: when you're sore, tired, short on time or hurt, Ember offers a draft that changes today's workout. Weights come only from your logged sets, and an exercise you've never logged gets no weight. A one-day change shows on Train under Today as "Changed for today"; your saved workout stays as it is. A new table holds these one-day changes (migration 0009, adds a table only). Your database was backed up first, in ~/Backups/personal-platform/2026-12-23-before-step-9-restart. Evals: 147 cases, 145 pass on the full run (goals 5 of 5, training 6 of 6). One brain dump miss was fixed after the run (3 of 3); calendar-04 is left for Step 13.
Phone test: open Ember and say "break down my goal to run a half marathon". A draft card shows milestones and first tasks; tap Not now or Approve all. Then say "I'm sore, adjust today's workout", tap Approve all, and open Train: Today shows the lighter session under "Changed for today". Open Ember and tap Undo, and Train goes back to normal.

**Step 10: A morning brief that coaches.**
Phone test: set the morning time 2 minutes ahead, wait for the push, open it, and tap "Plan my day" on it.
> Step 10 of EMBER_PLAN.md. Upgrade the morning check-in into a brief: facts from code as now, plus one coaching line using memories and recent trends, and buttons for Plan my day and Talk to Ember, all laid out with the reply blocks from step 3 (stats, rows, tip, choices). Numbers must match the facts exactly, with the template as the fallback. Keep the existing push and time settings. Add eval cases for the brief's honesty.

**Done (23 Dec 2026).** The morning check in is now a brief, laid out like Ember's replies:
- Number tiles: tasks open today, all habits over 7 days, last night's sleep when Whoop has it.
- Today's tasks as tappable rows, plus the events count, proposed blocks and the library item as before.
- One coaching line from Ember, using your streaks, your last 7 days against the 7 before, tasks you keep putting off, and what Ember knows about you.
- Two buttons: Plan my day opens Ember and sends it; Talk to Ember just opens the chat.

Every number is filled in by code. The coaching line is dropped if it holds any number not in the facts, so the brief never shows a made up number. If the model is down, the brief shows the facts without a tip. The push notification and the time settings are unchanged. Evals: 6 brief cases, all pass, about 1 cent a run. No full run this step, because nothing Ember does in chat changed.
Phone test: today's check in was already made the old way, so the new brief starts tomorrow morning. When the push comes (or open Habits and tap the check in), you should see the tiles, today's tasks and a coaching line under Tip. Tap Plan my day: Ember opens with a plan draft. Tap Talk to Ember to just open the chat.

**Step 11: An evening check-in I can answer.**
Phone test: at the evening time, open it and reply "did my reading, skipped the run, felt tired". Habits update with Undo.
> Step 11 of EMBER_PLAN.md. Turn the evening check-in into a short conversation: it shows what's left today, and my reply goes to Ember as a normal message (cards, Undo, Confirm as usual). Ember may suggest one thing for tomorrow and a memory, each as something I accept. Private journal rules stay as they are.

**Done (23 Dec 2026).** The evening check in is now a short conversation:
- It shows what's still open today (habits and tasks, live) and asks "How did today go?".
- Your answer goes to Ember as a normal message, marked as the evening reply. Ember logs what you say you did (with cards and Undo, and Confirm for deletes as usual), then may offer one thing for tomorrow (a one-step plan to approve) and one lasting fact to remember (with Accept and Not now). Then it marks the check in done.
- A reply that starts with "journal" is still saved privately before any model call.
- Draft cards now mention calendar approval only when the plan has a calendar block.

Evals: 160 cases, 159 pass (evening 7 of 7; calendar-04 is left for Step 13).
Phone test: at the evening time (or open Habits and tap the night check in), check "Left today". Type "did my reading, skipped the run, felt tired" and tap Send to Ember. Ember opens: Reading is logged, the check in is finished, and Ember may offer something for tomorrow. Tap Undo to take the logging back.

**Step 12: Weekly review.**
Phone test: on Sunday evening (or by asking "do my weekly review"), get the review and a draft for next week.
> Step 12 of EMBER_PLAN.md. Add the weekly review skill and a Sunday evening review (a setting, on by default, with a time): wins, misses, trends from get_stats, one lesson, and a draft for next week's focus using the draft card, laid out with the reply blocks from step 3. Add eval cases.

**Done (23 Dec 2026).** A weekly review guide. Asked "do my weekly review" (or "look back at my week and plan the next"), Ember shows:
- number tiles for the week
- at most two wins and two misses
- one lesson as a tip
- a draft of next week's focus (one or two tasks for your goals, maybe one habit made smaller) that you approve

Every number comes from your data. A Weekly review page lives in More with a Start button. A new setting, "Weekly review, Sundays", is on by default at 18:00 and changeable in Settings or by asking Ember. At that time on Sunday you get a push that opens the review page; Ember only runs when you tap Start. The settings table gained two columns (migration 0010, adds columns only). Your database was backed up first, in ~/Backups/personal-platform/2026-12-23-before-step-12-restart. Evals: 166 cases, 165 pass (review 6 of 6; calendar-04 is left for Step 13).
Phone test: open More, then Weekly review, and tap Start my weekly review. You get the week's numbers, wins, misses, a lesson and a draft for next week; approve it or tap Not now. In Settings, check "Weekly review, Sundays" shows 18:00.

**Step 13: Tune with the report card.**
Phone test: none. You'll get a before and after table.
> Step 13 of EMBER_PLAN.md. Run the evals, show me the weakest areas, and improve the prompt, tool descriptions and skills to fix them, rerunning each time. Try effort low against medium, and Opus 5.5 for planning only, and show me the score and the cost per message for each so I can choose. Ask before each paid run.

**Done (23 Dec 2026).** Tuned with the report card. The weakest spots were two cases, both fixed in code, not just in instructions:
- **calendar-04:** a calendar block wasn't linked to its task. Now a block links itself to the one open task its title clearly names, so "block an hour for the statistics quiz" links to "Statistics module 3 quiz".
- **training-06:** adding an exercise to a saved workout made Ember ask you to paste the whole workout. update_saved_workout now has an add option that keeps what is there.

Comparison (166 cases; cost and time are per message, on average):

| Setup | Score | Cost per message | Time per message |
| --- | --- | --- | --- |
| Sonnet 5.5, effort low (current) | 165 of 166, then 166 with the training-06 fix (3 of 3) | about 1.0 cent | 3.0 s |
| Sonnet 5.5, effort medium | 166 of 166 | about 1.1 cents | 3.4 s |
| Opus 5.5, effort low | 148 of 148 that finished (18 were cut off by rate limits) | about 2.0 cents | 8.6 s |

On the 13 planning cases that finished on both, Opus and Sonnet each scored 13 of 13; Opus cost 4.4 cents a message against 2.3, and was much slower.
Choice: keep Sonnet 5.5 at effort low for everything, including planning. Neither medium nor Opus scored higher on these evals, and both cost more and are slower. See Decisions for Marcus.
Phone test: ask Ember "block an hour today for the statistics quiz", then open Calendar: the proposal shows it is for that task. Then say "add face pulls 3 x 15 to my push day from now on" (or any saved workout of yours): the exercise is added and the rest stays.
