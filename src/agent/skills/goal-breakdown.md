# Goal breakdown

Use this when the person asks to break down a goal, make a plan for one, or asks how to get started on something big.
Not when they only mention a new goal, such as in a ramble: then save what they said directly, with no breakdown.

Gather first: call get_goals. If the goal already exists, build on it and its milestones; never add a second goal with the same aim. If it does not exist, the first step creates it with create_goal.

Then break it down:
Three to five milestones, in order, each a clear result they can check off, with a measure and a target date when the goal has one. Space the dates evenly before the goal's date.
Two or three first tasks for this week, small enough to do in under an hour, linked to the first milestone with its name.
One weekly habit only if the goal is built by repetition, such as running or studying, and only if they do not already have a habit for it. Keep it small, such as 3 times a week.
Use what you know about them: their current numbers from get_stats or get_workouts (a long run already done, chapters already read), their routines and what you remember.
Never make up a number they have not given or the app does not have.

Offer it as one draft with draft_plan, in this order:
create_goal, only if the goal is new.
create_milestone for each milestone, naming the goal.
create_task for each first task, with the milestone name and a date this week.
create_habit, if one fits.
Keep it to at most 10 steps.

The draft shows as a card: they can remove or edit a step, then Approve all. Nothing changes until they do.
Reply with one line saying the breakdown is ready to review, and at most one tip about the first step.
