-- Abonnement Premium individuel : identifiants Stripe et statut par compte.
-- Apres 20261114_user_email_verification et 20261114_user_session_version.

ALTER TABLE `users`
  ADD COLUMN `stripe_customer_id` VARCHAR(255) NULL,
  ADD COLUMN `stripe_subscription_id` VARCHAR(255) NULL,
  ADD COLUMN `premium_status` VARCHAR(32) NOT NULL DEFAULT 'inactive',
  ADD COLUMN `premium_current_period_end` DATETIME(3) NULL;

CREATE UNIQUE INDEX `uq_users_stripe_customer` ON `users` (`stripe_customer_id`);
CREATE UNIQUE INDEX `uq_users_stripe_subscription` ON `users` (`stripe_subscription_id`);
