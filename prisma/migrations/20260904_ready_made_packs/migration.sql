-- Ready-made / catalog packs flag
ALTER TABLE `lexicon_packs`
  ADD COLUMN `is_ready_made` BOOLEAN NOT NULL DEFAULT false AFTER `status`;

CREATE INDEX `idx_lexicon_packs_ready_made` ON `lexicon_packs`(`is_ready_made`, `status`);
