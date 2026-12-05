-- Quota d'envoi par compte, apres 20261018_teacher_images.
-- 50 Mo (52428800 octets) pour chaque compte.
-- Premium branchera plus tard en ecrivant 1073741824 (1 Go) dans upload_quota_bytes.
-- Aucun paiement, aucun abonnement dans cette migration.
-- Les fichiers deja la ne sont pas supprimes. Leur taille est mesuree au premier controle.

ALTER TABLE `users`
  ADD COLUMN `upload_quota_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 52428800;

CREATE TABLE IF NOT EXISTS `teacher_stored_uploads` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `owner_user_id` BIGINT UNSIGNED NOT NULL,
  `file_url` VARCHAR(255) NOT NULL,
  `byte_size` INT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_teacher_stored_uploads_file` (`file_url`),
  KEY `idx_teacher_stored_uploads_owner` (`owner_user_id`),
  CONSTRAINT `fk_teacher_stored_uploads_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
