import type { Metadata } from "next";

import { EmploiDuTempsPage } from "@/components/teacher/emploi-du-temps-page";
import { pageSocial } from "@/lib/seo";

export const metadata: Metadata = pageSocial({
  title: "Emploi du temps maternelle",
  description:
    "Générateur d'emploi du temps pour la maternelle, déjà rempli avec une journée type, et PDF vierge à imprimer.",
  path: "/emploi-du-temps",
});

export default function Page() {
  return <EmploiDuTempsPage />;
}
