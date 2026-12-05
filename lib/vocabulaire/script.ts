import type { ScriptChoice, ScriptId, VocabMode } from "@/lib/vocabulaire/types";

export const SCRIPTS: readonly ScriptChoice[] = [
  {
    id: "capitales",
    label: "Capitales",
    hint: "Le mot en lettres majuscules.",
  },
  {
    id: "script",
    label: "Script",
    hint: "Le mot en lettres d'imprimerie.",
  },
  {
    id: "cursive",
    label: "Cursive",
    hint: "Le mot en écriture cursive, lettres attachées.",
  },
];

export function formatWord(label: string, script: ScriptId): string {
  const clean = label.trim();
  if (script === "capitales") {
    return clean.toLocaleUpperCase("fr-FR");
  }
  return clean.toLocaleLowerCase("fr-FR");
}

export function vocabInstruction(mode: VocabMode, variant: "eleve" | "corrige"): string {
  if (variant === "corrige") {
    if (mode === "ecrire") return "Voici les mots attendus sous chaque image.";
    if (mode === "relier") return "Les traits relient chaque image à son mot.";
    return "Voici chaque image avec sa bonne étiquette.";
  }
  if (mode === "ecrire") return "Regarde l'image, puis écris le mot.";
  if (mode === "relier") return "Relie chaque image au bon mot.";
  return "Découpe les étiquettes le long des pointillés, puis colle le bon mot dans la case sous chaque image.";
}
