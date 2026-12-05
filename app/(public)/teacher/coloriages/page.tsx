"use client";

import { ColoriageAtelier } from "@/components/teacher/coloriage-atelier";
import { TeacherSpacePage } from "@/components/teacher/teacher-space-page";

export default function TeacherColoriagesPage() {
  return (
    <TeacherSpacePage
      documentTitle="Coloriages mystère | UsakoSchool"
      heading="Coloriages mystère"
      lede="Importe un dessin ou choisis-en un, puis règle le niveau, la consigne et la taille des cases. L'aperçu se met à jour tout de suite. La fiche élève s'imprime en noir et blanc, et le corrigé montre le dessin en couleur."
      showMonPdf
    >
      <ColoriageAtelier />
    </TeacherSpacePage>
  );
}
