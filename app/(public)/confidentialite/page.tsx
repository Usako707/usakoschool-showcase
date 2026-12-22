import type { Metadata } from "next";
import Link from "next/link";

import { InfomaniakHostDetails } from "@/components/legal/infomaniak-host";
import { LegalPage, LegalSection, ToFill } from "@/components/legal/legal-page";
import {
  PUBLISHER_ADDRESS,
  PUBLISHER_NAME,
  PUBLISHER_SIREN,
  PublisherEmail,
} from "@/components/legal/publisher-identity";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Quelles données UsakoSchool utilise, pourquoi, combien de temps et comment exercer tes droits.",
  alternates: { canonical: "/confidentialite" },
};

export default function ConfidentialitePage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      updatedAt={<ToFill>[DATE DE MISE EN LIGNE]</ToFill>}
      intro={
        <>
          UsakoSchool est pensé pour les maîtresses, les maîtres et les familles. On collecte le
          moins de données possible, on ne vend rien à personne et il n&apos;y a ni publicité ni
          outil de publicité. La mesure d&apos;audience avec Google Analytics ne démarre que si tu
          l&apos;acceptes. Voici, simplement, ce qui se passe avec tes données.
        </>
      }
    >
      <LegalSection title="Qui est responsable de tes données ?">
        <p>
          Le responsable du traitement est {PUBLISHER_NAME}, {PUBLISHER_ADDRESS}, SIREN{" "}
          {PUBLISHER_SIREN}.
        </p>
        <p>
          Pour toute question sur tes données, écris à <PublisherEmail />. Une vraie personne te
          répondra, en général sous quelques jours et au plus tard dans un délai d&apos;un mois.
        </p>
      </LegalSection>

      <LegalSection title="Les données que nous utilisons">
        <p>
          <strong>Ton compte</strong> : prénom, nom, adresse e-mail, mot de passe (enregistré
          uniquement sous forme chiffrée, personne ne peut le lire), type de compte et date
          d&apos;inscription.
        </p>
        <p>
          <strong>La vérification enseignante</strong>, si tu la demandes : adresse académique ou
          justificatif envoyé, ou le nom de la personne qui te parraine. Le justificatif sert
          uniquement à valider ton statut et il est supprimé dès que la demande est traitée.
        </p>
        <p>
          <strong>Ta classe</strong> : les profils d&apos;élèves que tu crées (un prénom ou un
          pseudo, un avatar, une tranche d&apos;âge, un niveau), tes classes, ton emploi du temps.
          Un prénom ou un pseudo suffit : inutile d&apos;indiquer un nom de famille.
        </p>
        <p>
          <strong>Les photos du trombinoscope</strong> restent sur ton appareil : elles sont
          traitées dans ton navigateur et ne sont jamais envoyées sur nos serveurs.
        </p>
        <p>
          <strong>Ce que tu crées et partages</strong> : ressources, fiches, packs, images et
          fichiers que tu envoies, sujets et réponses du forum, contacts et groupes de partage,
          notifications.
        </p>
        <p>
          <strong>Tes achats de PDF</strong> : adresse e-mail, pack acheté, montant, date et
          références de paiement Stripe. Nous ne voyons jamais ton numéro de carte : le paiement est
          géré entièrement par Stripe.
        </p>
        <p>
          <strong>Les alertes de niveau</strong> : si tu demandes à être prévenue de
          l&apos;ouverture d&apos;un niveau (CE1 à CM2), nous gardons ton adresse e-mail, le niveau
          demandé, la date de ta demande et l&apos;adresse IP qui l&apos;a envoyée, comme preuve de
          ton accord. La lettre d&apos;information est une case distincte, jamais cochée
          d&apos;avance.
        </p>
        <p>
          <strong>La sécurité</strong> : pour bloquer les abus (essais de mots de passe, envois en
          masse), nous gardons l&apos;adresse IP et l&apos;heure de certaines actions pendant 48
          heures au maximum.
        </p>
      </LegalSection>

      <LegalSection title="Pourquoi, et sur quelle base">
        <ul>
          <li>
            Faire fonctionner ton compte, ta classe, le forum et le partage de ressources :
            c&apos;est le service que tu demandes en t&apos;inscrivant (exécution du contrat).
          </li>
          <li>
            Vendre et livrer les PDF, envoyer les liens de téléchargement et tenir la comptabilité :
            exécution du contrat et obligations légales.
          </li>
          <li>
            T&apos;annoncer l&apos;ouverture d&apos;un niveau, et t&apos;envoyer la lettre
            d&apos;information si tu as coché la case : ton consentement, que tu peux retirer à tout
            moment en nous écrivant.
          </li>
          <li>
            Savoir quelles pages du site sont utiles, avec Google Analytics : ton consentement,
            demandé par un bandeau et que tu peux retirer à tout moment avec « Choix des cookies »,
            en bas de chaque page.
          </li>
          <li>
            Protéger le site, les comptes et la communauté (limites anti-abus, modération du forum)
            : notre intérêt légitime à garder un espace sûr.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Combien de temps nous les gardons">
        <ul>
          <li>
            Compte et contenus : tant que ton compte existe. Tu peux le supprimer à tout moment.
          </li>
          <li>Justificatif enseignant : supprimé dès la décision (validation ou refus).</li>
          <li>Connexion : le cookie de session expire au bout de 7 jours.</li>
          <li>Traces anti-abus (adresse IP) : 48 heures au maximum.</li>
          <li>
            Mesure d&apos;audience : ton choix est gardé 6 mois dans ton navigateur, puis redemandé.
            Si tu as accepté, les cookies Google Analytics durent 13 mois au plus.
          </li>
          <li>Liens de téléchargement envoyés par e-mail : valables 48 heures.</li>
          <li>
            Alerte de niveau : jusqu&apos;à l&apos;ouverture du niveau, puis supprimée. Lettre
            d&apos;information : jusqu&apos;à ce que tu demandes à en sortir, et au plus 3 ans après
            notre dernier échange.
          </li>
          <li>
            Achats : conservés le temps imposé pour les pièces comptables,{" "}
            soit 10 ans (article L123-22 du code de commerce). Si tu supprimes ton compte,
            ils sont gardés sans ton adresse e-mail et sans lien avec toi.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Avec qui elles sont partagées">
        <p>Seulement avec les prestataires nécessaires au fonctionnement du site :</p>
        <ul>
          <li>
            <strong>Hébergement</strong> : <InfomaniakHostDetails /> Serveurs situés en Suisse, pays
            reconnu par l&apos;Union européenne comme offrant une protection adéquate.
          </li>
          <li>
            <strong>Paiement</strong> : Stripe, qui traite les données de paiement selon sa propre{" "}
            <a href="https://stripe.com/fr/privacy" target="_blank" rel="noopener noreferrer">
              politique de confidentialité
            </a>
            . Pendant le paiement, le formulaire Stripe charge aussi une police d&apos;écriture
            depuis Google Fonts.
          </li>
          <li>
            <strong>Envoi des e-mails</strong> (liens d&apos;achat, codes) :{" "}
            {"Infomaniak Network SA (mail.infomaniak.com)"}.
          </li>
          <li>
            <strong>Mesure d&apos;audience</strong>, seulement si tu l&apos;acceptes : Google
            Analytics (Google Ireland Limited), qui reçoit alors les pages visitées, des
            informations techniques sur ton navigateur et ton appareil, et ton adresse IP. Les
            signaux publicitaires de Google sont désactivés. Google peut traiter ces données en
            dehors de l&apos;Union européenne, notamment aux États-Unis, dans le cadre de sa
            certification au cadre de protection des données UE-États-Unis (voir sa{" "}
            <a
              href="https://policies.google.com/privacy?hl=fr"
              target="_blank"
              rel="noopener noreferrer"
            >
              politique de confidentialité
            </a>
            ).
          </li>
          <li>
            <strong>Lecture des PDF du forum</strong> : le lecteur PDF est chargé depuis unpkg.com,
            qui voit donc ton adresse IP au moment du chargement.
          </li>
        </ul>
        <p>
          Sur le forum et via les partages, ce que tu publies est visible par les autres membres
          concernés, avec ton prénom et ton nom.
        </p>
      </LegalSection>

      <LegalSection title="Cookies et stockage sur ton appareil">
        <p>
          Un cookie indispensable : celui qui te garde connectée ou connecté. Ton panier et quelques
          préférences d&apos;affichage sont gardés dans ton navigateur.
        </p>
        <p>
          Pour la mesure d&apos;audience, un bandeau te demande ton accord à ta première visite. Si
          tu refuses, rien n&apos;est chargé depuis Google et aucun cookie de mesure n&apos;est
          déposé. Si tu acceptes, Google Analytics dépose ses cookies de mesure. Aucun cookie de
          publicité n&apos;est utilisé. Ton choix est gardé dans ton navigateur, et tu peux le
          changer à tout moment avec « Choix des cookies », en bas de chaque page.
        </p>
      </LegalSection>

      <LegalSection title="Tes droits">
        <p>
          Tu peux accéder à tes données, les corriger, les effacer, les récupérer, t&apos;opposer à
          un traitement ou demander sa limitation. Pour cela, écris à <PublisherEmail />.
        </p>
        <p>
          Tu peux aussi supprimer ton compte toi-même, à tout moment, depuis la page{" "}
          <Link href="/mon-compte">Mon compte</Link>.
        </p>
        <p>
          Si tu estimes que tes droits ne sont pas respectés, tu peux adresser une réclamation à la
          CNIL sur{" "}
          <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener noreferrer">
            cnil.fr
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="Sécurité">
        <p>
          Les échanges sont chiffrés (HTTPS), les mots de passe sont hachés, les fichiers privés ne
          sont accessibles qu&apos;aux personnes autorisées et les tentatives d&apos;abus sont
          limitées. Si un incident touchait tes données, nous te préviendrions comme la loi le
          prévoit.
        </p>
      </LegalSection>

      <p className="legal-updated" style={{ marginTop: "28px" }}>
        Voir aussi les <Link href="/mentions-legales">mentions légales</Link>.
      </p>
    </LegalPage>
  );
}
