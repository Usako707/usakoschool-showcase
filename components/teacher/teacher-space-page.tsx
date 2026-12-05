"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { MonPdfTray } from "@/components/teacher/mon-pdf-tray";

type AuthUser = {
  id: string;
  email: string;
  role: "teacher" | "parent" | "admin";
};

export function TeacherSpacePage({
  documentTitle,
  heading,
  lede,
  allowGuests = false,
  showMonPdf = false,
  children,
}: {
  documentTitle: string;
  heading: string;
  lede: string;
  // Page ouverte à tout le monde : pas de redirection vers la connexion.
  allowGuests?: boolean;
  showMonPdf?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(allowGuests);
  const [statusText, setStatusText] = useState(allowGuests ? "" : "Chargement...");

  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  useEffect(() => {
    if (allowGuests) {
      return;
    }
    fetch("/api/auth/me")
      .then((response) => response.json())
      .then((data: { user: AuthUser | null }) => {
        if (!data.user) {
          router.replace("/teacher/login");
          return;
        }
        setReady(true);
        setStatusText("");
      })
      .catch(() => setStatusText("Impossible de vérifier la session."));
  }, [allowGuests, router]);

  return (
    <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
      <div
        className="rounded-[24px] border border-white/60 shadow-card"
        style={{
          background:
            "radial-gradient(circle at 14% 10%,rgba(255,255,255,.55),transparent 32%),linear-gradient(150deg,rgba(249,253,255,.97),rgba(235,245,255,.97))",
          backdropFilter: "blur(8px)",
          padding: "32px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: "1 1 240px" }}>
            <p
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: "#8662af" }}
            >
              Mon atelier
            </p>
            <h1
              className="font-title text-2xl font-bold"
              style={{ color: "#1c2857", marginTop: 4 }}
            >
              {heading}
            </h1>
            <p className="text-sm" style={{ color: "#64748b", marginTop: 6 }}>
              {lede}
            </p>
            {statusText ? (
              <p className="text-sm" style={{ color: "#64748b", marginTop: 6 }}>
                {statusText}
              </p>
            ) : null}
          </div>
          {showMonPdf ? <MonPdfTray /> : null}
        </div>
        {ready ? children : null}
      </div>
    </main>
  );
}
