import type { CSSProperties } from "react";

import { atelierFieldStyle } from "@/components/teacher/atelier-ui";
import { CustomInstructionField } from "@/components/teacher/custom-instruction-field";
import {
  CUSTOM_SUM_MAX,
  CUSTOM_TARGET_MAX,
  CUSTOM_TARGET_MIN,
  MAX_CUSTOM_APPLE_ROWS,
  MAX_CUSTOM_FRAMES,
  MAX_CUSTOM_LEFTS,
  MAX_CUSTOM_PAIRS,
  MIN_CUSTOM_APPLE_ROWS,
  MIN_CUSTOM_PAIRS,
  type MathsCpCustomContent,
} from "@/lib/maths-cp/custom";
import { mathsCpInstruction } from "@/lib/maths-cp/templates";

type Content<M extends MathsCpCustomContent["mode"]> = Extract<MathsCpCustomContent, { mode: M }>;

function range(min: number, max: number): number[] {
  return Array.from({ length: max - min + 1 }, (_, index) => min + index);
}

const selectStyle: CSSProperties = { ...atelierFieldStyle, width: "auto", minWidth: 64 };

const tinyButtonStyle: CSSProperties = {
  border: "none",
  background: "transparent",
  color: "#6b4d91",
  fontWeight: 800,
  fontSize: 12,
  cursor: "pointer",
  padding: 0,
  flexShrink: 0,
};

function NumberSelect({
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
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      style={selectStyle}
    >
      {range(min, max).map((item) => (
        <option key={item} value={item}>
          {item}
        </option>
      ))}
    </select>
  );
}

/** Contenu et consigne à écrire soi-même, pour chacun des trois exercices de maths CP (Premium). */
export function MathsCpCustomEditor({
  content,
  instruction,
  onContent,
  onInstruction,
  onRestart,
}: {
  content: MathsCpCustomContent;
  instruction: string;
  onContent: (content: MathsCpCustomContent) => void;
  onInstruction: (instruction: string) => void;
  onRestart: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {content.mode === "decomposer" ? (
        <DecomposeEditor content={content} onChange={onContent} />
      ) : null}
      {content.mode === "pommes" ? <PommesEditor content={content} onChange={onContent} /> : null}
      {content.mode === "relier" ? <RelierEditor content={content} onChange={onContent} /> : null}
      <CustomInstructionField
        value={instruction}
        standard={mathsCpInstruction(content.mode, "eleve")}
        onChange={onInstruction}
      />
      <button
        type="button"
        onClick={onRestart}
        style={{ ...tinyButtonStyle, fontSize: 13, alignSelf: "flex-start" }}
      >
        Recommencer avec un exemple
      </button>
    </div>
  );
}

