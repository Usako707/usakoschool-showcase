"use client";

import Image from "next/image";
import type { CSSProperties } from "react";

import { isCatalogueAssetUrl } from "@/lib/catalogue-assets";
import { resolvePackCoverUrl } from "@/lib/packs/covers";
import { resourceThemeLabel } from "@/lib/packs/theme-label";

export type PackCollectionItem = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  level: string;
  subject: string;
  theme: string;
  status: string;
  isReadyMade: boolean;
  forkedFrom?: { id: string; title: string } | null;
  itemCount: number;
  updatedAt: string;
  /** Aperçus déjà stockés (8 max), dans l'ordre des mots. */
  coverPreviews?: string[];
};

type CreateForm = {
  title: string;
  description: string;
  level: string;
  subject: string;
  theme: string;
  status: string;
};

type PackCollectionProps = {
  readyMadePacks: PackCollectionItem[];
  personalPacks: PackCollectionItem[];
  isLoadingPacks: boolean;
  status: string;
  isCreateFormOpen: boolean;
  setIsCreateFormOpen: (open: boolean) => void;
  createForm: CreateForm;
  setCreateForm: (updater: (previous: CreateForm) => CreateForm) => void;
  subjects: string[];
  levelOptions: string[];
  themeOptions: string[];
  statusOptions: string[];
  statusLabel: (status: string) => string;
  isCreatingPack: boolean;
  onCreatePack: () => void;
  onOpenPack: (packId: string) => void;
  onRefresh: () => void;
  search: string;
  setSearch: (value: string) => void;
};

const creamCard: CSSProperties = {
  background: "rgba(255, 252, 245, 0.92)",
  border: "1px solid rgba(232, 214, 180, 0.85)",
  boxShadow: "0 2px 12px rgba(29, 47, 106, 0.06)",
};

function wordCountLabel(count: number) {
  return count <= 1 ? `${count} mot` : `${count} mots`;
}

const MOSAIC_LIMIT = 8;

