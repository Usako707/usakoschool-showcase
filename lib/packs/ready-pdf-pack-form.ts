import {
  MAX_PDF_FILES,
  MAX_PREVIEWS,
  isValidPreviewKey,
  pdfDisplayName,
  validatePackFields,
  type PackFields,
} from "@/lib/packs/ready-pdf-packs";

// Lecture du formulaire admin (multipart) sans accès disque ni base.
// PDF déjà enregistrés : keepFile (id, dans l'ordre voulu) et fileName_<id>.
// Nouveaux PDF : pdfs (fichiers) et pdfNames (noms affichés), dans le même ordre.

export type KeptPdfFile = { id: string; name: string };
export type NewPdfFile = { file: File; name: string };

// Groupe de niveaux choisi dans le formulaire (groupId null : pack seul).
export type PackGroupChoice = {
  groupId: string | null;
  variantLabel: string | null;
  groupBundle: boolean;
};

export type ParsedPackForm = {
  fields: PackFields;
  visible: boolean;
  group: PackGroupChoice;
  keptFiles: KeptPdfFile[];
  newPdfs: NewPdfFile[];
  keptPreviewKeys: string[];
  newPreviews: File[];
};

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function nonEmptyFile(value: FormDataEntryValue | null): File | null {
  if (!value || typeof value === "string") return null;
  return value.size > 0 ? value : null;
}

export function parsePackForm(
  form: FormData,
): { ok: true; data: ParsedPackForm } | { ok: false; error: string } {
  const validated = validatePackFields({
    slug: text(form, "slug"),
    title: text(form, "title"),
    level: text(form, "level"),
    description: text(form, "description"),
    pagesLabel: text(form, "pagesLabel"),
    price: text(form, "price"),
  });
  if (!validated.ok) return validated;

  const groupId = text(form, "groupId").trim();
  if (groupId && !/^\d{1,19}$/.test(groupId)) {
    return { ok: false, error: "Groupe de niveaux invalide." };
  }
  const variantLabel = text(form, "variantLabel").trim();
  if (variantLabel.length > 60) {
    return { ok: false, error: "Le nom du niveau sur la vignette fait 60 caractères au plus." };
  }
  const group: PackGroupChoice = groupId
    ? {
        groupId,
        variantLabel: variantLabel || null,
        groupBundle: text(form, "groupBundle") === "1",
      }
    : { groupId: null, variantLabel: null, groupBundle: false };

  const keptFiles: KeptPdfFile[] = [];
  for (const id of form.getAll("keepFile")) {
    if (typeof id !== "string" || !/^\d{1,19}$/.test(id) || keptFiles.some((f) => f.id === id))
      continue;
    const name = pdfDisplayName(text(form, `fileName_${id}`));
    if (!name) return { ok: false, error: "Chaque PDF doit avoir un nom." };
    keptFiles.push({ id, name });
  }

  const names = form.getAll("pdfNames").map((value) => (typeof value === "string" ? value : ""));
  const newPdfs: NewPdfFile[] = [];
  form.getAll("pdfs").forEach((value, index) => {
    const file = nonEmptyFile(value);
    if (!file) return;
    newPdfs.push({ file, name: pdfDisplayName(names[index] ?? "", file.name) ?? "PDF" });
  });

  if (keptFiles.length + newPdfs.length > MAX_PDF_FILES) {
    return { ok: false, error: `${MAX_PDF_FILES} PDF au plus par pack.` };
  }

  const keptPreviewKeys = form
    .getAll("keepPreview")
    .filter((key): key is string => typeof key === "string" && isValidPreviewKey(key));
  const newPreviews = form
    .getAll("previews")
    .map(nonEmptyFile)
    .filter((file): file is File => file !== null);

  if (keptPreviewKeys.length + newPreviews.length > MAX_PREVIEWS) {
    return { ok: false, error: `${MAX_PREVIEWS} aperçus au plus par pack.` };
  }

  return {
    ok: true,
    data: {
      fields: validated.fields,
      visible: text(form, "visible") === "1",
      group,
      keptFiles,
      newPdfs,
      keptPreviewKeys,
      newPreviews,
    },
  };
}