function DecomposeEditor({
  content,
  onChange,
}: {
  content: Content<"decomposer">;
  onChange: (content: MathsCpCustomContent) => void;
}) {
  const frames = content.frames;

  function update(index: number, frame: { target: number; lefts: readonly number[] }) {
    onChange({ ...content, frames: frames.map((item, i) => (i === index ? frame : item)) });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        {`Choisis jusqu'à ${MAX_CUSTOM_FRAMES} nombres, puis les additions à compléter pour chacun.`}
      </p>
      {frames.map((frame, index) => (
        <div
          key={index}
          style={{
            border: "1px solid rgba(134,98,175,0.25)",
            borderRadius: 12,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="text-xs" style={{ color: "#1c2857", fontWeight: 800 }}>
              Nombre
            </span>
            <NumberSelect
              label={`Nombre à décomposer ${index + 1}`}
              value={frame.target}
              min={CUSTOM_TARGET_MIN}
              max={CUSTOM_TARGET_MAX}
              onChange={(target) =>
                update(index, { target, lefts: frame.lefts.map((left) => Math.min(left, target)) })
              }
            />
            {frames.length > 1 ? (
              <button
                type="button"
                onClick={() =>
                  onChange({ ...content, frames: frames.filter((_, i) => i !== index) })
                }
                style={tinyButtonStyle}
              >
                Retirer ce nombre
              </button>
            ) : null}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {frame.lefts.map((left, leftIndex) => (
              <span
                key={leftIndex}
                style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <NumberSelect
                  label={`Addition ${leftIndex + 1} du nombre ${index + 1}, premier nombre`}
                  value={left}
                  min={0}
                  max={frame.target}
                  onChange={(value) =>
                    update(index, {
                      ...frame,
                      lefts: frame.lefts.map((item, i) => (i === leftIndex ? value : item)),
                    })
                  }
                />
                <span style={{ color: "#1c2857", fontWeight: 800 }}>+ ...</span>
                {frame.lefts.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Retirer l'addition ${leftIndex + 1} du nombre ${index + 1}`}
                    onClick={() =>
                      update(index, {
                        ...frame,
                        lefts: frame.lefts.filter((_, i) => i !== leftIndex),
                      })
                    }
                    style={tinyButtonStyle}
                  >
                    Retirer
                  </button>
                ) : null}
              </span>
            ))}
          </div>
          {frame.lefts.length < MAX_CUSTOM_LEFTS ? (
            <button
              type="button"
              onClick={() => {
                const free = range(0, frame.target).find((value) => !frame.lefts.includes(value));
                if (free === undefined) return;
                update(index, { ...frame, lefts: [...frame.lefts, free] });
              }}
              style={{ ...tinyButtonStyle, alignSelf: "flex-start" }}
            >
              Ajouter une addition
            </button>
          ) : null}
        </div>
      ))}
      {frames.length < MAX_CUSTOM_FRAMES ? (
        <button
          type="button"
          onClick={() => {
            const free = range(CUSTOM_TARGET_MIN, CUSTOM_TARGET_MAX).find(
              (value) => !frames.some((frame) => frame.target === value),
            );
            const target = free ?? CUSTOM_TARGET_MIN;
            onChange({
              ...content,
              frames: [...frames, { target, lefts: range(0, Math.min(target, 3)) }],
            });
          }}
          style={{ ...tinyButtonStyle, fontSize: 13, alignSelf: "flex-start" }}
        >
          Ajouter un nombre
        </button>
      ) : null}
    </div>
  );
}

function PommesEditor({
  content,
  onChange,
}: {
  content: Content<"pommes">;
  onChange: (content: MathsCpCustomContent) => void;
}) {
  const counts = content.counts;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        Chaque ligne est un nombre de pommes à dessiner. La première ligne est l&apos;exemple : ses
        pommes sont déjà dessinées pour l&apos;enfant.
      </p>
      {counts.map((count, index) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="text-xs" style={{ color: "#1c2857", fontWeight: 800, minWidth: 74 }}>
            {index === 0 ? "Exemple" : `Ligne ${index + 1}`}
          </span>
          <NumberSelect
            label={
              index === 0 ? "Nombre de pommes de l'exemple" : `Nombre de pommes, ligne ${index + 1}`
            }
            value={count}
            min={1}
            max={10}
            onChange={(value) =>
              onChange({
                ...content,
                counts: counts.map((item, i) => (i === index ? value : item)),
              })
            }
          />
          {counts.length > MIN_CUSTOM_APPLE_ROWS ? (
            <button
              type="button"
              aria-label={`Retirer la ligne ${index + 1}`}
              onClick={() => onChange({ ...content, counts: counts.filter((_, i) => i !== index) })}
              style={tinyButtonStyle}
            >
              Retirer
            </button>
          ) : null}
        </div>
      ))}
      {counts.length < MAX_CUSTOM_APPLE_ROWS ? (
        <button
          type="button"
          onClick={() => onChange({ ...content, counts: [...counts, 5] })}
          style={{ ...tinyButtonStyle, fontSize: 13, alignSelf: "flex-start" }}
        >
          Ajouter une ligne
        </button>
      ) : null}
    </div>
  );
}

function RelierEditor({
  content,
  onChange,
}: {
  content: Content<"relier">;
  onChange: (content: MathsCpCustomContent) => void;
}) {
  const pairs = content.pairs;

  function update(index: number, pair: { addLeft: number; addRight: number }) {
    onChange({ ...content, pairs: pairs.map((item, i) => (i === index ? pair : item)) });
  }

  function addPair() {
    const used = new Set(pairs.map((pair) => pair.addLeft + pair.addRight));
    const sum = range(1, CUSTOM_SUM_MAX).find((value) => !used.has(value));
    if (sum === undefined) return;
    const addLeft = Math.min(1, sum);
    onChange({ ...content, pairs: [...pairs, { addLeft, addRight: sum - addLeft }] });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <p className="text-xs" style={{ color: "#64748b", margin: 0 }}>
        Chaque paire relie un calcul et son résultat. Les résultats doivent être tous différents (de
        1 à 10). Les paires sont mélangées sur la fiche.
      </p>
      {pairs.map((pair, index) => (
        <div
          key={index}
          style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
        >
          <NumberSelect
            label={`Paire ${index + 1}, premier nombre`}
            value={pair.addLeft}
            min={0}
            max={CUSTOM_SUM_MAX}
            onChange={(addLeft) => update(index, { ...pair, addLeft })}
          />
          <span style={{ color: "#1c2857", fontWeight: 800 }}>+</span>
          <NumberSelect
            label={`Paire ${index + 1}, second nombre`}
            value={pair.addRight}
            min={0}
            max={CUSTOM_SUM_MAX}
            onChange={(addRight) => update(index, { ...pair, addRight })}
          />
          <span
            style={{ color: "#1c2857", fontWeight: 800 }}
          >{`= ${pair.addLeft + pair.addRight}`}</span>
          {pairs.length > MIN_CUSTOM_PAIRS ? (
            <button
              type="button"
              aria-label={`Retirer la paire ${index + 1}`}
              onClick={() => onChange({ ...content, pairs: pairs.filter((_, i) => i !== index) })}
              style={tinyButtonStyle}
            >
              Retirer
            </button>
          ) : null}
        </div>
      ))}
      {pairs.length < MAX_CUSTOM_PAIRS ? (
        <button
          type="button"
          onClick={addPair}
          style={{ ...tinyButtonStyle, fontSize: 13, alignSelf: "flex-start" }}
        >
          Ajouter une paire
        </button>
      ) : null}
    </div>
  );
}
