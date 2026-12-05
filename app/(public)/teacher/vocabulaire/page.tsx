"use client";

import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";
import { VocabulaireAtelier } from "@/components/teacher/vocabulaire-atelier";

export default function TeacherVocabulairePage() {
  return (
    <TeacherSpacePage
      documentTitle="Fiches de vocabulaire | UsakoSchool"
      heading="Fiches de vocabulaire"
      lede="Choisis un thème ou tes propres images, puis un exercice et une écriture. Tu peux enregistrer la fiche dans Mes créations."
      showMonPdf
    >
      <VocabulaireAtelier />
    </TeacherSpacePage>
  );
}
