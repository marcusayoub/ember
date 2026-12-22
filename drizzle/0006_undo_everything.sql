PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_library_item_tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `library_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_library_item_tags`("item_id", "tag_id", "created_at") SELECT "item_id", "tag_id", "created_at" FROM `library_item_tags`;--> statement-breakpoint
DROP TABLE `library_item_tags`;--> statement-breakpoint
ALTER TABLE `__new_library_item_tags` RENAME TO `library_item_tags`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `library_item_tags_pair` ON `library_item_tags` (`item_id`,`tag_id`);