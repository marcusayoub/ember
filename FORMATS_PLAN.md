# List formats plan

Adding seven list formats and two extras to the Tasks page, each taught by Ember. Send the prompts below in order. Each step gets tested on the phone before the next one.

## What I changed about your goals, and why

1. **"1-3-5" can't have hyphens.** Your no-dashes rule (spec section 12) covers interface text, and the copy test would fail. The name shows as **"1, 3, 5"**, and is read aloud as "one, three, five". Tell me if you'd prefer another spelling, such as "One, three, five".
2. **Ember's lines follow the app's text rules.** The example's wording and personality stay, but each sentence goes on its own line with no closing full stop. "Today I am..." becomes an empty "Today I am" box. Long task names are clipped with a fade, never cut off with dots.
3. **"Drop" never deletes.** In Four boxes, Drop is only a box. Deleting stays a separate action with Confirm and Undo, exactly as now.
4. **Day blocks stays in the app.** Giving a task a time saves it in the app only. Putting blocks on Google Calendar goes through the approval you already use, so nothing reaches Google without your tap.
5. **The Outcome list starts from your goals.** Ember offers one of your goals as today's result, with its saved "why". You can also type your own. Your goals and tasks stay as they are.
6. **Safety work first.** Step 1 builds the "never lose a task" guarantees before any new screen exists. Then I build each format together with its tutorial, so every step gives you something you can use on your phone.
7. **One extra rule for each step.** Nothing in a format may write to your tasks. Formats only save where a task sits in that format.
8. **A task's place belongs to its day.** A task's place in a format belongs to its day. If it rolls over, it shows as "Not placed yet" tomorrow, instead of keeping yesterday's Big 3 spot.

## How no task is ever lost

- **Formats are only views.** Where a task sits in a format is saved in a separate table (`task_marks`: task, format, spot, day). Switching formats changes one setting, and nothing in the tasks table is touched.
- **Every task shows up once in every format.** One pure function lays out each format. Any task not given a spot goes in a "Not placed yet" section that is always visible, even in Six in order and Big 3. Nothing is hidden without a way to see it.
- **Tests prove it.**
  1. A test with many random task lists, run on every format, checks that each of today's tasks appears exactly once, with the same title, category and done state.
  2. A test checks that switching formats, starting or ending a 7-day try, and every format action leave the tasks table byte for byte the same.
  3. A browser test adds tasks, switches through all seven formats and back, and checks that the Simple list matches what it showed before.
- **Undo is real.** Every change made by Ember or by a tap goes through the action service, so Undo works as it does today.
- **Export and delete cover it.** Data export includes formats, marks, day plans and tries. Delete everything clears them, and a deleted task takes its marks with it.

## Cost
No new account or key. Tutorials and "See it with my tasks" run on your phone and cost nothing. Only chats with Ember about formats cost anything, at the usual 1 to 3 cents a message. The eval run in Step 12 costs about $1, and I'll ask before running it.

## Steps and prompts

Every prompt carries this standing rule: *"Follow CLAUDE.md. Don't change other features or saved data. The Simple list must look and work exactly as the Tasks page does now. Commit a save point first. When done, run npm run check and the browser tests, restart the live server, and tell me how to test on my phone."*

The tutorials copy the example exactly: 5.2 seconds a step, words appearing one every 0.125 seconds starting 0.35 seconds in, the bubble popping in on each new line, Ember hopping as it starts talking, a spark tossed at the glowing task 0.5 seconds in, cards moving with the example's easing (0.65 seconds, `cubic-bezier(.2,.9,.25,1.08)`, each card 35 ms after the last), and Ember celebrating when the last line ends. They use Ember's own lines, with only the changes listed above.

