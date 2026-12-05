"use client";

import Image from "next/image";
import { useState } from "react";

import { atelierToggleStyle } from "@/components/teacher/atelier-ui";
import { VOCAB_THEMES } from "@/lib/vocabulaire/themes";

export function ImageBankGrid({
  onPick,
  pickedIds,
  themeId,
  onThemeId,
}: {
  onPick: (wordId: string) => void;
  pickedIds?: ReadonlySet<string>;
  themeId?: string;
  onThemeId?: (themeId: string) => void;
}) {
  const [localThemeId, setLocalThemeId] = useState(themeId ?? VOCAB_THEMES[0]?.id ?? "animaux");
  const selectedId = themeId ?? localThemeId;
  const theme = VOCAB_THEMES.find((item) => item.id === selectedId) ?? VOCAB_THEMES[0];

  function chooseTheme(nextId: string) {
    setLocalThemeId(nextId);
    onThemeId?.(nextId);
  }

  if (!theme) {
    return null;
  }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {VOCAB_THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === theme.id}
            onClick={() => chooseTheme(item.id)}
            style={atelierToggleStyle(item.id === theme.id)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))",
          gap: 6,
          maxHeight: 240,
          overflow: "auto",
          marginTop: 8,
        }}
      >
        {theme.words.map((word) => {
          const picked = pickedIds?.has(word.id) ?? false;
          return (
            <button
              key={word.id}
              type="button"
              aria-label={word.label}
              aria-pressed={picked}
              onClick={() => onPick(word.id)}
              style={{
                borderRadius: 10,
                border: picked ? "2px solid #8662af" : "1px solid rgba(134,98,175,0.2)",
                background: picked ? "rgba(134,98,175,0.12)" : "#fff",
                padding: 4,
                cursor: "pointer",
              }}
            >
              <Image
                src={word.imageUrl}
                alt=""
                width={72}
                height={48}
                style={{ width: "100%", height: 48, objectFit: "contain" }}
              />
              <span style={{ display: "block", fontSize: 10, color: "#1c2857", fontWeight: 700 }}>
                {word.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
