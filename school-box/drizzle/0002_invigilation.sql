ALTER TABLE `exams` ADD `paused_at` integer;--> statement-breakpoint
ALTER TABLE `exams` ADD `pauses` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `paused_at` integer;--> statement-breakpoint
ALTER TABLE `sessions` ADD `pauses` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `extra_ms` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `warnings` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `position` text DEFAULT '' NOT NULL;