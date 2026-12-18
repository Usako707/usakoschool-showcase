"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { VerifiedBadge } from "@/components/navigation/verified-badge";
import { ACADEMIC_DOMAIN_HINT } from "@/lib/academic-domains";

type AuthMode = "loading" | "guest" | "forbidden" | "auth";

type StatusPayload = {
  verified: boolean;
  verifiedAt: string | null;
  method: "academic_email" | "school_proof" | "sponsorship" | "admin" | null;
  verificationEmail: string | null;
  loginEmail: string;
  proofPending: boolean;
  proof: { fileName: string | null; schoolName: string | null; submittedAt: string } | null;
  sponsor: { email: string; name: string } | null;
};

const sectionCardStyle: React.CSSProperties = {
  background: "rgba(255,255,255,0.92)",
  border: "1px solid rgba(255,255,255,0.8)",
  boxShadow: "0 2px 12px rgba(29,47,106,0.08)",
  borderRadius: "16px",
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "12px",
};

const inputClassName =
  "w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors bg-white";

function methodLabel(method: StatusPayload["method"]) {
  if (method === "academic_email") {
    return "Email académique";
  }

  if (method === "school_proof") {
    return "Justificatif d'école";
  }

  if (method === "sponsorship") {
    return "Parrainage";
  }

  if (method === "admin") {
    return "Administration";
  }

  return "En attente";
}