**Step 1: The safe foundation (nothing new to see).**
Phone test: the Tasks page looks and works exactly as before. Download your data export and see the new, empty formats section.
> Step 1 of FORMATS_PLAN.md. Build the data under list formats without changing any screen. Add settings for the current format (default simple), the two extras (To be, Hardest first, both off) and a 7-day try. Add a task_marks table (task, format, spot, rank, the day it was set, and for Day blocks a start time and minutes), a day_plans table (date, To be words, today's result, its why, an optional goal, the hardest task) and a format_tries table. Write src/domain/listFormats.ts: one pure function per format that takes today's tasks, marks and the date and returns sections, putting every unplaced task in "Not placed yet". A mark from another day counts as unplaced. Add the no-loss tests from FORMATS_PLAN.md: every task exactly once in every format with many random lists, and format actions never writing to the tasks table. Include the new tables in export and delete everything, and remove a task's marks when the task is deleted. Format names go in src/copy, with 1-3-5 written as "1, 3, 5".

**Done (24 Dec 2026).** Three new tables and three settings, the layout functions in src/domain/listFormats.ts, and the no-loss tests (500 random lists in every format, and a check that the tasks table never changes). The Tasks page is unchanged.

**Step 2: Ember can look, toss sparks and talk in a bubble.**
Phone test: on the Ember preview page, tap "Try a tutorial line". Ember hops, the words appear one by one, it looks at a card, tosses a spark at it, and celebrates at the end. With Reduce Motion on, all the words show at once and nothing moves.
> Step 2 of FORMATS_PLAN.md. Give the real Ember what the tutorials need, keeping its current look and moods. In emberEngine.ts add lookAt(x, y) (eyes and face ease towards a point, as in the example: up and to the right while starting, slightly right while talking, back to centre after) and clear the look when done. Use the existing hop for each new line and react("done") for the celebration. Add an EmberSays component: the real Ember large on the left (the button variant, about 150 px tall), a speech bubble on the right with the example's pop and word-by-word reveal, a live region that reads the whole line once for screen readers, and a tossSpark(target) helper that flies a spark from Ember to a card with the Web Animations API (0.65 s, the example's curve). Reduce Motion: no hop, look or spark, and the whole line at once. Add a demo to the Ember preview page so I can try it.

**Done (24 Dec 2026).** Ember can look at a task, hop as it starts a line and toss a spark at the task, with the example's timing. EmberSays shows it beside a speech bubble whose words appear one at a time. The tutorial timings live in src/components/ui/motion.ts. A demo is on the Ember preview page (More, then Ember preview).

**Step 3: The format picker and the tutorial player, with Simple list.**
Phone test: on Tasks, tap Formats. See nine small previews (seven formats and two extras). Tap Simple list: the tutorial plays three steps with your categories, then shows Pause, Next and Replay, "Best for" and "Not great for". "Use this format" says you're already using it.
> Step 3 of FORMATS_PLAN.md. Add a Formats button to the Tasks page header, opening a picker sheet: nine cards, each with a small still preview drawn with plain boxes (no circles, dots or dashes), its name and one line. Tapping a card opens the tutorial player. Port the example's player to React: scenes are data in src/components/formats/scenes.ts (card positions as fractions of the stage width, labels, Ember's line), cards move with transforms rather than left and top so it stays smooth on the phone, 5.2 s per step, progress bars, Pause, Next and Replay, and Best for and Not great for. Use EmberSays from Step 2, toss a spark at the glowing card on each line, and celebrate on the last. The stage is hidden from screen readers; each step's line and a short plain description are read instead. Reduce Motion: no auto advance, cards jump to place. Add the Simple list tutorial (the example's three steps), plus "Use this format" and "Try for 7 days" buttons, both shown as already in use for the current format. All text in src/copy, following the rules in FORMATS_PLAN.md.

**Done (24 Dec 2026).** Picker at Tasks, Formats; all nine tutorials play (their scenes are in src/components/formats/scenes.ts). Only Simple list can be chosen so far; the others say using them comes later until their step. The floating Ember button hides inside a tutorial so one Ember talks at a time.

