"use client";

import { GommettesAtelier } from "@/components/teacher/gommettes-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export default function TeacherGommettesPage() {
  return (
    <TeacherSpacePage
      documentTitle="Gommettes et dominos | UsakoSchool"
      heading="Gommettes et dominos"
      lede="Prépare des fiches de dénombrement, de dominos et de tableaux. Tu peux choisir tes images et tes nombres, puis enregistrer la fiche."
      showMonPdf
    >
      <GommettesAtelier />
    </TeacherSpacePage>
  );
}
