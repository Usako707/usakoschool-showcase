-- Révocation des sessions, après 20261112_teacher_creations_emploi_du_temps.
-- Indépendante de 20261114_user_email_verification (autres colonnes de `users`) :
-- les deux peuvent s'appliquer dans n'importe quel ordre.
-- Chaque jeton de session porte cette valeur. La déconnexion l'incrémente,
-- ce qui ferme la session sur tous les appareils. Les jetons existants valent 0,
-- comme la valeur par défaut : personne n'est déconnecté par la migration.

ALTER TABLE `users`
  ADD COLUMN `session_version` INT NOT NULL DEFAULT 0;
