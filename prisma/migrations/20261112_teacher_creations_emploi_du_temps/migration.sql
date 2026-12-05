-- Emploi du temps maternelle enregistré dans Mes créations.
-- Ajoute seulement une valeur à l'outil de `teacher_creations`. Aucune image,
-- donc rien ne compte dans le quota d'upload maîtresse.

ALTER TABLE `teacher_creations`
  MODIFY `tool` ENUM('vocabulaire', 'gommettes', 'progres', 'emploi_du_temps') NOT NULL;
