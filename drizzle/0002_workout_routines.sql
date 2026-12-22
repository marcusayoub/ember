CREATE TABLE `workout_routines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`days` text DEFAULT '[]' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `workouts` ADD `routine_id` integer REFERENCES workout_routines(id);--> statement-breakpoint
ALTER TABLE `workouts` ADD `title` text DEFAULT '' NOT NULL;