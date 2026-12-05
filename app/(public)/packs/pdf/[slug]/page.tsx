import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CatalogueShell } from "@/components/packs/public-catalogue-ui";
import { ReadyPdfProduct } from "@/components/packs/ready-pdf-product";
import { findVisibleReadyPdfPackGroupBySlug } from "@/lib/packs/ready-pdf-pack-group-store";
import {
  BUNDLE_VARIANT_KEY,
  bundleSavingsCents,
  buildGroupBundleOffer,
  buildVariants,
  groupPageHref,
  pickVariant,
  toPublicBundleOffer,
  toPublicVariant,
  variantsWithoutLegacyBundle,
  type GroupBundleOffer,
  type PackVariant,
} from "@/lib/packs/ready-pdf-pack-groups";
import { findVisibleReadyPdfPackBySlug } from "@/lib/packs/ready-pdf-pack-store";
import { listOwnedPacksForAccount } from "@/lib/packs/ready-pdf-purchase-store";
import { buyerBundlePrice, ownsPack, type OwnedPacks } from "@/lib/packs/ready-pdf-purchases";
import { getServerSession } from "@/lib/auth/server-session";
import { isPackPurchasable, packPreviewUrls } from "@/lib/packs/ready-pdf-packs";
import { metaDescription, pageSocial } from "@/lib/seo";
import { isStripeCheckoutEnabled } from "@/lib/payments/stripe";

export const dynamic = "force-dynamic";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ niveau?: string | string[] }>;
};

type Product = {
  slug: string;
  title: string;
  variants: PackVariant[];
  // Lot de tous les niveaux (prix réglé sur le groupe), null sinon.
  bundle: GroupBundleOffer | null;
};

function wantsBundle(niveau: string | string[] | undefined): boolean {
  const value = Array.isArray(niveau) ? niveau[0] : niveau;
  return value?.trim().toLowerCase() === BUNDLE_VARIANT_KEY;
}

// Fiche produit d'un groupe de niveaux, ou d'un pack seul.
// Un pack qui appartient à un groupe renvoie vers la fiche du groupe, au bon niveau.
async function loadProduct(slug: string): Promise<Product | { redirectTo: string } | null> {
  const group = await findVisibleReadyPdfPackGroupBySlug(slug);
  if (group) {
    const bundle = buildGroupBundleOffer(group);
    return {
      slug: group.slug,
      title: group.title,
      variants: variantsWithoutLegacyBundle(buildVariants(group.packs), bundle),
      bundle,
    };
  }

  const pack = await findVisibleReadyPdfPackBySlug(slug);
  if (!pack) return null;
  if (pack.group) {
    const siblings = await findVisibleReadyPdfPackGroupBySlug(pack.group.slug);
    const variant = siblings
      ? variantsWithoutLegacyBundle(
          buildVariants(siblings.packs),
          buildGroupBundleOffer(siblings),
        ).find((item) => item.pack.id === pack.id)
      : undefined;
    if (siblings) return { redirectTo: groupPageHref(siblings.slug, variant?.key) };
  }
  return { slug: pack.slug, title: pack.title, variants: buildVariants([pack]), bundle: null };
}

export async function generateMetadata({
  params,
  searchParams,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { niveau } = await searchParams;
  try {
    const product = await loadProduct(slug);
    if (!product || "redirectTo" in product) {
      return { title: "Pack introuvable", robots: { index: false, follow: false } };
    }
    const selected = pickVariant(product.variants, niveau);
    const cover = selected ? packPreviewUrls(selected.pack)[0] : undefined;
    const bundleLabel = product.bundle && wantsBundle(niveau) ? product.bundle.label : null;
    return pageSocial({
      title: bundleLabel
        ? `${product.title} (${bundleLabel})`
        : selected && product.variants.length > 1
          ? `${product.title} (${selected.label})`
          : product.title,
      description: metaDescription(
        selected?.pack.description ?? "",
        `${product.title}, PDF prêt à imprimer pour la maternelle.`,
      ),
      path: `/packs/pdf/${product.slug}`,
      images: cover ? [{ url: cover, alt: product.title }] : undefined,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture du pack impossible");
    return { title: "PDF prêts à imprimer", robots: { index: false, follow: false } };
  }
}

// Packs déjà achetés par la personne connectée (vide si pas connectée).
// Une erreur de lecture n'empêche pas d'afficher la fiche : le paiement revérifie.
async function ownedPacksForVisitor(): Promise<OwnedPacks | null> {
  try {
    const session = await getServerSession();
    if (!session) return null;
    return await listOwnedPacksForAccount(session.sub, session.email);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture des achats impossible");
    return null;
  }
}

export default async function ReadyPdfProductPage({ params, searchParams }: ProductPageProps) {
  const { slug } = await params;
  const { niveau } = await searchParams;

  let product: Awaited<ReturnType<typeof loadProduct>> = null;
  let unavailable = false;
  try {
    product = await loadProduct(slug);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture du pack impossible");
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
  if (!product) notFound();
  if ("redirectTo" in product) redirect(product.redirectTo);

  const selected = pickVariant(product.variants, niveau);
  if (!selected) notFound();
  const owned = await ownedPacksForVisitor();
  const variants = product.variants.map((variant) =>
    toPublicVariant(
      variant,
      packPreviewUrls(variant.pack),
      isPackPurchasable(variant.pack),
      ownsPack(owned, variant.pack.id),
    ),
  );
  let bundle = null;
  if (product.bundle) {
    const price = buyerBundlePrice({
      bundlePriceCents: product.bundle.priceCents,
      packs: product.bundle.packs,
      owned,
    });
    bundle = toPublicBundleOffer(product.bundle, product.slug, product.variants, packPreviewUrls, {
      priceCents: price.kind === "offer" ? price.priceCents : null,
      ownedPackIds: price.ownedPackIds,
    });
  }
  const initialKey = bundle && wantsBundle(niveau) ? bundle.key : selected.key;

  return (
    <CatalogueShell>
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
        <Link
          href="/packs#pdf-prets-titre"
          style={{ color: "#8662af", textDecoration: "none", fontWeight: 700 }}
        >
          PDF prêts à imprimer
        </Link>
        <span aria-hidden="true" style={{ color: "#94a3b8" }}>
          /
        </span>
        <span style={{ color: "#1c2857", fontWeight: 700 }}>{product.title}</span>
      </nav>
      <ReadyPdfProduct
        title={product.title}
        variants={variants}
        initialKey={initialKey}
        checkoutEnabled={isStripeCheckoutEnabled()}
        bundleSavingsCents={bundleSavingsCents(product.variants)}
        bundle={bundle}
      />
    </CatalogueShell>
  );
}
