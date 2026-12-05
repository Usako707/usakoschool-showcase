import Image from "next/image";
import Link from "next/link";
import { useId, type CSSProperties, type ReactNode } from "react";

import type { PublicPackPreview } from "@/lib/packs/public-catalogue";

type Preview = PublicPackPreview;

const shellStyle: CSSProperties = {
  background:
    "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
  backdropFilter: "blur(8px)",
  border: "1px solid rgba(255,255,255,0.6)",
  boxShadow: "0 4px 32px rgba(29,47,106,0.10)",
  padding: "clamp(24px, 6vw, 40px) clamp(16px, 5vw, 32px)",
  overflow: "hidden",
};

export function CatalogueShell({ children }: { children: ReactNode }) {
  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div className="rounded-[24px]" style={shellStyle}>
        {children}
      </div>
    </main>
  );
}

function cardCellStyle(count: number, index: number): CSSProperties {
  if (count <= 1) {
    return { gridColumn: "1 / -1", gridRow: "1 / -1" };
  }

  if (count === 2) {
    return { gridRow: "1 / -1" };
  }

  if (count === 3 && index === 2) {
    return { gridColumn: "1 / -1" };
  }

  return {};
}

function displayLabel(label: string) {
  if (!label) {
    return label;
  }

  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

function ShapeGlyph({ shape }: { shape: string }) {
  const fill = "#8662af";
  const crescentMaskId = `croissant${useId().replace(/:/g, "")}`;

  switch (shape) {
    case "cercle":
      return <circle cx="32" cy="32" r="18" fill={fill} />;
    case "carre":
      return <rect x="16" y="16" width="32" height="32" fill={fill} />;
    case "triangle":
      return <polygon points="32,12 54,50 10,50" fill={fill} />;
    case "rectangle":
      return <rect x="8" y="20" width="48" height="24" fill={fill} />;
    case "ovale":
      return <ellipse cx="32" cy="32" rx="22" ry="14" fill={fill} />;
    case "losange":
      return <polygon points="32,8 54,32 32,56 10,32" fill={fill} />;
    case "trapeze":
      return <polygon points="16,46 48,46 56,18 8,18" fill={fill} />;
    case "pentagone":
      return <polygon points="32,8 54,26 46,52 18,52 10,26" fill={fill} />;
    case "etoile":
      return (
        <polygon points="32,6 38,24 58,24 42,36 48,54 32,44 16,54 22,36 6,24 26,24" fill={fill} />
      );
    case "coeur":
      return (
        <path
          d="M32 54C14 40 8 28 14 18c6-8 16-6 18 2 2-8 12-10 18-2 6 10 0 22-18 36z"
          fill={fill}
        />
      );
    case "croissant":
      return (
        <g>
          <mask id={crescentMaskId}>
            <rect width="64" height="64" fill="white" />
            <circle cx="40" cy="32" r="14" fill="black" />
          </mask>
          <circle cx="28" cy="32" r="16" fill={fill} mask={`url(#${crescentMaskId})`} />
        </g>
      );
    case "croix":
      return <path d="M26 8h12v18h18v12H38v18H26V38H8V26h18V8z" fill={fill} />;
    case "hexagone":
      return <polygon points="32,8 52,20 52,44 32,56 12,44 12,20" fill={fill} />;
    case "octogone":
      return <polygon points="22,8 42,8 56,22 56,42 42,56 22,56 8,42 8,22" fill={fill} />;
    case "demicercle":
      return <path d="M10 40a22 22 0 0 1 44 0z" fill={fill} />;
    case "fleche":
      return <polygon points="8,26 34,26 34,14 56,32 34,50 34,38 8,38" fill={fill} />;
    default:
      return <circle cx="32" cy="32" r="16" fill={fill} />;
  }
}

function PreviewTile({ preview, sizes }: { preview: Preview; sizes: string }) {
  if (preview.imageUrl) {
    return (
      <Image
        src={preview.imageUrl}
        alt={preview.alt}
        fill
        sizes={sizes}
        style={{ objectFit: "cover" }}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={preview.alt}
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        background: "#fffdf8",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: preview.color ?? "linear-gradient(160deg, #f7f1ff, #fff6d8)",
          borderBottom: "1px solid rgba(28,40,87,0.08)",
        }}
      >
        {preview.shape ? (
          <svg viewBox="0 0 64 64" width="70%" height="70%" aria-hidden="true">
            <ShapeGlyph shape={preview.shape} />
          </svg>
        ) : null}
      </div>
      <span
        aria-hidden="true"
        style={{
          flexShrink: 0,
          padding: "4px 6px",
          textAlign: "center",
          fontSize: "12px",
          fontWeight: 700,
          color: "#1c2857",
          lineHeight: 1.2,
        }}
      >
        {displayLabel(preview.label)}
      </span>
    </div>
  );
}

