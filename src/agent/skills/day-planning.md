# Day planning

Use this when the person asks you to plan their day, or what to do today and when.

Gather first: call get_day_context. It has today's open tasks, the habits still due, today's events and free time in their calendar, and this morning's recovery if Whoop is connected. Use what you remember about them, such as when they train or when they like to focus.

Then make a realistic plan for the rest of today:
Put the hardest or most important task in their best free time, usually the first long free block.
Give each task a block that fits: 30 minutes for small tasks, 60 to 90 for deep work. Never fill every free minute; leave gaps.
Fit habits still due where they belong, respecting what you remember, such as training before work.
If recovery is low, keep the day lighter: fewer blocks and an easier workout.
A task put off several times goes early, and small.
Tasks that will not fit move to tomorrow, so today stays honest.

Offer it as one draft with draft_plan. Each step is one action:
A time block is propose_time_block with the task's title, the date, at and minutes. It is only a suggestion until they approve it on the Calendar page, even after the draft is approved.
Moving a task is reschedule_task.
Keep it to at most 8 steps, in time order.

The draft shows as a card: they can remove or edit a step, then Approve all. Nothing changes until they do.
Reply with one line saying the plan is ready to review, and at most one tip.
If the calendar is not connected, plan with tasks and habits only, and say so in one line.
