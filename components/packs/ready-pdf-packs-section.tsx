import Link from "next/link";
import type { CSSProperties } from "react";

import {
  PackFilterBar,
  PackFilterEmpty,
  PackFilterItem,
  PackFilterProvider,
} from "@/components/packs/pack-search-filters";
import { PreviewCarousel } from "@/components/packs/preview-carousel";
import { ReadyPdfBuyButton, ReadyPdfOwnedActions } from "@/components/packs/ready-pdf-buy-button";
import { getServerSession } from "@/lib/auth/server-session";
import type { PackFilterInput } from "@/lib/packs/ready-pdf-pack-filter";
import {
  buildCatalogEntries,
  groupPageHref,
  groupPriceSummary,
  pickVariant,
  variantsBadge,
  type CatalogEntry,
  type PackVariant,
  type ReadyPdfPackGroupRef,
} from "@/lib/packs/ready-pdf-pack-groups";
import {
  PACK_SORTS,
  packsListingHref,
  parsePackSort,
  sortCatalogEntries,
  type PackSort,
} from "@/lib/packs/ready-pdf-pack-sort";
import { listVisibleReadyPdfPacks } from "@/lib/packs/ready-pdf-pack-store";
import {
  formatPackPrice,
  isPackPurchasable,
  packPreviewUrls,
  type ReadyPdfPack,
} from "@/lib/packs/ready-pdf-packs";
import { listOwnedPacksForAccount } from "@/lib/packs/ready-pdf-purchase-store";
import { isStripeCheckoutEnabled } from "@/lib/payments/stripe";

// Section "PDF prêts à imprimer" du catalogue.
// Les packs viennent de la base (gérés depuis /admin/pdf-prets), seuls les visibles sont listés.
// Les packs d'un même groupe de niveaux (PS, MS, GS) forment une seule carte
// qui mène à leur fiche produit. Les packs seuls s'affichent comme avant.
// Sans paiement actif (interrupteur PAYMENTS_ENABLED ou clé Stripe), les boutons
// restent sur « Bientôt disponible », y compris les cartes de groupes de niveaux.
export async function ReadyPdfPacksSection({
  tri,
  theme,
  achat,
  sessionId,
}: {
  tri?: string | null;
  theme?: string | null;
  achat?: string | null;
  sessionId?: string | null;
} = {}) {
  const sort: PackSort = parsePackSort(tri);
  let readyPdfPacks: ReadyPdfPack[];
  try {
    readyPdfPacks = await listVisibleReadyPdfPacks();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture des packs PDF impossible");
    return null;
  }
  if (readyPdfPacks.length === 0) return null;
  const checkoutEnabled = isStripeCheckoutEnabled();
  // Packs déjà achetés par la personne connectée : "Déjà acheté" au lieu du bouton.
  let owned = new Set<string>();
  try {
    const session = await getServerSession();
    if (session) {
      owned = new Set((await listOwnedPacksForAccount(session.sub, session.email)).keys());
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Lecture des achats impossible");
  }
  const entries = sortCatalogEntries(buildCatalogEntries(readyPdfPacks), sort);

  return (
    <section aria-labelledby="pdf-prets-titre" style={{ marginTop: "48px" }}>
      <header style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "720px" }}>
        <h2
          id="pdf-prets-titre"
          className="font-title text-3xl font-bold"
          style={{ color: "#1c2857", margin: 0 }}
        >
          PDF prêts à imprimer
        </h2>
        <p className="text-base leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
          Des packs complets, déjà mis en page, à télécharger et imprimer en A4.
        </p>
      </header>

      <PackFilterProvider>
        <div style={{ marginTop: "16px" }}>
          <PackFilterBar />
        </div>

        <nav
          aria-label="Trier les PDF"
          style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "16px" }}
        >
          {PACK_SORTS.map((option) => {
            const active = sort === option.value;
            return (
              <Link
                key={option.value}
                href={packsListingHref({ tri: option.value, theme, achat, sessionId })}
                aria-current={active ? "page" : undefined}
                className="font-bold text-sm"
                style={{
                  padding: "8px 14px",
                  borderRadius: "999px",
                  textDecoration: "none",
                  background: active ? "rgba(134,98,175,0.14)" : "white",
                  color: active ? "#6b4d91" : "#1c2857",
                  border: "1px solid rgba(134,98,175,0.22)",
                }}
              >
                {option.label}
              </Link>
            );
          })}
        </nav>

        <PackFilterEmpty items={entries.map(catalogFilterItem)} />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(240px, 100%), 1fr))",
            gap: "16px",
            marginTop: "20px",
          }}
        >
          {entries.map((entry) =>
            entry.kind === "pack" ? (
              <PackFilterItem key={entry.pack.slug} item={catalogFilterItem(entry)}>
                <PackCard
                  pack={entry.pack}
                  checkoutEnabled={checkoutEnabled}
                  owned={owned.has(entry.pack.id)}
                />
              </PackFilterItem>
            ) : (
              <PackFilterItem key={`groupe-${entry.group.slug}`} item={catalogFilterItem(entry)}>
                <GroupCard
                  group={entry.group}
                  variants={entry.variants}
                  checkoutEnabled={checkoutEnabled}
                />
              </PackFilterItem>
            ),
          )}
        </div>
      </PackFilterProvider>
    </section>
  );
}

