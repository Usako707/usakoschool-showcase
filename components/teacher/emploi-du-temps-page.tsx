"use client";

import { EmploiDuTempsAtelier } from "@/components/teacher/emploi-du-temps-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export function EmploiDuTempsPage() {
  return (
    <TeacherSpacePage
      allowGuests
      documentTitle="Emploi du temps maternelle | UsakoSchool"
      heading="Emploi du temps"
      lede="Remplis ton emploi du temps en ligne à partir d'une journée type de maternelle, ou télécharge une grille vierge pour l'écrire à la main. Format A4 paysage."
    >
      <EmploiDuTempsAtelier />
    </TeacherSpacePage>
  );
}