export function PackPreviewGrid({
  previews,
  variant,
}: {
  previews: Preview[];
  variant: "card" | "detail";
}) {
  if (previews.length === 0) {
    return (
      <div
        style={{
          aspectRatio: variant === "card" ? "16 / 10" : undefined,
          minHeight: variant === "detail" ? "120px" : undefined,
          borderRadius: "12px",
          background: "linear-gradient(145deg, rgba(134,98,175,0.18), rgba(247,201,72,0.28))",
        }}
      />
    );
  }

  const singleCover = previews.length === 1 && Boolean(previews[0]?.imageUrl);

  if (variant === "detail" && singleCover && previews[0].imageUrl) {
    return (
      <div
        style={{
          position: "relative",
          aspectRatio: "16 / 10",
          maxHeight: "440px",
          borderRadius: "16px",
          overflow: "hidden",
          background: "#f3e9d8",
        }}
      >
        <Image
          src={previews[0].imageUrl}
          alt={previews[0].alt}
          fill
          sizes="(min-width: 900px) 720px, 100vw"
          style={{ objectFit: "cover" }}
        />
      </div>
    );
  }

  if (variant === "detail") {
    return (
      <ul
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
          gap: "10px",
          listStyle: "none",
          padding: 0,
          margin: 0,
        }}
      >
        {previews.map((preview, index) => (
          <li
            key={`${preview.label}-${index}`}
            style={{
              position: "relative",
              aspectRatio: "1",
              borderRadius: "12px",
              overflow: "hidden",
              background: "#f3e9d8",
              border: "1px solid rgba(28,40,87,0.06)",
            }}
          >
            <PreviewTile preview={preview} sizes="180px" />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gridTemplateRows: "1fr 1fr",
        gap: "4px",
        aspectRatio: "16 / 10",
        borderRadius: "12px",
        overflow: "hidden",
        background: "#f3e9d8",
      }}
    >
      {previews.slice(0, 4).map((preview, index) => (
        <div
          key={`${preview.label}-${index}`}
          style={{
            position: "relative",
            minWidth: 0,
            minHeight: 0,
            ...cardCellStyle(previews.length, index),
          }}
        >
          <PreviewTile preview={preview} sizes="240px" />
        </div>
      ))}
    </div>
  );
}

const primaryButtonStyle: CSSProperties = {
  background: "linear-gradient(135deg, #8662af, #6b4d91)",
  padding: "12px 22px",
  boxShadow: "0 8px 20px rgba(134,98,175,0.35)",
  color: "white",
  textDecoration: "none",
};

const secondaryButtonStyle: CSSProperties = {
  background: "#f7c948",
  padding: "12px 22px",
  color: "#1c2857",
  boxShadow: "0 4px 12px rgba(247,201,72,0.35)",
  textDecoration: "none",
};

export type DownloadViewer = "guest" | "teacher" | "parent";

const ctaTextStyle: CSSProperties = { color: "#64748b", margin: 0 };

// Bloc "Télécharger le PDF" d'une fiche pack, selon la personne qui regarde.
export function DownloadCtas({ viewer = "guest" }: { viewer?: DownloadViewer }) {
  if (viewer === "teacher" || viewer === "parent") {
    return (
      <>
        <p className="text-sm leading-relaxed" style={ctaTextStyle}>
          Ce pack t&apos;attend dans ton atelier.
        </p>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <Link
            href="/teacher/packs"
            className="font-bold rounded-xl text-sm"
            style={primaryButtonStyle}
          >
            Télécharger depuis mon atelier
          </Link>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="text-sm leading-relaxed" style={ctaTextStyle}>
        Imagiers, memory et cartes se téléchargent depuis ton atelier. Le PDF reste réservé aux
        comptes connectés.
      </p>
      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
        <Link
          href="/teacher/register"
          className="font-bold rounded-xl text-sm"
          style={primaryButtonStyle}
        >
          Créer un compte gratuit
        </Link>
        <Link
          href="/teacher/login"
          className="font-bold rounded-xl text-sm"
          style={secondaryButtonStyle}
        >
          Se connecter pour télécharger
        </Link>
      </div>
    </>
  );
}
