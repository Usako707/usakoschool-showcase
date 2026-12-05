-- Confirmation de l'adresse de connexion, après 20261112_teacher_creations_emploi_du_temps.
-- Les achats faits sans compte ne sont rattachés à un compte (par e-mail)
-- qu'une fois cette adresse confirmée par un code.
-- Comptes existants : non confirmés, sauf si leur adresse de connexion a déjà
-- été confirmée par la vérification académique (même adresse).
-- Les achats déjà liés à un compte (user_id) restent visibles.

ALTER TABLE `users`
  ADD COLUMN `email_verified_at` DATETIME(3) NULL,
  ADD COLUMN `email_code_hash` VARCHAR(64) NULL,
  ADD COLUMN `email_code_expires_at` DATETIME(3) NULL,
  ADD COLUMN `email_code_attempts` INT NOT NULL DEFAULT 0;

UPDATE `users`
  SET `email_verified_at` = `verified_at`
  WHERE `verification_method` = 'academic_email'
    AND `verified_at` IS NOT NULL
    AND `verification_email` = `email`;
