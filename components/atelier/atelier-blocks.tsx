import Link from "next/link";

import { ACCESS_LABELS, HOME_BLOCKS, type AtelierAccess } from "@/lib/navigation/atelier-nav";

const cardStyle = {
  background: "rgba(255,255,255,0.7)",
  border: "1px solid rgba(255,255,255,0.8)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  padding: "20px",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: "10px",
  height: "100%",
} as const;

function accessBadgeStyle(access: AtelierAccess) {
  const mixed = access === "mixed";
  return {
    alignSelf: "flex-start",
    borderRadius: "999px",
    padding: "3px 10px",
    fontSize: "11px",
    fontWeight: 700,
    color: mixed ? "#6b4d91" : "#1f7a5c",
    background: mixed ? "rgba(134,98,175,0.12)" : "rgba(45,156,122,0.12)",
  } as const;
}

// Les 3 blocs de l'accueil et de la page /teacher : une seule source, lib/navigation/atelier-nav.ts.
export function AtelierBlocks() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "40px" }}>
      {HOME_BLOCKS.map((block) => (
        <section
          key={block.id}
          aria-labelledby={`bloc-${block.id}`}
          style={{ display: "flex", flexDirection: "column", gap: "16px" }}
        >
          <div>
            <h2
              id={`bloc-${block.id}`}
              className="font-title text-2xl font-bold"
              style={{ color: "#1c2857" }}
            >
              {block.title}
            </h2>
            <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
              {block.intro}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {block.entries.map((entry) => (
              <article key={entry.href} className="rounded-[16px] min-w-0" style={cardStyle}>
                <Link
                  href={entry.href}
                  className="flex flex-col gap-2 min-w-0 no-underline"
                  style={{ color: "inherit" }}
                >
                  <span className="text-3xl" aria-hidden="true">
                    {entry.icon}
                  </span>
                  <h3 className="font-title font-bold" style={{ color: "#1c2857" }}>
                    {entry.label}
                  </h3>
                  <p className="text-sm leading-relaxed" style={{ color: "#64748b" }}>
                    {entry.description}
                  </p>
                </Link>
                <span style={accessBadgeStyle(entry.access)}>{ACCESS_LABELS[entry.access]}</span>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
