import type { Metadata } from "next";
import Link from "next/link";

import { VerifiedBadge } from "@/components/navigation/verified-badge";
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

      <LegalSection title="Badge Enseignant vérifié">
        <p
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <VerifiedBadge size={22} />
          <span>
            Ce badge indique que le compte appartient à un enseignant dont UsakoSchool a vérifié le
            statut.
          </span>
        </p>
        <p>Un compte enseignant peut obtenir ce badge de trois façons :</p>
        <ul>
          <li>
            avec une adresse e-mail académique (une adresse d&apos;académie ou de
            education.gouv.fr), confirmée par un code envoyé à cette adresse ;
          </li>
          <li>
            en envoyant un justificatif d&apos;école, pour une école privée ou sous contrat : le
            justificatif est ensuite validé par une administratrice ;
          </li>
          <li>
            par le parrainage d&apos;une collègue déjà vérifiée, qui saisit l&apos;adresse e-mail de
            connexion du compte depuis sa page Vérification.
          </li>
        </ul>
        <p>La vérification ouvre les partages, la bibliothèque Tout le monde et le forum.</p>
        <p>UsakoSchool peut retirer ce badge.</p>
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