export default function TeacherVerificationPage() {
  const [authMode, setAuthMode] = useState<AuthMode>("loading");
  const [notice, setNotice] = useState("Vérification de la session...");
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [academicEmail, setAcademicEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [sponsorEmail, setSponsorEmail] = useState("");
  const [busy, setBusy] = useState("");

  async function loadStatus() {
    const response = await fetch("/api/teacher/verification");
    const payload = (await response.json()) as StatusPayload & { error?: string };

    if (!response.ok) {
      setNotice(payload.error ?? "Impossible de charger la vérification.");
      return false;
    }

    setStatus(payload);
    return true;
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const meResponse = await fetch("/api/auth/me");
        const mePayload = (await meResponse.json()) as {
          user: { role: "teacher" | "parent" | "admin" } | null;
        };

        if (cancelled) {
          return;
        }

        if (!mePayload.user) {
          setAuthMode("guest");
          setNotice("Connecte-toi pour vérifier ton compte.");
          return;
        }

        if (mePayload.user.role === "parent") {
          setAuthMode("forbidden");
          setNotice("Accès réservé aux comptes enseignant et admin.");
          return;
        }

        setAuthMode("auth");
        const ready = await loadStatus();
        if (!cancelled && ready) {
          setNotice(
            "La vérification ouvre les partages, Tout le monde et le forum. Tes packs et ton coffre restent utilisables sans elle.",
          );
        }
      } catch {
        if (!cancelled) {
          setAuthMode("guest");
          setNotice("Connexion indisponible.");
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function onSendCode() {
    setBusy("code");

    try {
      const response = await fetch("/api/teacher/verification/academic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: academicEmail.trim() }),
      });
      const payload = (await response.json()) as { error?: string; message?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible d'envoyer le code.");
        return;
      }

      setCodeSent(true);
      setNotice(payload.message ?? "Code envoyé.");
    } catch {
      setNotice("Erreur réseau pendant l'envoi du code.");
    } finally {
      setBusy("");
    }
  }

  async function onConfirmCode() {
    setBusy("confirm");

    try {
      const response = await fetch("/api/teacher/verification/academic/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Code refusé.");
        return;
      }

      const ready = await loadStatus();
      if (ready) {
        setNotice("Compte vérifié. Tu peux partager et publier.");
      }
    } catch {
      setNotice("Erreur réseau pendant la confirmation.");
    } finally {
      setBusy("");
    }
  }

  async function onSubmitProof() {
    if (!proofFile) {
      setNotice("Choisis un PDF ou une image.");
      return;
    }

    setBusy("proof");

    try {
      const formData = new FormData();
      formData.set("file", proofFile);
      formData.set("uploadPurpose", "verification");
      const uploadResponse = await fetch("/api/teacher/resources/upload", {
        method: "POST",
        body: formData,
      });
      const uploadPayload = (await uploadResponse.json()) as {
        fileUrl?: string;
        originalName?: string;
        error?: string;
      };

      if (!uploadResponse.ok || !uploadPayload.fileUrl) {
        setNotice(uploadPayload.error ?? "Impossible d'envoyer le fichier.");
        return;
      }

      const response = await fetch("/api/teacher/verification/proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileUrl: uploadPayload.fileUrl,
          fileName: uploadPayload.originalName || proofFile.name,
          schoolName: schoolName.trim(),
        }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Impossible d'enregistrer le justificatif.");
        return;
      }

      setProofFile(null);
      const ready = await loadStatus();
      if (ready) {
        setNotice("Justificatif envoyé. Une administratrice le validera.");
      }
    } catch {
      setNotice("Erreur réseau pendant l'envoi du justificatif.");
    } finally {
      setBusy("");
    }
  }

  async function onSponsor() {
    setBusy("sponsor");

    try {
      const response = await fetch("/api/teacher/verification/sponsor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: sponsorEmail.trim() }),
      });
      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setNotice(payload.error ?? "Parrainage impossible.");
        return;
      }

      setSponsorEmail("");
      setNotice("Compte parrainé. Cette collègue est maintenant vérifiée.");
    } catch {
      setNotice("Erreur réseau pendant le parrainage.");
    } finally {
      setBusy("");
    }
  }

  if (authMode !== "auth" || !status) {
    return (
      <main className="w-full max-w-screen-2xl mx-auto px-4 py-8">
        <div className="teacher-chrome">
          <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
            Vérification
          </h1>
          <p className="text-sm" style={{ color: "#64748b" }}>
            {notice}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="w-full max-w-screen-2xl mx-auto px-4 py-8"
      style={{ display: "flex", flexDirection: "column", gap: "20px" }}
    >
      <section style={sectionCardStyle}>
        <Link
          href="/teacher/resources"
          className="text-sm"
          style={{ color: "#6b4d91", fontWeight: 600 }}
        >
          Retour à Mes documents
        </Link>
      </section>

      <div className="teacher-chrome">
        <h1 className="font-title text-2xl font-bold" style={{ color: "#1c2857" }}>
          Vérification
        </h1>
        <p className="text-sm" style={{ color: "#64748b", marginTop: "4px" }}>
          {notice}
        </p>
      </div>

      <section
        style={{
          ...sectionCardStyle,
          flexDirection: "row",
          alignItems: "center",
          gap: "14px",
          background: "#f4f0fa",
        }}
      >
        <VerifiedBadge size={32} />
        <p className="text-sm" style={{ color: "#1c2857", margin: 0 }}>
          Ce badge indique que le compte appartient à un enseignant dont UsakoSchool a vérifié le
          statut.
        </p>
      </section>

      <section style={sectionCardStyle}>
        {status.verified ? (
          <>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Enseignant vérifié
            </h2>
            <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
              {status.method ? methodLabel(status.method) : "Validé par l'administration"}
              {status.verificationEmail ? ` · ${status.verificationEmail}` : ""}
              {status.sponsor ? ` · parrainé par ${status.sponsor.name}` : ""}
            </p>
          </>
        ) : (
          <>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Compte non vérifié
            </h2>
            <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
              Tu peux créer tes packs, ton trombinoscope et ton coffre. Les partages, la
              bibliothèque Tout le monde et le forum attendent une vérification.
            </p>
            {status.proofPending ? (
              <p className="text-sm" style={{ color: "#6b4d91", margin: 0 }}>
                Justificatif en attente
                {status.proof?.schoolName ? ` pour ${status.proof.schoolName}` : ""}.
              </p>
            ) : null}
          </>
        )}
      </section>

      {!status.verified ? (
        <>
          <section style={sectionCardStyle}>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Email académique
            </h2>
            <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
              Cette adresse peut être différente de ton email de connexion ({status.loginEmail}).
              Domaines acceptés : {ACADEMIC_DOMAIN_HINT}
            </p>
            <input
              className={inputClassName}
              style={{ color: "#1c2857" }}
              type="email"
              value={academicEmail}
              placeholder="prenom.nom@ac-grenoble.fr"
              aria-label="Email académique"
              onChange={(event) => setAcademicEmail(event.target.value)}
            />
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
                alignSelf: "flex-start",
              }}
              disabled={busy === "code"}
              onClick={() => void onSendCode()}
            >
              {busy === "code" ? "Envoi..." : "Envoyer le code"}
            </button>
            {codeSent ? (
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  className={inputClassName}
                  style={{ color: "#1c2857", maxWidth: "180px" }}
                  inputMode="numeric"
                  value={code}
                  placeholder="123456"
                  aria-label="Code reçu"
                  onChange={(event) => setCode(event.target.value)}
                />
                <button
                  type="button"
                  className="rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60"
                  style={{
                    background: "rgba(134,98,175,0.1)",
                    color: "#6b4d91",
                    padding: "10px 16px",
                  }}
                  disabled={busy === "confirm"}
                  onClick={() => void onConfirmCode()}
                >
                  {busy === "confirm" ? "Vérification..." : "Confirmer le code"}
                </button>
              </div>
            ) : null}
          </section>

          <section style={sectionCardStyle}>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              École privée ou sous contrat
            </h2>
            <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
              Envoie un justificatif. Il reste en attente jusqu&apos;à validation par une
              administratrice.
            </p>
            <input
              className={inputClassName}
              style={{ color: "#1c2857" }}
              value={schoolName}
              placeholder="Nom de l'école"
              aria-label="Nom de l'école"
              onChange={(event) => setSchoolName(event.target.value)}
            />
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
              aria-label="Justificatif"
              onChange={(event) => setProofFile(event.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
                alignSelf: "flex-start",
              }}
              disabled={busy === "proof"}
              onClick={() => void onSubmitProof()}
            >
              {busy === "proof" ? "Envoi..." : "Envoyer le justificatif"}
            </button>
          </section>

          <section style={sectionCardStyle}>
            <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
              Parrainage
            </h2>
            <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
              Une collègue déjà vérifiée peut saisir ton email de connexion ({status.loginEmail})
              depuis sa page Vérification.
            </p>
          </section>
        </>
      ) : (
        <section style={sectionCardStyle}>
          <h2 className="font-title font-bold text-lg" style={{ color: "#1c2857" }}>
            Parrainer une collègue
          </h2>
          <p className="text-sm" style={{ color: "#64748b", margin: 0 }}>
            Saisis son email de connexion. Son compte devient vérifié tout de suite. Limite : 3 par
            heure, 8 par jour.
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              className={inputClassName}
              style={{ color: "#1c2857", flex: "1", minWidth: "220px" }}
              type="email"
              value={sponsorEmail}
              placeholder="collegue@ecole.fr"
              aria-label="Email de la collègue"
              onChange={(event) => setSponsorEmail(event.target.value)}
            />
            <button
              type="button"
              className="rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              style={{
                background: "linear-gradient(135deg, #8662af, #6b4d91)",
                padding: "10px 20px",
              }}
              disabled={busy === "sponsor"}
              onClick={() => void onSponsor()}
            >
              {busy === "sponsor" ? "Parrainage..." : "Parrainer"}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
