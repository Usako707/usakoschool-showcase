"use client";

import { MathsCpAtelier } from "@/components/teacher/maths-cp-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export default function TeacherMathsCpPage() {
  return (
    <TeacherSpacePage
      documentTitle="Fiches de maths CP | UsakoSchool"
      heading="Fiches de maths CP"
      lede="Prépare des fiches de décomposition, de pommes à dessiner et de nombres à relier, comme en classe de CP. Un modèle est gratuit. Les autres et la version personnalisée (tes nombres, tes calculs, ta consigne) sont réservés à l'abonnement Premium."
      showMonPdf
    >
      <MathsCpAtelier />
    </TeacherSpacePage>
  );
}
