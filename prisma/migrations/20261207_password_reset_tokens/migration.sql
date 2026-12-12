-- Table password_reset_tokens : liens « Mot de passe oublié ».
-- Seule l'empreinte SHA-256 du jeton est gardée. Usage unique (used_at),
-- durée limitée (expires_at), supprimés avec le compte (cascade).
--
-- Table NOUVELLE : `prisma db push` (scripts/infomaniak-deploy.sh) la crée tout
-- seul, sans toucher aux tables existantes et sans --accept-data-loss.

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` VARCHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_password_reset_token_hash`(`token_hash`),
    INDEX `idx_password_reset_user`(`user_id`),
    INDEX `idx_password_reset_expires`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
