"use client";

import { useEffect, useState } from "react";

import { TEACHER_STORAGE_CHANGED_EVENT } from "@/lib/teacher-storage-events";

type StorageSnapshot = {
  usedBytes: number;
  quotaBytes: number;
  label: string;
  hint: string | null;
};

export function StorageGauge({ refreshKey = "" }: { refreshKey?: string }) {
  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch("/api/teacher/quota", { cache: "no-store" });
        if (!response.ok) {
          if (!cancelled) {
            setSnapshot(null);
          }
          return;
        }

        const payload = (await response.json()) as StorageSnapshot;
        if (
          !cancelled &&
          typeof payload.label === "string" &&
          Number.isFinite(payload.usedBytes) &&
          Number.isFinite(payload.quotaBytes)
        ) {
          setSnapshot(payload);
        }
      } catch {
        if (!cancelled) {
          setSnapshot(null);
        }
      }
    }

    void load();
    const onChange = () => {
      void load();
    };
    window.addEventListener(TEACHER_STORAGE_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(TEACHER_STORAGE_CHANGED_EVENT, onChange);
    };
  }, [refreshKey]);

  if (!snapshot) {
    return null;
  }

  const ratio =
    snapshot.quotaBytes > 0
      ? Math.min(1, Math.max(0, snapshot.usedBytes / snapshot.quotaBytes))
      : 1;
  const width = snapshot.usedBytes <= 0 ? 0 : Math.max(ratio * 100, 2);
  const full = snapshot.quotaBytes <= 0 || snapshot.usedBytes >= snapshot.quotaBytes;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "baseline",
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            color: "#8662af",
          }}
        >
          Espace de fichiers
        </span>
        <span style={{ fontSize: 13, fontWeight: 800, color: "#1c2857" }}>{snapshot.label}</span>
      </div>
      <div
        role="meter"
        aria-label={`Espace de fichiers : ${snapshot.label}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(snapshot.quotaBytes, 0)}
        aria-valuenow={Math.min(Math.max(snapshot.usedBytes, 0), Math.max(snapshot.quotaBytes, 0))}
        aria-valuetext={snapshot.label}
        style={{
          height: 8,
          borderRadius: 999,
          background: "rgba(134,98,175,0.16)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${width}%`,
            height: "100%",
            borderRadius: 999,
            background: full ? "#b45309" : "linear-gradient(90deg, #8662af, #6b4d91)",
          }}
        />
      </div>
      {snapshot.hint ? (
        <p style={{ margin: 0, fontSize: 12, color: "#9a3412" }}>{snapshot.hint}</p>
      ) : null}
    </div>
  );
}
