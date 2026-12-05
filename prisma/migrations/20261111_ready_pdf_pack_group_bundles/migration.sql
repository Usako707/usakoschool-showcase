-- Lot "Les 3 niveaux" par groupe, apres 20261110_ready_pdf_pack_purchases.
-- Plus besoin d'un 4e pack avec ses propres PDF : le groupe porte un prix de lot,
-- et l'achat du lot debloque les PDF de tous les packs du groupe.
-- bundle_price_cents NULL : pas de lot propose pour ce groupe.
-- Un achat de lot a pack_id NULL et bundle_group_id renseigne ; les packs debloques
-- sont figes dans ready_pdf_pack_purchase_items au moment du paiement.
-- Aucune donnee supprimee : la colonne group_bundle des packs reste en place (ancien lot).
-- Sur le serveur de test : prisma db push (jamais prisma migrate deploy).

ALTER TABLE `ready_pdf_pack_groups`
  ADD COLUMN `bundle_price_cents` INT UNSIGNED NULL AFTER `title`;

ALTER TABLE `ready_pdf_pack_purchases`
  MODIFY COLUMN `pack_id` BIGINT UNSIGNED NULL,
  ADD COLUMN `bundle_group_id` BIGINT UNSIGNED NULL AFTER `pack_id`,
  ADD KEY `idx_ready_pdf_purchases_bundle_group` (`bundle_group_id`),
  ADD CONSTRAINT `fk_ready_pdf_purchases_bundle_group` FOREIGN KEY (`bundle_group_id`) REFERENCES `ready_pdf_pack_groups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS `ready_pdf_pack_purchase_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` BIGINT UNSIGNED NOT NULL,
  `pack_id` BIGINT UNSIGNED NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ready_pdf_purchase_items_pack` (`purchase_id`, `pack_id`),
  KEY `idx_ready_pdf_purchase_items_pack` (`pack_id`),
  CONSTRAINT `fk_ready_pdf_purchase_items_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `ready_pdf_pack_purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ready_pdf_purchase_items_pack` FOREIGN KEY (`pack_id`) REFERENCES `ready_pdf_packs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
