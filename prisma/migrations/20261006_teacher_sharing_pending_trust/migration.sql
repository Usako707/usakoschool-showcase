-- Pending resource shares, trusted or blocked senders, and durable rate-limit events.
-- Existing deliveries stay accepted so people who already received a share keep it.

ALTER TABLE `resource_shares`
  ADD COLUMN `status` ENUM('pending', 'accepted', 'declined') NOT NULL DEFAULT 'pending' AFTER `shared_with_group_id`,
  ADD COLUMN `responded_at` DATETIME(3) NULL AFTER `status`;

UPDATE `resource_shares`
SET `status` = 'accepted', `responded_at` = `created_at`;

ALTER TABLE `resource_shares` DROP INDEX `uq_resource_shares_group`;

INSERT INTO `resource_shares` (
  `resource_id`,
  `shared_by_user_id`,
  `shared_with_user_id`,
  `shared_with_group_id`,
  `status`,
  `responded_at`,
  `created_at`
)
SELECT
  rs.`resource_id`,
  rs.`shared_by_user_id`,
  m.`user_id`,
  rs.`shared_with_group_id`,
  'accepted',
  rs.`created_at`,
  rs.`created_at`
FROM `resource_shares` rs
INNER JOIN `contact_group_members` m ON m.`group_id` = rs.`shared_with_group_id`
WHERE rs.`shared_with_user_id` IS NULL
  AND rs.`shared_with_group_id` IS NOT NULL
  AND m.`user_id` <> rs.`shared_by_user_id`
  AND NOT EXISTS (
    SELECT 1
    FROM `resource_shares` existing
    WHERE existing.`resource_id` = rs.`resource_id`
      AND existing.`shared_with_user_id` = m.`user_id`
  );

DELETE FROM `resource_shares` WHERE `shared_with_user_id` IS NULL;

ALTER TABLE `resource_shares`
  MODIFY `shared_with_user_id` BIGINT UNSIGNED NOT NULL;

ALTER TABLE `resource_shares` DROP FOREIGN KEY `fk_resource_shares_group`;

ALTER TABLE `resource_shares`
  ADD CONSTRAINT `fk_resource_shares_group`
    FOREIGN KEY (`shared_with_group_id`) REFERENCES `contact_groups`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX `idx_resource_shares_recipient_status`
  ON `resource_shares` (`shared_with_user_id`, `status`);

ALTER TABLE `resource_shares` DROP INDEX `idx_resource_shares_user`;

CREATE TABLE `sender_trusts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `recipient_user_id` BIGINT UNSIGNED NOT NULL,
  `sender_user_id` BIGINT UNSIGNED NOT NULL,
  `status` ENUM('trusted', 'blocked') NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sender_trusts_pair` (`recipient_user_id`, `sender_user_id`),
  KEY `idx_sender_trusts_sender` (`sender_user_id`),
  CONSTRAINT `fk_sender_trusts_recipient` FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_sender_trusts_sender` FOREIGN KEY (`sender_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `rate_limit_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `action` VARCHAR(40) NOT NULL,
  `user_id` BIGINT UNSIGNED NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_rate_limit_user` (`action`, `user_id`, `created_at`),
  KEY `idx_rate_limit_ip` (`action`, `ip_address`, `created_at`),
  KEY `idx_rate_limit_created` (`created_at`),
  CONSTRAINT `fk_rate_limit_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `notifications`
  MODIFY `type` ENUM(
    'contact_request',
    'contact_accepted',
    'contact_declined',
    'resource_shared',
    'resource_share_request',
    'resource_share_accepted'
  ) NOT NULL;
