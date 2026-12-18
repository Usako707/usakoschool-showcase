"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import {
  PACK_LEVEL_FILTERS,
  UPCOMING_PACK_LEVELS,
  packMatchesFilters,
  type PackFilterInput,
  type PackLevelFilter,
} from "@/lib/packs/ready-pdf-pack-filter";

const inputStyle = {
  width: "100%",
  maxWidth: "420px",
  padding: "10px 16px",
  borderRadius: "999px",
  border: "1px solid rgba(134,98,175,0.22)",
  background: "white",
  color: "#1c2857",
  fontSize: "15px",
  outline: "none",
  boxShadow: "0 1px 4px rgba(29,47,106,0.04)",
} as const;

function chipStyle(active: boolean) {
  return {
    padding: "8px 14px",
    borderRadius: "999px",
    background: active ? "rgba(134,98,175,0.14)" : "white",
    color: active ? "#6b4d91" : "#1c2857",
    border: "1px solid rgba(134,98,175,0.22)",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "14px",
  } as const;
}

export function PackSearchFilters({
  query,
  onQueryChange,
  level,
  onLevelChange,
  placeholder = "Rechercher par mot…",
  searchLabel = "Rechercher un pack",
  levelLabel = "Filtrer par niveau",
}: {
  query: string;
  onQueryChange: (value: string) => void;
  level: PackLevelFilter;
  onLevelChange: (value: PackLevelFilter) => void;
  placeholder?: string;
  searchLabel?: string;
  levelLabel?: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <span className="font-bold text-xs uppercase tracking-widest" style={{ color: "#8662af" }}>
          {searchLabel}
        </span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          style={inputStyle}
        />
      </label>
      <div
        role="group"
        aria-label={levelLabel}
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}
      >
        {PACK_LEVEL_FILTERS.map((option) => {
          const active = level === option.value;
          return (
            <button
              key={option.label}
              type="button"
              className="font-bold text-sm"
              aria-pressed={active}
              onClick={() => onLevelChange(option.value)}
              style={chipStyle(active)}
            >
              {option.label}
            </button>
          );
        })}
        {UPCOMING_PACK_LEVELS.map((level) => (
          <span
            key={level}
            aria-disabled="true"
            title={`${level} : bientôt disponible`}
            className="font-bold text-sm"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 8px 7px 14px",
              borderRadius: "999px",
              background: "rgba(148,163,184,0.10)",
              color: "#94a3b8",
              border: "1px dashed rgba(148,163,184,0.55)",
              cursor: "not-allowed",
              userSelect: "none",
            }}
          >
            <span>{level}</span>
            <span
              style={{
                borderRadius: "999px",
                padding: "2px 7px",
                fontSize: "10px",
                fontWeight: 700,
                color: "#6b4d91",
                background: "rgba(134,98,175,0.12)",
                whiteSpace: "nowrap",
              }}
            >
              Bientôt disponible
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

type PackFilterContextValue = {
  query: string;
  setQuery: (value: string) => void;
  level: PackLevelFilter;
  setLevel: (value: PackLevelFilter) => void;
};

const PackFilterContext = createContext<PackFilterContextValue | null>(null);

function usePackFilter(): PackFilterContextValue {
  const value = useContext(PackFilterContext);
  if (!value) {
    throw new Error("Filtre des packs indisponible.");
  }
  return value;
}

export function PackFilterProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<PackLevelFilter>("");
  const value = useMemo(() => ({ query, setQuery, level, setLevel }), [query, level]);
  return <PackFilterContext.Provider value={value}>{children}</PackFilterContext.Provider>;
}

export function PackFilterBar() {
  const { query, setQuery, level, setLevel } = usePackFilter();
  return (
    <PackSearchFilters
      query={query}
      onQueryChange={setQuery}
      level={level}
      onLevelChange={setLevel}
    />
  );
}

export function PackFilterItem({ item, children }: { item: PackFilterInput; children: ReactNode }) {
  const { query, level } = usePackFilter();
  if (!packMatchesFilters(item, query, level)) return null;
  return children;
}

export function PackFilterEmpty({
  items,
  message = "Aucun pack trouvé",
}: {
  items: readonly PackFilterInput[];
  message?: string;
}) {
  const { query, level } = usePackFilter();
  const any = items.some((item) => packMatchesFilters(item, query, level));
  if (any) return null;
  return (
    <p role="status" style={{ color: "#64748b", margin: "16px 0 0" }}>
      {message}
    </p>
  );
}
