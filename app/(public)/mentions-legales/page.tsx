import type { Metadata } from "next";
import Link from "next/link";

import { InfomaniakHostDetails } from "@/components/legal/infomaniak-host";
import { LegalPage, LegalSection, ToFill } from "@/components/legal/legal-page";
import {
  PUBLISHER_NAME,
  PublisherEmail,
  PublisherIdentityList,
} from "@/components/legal/publisher-identity";

export const metadata: Metadata = {
  title: "Mentions légales",
  description: "Éditeur, hébergeur et informations légales du site UsakoSchool.",
  alternates: { canonical: "/mentions-legales" },
};

export default function MentionsLegalesPage() {
  return (
    <LegalPage
      title="Mentions légales"
      updatedAt={<ToFill>[DATE DE MISE EN LIGNE]</ToFill>}
      intro="Les informations obligatoires sur le site, réunies au même endroit."
    >
      <LegalSection title="Éditeur du site">
        <PublisherIdentityList>
          <li>Directrice de la publication : {PUBLISHER_NAME}</li>
        </PublisherIdentityList>
      </LegalSection>

      <LegalSection title="Hébergeur">
        <p>
          <InfomaniakHostDetails />
        </p>
      </LegalSection>

      <LegalSection title="Propriété intellectuelle">
        <p>
          Les fiches, packs, illustrations et textes proposés sur UsakoSchool sont protégés. Les PDF
          achetés sont destinés à un usage en classe ou à la maison par la personne qui les achète :
          merci de ne pas les revendre ni les partager en dehors de ce cadre.
        </p>
        <p>
          Les contenus publiés par les membres (ressources, messages du forum) restent sous leur
          responsabilité. Si un contenu te semble poser problème, tu peux le signaler depuis le
          forum ou écrire à <PublisherEmail />.
        </p>
      </LegalSection>

      <LegalSection title="Données personnelles">
        <p>
          Tout est expliqué dans la{" "}
          <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
