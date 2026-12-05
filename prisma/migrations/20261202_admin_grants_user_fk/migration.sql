-- Clé étrangère admin_grants.user_id -> users.id (suppression en cascade).
-- Jusqu'ici rien n'empêchait une offre admin de pointer vers un compte
-- supprimé ou inexistant.
--
-- NON APPLIQUÉE : cette migration n'a été exécutée sur aucune base.
--
-- ATTENTION : le déploiement actuel (scripts/infomaniak-deploy.sh) utilise
-- `prisma db push`, qui n'exécute JAMAIS ce fichier. `db push` ajoute la clé à
-- partir de schema.prisma et ne supprime aucune ligne : s'il existe une offre
-- orpheline, MySQL refuse la clé et le déploiement s'arrête avant l'échange de
-- .next (le site déjà en place n'est pas modifié).
-- Avant le déploiement, nettoyer à la main (ou lancer le nettoyage ci-dessous) :
--   DELETE g FROM admin_grants g LEFT JOIN users u ON u.id = g.user_id WHERE u.id IS NULL;
-- Ce fichier ne sert que si la migration est appliquée à la main ou par
-- `prisma migrate deploy`.

-- Nettoyage : offres dont le compte n'existe plus.
DELETE `g` FROM `admin_grants` AS `g`
LEFT JOIN `users` AS `u` ON `u`.`id` = `g`.`user_id`
WHERE `u`.`id` IS NULL;

-- AddForeignKey
ALTER TABLE `admin_grants` ADD CONSTRAINT `admin_grants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
