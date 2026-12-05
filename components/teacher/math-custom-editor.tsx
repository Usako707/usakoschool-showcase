"use client";

import Image from "next/image";
import { useState } from "react";

import { atelierFieldStyle } from "@/components/teacher/atelier-ui";
import { ImageBankGrid } from "@/components/teacher/image-bank";
import {
  MAX_CUSTOM_ITEMS,
  blankArrayChoice,
  blankCountChoice,
  blankPairChoice,
  customKindFor,
  maxUniqueCounts,
  maxUniqueSums,
  needsUniqueSums,
  type ArrayChoice,
  type CountChoice,
  type CustomMathChoices,
  type PairChoice,
} from "@/lib/gommettes/custom";
import type { LevelDefinition, LevelId, MathMode } from "@/lib/gommettes/types";
import { getBankWord } from "@/lib/vocabulaire/themes";

export function MathCustomEditor({
  mode,
  level,
  choices,
  onChange,
}: {
  mode: MathMode;
  level: LevelDefinition;
  choices: CustomMathChoices;
  onChange: (choices: CustomMathChoices) => void;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const unique = needsUniqueSums(mode);
  const kind = customKindFor(mode, level.id as LevelId);

  function togglePicker(key: string) {
    setOpenKey((current) => (current === key ? null : key));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        {kind === "arrays"
          ? "Choisis les tableaux et, si tu veux, l'image dans chaque case."
          : kind === "pairs"
            ? "Choisis les deux nombres du domino et, si tu veux, une image à la place des points."
            : "Choisis les nombres et, si tu veux, l'image à compter à la place des gommettes."}
      </p>
      {choices.kind === "counts"
        ? choices.items.map((item, index) => (
            <CountRow
              key={`count-${index}`}
              item={item}
              level={level}
              open={openKey === `count-${index}`}
              onToggle={() => togglePicker(`count-${index}`)}
              onChange={(next) => {
                const items = choices.items.slice();
                items[index] = next;
                onChange({ kind: "counts", items });
              }}
              onRemove={() =>
                onChange({
                  kind: "counts",
                  items: choices.items.filter((_, itemIndex) => itemIndex !== index),
                })
              }
              onPick={(imageId) => {
                const items = choices.items.slice();
                items[index] = { ...item, imageId };
                onChange({ kind: "counts", items });
                setOpenKey(null);
              }}
            />
          ))
        : null}
      {choices.kind === "pairs"
        ? choices.items.map((item, index) => (
            <PairRow
              key={`pair-${index}`}
              item={item}
              level={level}
              openKey={openKey}
              rowKey={`pair-${index}`}
              onToggle={togglePicker}
              onChange={(next) => {
                const items = choices.items.slice();
                items[index] = next;
                onChange({ kind: "pairs", items });
              }}
              onRemove={() =>
                onChange({
                  kind: "pairs",
                  items: choices.items.filter((_, itemIndex) => itemIndex !== index),
                })
              }
              onPick={(side, imageId) => {
                const items = choices.items.slice();
                items[index] =
                  side === "left"
                    ? { ...item, leftImageId: imageId }
                    : { ...item, rightImageId: imageId };
                onChange({ kind: "pairs", items });
                setOpenKey(null);
              }}
            />
          ))
        : null}
      {choices.kind === "arrays"
        ? choices.items.map((item, index) => (
            <ArrayRow
              key={`array-${index}`}
              item={item}
              level={level}
              open={openKey === `array-${index}`}
              onToggle={() => togglePicker(`array-${index}`)}
              onChange={(next) => {
                const items = choices.items.slice();
                items[index] = next;
                onChange({ kind: "arrays", items });
              }}
              onRemove={() =>
                onChange({
                  kind: "arrays",
                  items: choices.items.filter((_, itemIndex) => itemIndex !== index),
                })
              }
              onPick={(imageId) => {
                const items = choices.items.slice();
                items[index] = { ...item, imageId };
                onChange({ kind: "arrays", items });
                setOpenKey(null);
              }}
            />
          ))
        : null}
      <button
        type="button"
        disabled={!canAdd(choices, level, unique)}
        onClick={() => onChange(addItem(choices, level, unique))}
        style={{
          border: "none",
          background: "transparent",
          color: canAdd(choices, level, unique) ? "#6b4d91" : "#94a3b8",
          fontWeight: 800,
          fontSize: 13,
          cursor: canAdd(choices, level, unique) ? "pointer" : "default",
          padding: 0,
          textAlign: "left",
        }}
      >
        Ajouter une case
      </button>
    </div>
  );
}

function canAdd(choices: CustomMathChoices, level: LevelDefinition, unique: boolean) {
  if (choices.items.length >= MAX_CUSTOM_ITEMS) {
    return false;
  }
  if (!unique) {
    return true;
  }
  if (choices.kind === "counts") {
    return choices.items.length < maxUniqueCounts(level);
  }
  if (choices.kind === "pairs") {
    return choices.items.length < maxUniqueSums(level);
  }
  return true;
}

function addItem(
  choices: CustomMathChoices,
  level: LevelDefinition,
  unique: boolean,
): CustomMathChoices {
  if (choices.kind === "counts") {
    return { kind: "counts", items: [...choices.items, blankCountChoice(level, choices.items)] };
  }
  if (choices.kind === "pairs") {
    return {
      kind: "pairs",
      items: [...choices.items, blankPairChoice(level, choices.items, unique)],
    };
  }
  return { kind: "arrays", items: [...choices.items, blankArrayChoice(level, choices.items)] };
}

function CountRow({
  item,
  level,
  open,
  onToggle,
  onChange,
  onRemove,
  onPick,
}: {
  item: CountChoice;
  level: LevelDefinition;
  open: boolean;
  onToggle: () => void;
  onChange: (item: CountChoice) => void;
  onRemove: () => void;
  onPick: (imageId: string | null) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
          Nombre
          <input
            aria-label="Nombre de la case"
            type="number"
            min={level.countMin}
            max={level.countMax}
            value={item.count}
            onChange={(event) =>
              onChange({ ...item, count: Number.parseInt(event.target.value, 10) })
            }
            style={{ ...atelierFieldStyle, width: 88, marginLeft: 8 }}
          />
        </label>
        <ImageChoice imageId={item.imageId} onToggle={onToggle} onClear={() => onPick(null)} />
        <TextButton onClick={onRemove}>Retirer</TextButton>
      </div>
      {open ? <ImageBankGrid onPick={onPick} /> : null}
    </div>
  );
}

function PairRow({
  item,
  level,
  openKey,
  rowKey,
  onToggle,
  onChange,
  onRemove,
  onPick,
}: {
  item: PairChoice;
  level: LevelDefinition;
  openKey: string | null;
  rowKey: string;
  onToggle: (key: string) => void;
  onChange: (item: PairChoice) => void;
  onRemove: () => void;
  onPick: (side: "left" | "right", imageId: string | null) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <NumberField
          label="Gauche"
          value={item.left}
          min={level.addMin}
          max={level.addMax}
          onChange={(left) => onChange({ ...item, left })}
        />
        <ImageChoice
          imageId={item.leftImageId}
          onToggle={() => onToggle(`${rowKey}-left`)}
          onClear={() => onPick("left", null)}
        />
        <NumberField
          label="Droite"
          value={item.right}
          min={level.addMin}
          max={level.addMax}
          onChange={(right) => onChange({ ...item, right })}
        />
        <ImageChoice
          imageId={item.rightImageId}
          onToggle={() => onToggle(`${rowKey}-right`)}
          onClear={() => onPick("right", null)}
        />
        <TextButton onClick={onRemove}>Retirer</TextButton>
      </div>
      {openKey === `${rowKey}-left` ? (
        <ImageBankGrid onPick={(imageId) => onPick("left", imageId)} />
      ) : null}
      {openKey === `${rowKey}-right` ? (
        <ImageBankGrid onPick={(imageId) => onPick("right", imageId)} />
      ) : null}
    </div>
  );
}

function ArrayRow({
  item,
  level,
  open,
  onToggle,
  onChange,
  onRemove,
  onPick,
}: {
  item: ArrayChoice;
  level: LevelDefinition;
  open: boolean;
  onToggle: () => void;
  onChange: (item: ArrayChoice) => void;
  onRemove: () => void;
  onPick: (imageId: string | null) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
          Lignes
          <select
            aria-label="Nombre de lignes"
            value={item.rows}
            onChange={(event) =>
              onChange({ ...item, rows: Number.parseInt(event.target.value, 10) })
            }
            style={{ ...atelierFieldStyle, width: 88, marginLeft: 8 }}
          >
            {level.tables.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <NumberField
          label="Colonnes"
          value={item.cols}
          min={2}
          max={level.colsMax}
          onChange={(cols) => onChange({ ...item, cols })}
        />
        <ImageChoice imageId={item.imageId} onToggle={onToggle} onClear={() => onPick(null)} />
        <TextButton onClick={onRemove}>Retirer</TextButton>
      </div>
      {open ? <ImageBankGrid onPick={onPick} /> : null}
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label style={{ fontSize: 13, fontWeight: 700, color: "#1c2857" }}>
      {label}
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        value={Number.isInteger(value) ? value : ""}
        onChange={(event) => onChange(Number.parseInt(event.target.value, 10))}
        style={{ ...atelierFieldStyle, width: 88, marginLeft: 8 }}
      />
    </label>
  );
}

function ImageChoice({
  imageId,
  onToggle,
  onClear,
}: {
  imageId: string | null;
  onToggle: () => void;
  onClear: () => void;
}) {
  const word = imageId ? getBankWord(imageId) : null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {word ? (
        <Image
          src={word.imageUrl}
          alt=""
          width={36}
          height={28}
          style={{ width: 36, height: 28, objectFit: "contain" }}
        />
      ) : null}
      <TextButton onClick={onToggle}>{word ? "Changer l'image" : "Choisir une image"}</TextButton>
      {word ? <TextButton onClick={onClear}>Gommettes</TextButton> : null}
    </span>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} style={tinyButtonStyle}>
      {children}
    </button>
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
} as const;
