import { NextRequest, NextResponse } from "next/server";

import {
  ADMIN_READY_PDF_MAX_BODY_BYTES,
  BODY_TOO_LARGE_MESSAGE,
  readFormDataWithLimit,
  readJsonWithLimit,
} from "@/lib/http/body-size";
import { parsePackId, requireAdmin } from "@/lib/packs/ready-pdf-admin";
import { parsePackForm } from "@/lib/packs/ready-pdf-pack-form";
import {
  fileErrorMessage,
  removeStoredFiles,
  storePackFiles,
  writtenKeys,
} from "@/lib/packs/ready-pdf-pack-save";
import {
  deleteReadyPdfPack,
  findReadyPdfPack,
  groupExists,
  setReadyPdfPackVisible,
  slugTaken,
  updateReadyPdfPack,
} from "@/lib/packs/ready-pdf-pack-store";
import { UPLOADED_PREVIEW_NAME } from "@/lib/packs/ready-pdf-packs";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function loadPack(context: Context) {
  const id = parsePackId((await context.params).id);
  const pack = id === null ? null : await findReadyPdfPack(id);
  return id !== null && pack ? { id, pack } : null;
}

const notFound = () => NextResponse.json({ error: "Pack introuvable." }, { status: 404 });

export async function GET(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const found = await loadPack(context);
  return found ? NextResponse.json({ pack: found.pack }) : notFound();
}

// Modification complète (multipart) ou bascule de visibilité (JSON { visible }).
export async function PATCH(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const found = await loadPack(context);
  if (!found) return notFound();

  if (request.headers.get("content-type")?.includes("application/json")) {
    const read = await readJsonWithLimit(request, 64 * 1024);
    if (!read.ok && read.reason === "too_large")
      return NextResponse.json({ error: BODY_TOO_LARGE_MESSAGE }, { status: 413 });
    const body = (read.ok ? read.data : null) as { visible?: unknown } | null;
    if (typeof body?.visible !== "boolean") {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }
    await setReadyPdfPackVisible(found.id, body.visible);
    return NextResponse.json({ pack: await findReadyPdfPack(found.id) });
  }

  const read = await readFormDataWithLimit(request, ADMIN_READY_PDF_MAX_BODY_BYTES);
  if (!read.ok && read.reason === "too_large")
    return NextResponse.json({ error: BODY_TOO_LARGE_MESSAGE }, { status: 413 });
  const form = read.ok ? read.form : null;
  if (!form) return NextResponse.json({ error: "Formulaire invalide." }, { status: 400 });
  const parsed = parsePackForm(form);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (await slugTaken(parsed.data.fields.slug, found.id)) {
    return NextResponse.json({ error: "Cet identifiant est déjà utilisé." }, { status: 409 });
  }
  if (parsed.data.group.groupId && !(await groupExists(parsed.data.group.groupId))) {
    return NextResponse.json({ error: "Ce groupe de niveaux n'existe plus." }, { status: 400 });
  }

  let files;
  try {
    files = await storePackFiles(parsed.data, found.pack);
  } catch (error) {
    const message = fileErrorMessage(error);
    if (message) return NextResponse.json({ error: message }, { status: 400 });
    throw error;
  }

  try {
    await updateReadyPdfPack(
      found.id,
      { ...parsed.data.fields, visible: parsed.data.visible },
      files,
      parsed.data.group,
    );
  } catch (error) {
    await removeStoredFiles(
      writtenKeys(files).filter((key) => !found.pack.previewKeys.includes(key)),
    );
    throw error;
  }
  await removeStoredFiles(files.obsolete);
  return NextResponse.json({ pack: await findReadyPdfPack(found.id) });
}

export async function DELETE(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const found = await loadPack(context);
  if (!found) return notFound();

  await deleteReadyPdfPack(found.id);
  await removeStoredFiles([
    ...found.pack.files.map((file) => file.fileKey),
    ...found.pack.previewKeys.filter((key) => UPLOADED_PREVIEW_NAME.test(key)),
  ]);
  return NextResponse.json({ ok: true });
}
