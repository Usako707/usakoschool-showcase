-- Images personnelles des maîtresses, utilisées dans Mes mots.
-- Les fichiers restent hors de public/ : storage/teacher-images, ou TEACHER_IMAGE_DIR.
-- users.id est BIGINT UNSIGNED (schema.prisma : User.id @db.UnsignedBigInt).
-- MySQL : pas de RLS. La propriétaire est vérifiée dans l'API.
-- Idempotent : si la table existe déjà, cette requête ne la recrée pas.

CREATE TABLE IF NOT EXISTS `teacher_images` (
  `id` VARCHAR(40) NOT NULL,
  `owner_user_id` BIGINT UNSIGNED NOT NULL,
  `extension` VARCHAR(8) NOT NULL,
  `mime_type` VARCHAR(40) NOT NULL,
  `byte_size` INT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_teacher_images_owner` (`owner_user_id`, `created_at`),
  CONSTRAINT `fk_teacher_images_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
