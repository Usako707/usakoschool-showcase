"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { AdminGate } from "@/components/admin/admin-gate";
import { ReadyPdfPackForm } from "@/components/admin/ready-pdf-pack-form";

// ?groupe=<id> : le groupe de niveaux est déjà choisi dans le formulaire.
function NewPackForm() {
  const groupe = useSearchParams().get("groupe");
  return (
    <ReadyPdfPackForm initialGroupId={groupe && /^\d{1,19}$/.test(groupe) ? groupe : undefined} />
  );
}

export default function NewReadyPdfPackPage() {
  return (
    <AdminGate>
      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 20px" }}>
        Nouveau pack PDF
      </h1>
      <Suspense fallback={<p style={{ color: "#94a3b8" }}>Chargement…</p>}>
        <NewPackForm />
      </Suspense>
    </AdminGate>
  );
}
