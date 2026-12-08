CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`status` text DEFAULT 'NOT_STARTED' NOT NULL,
	`cover_letter_hash` text,
	`cv_file_reference` text,
	`profile_version` text,
	`submitted_at` integer,
	`confirmation_text` text,
	`confirmation_screenshot_path` text,
	`browser_engine` text,
	`error_code` text,
	`error_message` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `applications_job_idx` ON `applications` (`job_id`);--> statement-breakpoint
CREATE INDEX `applications_status_idx` ON `applications` (`status`);--> statement-breakpoint
CREATE TABLE `candidate_profile` (
	`id` text PRIMARY KEY DEFAULT 'default' NOT NULL,
	`profile_json` text NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `job_evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`category` text NOT NULL,
	`score` real NOT NULL,
	`confidence` real NOT NULL,
	`reasons_json` text DEFAULT '[]' NOT NULL,
	`matched_requirements_json` text DEFAULT '[]' NOT NULL,
	`missing_requirements_json` text DEFAULT '[]' NOT NULL,
	`concerns_json` text DEFAULT '[]' NOT NULL,
	`hard_exclusions_json` text DEFAULT '[]' NOT NULL,
	`raw_response_redacted` text,
	`evaluated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `job_evaluations_job_idx` ON `job_evaluations` (`job_id`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`external_id` text,
	`canonical_url` text NOT NULL,
	`title` text NOT NULL,
	`company` text,
	`location` text,
	`work_format` text,
	`employment_type` text,
	`salary_min` real,
	`salary_max` real,
	`salary_currency` text,
	`salary_period` text,
	`description` text,
	`requirements_json` text,
	`published_at` integer,
	`discovered_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`content_hash` text,
	`status` text DEFAULT 'DISCOVERED' NOT NULL,
	`duplicate_of_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_canonical_url_unique` ON `jobs` (`canonical_url`);--> statement-breakpoint
CREATE INDEX `jobs_source_idx` ON `jobs` (`source_id`);--> statement-breakpoint
CREATE INDEX `jobs_status_idx` ON `jobs` (`status`);--> statement-breakpoint
CREATE INDEX `jobs_discovered_idx` ON `jobs` (`discovered_at`);--> statement-breakpoint
CREATE INDEX `jobs_duplicate_idx` ON `jobs` (`duplicate_of_id`);--> statement-breakpoint
CREATE TABLE `review_items` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`reason_code` text NOT NULL,
	`reason_text` text NOT NULL,
	`detected_questions_json` text DEFAULT '[]' NOT NULL,
	`screenshot_path` text,
	`user_notes` text,
	`status` text DEFAULT 'NEEDS_REVIEW' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `review_items_job_idx` ON `review_items` (`job_id`);--> statement-breakpoint
CREATE INDEX `review_items_status_idx` ON `review_items` (`status`);--> statement-breakpoint
CREATE TABLE `scan_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`discovered_count` integer DEFAULT 0 NOT NULL,
	`processed_count` integer DEFAULT 0 NOT NULL,
	`applied_count` integer DEFAULT 0 NOT NULL,
	`review_count` integer DEFAULT 0 NOT NULL,
	`error_count` integer DEFAULT 0 NOT NULL,
	`error_summary` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `scan_runs_source_idx` ON `scan_runs` (`source_id`);--> statement-breakpoint
CREATE TABLE `secrets` (
	`key` text PRIMARY KEY NOT NULL,
	`ciphertext` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`domain` text NOT NULL,
	`search_url` text NOT NULL,
	`adapter_key` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`scan_interval_minutes` integer DEFAULT 120 NOT NULL,
	`last_scan_at` integer,
	`last_success_at` integer,
	`last_error` text,
	`notes` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sources_domain_url_unique` ON `sources` (`domain`,`search_url`);--> statement-breakpoint
CREATE INDEX `sources_adapter_idx` ON `sources` (`adapter_key`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`run_after` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 3 NOT NULL,
	`lease_until` integer,
	`worker_id` text,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tasks_status_run_after_idx` ON `tasks` (`status`,`run_after`);