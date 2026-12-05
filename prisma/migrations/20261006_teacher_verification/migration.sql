-- Teacher verification is a barrier to exposure, not to personal use.
-- verified_at stays null until an academic code, an approved proof, or a sponsor.

ALTER TABLE `users`
  ADD COLUMN `verified_at` DATETIME(3) NULL AFTER `admin_note`,
  ADD COLUMN `verification_method` ENUM('academic_email', 'school_proof', 'sponsorship') NULL AFTER `verified_at`,
  ADD COLUMN `verification_email` VARCHAR(191) NULL AFTER `verification_method`,
  ADD COLUMN `verification_code_hash` VARCHAR(64) NULL AFTER `verification_email`,
  ADD COLUMN `verification_code_expires_at` DATETIME(3) NULL AFTER `verification_code_hash`,
  ADD COLUMN `verification_code_attempts` INT NOT NULL DEFAULT 0 AFTER `verification_code_expires_at`,
  ADD COLUMN `pending_proof_url` VARCHAR(255) NULL AFTER `verification_code_attempts`,
  ADD COLUMN `pending_proof_name` VARCHAR(180) NULL AFTER `pending_proof_url`,
  ADD COLUMN `pending_proof_note` VARCHAR(240) NULL AFTER `pending_proof_name`,
  ADD COLUMN `pending_proof_submitted_at` DATETIME(3) NULL AFTER `pending_proof_note`,
  ADD COLUMN `sponsored_by_user_id` BIGINT UNSIGNED NULL AFTER `pending_proof_submitted_at`,
  ADD UNIQUE KEY `users_verification_email_key` (`verification_email`),
  ADD KEY `idx_users_verified_at` (`verified_at`),
  ADD KEY `idx_users_pending_proof` (`pending_proof_submitted_at`),
  ADD KEY `idx_users_sponsor` (`sponsored_by_user_id`),
  ADD CONSTRAINT `fk_users_sponsor` FOREIGN KEY (`sponsored_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `notifications`
  MODIFY `type` ENUM(
    'contact_request',
    'contact_accepted',
    'contact_declined',
    'resource_shared',
    'resource_share_request',
    'resource_share_accepted',
    'account_verified'
  ) NOT NULL;
