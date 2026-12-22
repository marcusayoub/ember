CREATE TABLE `habit_groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `habit_groups` (`name`, `position`) VALUES ('Physical', 0), ('Spiritual', 1), ('Entrepreneurship', 2), ('Academic', 3);--> statement-breakpoint
ALTER TABLE `habits` ADD `group_id` integer REFERENCES habit_groups(id);--> statement-breakpoint
ALTER TABLE `habits` ADD `note` text;--> statement-breakpoint
UPDATE `habits` SET `group_id` = (SELECT `g`.`id` FROM `habit_groups` `g` WHERE `g`.`name` = `habits`.`area`);--> statement-breakpoint
CREATE INDEX `habits_group_idx` ON `habits` (`group_id`);--> statement-breakpoint
ALTER TABLE `habits` DROP COLUMN `area`;
