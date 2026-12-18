import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { AtelierBlocks } from "@/components/atelier/atelier-blocks";
import { UpcomingLevels } from "@/components/packs/upcoming-levels";
import { JsonLd } from "@/components/seo/json-ld";
import { getSiteUrl, pageSocial, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";

const homeTitle = "Ateliers et packs imprimables pour la classe";

export const metadata: Metadata = {
  ...pageSocial({
    title: homeTitle,
    description: SITE_DESCRIPTION,
    path: "/",
  }),
  title: { absolute: `${homeTitle} | ${SITE_NAME}` },
};

export default function HomePage() {
  const siteUrl = getSiteUrl();

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              name: SITE_NAME,
              url: siteUrl,
              description: SITE_DESCRIPTION,
            },
            {
              "@type": "WebSite",
              name: SITE_NAME,
              url: siteUrl,
              inLanguage: "fr-FR",
              description: SITE_DESCRIPTION,
            },
          ],
        }}
      />

      <div
        className="rounded-[24px]"
        style={{
          background:
            "radial-gradient(circle at 14% 10%, rgba(255,255,255,0.55), transparent 32%), linear-gradient(150deg, rgba(249,253,255,0.97), rgba(235,245,255,0.97))",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(255,255,255,0.6)",
          boxShadow: "0 4px 32px rgba(29,47,106,0.10)",
          padding: "clamp(24px, 6vw, 40px) clamp(16px, 5vw, 32px)",
          overflow: "hidden",
        }}
      >
        <section style={{ paddingBottom: "48px", display: "flex", justifyContent: "center" }}>
          <div
            className="flex flex-col-reverse items-center gap-8 md:flex-row md:gap-14"
            style={{ maxWidth: "1200px", width: "100%" }}
          >
            <div
              className="w-full min-w-0"
              style={{ flex: "1", display: "flex", flexDirection: "column", gap: "28px" }}
            >
              <div>
                <p
                  className="font-bold text-xs uppercase tracking-widest mb-3"
                  style={{ color: "#8662af" }}
                >
                  Pour les enseignantes de maternelle et de primaire, et les parents en IEF
                </p>
                <h1
                  className="font-title text-3xl font-bold leading-tight break-words sm:text-4xl md:text-5xl"
                  style={{ color: "#1c2857" }}
                >
                  Ateliers et packs imprimables pour la classe
                </h1>
                <p
                  className="text-lg mt-4 leading-relaxed"
                  style={{ color: "#64748b", maxWidth: "560px" }}
                >
                  Coloriages mystère, fiches de maths, vocabulaire, tableau de progrès, emploi du
                  temps et trombinoscope : tout est là, prêt à imprimer. Parcours les ateliers, ou
                  ouvre le catalogue des packs déjà prêts.
                </p>
              </div>

              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                <Link
                  href="/teacher"
                  className="font-bold rounded-xl text-sm text-white transition-colors"
                  style={{
                    background: "linear-gradient(135deg, #8662af, #6b4d91)",
                    padding: "12px 28px",
                    boxShadow: "0 8px 20px rgba(134,98,175,0.35)",
                  }}
                >
                  🧙‍♀️ Mon atelier
                </Link>
                <Link
                  href="/packs"
                  className="font-bold rounded-xl text-sm transition-colors"
                  style={{
                    background: "#f7c948",
                    padding: "12px 28px",
                    color: "#1c2857",
                    boxShadow: "0 4px 12px rgba(247,201,72,0.35)",
                  }}
                >
                  Voir les packs
                </Link>
              </div>
            </div>

            <div style={{ flexShrink: 0, maxWidth: "100%" }}>
              <Image
                src="/assets/usako-witch.png"
                alt="Usako, la sorcière de l'école magique"
                width={1536}
                height={1024}
                priority
                className="drop-shadow-xl"
                style={{ width: "100%", height: "auto", maxWidth: "220px" }}
              />
            </div>
          </div>
        </section>

        <div style={{ borderTop: "1px solid rgba(134,98,175,0.15)", paddingTop: "40px" }}>
          <AtelierBlocks />
        </div>

        <UpcomingLevels />

        <p className="text-sm text-center" style={{ color: "#64748b", marginTop: "40px" }}>
          Une question, une idée ?{" "}
          <Link href="/forum" className="font-bold" style={{ color: "#6b4d91" }}>
            Viens en parler sur le forum des enseignants
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
