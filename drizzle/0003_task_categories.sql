CREATE TABLE `task_categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`collapsed` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `tasks` ADD `category_id` integer REFERENCES task_categories(id);--> statement-breakpoint
INSERT INTO `task_categories` (`name`, `position`) VALUES ('Entrepreneurship / Career', 0), ('Academics', 1), ('Life', 2);
