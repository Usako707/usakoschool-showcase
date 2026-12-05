"use client";

import { LectureAtelier } from "@/components/teacher/lecture-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export default function TeacherLecturePage() {
  return (
    <TeacherSpacePage
      documentTitle="Fiches de lecture CP | UsakoSchool"
      heading="Fiches de lecture CP"
      lede="Choisis un son, puis imprime une grille de syllabes et une petite phrase. Un modèle est gratuit. Les syllabes plus complexes et la version personnalisée (tes syllabes, ta phrase, ta consigne) sont réservées à l'abonnement Premium."
      showMonPdf
    >
      <LectureAtelier />
    </TeacherSpacePage>
  );
}
