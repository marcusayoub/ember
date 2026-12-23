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

**Step 6: Skills, starting with its voice and habit coaching.**
Phone test: ask "I keep missing my morning run, help" and get coaching that uses your real streak, then a suggestion you can accept.
> Step 6 of EMBER_PLAN.md. Add skills: short Markdown guides in src/agent/skills, opened by an open_skill tool only when needed and listed in the prompt with one line each. Write the voice guide (calm, short, encouraging, no dots or dashes rules, always included) and the habit coaching guide (small habits, cues, streak recovery, using my real data, suggestions offered as changes I can accept). Add eval cases where coaching should and shouldn't happen.

**Step 7: Memory I can see and edit.**
Phone test: say "remember I train before work". Find it under What Ember knows, edit it, start a new chat and ask "when do I train?".
> Step 7 of EMBER_PLAN.md. Add memory: a memories table, a remember tool that saves a short fact as a card with Edit and Undo, update_memory, and forget behind Confirm. Ember saves only useful, lasting facts about me, never anything from journal entries or health numbers, and never in a turn where it read the journal. Memories go into each request after the cached instructions. Add a What Ember knows page (from More) to view, edit and delete them, and include memories in data export and delete everything. Add eval cases for when it should and shouldn't remember.

**Step 8: Plan my day, as a draft.**
Phone test: say "plan my day". A draft card appears; remove one step, approve, then Undo.
> Step 8 of EMBER_PLAN.md. Add drafts: a plan saved as one pending item with several steps, shown as a draft card with Approve all, remove a step and edit a step, lasting until the day ends. Approving runs every step in one batch. Add the day planning skill and a plan_day flow using my tasks, habits, calendar free time (src/domain/freeSlots.ts), memories and Whoop recovery. Calendar blocks inside a draft stay calendar proposals that I approve as today. Add eval cases.

**Step 9: Goal breakdown and workout changes, as drafts.**
Phone test: say "break down my goal to run a half marathon", then "I'm sore, adjust today's workout".
> Step 9 of EMBER_PLAN.md. Add the goal breakdown skill (milestones, first tasks, a weekly habit if it fits) and the training skill (adjusting sets, weight or the day's workout from recent sessions, soreness and recovery). Both produce drafts using the draft card from step 8. Add eval cases, including never inventing weights.

**Step 10: A morning brief that coaches.**
Phone test: set the morning time 2 minutes ahead, wait for the push, open it, and tap "Plan my day" on it.
> Step 10 of EMBER_PLAN.md. Upgrade the morning check-in into a brief: facts from code as now, plus one coaching line using memories and recent trends, and buttons for Plan my day and Talk to Ember, all laid out with the reply blocks from step 3 (stats, rows, tip, choices). Numbers must match the facts exactly, with the template as the fallback. Keep the existing push and time settings. Add eval cases for the brief's honesty.

**Step 11: An evening check-in I can answer.**
Phone test: at the evening time, open it and reply "did my reading, skipped the run, felt tired". Habits update with Undo.
> Step 11 of EMBER_PLAN.md. Turn the evening check-in into a short conversation: it shows what's left today, and my reply goes to Ember as a normal message (cards, Undo, Confirm as usual). Ember may suggest one thing for tomorrow and a memory, each as something I accept. Private journal rules stay as they are.

**Step 12: Weekly review.**
Phone test: on Sunday evening (or by asking "do my weekly review"), get the review and a draft for next week.
> Step 12 of EMBER_PLAN.md. Add the weekly review skill and a Sunday evening review (a setting, on by default, with a time): wins, misses, trends from get_stats, one lesson, and a draft for next week's focus using the draft card, laid out with the reply blocks from step 3. Add eval cases.

**Step 13: Tune with the report card.**
Phone test: none. You'll get a before and after table.
> Step 13 of EMBER_PLAN.md. Run the evals, show me the weakest areas, and improve the prompt, tool descriptions and skills to fix them, rerunning each time. Try effort low against medium, and Opus 5.5 for planning only, and show me the score and the cost per message for each so I can choose. Ask before each paid run.