// Champs utilisés par la recherche et le filtre de niveau, côté client.
function catalogFilterItem(entry: CatalogEntry): PackFilterInput {
  if (entry.kind === "pack") {
    return {
      title: entry.pack.title,
      theme: entry.pack.group?.title ?? entry.pack.title,
      description: entry.pack.description,
      levels: [entry.pack.level],
    };
  }
  return {
    title: entry.group.title,
    theme: entry.group.title,
    description: entry.variants.map((variant) => variant.pack.description).join(" "),
    levels: entry.variants
      .filter((variant) => !variant.bundle)
      .map((variant) => variant.shortLevel || variant.pack.level),
  };
}

const cardStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  background: "rgba(255,255,255,0.78)",
  border: "1px solid rgba(255,255,255,0.85)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  overflow: "hidden",
};

const cardBodyStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
  padding: "16px",
  flex: 1,
};

const cardFooterStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "8px",
  marginTop: "auto",
  paddingTop: "8px",
};

// Carte d'un pack seul (sans groupe de niveaux), identique à l'affichage d'origine.
function PackCard({
  pack,
  checkoutEnabled,
  owned = false,
}: {
  pack: ReadyPdfPack;
  checkoutEnabled: boolean;
  owned?: boolean;
}) {
  return (
    <article className="rounded-[16px]" style={cardStyle}>
      <div style={{ padding: "12px 12px 0" }}>
        <PreviewCarousel images={packPreviewUrls(pack)} label={`${pack.title} ${pack.level}`} />
      </div>
      <div style={cardBodyStyle}>
        <p className="text-xs font-bold" style={{ color: "#8662af", margin: 0 }}>
          PDF · {pack.level}
          {pack.pagesLabel ? ` · ${pack.pagesLabel}` : ""}
        </p>
        <h3 className="font-title text-xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          {pack.title}
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
          {pack.description}
        </p>
        <div style={cardFooterStyle}>
          <span className="font-bold text-lg" style={{ color: "#1c2857" }}>
            {formatPackPrice(pack.priceCents)}
          </span>
          {owned ? (
            <ReadyPdfOwnedActions />
          ) : (
            <ReadyPdfBuyButton
              slug={pack.slug}
              enabled={checkoutEnabled && isPackPurchasable(pack)}
              cartTitle={`${pack.title} (${pack.level})`}
              cartPriceCents={pack.priceCents}
            />
          )}
        </div>
      </div>
    </article>
  );
}

// Carte d'un groupe de niveaux : une seule carte pour PS, MS, GS, qui ouvre la fiche produit.
function GroupCard({
  group,
  variants,
  checkoutEnabled,
}: {
  group: ReadyPdfPackGroupRef;
  variants: PackVariant[];
  checkoutEnabled: boolean;
}) {
  const first = pickVariant(variants, null);
  if (!first) return null;
  const href = groupPageHref(group.slug);
  const badge = variantsBadge(variants);
  const price = groupPriceSummary(variants);
  const levelCount = variants.filter((variant) => !variant.bundle).length;
  return (
    <article className="rounded-[16px]" style={cardStyle}>
      <div style={{ padding: "12px 12px 0" }}>
        <PreviewCarousel images={packPreviewUrls(first.pack)} label={group.title} />
      </div>
      <div style={cardBodyStyle}>
        <p
          className="text-xs font-bold"
          style={{
            color: "#8662af",
            margin: 0,
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            alignItems: "center",
          }}
        >
          PDF
          {badge ? (
            <span
              aria-label={`Existe en ${levelCount} niveaux : ${badge}`}
              style={{
                padding: "2px 8px",
                borderRadius: "999px",
                background: "rgba(134,98,175,0.12)",
                color: "#6b4d91",
              }}
            >
              {badge}
            </span>
          ) : null}
          {first.pack.pagesLabel ? <span>{first.pack.pagesLabel}</span> : null}
        </p>
        <h3 className="font-title text-xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          <Link href={href} style={{ color: "inherit", textDecoration: "none" }}>
            {group.title}
          </Link>
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
          {levelCount > 1
            ? `Le même thème en ${levelCount} niveaux de difficulté. Choisis le niveau de ta classe.`
            : first.pack.description}
        </p>
        <div style={cardFooterStyle}>
          <span className="font-bold text-lg" style={{ color: "#1c2857" }}>
            {price.from ? `Dès ${formatPackPrice(price.cents)}` : formatPackPrice(price.cents)}
          </span>
          {checkoutEnabled ? (
            <Link
              href={href}
              className="font-bold text-sm"
              style={{
                padding: "8px 14px",
                borderRadius: "999px",
                background: "#8662af",
                color: "white",
                textDecoration: "none",
              }}
            >
              Choisir le niveau
            </Link>
          ) : (
            <ReadyPdfBuyButton enabled={false} />
          )}
        </div>
      </div>
    </article>
  );
}
