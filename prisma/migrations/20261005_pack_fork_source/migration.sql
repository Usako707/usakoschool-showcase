-- Personal copies of catalogue packs point at the immutable source.
ALTER TABLE `lexicon_packs`
  ADD COLUMN `forked_from_pack_id` BIGINT UNSIGNED NULL AFTER `is_ready_made`;

ALTER TABLE `lexicon_packs`
  ADD CONSTRAINT `fk_lexicon_packs_forked_from`
    FOREIGN KEY (`forked_from_pack_id`) REFERENCES `lexicon_packs`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `idx_lexicon_packs_forked_from` ON `lexicon_packs`(`forked_from_pack_id`);
