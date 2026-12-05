-- Personal fiche setups for a signed-in teacher.
-- Depends on `users` (base schema). No resource share, no public copy.
-- MySQL: there is no Supabase RLS. Ownership is `owner_user_id` plus the API.

CREATE TABLE `teacher_creations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `owner_user_id` BIGINT UNSIGNED NOT NULL,
  `tool` ENUM('vocabulaire', 'gommettes', 'progres') NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `config` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_teacher_creations_owner_tool` (`owner_user_id`, `tool`, `updated_at`),
  CONSTRAINT `fk_teacher_creations_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
