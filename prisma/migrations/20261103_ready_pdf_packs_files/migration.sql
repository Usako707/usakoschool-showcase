-- Plusieurs PDF par pack pret a imprimer, apres 20261103_ready_pdf_packs.
-- Exemple : le lot lettres et nombres livre 3 PDF separes, comme sur Etsy.
-- Le PDF unique deja depose (ready_pdf_packs.pdf_file_key) est recopie ici.
-- La colonne pdf_file_key reste en place (plus lue par le site) pour ne rien perdre.

CREATE TABLE IF NOT EXISTS `ready_pdf_pack_files` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `pack_id` BIGINT UNSIGNED NOT NULL,
  `display_name` VARCHAR(160) NOT NULL,
  `file_key` VARCHAR(255) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ready_pdf_pack_files_key` (`file_key`),
  KEY `idx_ready_pdf_pack_files_pack_order` (`pack_id`, `sort_order`),
  CONSTRAINT `fk_ready_pdf_pack_files_pack` FOREIGN KEY (`pack_id`) REFERENCES `ready_pdf_packs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO `ready_pdf_pack_files` (`pack_id`, `display_name`, `file_key`, `sort_order`)
SELECT `id`, `title`, `pdf_file_key`, 10
FROM `ready_pdf_packs`
WHERE `pdf_file_key` IS NOT NULL;
