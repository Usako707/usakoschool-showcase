"use client";

import { ProgresAtelier } from "@/components/teacher/progres-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export default function TeacherProgresPage() {
  return (
    <TeacherSpacePage
      documentTitle="Tableau de progrès | UsakoSchool"
      heading="Tableau de progrès"
      lede="Compose un tableau pour la classe ou pour un élève. Tu choisis les compétences, les prénoms et le type de marque. Tu peux enregistrer le tableau dans Mes créations."
    >
      <ProgresAtelier />
    </TeacherSpacePage>
  );
}
