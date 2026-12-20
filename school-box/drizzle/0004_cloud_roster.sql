ALTER TABLE `students` ADD `cloud_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `student_cloud` ON `students` (`school_id`,`cloud_id`);