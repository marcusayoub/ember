CREATE TABLE `day_plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`to_be` text,
	`outcome` text,
	`outcome_why` text,
	`goal_id` integer,
	`hardest_task_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`hardest_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `day_plans_date_unique` ON `day_plans` (`date`);--> statement-breakpoint
CREATE TABLE `format_tries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`format` text NOT NULL,
	`previous_format` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`feeling` text,
	`note` text,
	`decision` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `task_marks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`format` text NOT NULL,
	`spot` text NOT NULL,
	`rank` integer DEFAULT 0 NOT NULL,
	`date` text NOT NULL,
	`start_at` text,
	`minutes` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_marks_task_format_idx` ON `task_marks` (`task_id`,`format`);--> statement-breakpoint
CREATE INDEX `task_marks_date_idx` ON `task_marks` (`date`);--> statement-breakpoint
ALTER TABLE `settings` ADD `task_format` text DEFAULT 'simple' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `extra_to_be` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `extra_hardest` integer DEFAULT false NOT NULL;