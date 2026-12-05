"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AdminGate } from "@/components/admin/admin-gate";
import { ReadyPdfPackForm } from "@/components/admin/ready-pdf-pack-form";
import type { ReadyPdfPack } from "@/lib/packs/ready-pdf-packs";

function EditPack({ id }: { id: string }) {
  const [pack, setPack] = useState<ReadyPdfPack | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/admin/pdf-prets/${id}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) setError(data?.error ?? "Pack introuvable.");
        else setPack(data.pack);
      })
      .catch(() => setError("Pack introuvable."));
  }, [id]);

  if (error)
    return (
      <p role="alert" style={{ color: "#c0392b" }}>
        {error}
      </p>
    );
  if (!pack) return <p style={{ color: "#94a3b8" }}>Chargement…</p>;
  return (
    <>
      <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#1c2857", margin: "0 0 20px" }}>
        Modifier « {pack.title} ({pack.level}) »
      </h1>
      <ReadyPdfPackForm pack={pack} />
    </>
  );
}

export default function EditReadyPdfPackPage() {
  const params = useParams<{ id: string }>();
  return (
    <AdminGate>
      <EditPack id={params.id} />
    </AdminGate>
  );
}
