import type { Metadata } from "next";
import Link from "next/link";

import { ChangePasswordForm } from "@/components/account/change-password-form";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { InvoicesSection } from "@/components/account/invoices-section";
import { LegalPage, LegalSection } from "@/components/legal/legal-page";
import { getServerSession } from "@/lib/auth/server-session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mon compte",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams: Promise<{ supprime?: string }> };

export default async function MonComptePage({ searchParams }: PageProps) {
  const { supprime } = await searchParams;
  const session = await getServerSession();
  const user =
    session && /^\d{1,19}$/.test(session.sub)
      ? await prisma.user.findUnique({
          where: { id: BigInt(session.sub) },
          select: { id: true, firstName: true, lastName: true, email: true, role: true },
        })
      : null;

  if (!user) {
    return (
      <LegalPage
        title={supprime === "1" ? "Ton compte est supprimé" : "Mon compte"}
        updatedAt={null}
        intro={
          supprime === "1" ? (
            <>
              C&apos;est fait : ton compte et tes contenus ont été effacés. Merci d&apos;avoir fait
              un bout de chemin avec UsakoSchool, et à bientôt peut-être !
            </>
          ) : (
            <>
              Connecte-toi pour voir ton compte. <Link href="/teacher/login">Se connecter</Link>
            </>
          )
        }
      >
        {supprime === "1" ? (
          <p style={{ marginTop: "18px" }}>
            <Link href="/" style={{ color: "#6b4d91", fontWeight: 700 }}>
              Revenir à l&apos;accueil
            </Link>
          </p>
        ) : null}
      </LegalPage>
    );
  }

  return (
    <LegalPage
      title="Mon compte"
      updatedAt={null}
      intro={
        <>
          Bonjour {user.firstName} ! Retrouve ici tes informations et, si tu le souhaites, la
          suppression de ton compte.
        </>
      }
    >
      <LegalSection title="Mes informations">
        <ul>
          <li>
            Nom : {user.firstName} {user.lastName}
          </li>
          <li>E-mail : {user.email}</li>
        </ul>
        <p>
          Pour savoir ce que nous faisons de tes données, lis la{" "}
          <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Changer mon mot de passe">
        <p>
          Indique ton mot de passe actuel, puis choisis le nouveau. Tes autres appareils seront
          déconnectés.
        </p>
        <ChangePasswordForm />
      </LegalSection>

      <InvoicesSection userId={user.id} />

      <LegalSection title="Supprimer mon compte">
        {user.role === "admin" ? (
          <p>
            Le compte administratrice porte le catalogue du site : il ne peut pas être supprimé
            depuis cette page.
          </p>
        ) : (
          <>
            <p>Si tu supprimes ton compte, voici ce qui se passe :</p>
            <ul>
              <li>
                ton compte, tes profils d&apos;élèves, tes classes et ton emploi du temps sont
                effacés ;
              </li>
              <li>
                tes ressources, packs, images, fichiers envoyés, sujets et réponses du forum sont
                effacés ;
              </li>
              <li>
                tes achats sont gardés pour la comptabilité, mais sans ton adresse e-mail et sans
                lien avec toi. Pense à télécharger tes PDF avant !
              </li>
            </ul>
            <p>
              <strong>C&apos;est définitif</strong> : nous ne pourrons rien récupérer ensuite.
            </p>
            <DeleteAccountForm />
          </>
        )}
      </LegalSection>
    </LegalPage>
  );
}