**Step 4: Big 3 and quick wins.**
Phone test: open its tutorial, tap "Use this format". Tasks now shows Big 3, Quick wins and Not placed yet. Tap a task to move it to Big 3. Tap Formats, then Simple list: everything is still there with its category.
> Step 4 of FORMATS_PLAN.md. Build the Big 3 and quick wins format: a Big 3 section (at most three, large cards), a 50 minute focus timer on the first open one (the glowing bar from the example, kept while the page is open), Quick wins in two columns, and Not placed yet. Placing works by tapping a task and choosing a section in a sheet, with keyboard and screen reader labels, and every change has Undo. Each task keeps its category as a small tag and its tick, edit and rollover as in the Simple list. Add the tutorial (the example's three steps). Make "Use this format" switch formats with an Undo toast, and "Try for 7 days" start a try (the review comes in Step 11). Add a browser test that switches formats and back and checks nothing changed.

**Done (24 Dec 2026).** Big 3 cards, a 50 minute focus bar on the first open one, Quick wins in two columns, and Not placed yet with the add field. The arrow on each task opens a Move sheet (full sections say so). Every move, switch and try has Undo. The browser test adds two tasks, switches to Big 3, places one, switches back and compares.

**Step 5: 1, 3, 5 and Six in order.**
Phone test: switch to "1, 3, 5". It has room for one big, three medium and five small tasks, and refuses a tenth with a kind line. Switch to Six in order, rank six tasks, then tick the first: the next one glows and the rest dim but stay readable.
> Step 5 of FORMATS_PLAN.md. Build "1, 3, 5" (one big, three medium, five small, with full sections saying so gently and the rest in Not placed yet) and Six in order (choose up to six for a day, rank them with drag or Move up and Move down buttons, the first open one glows, the others dim but stay readable and tappable, with an "Add tomorrow's six" prompt in the evening). Add both tutorials from the example. Reuse the placing sheet from Step 4.

**Done (24 Dec 2026).** "1, 3, 5" shows 1 big, 3 medium and 5 small, says "Full for today" when a section is full, and the Move sheet refuses a full section. Six in order is numbered, with Move up and Move down buttons (saved per day, with Undo); the first open task glows and the others dim but stay readable. From 5 in the evening a Tomorrow's six box lets you pick and order tomorrow's tasks. No drag yet, only the buttons.

**Step 6: Four boxes.**
Phone test: put tasks in Do now, Schedule, Do quickly and Drop. Drop only moves them. Delete one from Drop with Confirm, then Undo.
> Step 6 of FORMATS_PLAN.md. Build Four boxes: a two by two grid (Do now, Schedule, Do quickly, Drop) with Not placed yet below. Choosing a box from the placing sheet asks "Is it urgent? Is it important?" as two plain toggles. Drop never deletes; it offers "Delete these" behind Confirm with Undo. Schedule offers to move the task to another day using the existing reschedule. Add the tutorial from the example.

**Done (24 Dec 2026).** A two by two grid with Not placed yet below. The Move sheet asks "Is it urgent?" and "Is it important?" with Yes and No, then "Put it in" the matching box. For Schedule it also offers "Move it to another day", which uses the usual reschedule. Drop never deletes on its own: "Delete these" asks you to confirm and has Undo. In narrow boxes (and Quick wins) the title sits under the tick, so it reads in full.

**Step 7: Outcome list.**
Phone test: switch to Outcome list. Ember offers one of your goals as today's result and shows its why. Choose three actions; the rest wait below. Then type your own result instead.
> Step 7 of FORMATS_PLAN.md. Build the Outcome list: a Result card and a Why card at the top (choose one of my active goals with its saved why, or type my own; saved in day_plans for that day only, never changing the goal), then Actions (the tasks I pick for that result, glowing) and Everything else. Tasks linked to the chosen goal are suggested first. Add the tutorial from the example.

**Done (24 Dec 2026).** The Outcome list asks "What result do you really want today?". It lists your active goals with their why, and suggests the one with the most open tasks today. You can also type your own result and why. These are saved for today only, with Undo, and the goal never changes. Below come Actions (glowing) and Everything else, with tasks linked to the chosen goal first.

**Step 8: Day blocks.**
Phone test: switch to Day blocks. See your calendar events greyed in a day timeline, tap "Fit my tasks": tasks fill the free gaps, big ones longer, with a break. Then tap "Add to calendar" and approve on Calendar as usual.
> Step 8 of FORMATS_PLAN.md. Build Day blocks: a timeline from my block start to block end settings, Google events shown as busy (no text from events treated as instructions), a glowing line at the current time, and tasks placed at a start time and length. "Fit my tasks" places unplaced tasks into free time with src/domain/freeSlots.ts, longer for tasks marked big in other formats, keeping one break, and saves only to task_marks. Tasks can be moved by tapping and choosing a time. "Add to calendar" creates normal pending proposals with the existing approval flow; nothing writes to Google without my approval. Without Google it shows "Not connected" and still works on times alone. Add the tutorial from the example.

**Done (24 Dec 2026).** The timeline starts around now and shows Google events as greyed busy time (only their times are used), a glowing line at the current time, and the first free gap after work marked Break. "Fit my tasks" fills free time, with an hour for tasks that are big in another format and 45 minutes for medium ones, and saves only in the app. "Add to calendar" creates normal pending time blocks for the approval card at the top of Tasks and never proposes the same block twice. The Move sheet sets a start time and length. Without Google you see "Not connected" and times still work.

**Step 9: The extras: To be and Hardest first.**
Phone test: turn on To be in Formats. Tasks asks "Who do you want to be today?". Type two words; they stay at the top in every format. Turn on Hardest first: Ember asks which task you're avoiding, and that one goes first, large, in any format.
> Step 9 of FORMATS_PLAN.md. Add the two extras, each switched on or off from the picker and working with every format. To be: once a day, Ember asks "Who do you want to be today?" at the top of Tasks (and in the morning brief when it's on); the words stay at the top that day, with "What would that person do next?" under them. Hardest first: Ember asks which task I'm avoiding, and that task shows first and large above the format, and celebrates when ticked. Both are saved in day_plans and never change tasks. Add both tutorials from the example.

**Done (24 Dec 2026).** Each extra's tutorial has "Turn it on" and "Turn it off". To be asks "Who do you want to be today?" at the top of Tasks, then keeps "Today I am" with your words and "What would that person do next?" (with To be on, the morning brief asks too). Hardest first asks which task you are avoiding, takes it out of the list below and shows it first and large in any format, and gives a warm pulse and "Done!" when ticked. Both work in every format and have Undo.

**Step 10: See it with my tasks.**
Phone test: open any tutorial, and at the end tap "See it with my tasks". The same animation plays with your own tasks and categories. A line says "Just a preview, nothing saved". Close it: Tasks is unchanged.
> Step 10 of FORMATS_PLAN.md. After each tutorial, add "See it with my tasks": the same scenes with my real open tasks for today in place of the sample ones, picked in a fixed, sensible way per format (for example my first three in order for Big 3, my categories for Simple list, my calendar for Day blocks). Ember's lines adapt but stay in its voice. It saves nothing; a test checks no table changes. With fewer tasks than a scene needs, the empty spots stay empty instead of being invented. Long titles clip with a fade.

**Done (24 Dec 2026).** At the end of any tutorial, "See it with my tasks" replays it with today's open tasks, in a fixed order for each format: your first three for Big 3, each category's own tasks for Simple list, your hardest task first for Hardest first, and today's event titles for Day blocks. It also uses your result or first goal, and your To be words. Ember's first line changes to fit. "Just a preview, nothing saved" shows the whole time, and "Back to the example" returns. Empty spots stay empty, and a test checks the preview saves nothing.

**Step 11: The 7-day try and how it went.**
Phone test: start a try. On Tasks, a small line shows "Day 2 of 7". At the end (or by asking Ember "how did my try go"), Ember shows tasks done each day against the week before, asks how it felt, and offers Keep, Go back or Try another.
> Step 11 of FORMATS_PLAN.md. Finish the 7-day try: a quiet "Day N of 7" line on Tasks, and after day 7 a review card on Tasks (and a push at the evening check in time, through a job with a run_key). The card shows numbers computed in code only: tasks done per day, days I placed tasks in the format, and the same for the 7 days before, with "None" where there is no data. Ember says plainly that one week is too short to know whether a format is better, and asks how it felt (three choices and an optional note). Keep, Go back or Try another switch formats with Undo. The answer is saved in format_tries. Never claim one format works better.

**Done (24 Dec 2026).** During a try, Tasks shows "Trying X, day N of 7". From the night check in time on day 7, a review card appears at the top of Tasks, and a one-time push (job format_try_review, claimed per try) opens it. The card shows tasks done, days you placed tasks, and done each day, against the 7 days before, with None where there is no data. It says one week is too short to know, then asks Good, Okay or Hard, with an optional note. Keep, Go back and Try another are saved with Undo. Asking Ember "how did my try go" comes with Step 12.

**Step 12: Talk to Ember about formats.**
Phone test: say "switch to Big 3", then Undo. Ask "explain Four boxes" and get its tutorial link. Say "help me pick a format": Ember asks two or three questions about your days and suggests one, with a reason and the tutorial.
> Step 12 of FORMATS_PLAN.md. Give Ember format tools, checked with Zod: set_list_format (switch, with Undo), set_format_extras, place_task (spot in a format, as a card with Edit and Undo), set_to_be and set_hardest_task. Add a list_formats skill: what each format is for, using the Best for and Not great for text, how to help me choose from a few questions and my real task numbers from get_stats, and never claiming a format is better from a few days. Explaining a format replies with a link to its tutorial. Add eval cases for switching, explaining, choosing, placing and honesty, show me the cases, then ask before the paid run.

**Done (24 Dec 2026), except the paid eval run, which waits for your OK.**

**Step 13: Phone polish and a full check.**
Phone test: play every tutorial on your phone; each should feel as smooth as the example. Turn on VoiceOver and go through Formats; turn on Reduce Motion and check nothing moves.
> Step 13 of FORMATS_PLAN.md. Check every format and tutorial at phone size for smoothness (only transforms and opacity animate, one Ember running at a time, everything pauses off screen and in a background tab), Reduce Motion, VoiceOver and keyboard use, 44 px targets and contrast. Run the no-loss tests and the browser tests across all formats. Fix what you find and show me screenshots of each format and tutorial at phone size.

**Done (24 Dec 2026).**
