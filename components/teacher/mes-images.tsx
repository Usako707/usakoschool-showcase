"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

import { atelierPrimaryButtonStyle } from "@/components/teacher/atelier-ui";

export type PersonalImage = {
  id: string;
  url: string;
  byteSize: number;
  createdAt: string;
};

export function MesImagesGallery({
  pickedIds,
  atCapacity,
  onPick,
  onRemoved,
}: {
  pickedIds: ReadonlySet<string>;
  atCapacity: boolean;
  onPick: (image: PersonalImage) => void;
  onRemoved: (id: string) => void;
}) {
  const [images, setImages] = useState<PersonalImage[]>([]);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const response = await fetch("/api/teacher/images");
    const payload = (await response.json().catch(() => null)) as {
      images?: PersonalImage[];
      error?: string;
    } | null;
    if (!response.ok || !payload?.images) {
      setProblem(true);
      setNotice(payload?.error || "Tes images n'ont pas pu être chargées.");
      return;
    }
    setImages(payload.images);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reload();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  async function upload(file: File | undefined) {
    if (!file) {
      return;
    }
    setBusy(true);
    setNotice("");
    setProblem(false);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/teacher/images", { method: "POST", body });
      const payload = (await response.json().catch(() => null)) as {
        image?: PersonalImage;
        error?: string;
      } | null;
      if (!response.ok || !payload?.image) {
        setProblem(true);
        setNotice(payload?.error || "L'image n'a pas pu être ajoutée.");
        return;
      }
      setNotice("Image ajoutée.");
      await reload();
    } catch {
      setProblem(true);
      setNotice("L'image n'a pas pu être ajoutée.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Supprimer cette image ?")) {
      return;
    }
    setBusy(true);
    setNotice("");
    setProblem(false);
    try {
      const response = await fetch(`/api/teacher/images/${id}`, { method: "DELETE" });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setProblem(true);
        setNotice(payload?.error || "L'image n'a pas pu être supprimée.");
        return;
      }
      setImages((current) => current.filter((image) => image.id !== id));
      onRemoved(id);
      setNotice("Image supprimée. Les fiches déjà enregistrées gardent le mot.");
    } catch {
      setProblem(true);
      setNotice("L'image n'a pas pu être supprimée.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <strong style={{ color: "#1c2857", fontSize: 13 }}>Mes images</strong>
        <label
          style={{
            ...atelierPrimaryButtonStyle,
            display: "inline-block",
            fontSize: 13,
            padding: "8px 12px",
            opacity: busy ? 0.7 : 1,
          }}
        >
          Ajouter une image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            disabled={busy}
            aria-label="Ajouter une image"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void upload(file);
            }}
            style={{ display: "none" }}
          />
        </label>
      </div>
      <p className="text-xs" style={{ color: "#64748b", margin: "8px 0" }}>
        PNG, JPEG ou WebP. 2 Mo maximum, 200 images.
      </p>
      {notice ? (
        <p
          className="text-xs"
          style={{ color: problem ? "#9a3412" : "#2d9c7a", margin: "0 0 8px" }}
        >
          {notice}
        </p>
      ) : null}
      {images.length === 0 ? (
        <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
          Aucune image pour l&apos;instant.
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))",
            gap: 8,
          }}
        >
          {images.map((image) => {
            const picked = pickedIds.has(image.id);
            return (
              <div key={image.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <button
                  type="button"
                  aria-label="Choisir cette image"
                  aria-pressed={picked}
                  disabled={atCapacity && !picked}
                  onClick={() => onPick(image)}
                  style={{
                    borderRadius: 10,
                    border: picked ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                    background: picked ? "rgba(134,98,175,0.12)" : "#fff",
                    padding: 4,
                    cursor: atCapacity && !picked ? "default" : "pointer",
                  }}
                >
                  <Image
                    src={image.url}
                    alt=""
                    width={72}
                    height={48}
                    unoptimized
                    style={{ width: "100%", height: 48, objectFit: "contain" }}
                  />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(image.id)}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "#6b4d91",
                    fontWeight: 800,
                    fontSize: 12,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Supprimer
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
