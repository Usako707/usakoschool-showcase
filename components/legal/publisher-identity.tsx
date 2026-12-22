import type { ReactNode } from "react";

export const PUBLISHER_NAME = "Usako BOURDON";
// L'adresse n'est jamais ecrite en entier : les robots collecteurs cherchent
// le motif "@" dans le HTML des pages publiques. Un humain recompose sans peine.
export const PUBLISHER_EMAIL_USER = "contact";
export const PUBLISHER_EMAIL_DOMAIN = "usakoschool.fr";
export const PUBLISHER_ADDRESS = "80 Allée des Eperons, 74330 Sillingy, France";
export const PUBLISHER_SIREN = "989 210 521";
export const PUBLISHER_STATUS = "Entrepreneur individuel (micro-entrepreneur)";
export const PUBLISHER_RCS = "Annecy 989 210 521 (immatriculée le 15/07/2025)";
export const PUBLISHER_VAT = "TVA non applicable, art. 293 B du CGI";

export function PublisherEmail() {
  return (
    <span translate="no">
      {PUBLISHER_EMAIL_USER} [arobase] {PUBLISHER_EMAIL_DOMAIN}
    </span>
  );
}

export function PublisherIdentityList({ children }: { children?: ReactNode }) {
  return (
    <ul>
      <li>Nom ou raison sociale : {PUBLISHER_NAME}</li>
      <li>Statut : {PUBLISHER_STATUS}</li>
      <li>SIREN : {PUBLISHER_SIREN}</li>
      <li>RCS : {PUBLISHER_RCS}</li>
      <li>Adresse : {PUBLISHER_ADDRESS}</li>
      <li>
        Contact : <PublisherEmail />
      </li>
      <li>TVA : {PUBLISHER_VAT}</li>
      {children}
    </ul>
  );
}
