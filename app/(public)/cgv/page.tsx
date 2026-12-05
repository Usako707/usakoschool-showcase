import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, LegalSection, ToFill } from "@/components/legal/legal-page";
import {
  PUBLISHER_VAT,
  PublisherEmail,
  PublisherIdentityList,
} from "@/components/legal/publisher-identity";
import { DIGITAL_WITHDRAWAL_CONSENT_TEXT } from "@/lib/legal/withdrawal-consent";

export const metadata: Metadata = {
  title: "Conditions générales de vente",
  description:
    "Conditions générales de vente des packs PDF téléchargeables proposés sur UsakoSchool.",
  alternates: { canonical: "/cgv" },
};

export default function CgvPage() {
  return (
    <LegalPage
      title="Conditions générales de vente"
      updatedAt={<ToFill>[DATE DE MISE EN LIGNE]</ToFill>}
      intro="Ces conditions s'appliquent à l'achat des packs PDF téléchargeables proposés sur UsakoSchool."
    >
      <LegalSection title="Le vendeur">
        <PublisherIdentityList />
      </LegalSection>

      <LegalSection title="Objet">
        <p>
          UsakoSchool vend des packs pédagogiques au format PDF, téléchargeables après paiement,
          destinés à un usage en classe ou à la maison.
        </p>
      </LegalSection>

      <LegalSection title="Prix">
        <p>Les prix indiqués sont en euros, toutes taxes comprises (TTC). {PUBLISHER_VAT}.</p>
        <p>
          Le prix dû est celui affiché au moment de la commande. Il est rappelé avant le paiement.
        </p>
      </LegalSection>

      <LegalSection title="Commande et paiement">
        <p>
          La commande est passée sur le site. Le paiement est entièrement géré par Stripe (carte
          bancaire). UsakoSchool ne reçoit ni ne conserve ton numéro de carte.
        </p>
        <p>
          La commande n&apos;est confirmée qu&apos;après validation du paiement par Stripe. Un
          e-mail te confirme l&apos;achat et te donne accès au téléchargement.
        </p>
      </LegalSection>

      <LegalSection title="Livraison">
        <p>
          Les PDF sont des contenus numériques fournis immédiatement, sous forme de liens de
          téléchargement envoyés par e-mail et aussi disponibles depuis la page{" "}
          <Link href="/mes-achats">Mes achats</Link>. Les liens envoyés par e-mail restent valables
          48 heures.
        </p>
      </LegalSection>

      <LegalSection title="Droit de rétractation">
        <p>
          En principe, tu disposes d&apos;un délai de 14 jours pour te rétracter d&apos;un achat à
          distance. Pour un contenu numérique fourni sur un support immatériel, l&apos;article L.
          221-28 13° du Code de la consommation prévoit une exception : le droit de rétractation est
          perdu dès lors que l&apos;exécution a commencé avec ton accord préalable exprès, et que tu
          as reconnu perdre ce droit.
        </p>
        <p>
          Avant le paiement, une case obligatoire te demande donc de donner cet accord, avec le
          texte suivant :
        </p>
        <p>
          <em>{DIGITAL_WITHDRAWAL_CONSENT_TEXT}</em>
        </p>
        <p>
          Une fois le téléchargement commencé, l&apos;achat n&apos;est plus remboursable au titre du
          droit de rétractation. Cela ne remet pas en cause tes autres droits, notamment la garantie
          légale de conformité.
        </p>
      </LegalSection>

      <LegalSection title="Licence d'utilisation">
        <p>
          L&apos;achat te donne une licence personnelle, non exclusive et non cessible, pour
          utiliser les PDF en classe ou à la maison, y compris pour les imprimer pour tes élèves ou
          tes enfants.
        </p>
        <p>
          Tu t&apos;engages à ne pas revendre les fichiers, ni les partager, les publier ou les
          redistribuer en dehors de ce cadre (site, réseau social, banque de ressources, autre
          classe ou établissement, etc.).
        </p>
      </LegalSection>

      <LegalSection title="Garantie légale de conformité">
        <p>
          Les PDF sont couverts par la garantie légale de conformité (articles L. 224-25-12 et
          suivants du Code de la consommation). Si un fichier est illisible, incomplet ou ne
          correspond pas à la description, écris à <PublisherEmail /> : nous corrigerons ou te
          fournirons à nouveau le pack, ou, si ce n&apos;est pas possible, te rembourserons.
        </p>
      </LegalSection>

      <LegalSection title="Responsabilité">
        <p>
          UsakoSchool met tout en œuvre pour que le site et les téléchargements fonctionnent
          correctement. Nous ne pouvons pas garantir un accès ininterrompu, ni être responsables des
          problèmes liés à ta connexion, à ton matériel ou à un usage non conforme à ces conditions.
        </p>
      </LegalSection>

      <LegalSection title="Données personnelles">
        <p>
          Le traitement de tes données (compte, e-mail, références de paiement) est expliqué dans la{" "}
          <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Médiation et réclamations">
        <p>
          En cas de question ou de litige, écris d&apos;abord à <PublisherEmail />. Si le désaccord
          n&apos;est pas résolu, tu peux recourir gratuitement au médiateur de la consommation
          suivant :
        </p>
        <p>
          CM2C, Centre de la Médiation de la Consommation de Conciliateurs de Justice
          <br />
          49 rue de Ponthieu, 75008 Paris
          <br />
          Téléphone : 01 89 47 00 14
          <br />
          Courriel : litiges [at] cm2c.net
          <br />
          <a
            href="https://www.cm2c.net/declarer-un-litige.php"
            target="_blank"
            rel="noopener noreferrer"
          >
            Déclarer un litige sur cm2c.net
          </a>
        </p>
      </LegalSection>

      <LegalSection title="Droit applicable">
        <p>
          Ces conditions sont soumises au droit français. En cas de litige, et après tentative de
          résolution amiable, les tribunaux français sont compétents, sous réserve des règles
          impératives de protection du consommateur.
        </p>
      </LegalSection>

      <p className="legal-updated" style={{ marginTop: "28px" }}>
        Voir aussi les <Link href="/mentions-legales">mentions légales</Link> et la{" "}
        <Link href="/confidentialite">politique de confidentialité</Link>.
      </p>
    </LegalPage>
  );
}
