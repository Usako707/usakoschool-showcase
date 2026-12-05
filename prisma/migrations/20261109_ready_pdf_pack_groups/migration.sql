-- Groupes de niveaux pour les packs PDF prets, apres 20261103_ready_pdf_packs_files.
-- Un groupe reunit le meme theme a plusieurs niveaux (exemple : flocons PS, MS, GS)
-- sur une seule fiche produit, avec une vignette par niveau.
-- group_id NULL : pack seul, affiche comme avant.
-- group_order : ordre des vignettes dans le groupe.
-- variant_label : nom du niveau sur la vignette (NULL : deduit de level).
-- group_bundle : pack qui reunit tous les niveaux (vignette "Les 3 niveaux"), son prix est celui du pack.
-- Supprimer un groupe garde ses packs (ON DELETE SET NULL).
-- Le regroupement des packs hiver est fait par scripts/seed-ready-pdf-packs.cjs.

CREATE TABLE IF NOT EXISTS `ready_pdf_pack_groups` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(120) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ready_pdf_pack_groups_slug` (`slug`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ready_pdf_packs`
  ADD COLUMN `group_id` BIGINT UNSIGNED NULL AFTER `preview_keys`,
  ADD COLUMN `group_order` INT NOT NULL DEFAULT 0 AFTER `group_id`,
  ADD COLUMN `variant_label` VARCHAR(60) NULL AFTER `group_order`,
  ADD COLUMN `group_bundle` BOOLEAN NOT NULL DEFAULT FALSE AFTER `variant_label`,
  ADD KEY `idx_ready_pdf_packs_group_order` (`group_id`, `group_order`),
  ADD CONSTRAINT `fk_ready_pdf_packs_group` FOREIGN KEY (`group_id`) REFERENCES `ready_pdf_pack_groups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
