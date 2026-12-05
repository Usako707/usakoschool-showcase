import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  CatalogueShell,
  DownloadCtas,
  PackPreviewGrid,
  type DownloadViewer,
} from "@/components/packs/public-catalogue-ui";
import { JsonLd } from "@/components/seo/json-ld";
import { getServerSession } from "@/lib/auth/server-session";
import {
  getPublicPack,
  publicThemeLabel,
  type PublicPackDetail,
} from "@/lib/packs/public-catalogue";
import { getSiteUrl, metaDescription, pageSocial, SITE_DESCRIPTION } from "@/lib/seo";

export const dynamic = "force-dynamic";

type PackPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PackPageProps): Promise<Metadata> {
  const { slug } = await params;

  try {
    const pack = await getPublicPack(slug);

    if (!pack) {
      return {
        title: "Pack introuvable",
        robots: { index: false, follow: false },
      };
    }

    const description = metaDescription(
      pack.fullDescription,
      `${pack.title}, pack imprimable pour la maternelle (imagier et memory).`,
    );
    const image = pack.previews.find((preview) => preview.imageUrl);

    return pageSocial({
      title: pack.title,
      description,
      path: `/packs/${pack.slug}`,
      images: image?.imageUrl ? [{ url: image.imageUrl, alt: image.alt }] : undefined,
    });
  } catch (error) {
    console.error(error);
    return {
      title: "Packs imprimables",
      robots: { index: false, follow: false },
    };
  }
}

export default async function PublicPackPage({ params }: PackPageProps) {
  const { slug } = await params;
  let pack: PublicPackDetail | null = null;
  let unavailable = false;

  try {
    pack = await getPublicPack(slug);
  } catch (error) {
    console.error(error);
    unavailable = true;
  }

  if (unavailable) {
    return (
      <CatalogueShell>
        <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          Pack indisponible
        </h1>
        <p className="text-base leading-relaxed" style={{ color: "#64748b", marginTop: "12px" }}>
          Le catalogue est momentanément indisponible. Réessaie dans un instant.
        </p>
        <Link
          href="/packs"
          className="font-bold text-sm"
          style={{ display: "inline-block", marginTop: "16px", color: "#8662af" }}
        >
          Retour aux packs
        </Link>
      </CatalogueShell>
    );
  }

  if (!pack) {
    notFound();
  }

  // Session lue à chaque visite (rendu dynamique) : le bloc de téléchargement
  // change pour une maîtresse ou un parent connecté.
  const session = await getServerSession().catch(() => null);
  const viewer: DownloadViewer = !session
    ? "guest"
    : session.role === "parent"
      ? "parent"
      : "teacher";

  const siteUrl = getSiteUrl();
  const description =
    pack.fullDescription ||
    pack.description ||
    `${pack.title}, pack imprimable pour la maternelle.`;
  const previewImages = pack.previews.flatMap((preview) =>
    preview.imageUrl ? [`${siteUrl}${preview.imageUrl}`] : [],
  );

  return (
    <CatalogueShell>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CreativeWork",
          name: pack.title,
          description: description || SITE_DESCRIPTION,
          url: `${siteUrl}/packs/${pack.slug}`,
          inLanguage: "fr-FR",
          educationalLevel: pack.level,
          ...(previewImages.length > 0 ? { image: previewImages } : {}),
        }}
      />

      <nav
        aria-label="Fil d'Ariane"
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "13px" }}
      >
        <Link href="/" style={{ color: "#8662af", textDecoration: "none", fontWeight: 700 }}>
          Accueil
        </Link>
        <span aria-hidden="true" style={{ color: "#94a3b8" }}>
          /
        </span>
        <Link href="/packs" style={{ color: "#8662af", textDecoration: "none", fontWeight: 700 }}>
          Packs
        </Link>
        <span aria-hidden="true" style={{ color: "#94a3b8" }}>
          /
        </span>
        <span style={{ color: "#1c2857", fontWeight: 700 }}>{pack.title}</span>
      </nav>

      <header
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          marginTop: "20px",
          maxWidth: "760px",
        }}
      >
        <p
          className="font-bold text-xs uppercase tracking-widest"
          style={{ color: "#8662af", margin: 0 }}
        >
          {publicThemeLabel(pack.theme)} · {pack.level}
          {pack.subject ? ` · ${pack.subject}` : ""}
        </p>
        <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          {pack.title}
        </h1>
        <p className="text-base leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
          {description}
        </p>
      </header>

      <section aria-label="Aperçu des images" style={{ marginTop: "28px" }}>
        <PackPreviewGrid previews={pack.previews} variant="detail" />
        {pack.previews.length === 0 ? (
          <p className="text-sm" style={{ color: "#64748b", marginTop: "12px" }}>
            Les images de ce pack ne sont pas encore visibles ici.
          </p>
        ) : null}
      </section>

      <section
        aria-label="Télécharger le pack"
        style={{
          marginTop: "32px",
          padding: "20px",
          borderRadius: "16px",
          background: "rgba(255,255,255,0.72)",
          border: "1px solid rgba(255,255,255,0.85)",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <h2 className="font-title text-2xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          Télécharger le PDF
        </h2>
        <DownloadCtas viewer={viewer} />
      </section>
    </CatalogueShell>
  );
}
