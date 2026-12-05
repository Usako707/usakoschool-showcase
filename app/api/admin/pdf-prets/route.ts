import { NextRequest, NextResponse } from "next/server";

import {
  ADMIN_READY_PDF_MAX_BODY_BYTES,
  BODY_TOO_LARGE_MESSAGE,
  readFormDataWithLimit,
} from "@/lib/http/body-size";
import { requireAdmin } from "@/lib/packs/ready-pdf-admin";
import { parsePackForm } from "@/lib/packs/ready-pdf-pack-form";
import {
  fileErrorMessage,
  removeStoredFiles,
  storePackFiles,
  writtenKeys,
} from "@/lib/packs/ready-pdf-pack-save";
import {
  createReadyPdfPack,
  groupExists,
  listAllReadyPdfPacks,
  slugTaken,
} from "@/lib/packs/ready-pdf-pack-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ packs: await listAllReadyPdfPacks() });
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const read = await readFormDataWithLimit(request, ADMIN_READY_PDF_MAX_BODY_BYTES);
  if (!read.ok && read.reason === "too_large")
    return NextResponse.json({ error: BODY_TOO_LARGE_MESSAGE }, { status: 413 });
  const form = read.ok ? read.form : null;
  if (!form) return NextResponse.json({ error: "Formulaire invalide." }, { status: 400 });
  const parsed = parsePackForm(form);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  if (await slugTaken(parsed.data.fields.slug)) {
    return NextResponse.json({ error: "Cet identifiant est déjà utilisé." }, { status: 409 });
  }
  if (parsed.data.group.groupId && !(await groupExists(parsed.data.group.groupId))) {
    return NextResponse.json({ error: "Ce groupe de niveaux n'existe plus." }, { status: 400 });
  }

  let files;
  try {
    files = await storePackFiles(parsed.data, { files: [], previewKeys: [] });
  } catch (error) {
    const message = fileErrorMessage(error);
    if (message) return NextResponse.json({ error: message }, { status: 400 });
    throw error;
  }

  try {
    const pack = await createReadyPdfPack(
      { ...parsed.data.fields, visible: parsed.data.visible },
      files,
      parsed.data.group,
    );
    return NextResponse.json({ pack }, { status: 201 });
  } catch (error) {
    await removeStoredFiles(writtenKeys(files));
    throw error;
  }
}
