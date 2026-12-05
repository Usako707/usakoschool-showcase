-- Packs PDF prets a imprimer, apres 20261026_teacher_upload_quota.
-- Remplace la liste ecrite en dur dans lib/packs/ready-pdf-packs.ts.
-- price_cents NULL : prix a venir.
-- pdf_file_key : nom du fichier PDF prive, range hors de public/ (READY_PDF_DIR).
-- preview_keys : tableau JSON des apercus, 4 au plus.
-- Les packs existants sont importes par scripts/seed-ready-pdf-packs.cjs.

CREATE TABLE IF NOT EXISTS `ready_pdf_packs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(120) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `level` VARCHAR(60) NOT NULL,
  `description` TEXT NOT NULL,
  `pages_label` VARCHAR(120) NULL,
  `price_cents` INT UNSIGNED NULL,
  `visible` BOOLEAN NOT NULL DEFAULT TRUE,
  `sort_order` INT NOT NULL DEFAULT 0,
  `pdf_file_key` VARCHAR(255) NULL,
  `preview_keys` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ready_pdf_packs_slug` (`slug`),
  KEY `idx_ready_pdf_packs_visible_order` (`visible`, `sort_order`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
