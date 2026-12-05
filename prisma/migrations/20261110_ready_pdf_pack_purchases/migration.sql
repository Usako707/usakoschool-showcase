-- Achats des packs PDF prets, apres 20261109_ready_pdf_pack_groups.
-- Enregistre par le webhook Stripe (mode test) a checkout.session.completed.
-- stripe_session_id unique : un paiement n'est jamais ecrit deux fois.
-- user_id NULL : achat sans compte ; pourra etre rattache au compte du meme e-mail.
-- Supprimer un pack qui a deja ete achete est refuse (RESTRICT) pour garder l'historique.

CREATE TABLE IF NOT EXISTS `ready_pdf_pack_purchases` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `stripe_session_id` VARCHAR(255) NOT NULL,
  `pack_id` BIGINT UNSIGNED NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `user_id` BIGINT UNSIGNED NULL,
  `amount_cents` INT UNSIGNED NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ready_pdf_purchases_session` (`stripe_session_id`),
  KEY `idx_ready_pdf_purchases_email` (`email`),
  KEY `idx_ready_pdf_purchases_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_ready_pdf_purchases_pack` FOREIGN KEY (`pack_id`) REFERENCES `ready_pdf_packs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_ready_pdf_purchases_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
