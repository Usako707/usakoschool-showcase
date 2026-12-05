"use client";

import Image from "next/image";
import { useState } from "react";

import { ImageBankGrid } from "@/components/teacher/image-bank";
import { atelierFieldStyle } from "@/components/teacher/atelier-ui";
import { MesImagesGallery, type PersonalImage } from "@/components/teacher/mes-images";
import { isTeacherImageUrl, REMOVED_IMAGE_LABEL } from "@/lib/teacher-images/format";
import { MAX_CUSTOM_WORDS } from "@/lib/vocabulaire/custom";
import { getBankWord } from "@/lib/vocabulaire/themes";

export type CustomWordChoice = {
  id: string;
  label: string;
  imageUrl: string;
  removed?: boolean;
};

export function VocabCustomEditor({
  words,
  themeId,
  onThemeId,
  onChange,
}: {
  words: CustomWordChoice[];
  themeId: string;
  onThemeId: (themeId: string) => void;
  onChange: (words: CustomWordChoice[]) => void;
}) {
  const pickedIds = new Set(words.map((word) => word.id));

  function addWord(wordId: string) {
    if (pickedIds.has(wordId) || words.length >= MAX_CUSTOM_WORDS) {
      return;
    }
    const bank = getBankWord(wordId);
    if (!bank) {
      return;
    }
    onChange([...words, { id: bank.id, label: bank.label, imageUrl: bank.imageUrl }]);
  }

  function addPersonal(image: PersonalImage) {
    if (pickedIds.has(image.id) || words.length >= MAX_CUSTOM_WORDS) {
      return;
    }
    onChange([...words, { id: image.id, label: "", imageUrl: image.url }]);
  }

  function markRemoved(imageId: string) {
    onChange(
      words.map((word) => (word.id === imageId ? { ...word, removed: true, imageUrl: "" } : word)),
    );
  }

  function updateLabel(wordId: string, label: string) {
    onChange(words.map((word) => (word.id === wordId ? { ...word, label } : word)));
  }

  function removeWord(wordId: string) {
    onChange(words.filter((word) => word.id !== wordId));
  }

  function moveWord(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= words.length) {
      return;
    }
    const copy = words.slice();
    const current = copy[index];
    copy[index] = copy[next];
    copy[next] = current;
    onChange(copy);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        {`Choisis jusqu'à ${MAX_CUSTOM_WORDS} images, puis écris le mot qui va avec.`}
      </p>
      <ImageBankGrid
        themeId={themeId}
        onThemeId={onThemeId}
        pickedIds={pickedIds}
        onPick={addWord}
      />
      <div style={{ marginTop: 12 }}>
        <MesImagesGallery
          pickedIds={pickedIds}
          atCapacity={words.length >= MAX_CUSTOM_WORDS}
          onPick={addPersonal}
          onRemoved={markRemoved}
        />
      </div>
      {words.length === 0 ? (
        <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
          Aucune image choisie pour l&apos;instant.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {words.map((word, index) => (
            <div key={word.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <WordThumb word={word} />
              <input
                aria-label={`Mot pour ${word.label || "l'image"}`}
                value={word.label}
                onChange={(event) => updateLabel(word.id, event.target.value)}
                style={atelierFieldStyle}
              />
              <button type="button" onClick={() => moveWord(index, -1)} style={tinyButtonStyle}>
                Monter
              </button>
              <button type="button" onClick={() => moveWord(index, 1)} style={tinyButtonStyle}>
                Descendre
              </button>
              <button type="button" onClick={() => removeWord(word.id)} style={tinyButtonStyle}>
                Retirer
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WordThumb({ word }: { word: CustomWordChoice }) {
  const [failed, setFailed] = useState(false);
  if (word.removed || !word.imageUrl || failed) {
    return (
      <span
        style={{
          width: 48,
          height: 40,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          color: "#64748b",
          fontSize: 9,
          fontWeight: 700,
          lineHeight: 1.1,
        }}
      >
        {REMOVED_IMAGE_LABEL}
      </span>
    );
  }
  return (
    <Image
      src={word.imageUrl}
      alt=""
      width={48}
      height={40}
      unoptimized={isTeacherImageUrl(word.imageUrl)}
      onError={() => setFailed(true)}
      style={{ width: 48, height: 40, objectFit: "contain", flexShrink: 0 }}
    />
  );
}

const tinyButtonStyle = {
  border: "none",
  background: "transparent",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 12,
  cursor: "pointer",
  padding: 0,
  flexShrink: 0,
} as const;
