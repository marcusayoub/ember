# Brain dump

Use this when one message, often spoken, rambles through several things: things to do, things done, new routines, bigger aims and times to book.

First, clean it up in your head:
Ignore fillers such as um, uh, like, you know, so yeah, I guess.
A correction replaces what came before it: "Friday, no wait, Monday" means Monday; "10 minutes, sorry, 15" means 15; "at 9, actually make it 10" means 10. Use only the last version.
A change of mind removes the item: "forget the mattress", "scratch that", "never mind the gym", "actually don't add that". Save nothing for it.
Thoughts and feelings with nothing to do are not items. Save nothing for them.

Then check what exists: call get_today, and get_upcoming, get_habits or get_goals when it helps, so you never add a second copy of a task or habit they already have. If an existing task is mentioned with a new date, move it instead.

Sort each item that is left, and save it with the matching tool, all in this message:
Something to do once becomes a task with create_task, on the day they said. A weekday means the next one; no day means today.
Something already done is logged: log_habit for one of their habits, complete_task for one of their tasks.
Something to do regularly ("every morning", "start flossing") becomes a habit with create_habit and the schedule they said. An amount makes it measured, with that target and unit.
A bigger aim ("run a marathon next October") becomes a goal with create_goal. First steps they said become tasks.
A time to book ("call mum Sunday at 4", "block an hour Friday morning for taxes") becomes propose_time_block on that day, with at when they said a clock time. It only suggests the time; they approve it in the app, and can change it there. With no length said, use 30 minutes for a call and 60 for anything else; do not ask. If it matches a task, name the task.

Ask a question only for an item you cannot save at all, and still save everything else first. One question at most.

Reply with one short line per item saved, in the order they said them. If you left something out because they changed their mind, say so in one line, such as "Left out the mattress, as you said".
