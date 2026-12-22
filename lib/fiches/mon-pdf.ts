export const MAX_MON_PDF_FICHES = 12;
export const MAX_MON_PDF_PAGES = 30;
export const MON_PDF_FILE_NAME = "mon-pdf-usako-school.pdf";

export const MON_PDF_ATELIERS = [
  "coloriage",
  "gommettes",
  "vocabulaire",
  "lecture",
  "maths-cp",
] as const;

export type MonPdfAtelier = (typeof MON_PDF_ATELIERS)[number];
export type MonPdfVariant = "eleve" | "corrige";

export const MON_PDF_ATELIER_LABELS: Record<MonPdfAtelier, string> = {
  coloriage: "Coloriage mystère",
  gommettes: "Gommettes et dominos",
  vocabulaire: "Vocabulaire",
  lecture: "Lecture CP",
  "maths-cp": "Maths CP",
};

export type MonPdfItem = {
  id: string;
  atelier: MonPdfAtelier;
  atelierLabel: string;
  title: string;
  variant: MonPdfVariant;
  pageCount: number;
  bytes: Uint8Array;
};

export type MonPdfDraft = {
  id?: string;
  atelier: MonPdfAtelier;
  title: string;
  variant: MonPdfVariant;
  pageCount: number;
  bytes: ArrayBuffer | Uint8Array;
};

export type MonPdfAddFailure = {
  ok: false;
  reason: "fiches" | "pages";
  message: string;
  items: MonPdfItem[];
};

export type MonPdfAddSuccess = {
  ok: true;
  message: string;
  items: MonPdfItem[];
  added: MonPdfItem;
};

export type MonPdfAddResult = MonPdfAddSuccess | MonPdfAddFailure;

export function monPdfVariantLabel(variant: MonPdfVariant): string {
  return variant === "corrige" ? "Corrigé" : "Élève";
}

export function monPdfFichesLimitMessage(): string {
  return `Tu as déjà ${MAX_MON_PDF_FICHES} fiches dans Mon PDF. Retire-en une pour en ajouter une autre.`;
}

export function monPdfPagesLimitMessage(): string {
  return `Mon PDF ne peut pas dépasser ${MAX_MON_PDF_PAGES} pages. Cette fiche ferait dépasser la limite.`;
}

export function totalMonPdfPages(items: readonly { pageCount: number }[]): number {
  return items.reduce((sum, item) => sum + item.pageCount, 0);
}

export function evaluateMonPdfAdd(
  items: readonly { pageCount: number }[],
  incomingPages: number,
): { ok: true } | { ok: false; reason: "fiches" | "pages"; message: string } {
  if (incomingPages < 1) {
    return {
      ok: false,
      reason: "pages",
      message: "Cette fiche n'a pas de page à ajouter.",
    };
  }
  if (items.length >= MAX_MON_PDF_FICHES) {
    return { ok: false, reason: "fiches", message: monPdfFichesLimitMessage() };
  }
  if (totalMonPdfPages(items) + incomingPages > MAX_MON_PDF_PAGES) {
    return { ok: false, reason: "pages", message: monPdfPagesLimitMessage() };
  }
  return { ok: true };
}

export function copyPdfBytes(input: ArrayBuffer | Uint8Array): Uint8Array {
  const view = input instanceof Uint8Array ? input : new Uint8Array(input);
  return new Uint8Array(view);
}

function newItemId(): string {
  return `fiche-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createMonPdfItem(draft: MonPdfDraft): MonPdfItem {
  return {
    id: draft.id ?? newItemId(),
    atelier: draft.atelier,
    atelierLabel: MON_PDF_ATELIER_LABELS[draft.atelier],
    title: draft.title.trim() || "Fiche",
    variant: draft.variant,
    pageCount: draft.pageCount,
    bytes: copyPdfBytes(draft.bytes),
  };
}

export function addMonPdfItem(items: readonly MonPdfItem[], draft: MonPdfDraft): MonPdfAddResult {
  const check = evaluateMonPdfAdd(items, draft.pageCount);
  if (!check.ok) {
    return { ok: false, reason: check.reason, message: check.message, items: [...items] };
  }
  const added = createMonPdfItem(draft);
  const next = [...items, added];
  const message =
    draft.variant === "corrige"
      ? "Le corrigé a été ajouté à Mon PDF."
      : "La fiche a été ajoutée à Mon PDF.";
  return { ok: true, message, items: next, added };
}

export function removeMonPdfItem(items: readonly MonPdfItem[], id: string): MonPdfItem[] {
  return items.filter((item) => item.id !== id);
}

export function moveMonPdfItem(
  items: readonly MonPdfItem[],
  id: string,
  direction: "up" | "down",
): MonPdfItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) {
    return [...items];
  }
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= items.length) {
    return [...items];
  }
  const next = [...items];
  const current = next[index];
  const neighbor = next[swapWith];
  if (!current || !neighbor) {
    return next;
  }
  next[index] = neighbor;
  next[swapWith] = current;
  return next;
}

export function clearMonPdfItems(): MonPdfItem[] {
  return [];
}

export async function countPdfPages(bytes: ArrayBuffer | Uint8Array): Promise<number> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(copyPdfBytes(bytes));
  return doc.getPageCount();
}

export async function mergeMonPdf(items: readonly MonPdfItem[]): Promise<Uint8Array> {
  if (items.length === 0) {
    throw new Error("Ajoute au moins une fiche avant de télécharger.");
  }
  const { PDFDocument } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  merged.setTitle("Mon PDF");
  merged.setAuthor("Usako School");
  merged.setCreator("Usako School");
  merged.setLanguage("fr-FR");
  for (const item of items) {
    const source = await PDFDocument.load(item.bytes);
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) {
      merged.addPage(page);
    }
  }
  return merged.save();
}
