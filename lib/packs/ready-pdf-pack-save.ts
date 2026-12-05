import {
  createReadyPdfDisk,
  ReadyPdfFileError,
  type ReadyPdfDisk,
} from "@/lib/packs/ready-pdf-pack-files";
import type { KeptPdfFile, ParsedPackForm } from "@/lib/packs/ready-pdf-pack-form";
import { UPLOADED_PREVIEW_NAME, type ReadyPdfPackFile } from "@/lib/packs/ready-pdf-packs";

export type StoredPackFiles = {
  keptFiles: KeptPdfFile[];
  newFiles: { name: string; fileKey: string }[];
  previewKeys: string[];
  // Fichiers à supprimer du disque une fois la base à jour.
  obsolete: string[];
};

// Enregistre les fichiers envoyés par le formulaire admin.
// En cas d'erreur, les fichiers déjà écrits pendant cet envoi sont supprimés.
export async function storePackFiles(
  form: ParsedPackForm,
  current: { files: ReadyPdfPackFile[]; previewKeys: string[] },
  disk: ReadyPdfDisk = createReadyPdfDisk(),
): Promise<StoredPackFiles> {
  const written: string[] = [];
  try {
    const newFiles: { name: string; fileKey: string }[] = [];
    for (const pdf of form.newPdfs) {
      const fileKey = await disk.savePdf(new Uint8Array(await pdf.file.arrayBuffer()));
      written.push(fileKey);
      newFiles.push({ name: pdf.name, fileKey });
    }
    const added: string[] = [];
    for (const file of form.newPreviews) {
      const key = await disk.savePreview(new Uint8Array(await file.arrayBuffer()));
      written.push(key);
      added.push(key);
    }

    const keptFiles = form.keptFiles.filter((kept) => current.files.some((f) => f.id === kept.id));
    const kept = form.keptPreviewKeys.filter((key) => current.previewKeys.includes(key));
    const previewKeys = [...kept, ...added];

    const obsolete = [
      ...current.files.filter((f) => !keptFiles.some((k) => k.id === f.id)).map((f) => f.fileKey),
      ...current.previewKeys.filter(
        (key) => !previewKeys.includes(key) && UPLOADED_PREVIEW_NAME.test(key),
      ),
    ];
    return { keptFiles, newFiles, previewKeys, obsolete };
  } catch (error) {
    await Promise.all(written.map((name) => disk.remove(name)));
    throw error;
  }
}

export function writtenKeys(stored: StoredPackFiles): string[] {
  return [
    ...stored.newFiles.map((f) => f.fileKey),
    ...stored.previewKeys.filter((key) => UPLOADED_PREVIEW_NAME.test(key)),
  ];
}

export async function removeStoredFiles(
  names: string[],
  disk: ReadyPdfDisk = createReadyPdfDisk(),
) {
  await Promise.all(names.map((name) => disk.remove(name).catch(() => undefined)));
}

export function fileErrorMessage(error: unknown): string | null {
  return error instanceof ReadyPdfFileError ? error.message : null;
}
