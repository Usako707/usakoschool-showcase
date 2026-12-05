"use client";

import { useState } from "react";

import { PreviewCarousel } from "@/components/packs/preview-carousel";
import { ReadyPdfBuyButton, ReadyPdfOwnedActions } from "@/components/packs/ready-pdf-buy-button";
import type { PublicBundleOffer, PublicPackVariant } from "@/lib/packs/ready-pdf-pack-groups";
import { formatPackPrice } from "@/lib/packs/ready-pdf-packs";

type ReadyPdfProductProps = {
  title: string;
  variants: PublicPackVariant[];
  initialKey: string;
  checkoutEnabled: boolean;
  // Économie de l'ancien lot (pack séparé), en centimes (null : pas de lot ou pas calculable).
  bundleSavingsCents: number | null;
  // Lot de tous les niveaux réglé sur le groupe (null : pas de lot).
  bundle?: PublicBundleOffer | null;
};

type Tile = {
  key: string;
  label: string;
  cover: string | undefined;
  priceCents: number | null;
  savingCents: number | null;
  owned: boolean;
};

// "le pack PS" ou "les packs PS et MS".
function ownedLevelsText(levels: readonly string[]): string {
  if (levels.length === 1) return `le pack ${levels[0]}`;
  return `les packs ${levels.slice(0, -1).join(", ")} et ${levels[levels.length - 1]}`;
}