function mosaicFrame(count: number): CSSProperties {
  if (count <= 1) {
    return { gridTemplateColumns: "1fr", gridTemplateRows: "1fr" };
  }

  if (count === 2) {
    return { gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr" };
  }

  if (count <= 4) {
    return { gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr" };
  }

  if (count === 5) {
    return { gridTemplateColumns: "repeat(6, 1fr)", gridTemplateRows: "1fr 1fr" };
  }

  if (count === 6) {
    return { gridTemplateColumns: "repeat(3, 1fr)", gridTemplateRows: "1fr 1fr" };
  }

  if (count === 7) {
    return { gridTemplateColumns: "repeat(12, 1fr)", gridTemplateRows: "1fr 1fr" };
  }

  return { gridTemplateColumns: "repeat(4, 1fr)", gridTemplateRows: "1fr 1fr" };
}

function mosaicCellPlacement(count: number, index: number): CSSProperties {
  if (count <= 1) {
    return { gridColumn: "1 / -1", gridRow: "1" };
  }

  if (count === 2) {
    return { gridColumn: `${index + 1} / span 1`, gridRow: "1" };
  }

  if (count === 3) {
    if (index < 2) {
      return { gridColumn: `${index + 1} / span 1`, gridRow: "1" };
    }

    return { gridColumn: "1 / -1", gridRow: "2" };
  }

  if (count === 4) {
    return {
      gridColumn: `${(index % 2) + 1} / span 1`,
      gridRow: index < 2 ? "1" : "2",
    };
  }

  if (count === 5) {
    if (index < 3) {
      return { gridColumn: `${index * 2 + 1} / span 2`, gridRow: "1" };
    }

    return { gridColumn: `${(index - 3) * 3 + 1} / span 3`, gridRow: "2" };
  }

  if (count === 6) {
    return {
      gridColumn: `${(index % 3) + 1} / span 1`,
      gridRow: index < 3 ? "1" : "2",
    };
  }

  if (count === 7) {
    if (index < 4) {
      return { gridColumn: `${index * 3 + 1} / span 3`, gridRow: "1" };
    }

    return { gridColumn: `${(index - 4) * 4 + 1} / span 4`, gridRow: "2" };
  }

  return {
    gridColumn: `${(index % 4) + 1} / span 1`,
    gridRow: index < 4 ? "1" : "2",
  };
}

function PackCover({ pack }: { pack: PackCollectionItem }) {
  const designedCoverUrl = pack.isReadyMade ? resolvePackCoverUrl(pack) : null;
  const mosaicUrls = (pack.coverPreviews ?? []).filter(Boolean).slice(0, MOSAIC_LIMIT);
  const showMosaic = !designedCoverUrl && !pack.isReadyMade && mosaicUrls.length > 0;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 10",
        background:
          designedCoverUrl || showMosaic
            ? "#f3e9d8"
            : "linear-gradient(145deg, rgba(134,98,175,0.18), rgba(247,201,72,0.22))",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      {designedCoverUrl ? (
        <Image
          src={designedCoverUrl}
          alt=""
          fill
          sizes="320px"
          style={{ objectFit: "cover" }}
        />
      ) : showMosaic ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            gap: "2px",
            ...mosaicFrame(mosaicUrls.length),
          }}
        >
          {mosaicUrls.map((url, index) => (
            <div
              key={`${url}-${index}`}
              style={{
                position: "relative",
                minWidth: 0,
                minHeight: 0,
                overflow: "hidden",
                background: "#f3e9d8",
                ...mosaicCellPlacement(mosaicUrls.length, index),
              }}
            >
              {isCatalogueAssetUrl(url) ? (
                <Image src={url} alt="" fill sizes="160px" style={{ objectFit: "cover" }} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu privé, hors optimiseur Next
                <img
                  src={url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PackCard({
  pack,
  onOpen,
}: {
  pack: PackCollectionItem;
  onOpen: (packId: string) => void;
}) {
  const badge = pack.isReadyMade
    ? { label: "Prêt", background: "rgba(99,198,168,0.2)", color: "#2d9c7a" }
    : { label: "Perso", background: "rgba(134,98,175,0.16)", color: "#6b4d91" };

  return (
    <article
      className="rounded-[18px]"
      style={{
        ...creamCard,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        height: "100%",
        minHeight: "100%",
        width: "100%",
      }}
    >
      <PackCover pack={pack} />

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          padding: "14px 16px 16px",
          flex: "1 1 auto",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
          <h3
            className="font-title font-bold text-base"
            style={{ color: "#1c2857", margin: 0, lineHeight: 1.25, flex: "1 1 auto", minWidth: 0 }}
          >
            {pack.title}
          </h3>
          <span
            className="text-xs font-semibold rounded-full whitespace-nowrap"
            style={{ padding: "3px 10px", background: badge.background, color: badge.color }}
          >
            {badge.label}
          </span>
        </div>

        <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
          {pack.subject} · {pack.level}
        </p>
        {pack.forkedFrom?.title ? (
          <p className="text-xs" style={{ color: "#6b4d91", margin: 0 }}>
            À partir de « {pack.forkedFrom.title} »
          </p>
        ) : null}
        <p className="text-xs" style={{ color: "#94a3b8", margin: 0 }}>
          {wordCountLabel(pack.itemCount)}
        </p>

        <div style={{ marginTop: "auto", paddingTop: "4px" }}>
          <button
            type="button"
            className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors w-full"
            style={{
              background: "linear-gradient(135deg, #8662af, #6b4d91)",
              padding: "10px 16px",
              border: "none",
            }}
            onClick={() => onOpen(pack.id)}
          >
            Ouvrir
          </button>
        </div>
      </div>
    </article>
  );
}

function PackGrid({
  packs,
  onOpen,
  emptyMessage,
}: {
  packs: PackCollectionItem[];
  onOpen: (packId: string) => void;
  emptyMessage: string;
}) {
  if (packs.length === 0) {
    return (
      <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
        {emptyMessage}
      </p>
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
        gap: "16px",
        alignItems: "stretch",
      }}
    >
      {packs.map((pack) => (
        <div key={pack.id} style={{ display: "flex", height: "100%", width: "100%", minWidth: 0 }}>
          <PackCard pack={pack} onOpen={onOpen} />
        </div>
      ))}
    </div>
  );
}

export function PackCollection(props: PackCollectionProps) {
  const {
    readyMadePacks,
    personalPacks,
    isLoadingPacks,
    status,
    isCreateFormOpen,
    setIsCreateFormOpen,
    createForm,
    setCreateForm,
    subjects,
    levelOptions,
    themeOptions,
    statusOptions,
    statusLabel,
    isCreatingPack,
    onCreatePack,
    onOpenPack,
    onRefresh,
    search,
    setSearch,
  } = props;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
            Packs
          </h1>
          <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
            Ouvre un pack prêt ou crée le tien, puis continue dans l&apos;Atelier.
          </p>
        </div>

        {!isCreateFormOpen ? (
          <button
            type="button"
            className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors"
            style={{
              background: "linear-gradient(135deg, #8662af, #6b4d91)",
              padding: "8px 14px",
              border: "none",
              whiteSpace: "nowrap",
            }}
            onClick={() => setIsCreateFormOpen(true)}
          >
            + Nouveau
          </button>
        ) : null}
      </div>

      {status ? (
        <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
          {status}
        </p>
      ) : null}

      {isCreateFormOpen ? (
        <div
          className="rounded-[16px]"
          style={{ ...creamCard, padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", margin: 0 }}>
              Nouveau pack
            </h2>
            <button
              type="button"
              className="text-sm font-semibold cursor-pointer"
              style={{ background: "transparent", border: "none", color: "#6b4d91" }}
              onClick={() => setIsCreateFormOpen(false)}
            >
              Fermer
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="pack-title" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
              Titre
            </label>
            <input
              id="pack-title"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
              style={{ color: "#1c2857" }}
              value={createForm.title}
              onChange={(event) => setCreateForm((previous) => ({ ...previous, title: event.target.value }))}
              placeholder="Pack Maison - Maternelle"
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label htmlFor="pack-description" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
              Description
            </label>
            <textarea
              id="pack-description"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
              style={{ color: "#1c2857" }}
              rows={2}
              value={createForm.description}
              onChange={(event) => setCreateForm((previous) => ({ ...previous, description: event.target.value }))}
              placeholder="Objectif pédagogique du pack..."
            />
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="pack-level" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                Niveau
              </label>
              <select
                id="pack-level"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
                style={{ color: "#1c2857" }}
                value={createForm.level}
                onChange={(event) => setCreateForm((previous) => ({ ...previous, level: event.target.value }))}
              >
                {levelOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="pack-subject" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                Matière
              </label>
              <select
                id="pack-subject"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
                style={{ color: "#1c2857" }}
                value={createForm.subject}
                onChange={(event) => setCreateForm((previous) => ({ ...previous, subject: event.target.value }))}
              >
                {subjects.length === 0 ? (
                  <option value="" disabled>
                    Aucune matière disponible
                  </option>
                ) : null}
                {subjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="pack-theme" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                Thème
              </label>
              <select
                id="pack-theme"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
                style={{ color: "#1c2857" }}
                value={createForm.theme}
                onChange={(event) => setCreateForm((previous) => ({ ...previous, theme: event.target.value }))}
              >
                {createForm.theme === "Fantasy" ? (
                  <option value="Fantasy" hidden>
                    {resourceThemeLabel("Fantasy")}
                  </option>
                ) : null}
                {themeOptions
                  .filter((option) => option !== "Fantasy")
                  .map((option) => (
                    <option key={option} value={option}>
                      {resourceThemeLabel(option)}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 120px" }}>
              <label htmlFor="pack-status" className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#94a3b8" }}>
                Statut
              </label>
              <select
                id="pack-status"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
                style={{ color: "#1c2857" }}
                value={createForm.status}
                onChange={(event) => setCreateForm((previous) => ({ ...previous, status: event.target.value }))}
              >
                {statusOptions.map((option) => (
                  <option key={option} value={option}>
                    {statusLabel(option)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer transition-colors disabled:opacity-60"
              style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "10px 20px", border: "none" }}
              disabled={isCreatingPack}
              onClick={onCreatePack}
            >
              {isCreatingPack ? "Création..." : "Créer le pack"}
            </button>
            <button
              type="button"
              className="rounded-xl text-sm font-semibold cursor-pointer transition-colors"
              style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 20px", border: "none" }}
              onClick={() => setIsCreateFormOpen(false)}
            >
              Annuler
            </button>
          </div>
        </div>
      ) : null}

      <div
        className="rounded-[16px]"
        style={{
          ...creamCard,
          padding: "14px 16px",
          display: "flex",
          gap: "10px",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
          style={{ color: "#1c2857", flex: "1 1 220px", minWidth: "180px" }}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher un pack..."
          aria-label="Rechercher un pack"
        />
        <button
          type="button"
          className="rounded-xl text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60"
          style={{ background: "rgba(134,98,175,0.1)", color: "#6b4d91", padding: "10px 16px", border: "none" }}
          onClick={onRefresh}
          disabled={isLoadingPacks}
        >
          {isLoadingPacks ? "Chargement..." : "Actualiser"}
        </button>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", margin: 0 }}>
            Packs prêts
          </h2>
          <p className="text-xs" style={{ color: "#64748b", marginTop: "4px" }}>
            Thèmes catalogue prêts à ouvrir et à imprimer. Une modification crée ta version dans Mes packs.
          </p>
        </div>
        <PackGrid
          packs={readyMadePacks}
          onOpen={onOpenPack}
          emptyMessage={isLoadingPacks ? "Chargement des packs prêts..." : "Aucun pack prêt pour le moment."}
        />
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857", margin: 0 }}>
            Mes packs
          </h2>
          <p className="text-xs" style={{ color: "#64748b", marginTop: "4px" }}>
            Tes packs personnels. Crée-en un avec + Nouveau, ou personnalise un préfait : ta version arrive ici.
          </p>
        </div>
        <PackGrid
          packs={personalPacks}
          onOpen={onOpenPack}
          emptyMessage={
            isLoadingPacks
              ? "Chargement de tes packs..."
              : "Aucun pack perso pour le moment. Crée-en un, ou ouvre un pack prêt ci-dessus."
          }
        />
      </section>
    </div>
  );
}
