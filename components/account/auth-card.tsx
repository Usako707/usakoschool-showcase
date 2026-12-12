import type { ReactNode } from "react";

import { AuthPageShell } from "@/components/layout/auth-page-shell";

// Carte violette des pages de connexion, reprise pour « Mot de passe oublié ».
export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <AuthPageShell>
      <div
        className="rounded-[20px]"
        style={{
          background: "rgba(255,255,255,0.9)",
          backdropFilter: "blur(6px)",
          boxShadow: "0 4px 20px rgba(29,47,106,0.12)",
          border: "1px solid rgba(255,255,255,0.6)",
          overflow: "hidden",
        }}
      >
        <div
          className="text-center"
          style={{ background: "linear-gradient(135deg, #8662af, #6b4d91)", padding: "32px" }}
        >
          <p
            className="text-white text-xs font-semibold uppercase tracking-wide"
            style={{ opacity: 0.7, marginBottom: "8px" }}
          >
            Usako School
          </p>
          <h1 className="font-title font-bold text-white" style={{ fontSize: "28px" }}>
            {title}
          </h1>
          <p className="text-sm text-white" style={{ opacity: 0.7, marginTop: "8px" }}>
            {subtitle}
          </p>
        </div>
        <div style={{ padding: "32px" }}>{children}</div>
      </div>
    </AuthPageShell>
  );
}

export const authFieldStyle = {
  border: "1px solid rgba(134,98,175,0.2)",
  padding: "12px 16px",
  color: "#1c2857",
  outline: "none",
} as const;

export const authButtonStyle = {
  background: "linear-gradient(135deg, #8662af, #6b4d91)",
  padding: "14px",
  border: "none",
  boxShadow: "0 8px 20px rgba(134,98,175,0.35)",
  fontSize: "15px",
} as const;

export function FormMessage({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className="text-sm font-semibold rounded-xl"
      style={
        kind === "error"
          ? { color: "#c0392b", background: "rgba(242,139,130,0.1)", padding: "12px 16px" }
          : { color: "#1f7a4d", background: "rgba(46,160,107,0.1)", padding: "12px 16px" }
      }
    >
      {children}
    </p>
  );
}
