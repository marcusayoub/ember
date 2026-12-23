ALTER TABLE `settings` ADD `weekly_review_time` text DEFAULT '18:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `weekly_review_enabled` integer DEFAULT true NOT NULL;