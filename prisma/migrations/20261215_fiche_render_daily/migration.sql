-- Table fiche_render_daily : compteurs des fiches exportées en PDF.
-- Un total par jour, outil, variante (eleve / corrige) et rôle. Aucune donnée
-- personnelle : ni compte, ni contenu de fiche. Une année complète tient en
-- quelques milliers de lignes, ce qui permet de tracer une évolution sans
-- table d'événements.
--
-- Table NOUVELLE : `prisma db push` (scripts/infomaniak-deploy.sh) la crée tout
-- seul, sans toucher aux tables existantes et sans --accept-data-loss.

-- CreateTable
CREATE TABLE `fiche_render_daily` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `day` DATE NOT NULL,
    `tool` VARCHAR(40) NOT NULL,
    `variant` VARCHAR(16) NOT NULL,
    `role` VARCHAR(16) NOT NULL,
    `total` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_fiche_render_daily`(`day`, `tool`, `variant`, `role`),
    INDEX `idx_fiche_render_day`(`day`),
    INDEX `idx_fiche_render_tool_day`(`tool`, `day`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