// Fiche produit d'un pack PDF prêt à imprimer, avec une vignette par niveau.
// Cliquer une vignette change l'aperçu, la description, le prix et le bouton
// sans quitter la page, et met l'adresse à jour (?niveau=ms) pour la partager.
export function ReadyPdfProduct({
  title,
  variants,
  initialKey,
  checkoutEnabled,
  bundleSavingsCents,
  bundle = null,
}: ReadyPdfProductProps) {
  const [selectedKey, setSelectedKey] = useState(initialKey);
  const bundleSelected = bundle !== null && selectedKey === bundle.key;
  const selected = variants.find((variant) => variant.key === selectedKey) ?? variants[0];
  if (!selected) return null;
  const grouped = variants.length > 1 || bundle !== null;
  const levelCount = variants.filter((variant) => !variant.bundle).length;
  const tiles: Tile[] = variants.map((variant) => ({
    key: variant.key,
    label: variant.label,
    cover: variant.previews[0],
    priceCents: variant.priceCents,
    savingCents: variant.bundle && !variant.owned ? bundleSavingsCents : null,
    owned: variant.owned,
  }));
  if (bundle) {
    tiles.push({
      key: bundle.key,
      label: bundle.label,
      cover: bundle.previews[0],
      priceCents: bundle.buyerPriceCents,
      savingCents: bundle.ownedLevels.length > 0 ? null : bundle.savingCents,
      owned: bundle.allOwned,
    });
  }
  const activeKey = bundleSelected ? bundle.key : selected.key;

  function choose(key: string) {
    setSelectedKey(key);
    const url = new URL(window.location.href);
    url.searchParams.set("niveau", key);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
        gap: "28px",
        marginTop: "20px",
        alignItems: "start",
      }}
    >
      <div style={{ maxWidth: "520px", width: "100%" }}>
        <PreviewCarousel
          key={activeKey}
          images={bundleSelected ? bundle.previews : selected.previews}
          label={`${title} ${bundleSelected ? bundle.label : selected.label}`}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
        <p
          className="font-bold text-xs uppercase tracking-widest"
          style={{ color: "#8662af", margin: 0 }}
        >
          {bundleSelected ? (
            <>PDF · {bundle.includes.length} niveaux</>
          ) : (
            <>
              PDF · {selected.level}
              {selected.pagesLabel ? ` · ${selected.pagesLabel}` : ""}
            </>
          )}
        </p>
        <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
          {title}
        </h1>
        {grouped ? (
          <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
            Niveau choisi : <strong>{bundleSelected ? bundle.label : selected.label}</strong>
          </p>
        ) : null}

        {grouped ? (
          <div
            role="group"
            aria-label="Choisir le niveau"
            style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}
          >
            {tiles.map((variant) => {
              const active = variant.key === activeKey;
              const cover = variant.cover;
              return (
                <button
                  key={variant.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(variant.key)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "6px",
                    width: "124px",
                    padding: "8px",
                    borderRadius: "12px",
                    border: active ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.25)",
                    background: active ? "rgba(134,98,175,0.10)" : "white",
                    boxShadow: active ? "0 0 0 3px rgba(134,98,175,0.18)" : "none",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={cover}
                      alt=""
                      loading="lazy"
                      style={{
                        width: "64px",
                        height: "64px",
                        objectFit: "contain",
                        background: "#f8f6fc",
                        borderRadius: "8px",
                      }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      style={{
                        width: "64px",
                        height: "64px",
                        background: "#f8f6fc",
                        borderRadius: "8px",
                      }}
                    />
                  )}
                  <span
                    className="text-xs font-bold"
                    style={{ color: "#1c2857", lineHeight: 1.25 }}
                  >
                    {variant.label}
                  </span>
                  {variant.owned ? (
                    <span className="text-xs" style={{ color: "#15803d", fontWeight: 700 }}>
                      ✓ Déjà acheté
                    </span>
                  ) : (
                    <span className="text-xs" style={{ color: "#6b4d91", fontWeight: 700 }}>
                      {formatPackPrice(variant.priceCents)}
                    </span>
                  )}
                  {variant.savingCents !== null ? (
                    <span
                      style={{
                        color: "#15803d",
                        fontWeight: 700,
                        fontSize: "11px",
                        lineHeight: 1.2,
                      }}
                    >
                      Économie : {formatPackPrice(variant.savingCents)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {bundleSelected ? (
          <p className="text-base leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
            Tous les niveaux du thème en un seul achat : {bundle.includes.join(", ")}. Après le
            paiement, tu télécharges les PDF de chaque niveau, comme pour un pack acheté seul.
          </p>
        ) : (
          <p className="text-base leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
            {selected.description}
          </p>
        )}
        {grouped && levelCount > 1 && !bundleSelected ? (
          <p className="text-sm leading-relaxed" style={{ color: "#64748b", margin: 0 }}>
            Ce pack existe en {levelCount} niveaux : même thème et mêmes types d&apos;exercices,
            avec une difficulté adaptée à chaque niveau.
          </p>
        ) : null}

        {bundleSelected && bundle.allOwned ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
              Tu as déjà tous les niveaux de ce lot.
            </p>
            <ReadyPdfOwnedActions large />
          </div>
        ) : bundleSelected && bundle.ownedLevels.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
              <span className="text-base" style={{ color: "#64748b" }}>
                <s>{formatPackPrice(bundle.priceCents)}</s>
              </span>
              <span className="font-bold text-2xl" style={{ color: "#1c2857" }}>
                Ton prix : {formatPackPrice(bundle.buyerPriceCents)}
              </span>
              <ReadyPdfBuyButton
                key={`lot-${bundle.groupSlug}`}
                groupSlug={bundle.groupSlug}
                enabled={checkoutEnabled}
                label="Compléter le lot"
                large
                cartTitle={`${title} (${bundle.label})`}
                cartPriceCents={bundle.buyerPriceCents}
              />
            </div>
            <p className="text-sm" style={{ color: "#15803d", margin: 0, fontWeight: 700 }}>
              Tu as déjà {ownedLevelsText(bundle.ownedLevels)} :{" "}
              {bundle.ownedLevels.length > 1 ? "leur prix est déduit" : "son prix est déduit"} du
              lot.
            </p>
          </div>
        ) : bundleSelected ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
              <span className="font-bold text-2xl" style={{ color: "#1c2857" }}>
                {formatPackPrice(bundle.priceCents)}
              </span>
              {bundle.savingCents !== null && bundle.separateTotalCents !== null ? (
                <span className="text-sm" style={{ color: "#64748b" }}>
                  au lieu de <s>{formatPackPrice(bundle.separateTotalCents)}</s>{" "}
                  <strong style={{ color: "#15803d" }}>
                    (économie : {formatPackPrice(bundle.savingCents)})
                  </strong>
                </span>
              ) : null}
              <ReadyPdfBuyButton
                key={`lot-${bundle.groupSlug}`}
                groupSlug={bundle.groupSlug}
                enabled={checkoutEnabled}
                label={`Acheter (${bundle.label})`}
                large
                cartTitle={`${title} (${bundle.label})`}
                cartPriceCents={bundle.buyerPriceCents}
              />
            </div>
            {bundle.pdfCount > 1 ? (
              <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                {bundle.pdfCount} PDF à télécharger.
              </p>
            ) : null}
          </>
        ) : selected.owned ? (
          <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
            <span className="font-bold text-2xl" style={{ color: "#1c2857" }}>
              {formatPackPrice(selected.priceCents)}
            </span>
            <ReadyPdfOwnedActions large />
          </div>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
              <span className="font-bold text-2xl" style={{ color: "#1c2857" }}>
                {formatPackPrice(selected.priceCents)}
              </span>
              <ReadyPdfBuyButton
                key={selected.slug}
                slug={selected.slug}
                enabled={checkoutEnabled && selected.purchasable}
                label={grouped ? `Acheter (${selected.label})` : "Acheter"}
                large
                cartTitle={`${title} (${selected.label})`}
                cartPriceCents={selected.priceCents}
              />
            </div>
            {selected.pdfCount > 1 ? (
              <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
                {selected.pdfCount} PDF à télécharger.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
