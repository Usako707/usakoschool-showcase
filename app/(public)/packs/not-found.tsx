import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueShell } from "@/components/packs/public-catalogue-ui";

export const metadata: Metadata = {
  title: "Pack introuvable",
  robots: { index: false, follow: false },
  alternates: { canonical: "/packs" },
};

export default function PackNotFound() {
  return (
    <CatalogueShell>
      <h1 className="font-title text-4xl font-bold" style={{ color: "#1c2857", margin: 0 }}>
        Pack introuvable
      </h1>
      <p className="text-base leading-relaxed" style={{ color: "#64748b", marginTop: "12px" }}>
        Ce pack n&apos;est pas publié, ou le lien est incomplet.
      </p>
      <Link
        href="/packs"
        className="font-bold rounded-xl text-sm"
        style={{
          display: "inline-block",
          marginTop: "20px",
          background: "linear-gradient(135deg, #8662af, #6b4d91)",
          padding: "12px 22px",
          color: "white",
          textDecoration: "none",
        }}
      >
        Retour aux packs
      </Link>
    </CatalogueShell>
  );
}
