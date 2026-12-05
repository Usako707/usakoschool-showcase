import { NextRequest, NextResponse } from "next/server";

import { readJsonOrNull } from "@/lib/http/body-size";
import { requireAdmin } from "@/lib/packs/ready-pdf-admin";
import {
  createReadyPdfPackGroup,
  groupSlugTaken,
  listReadyPdfPackGroups,
} from "@/lib/packs/ready-pdf-pack-group-store";
import { validateGroupFields } from "@/lib/packs/ready-pdf-pack-groups";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ groups: await listReadyPdfPackGroups() });
}

// Nouveau groupe de niveaux (JSON { title, slug }), sans pack au départ.
export async function POST(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = (await readJsonOrNull(request)) as {
    title?: unknown;
    slug?: unknown;
  } | null;
  const validated = validateGroupFields({
    title: typeof body?.title === "string" ? body.title : "",
    slug: typeof body?.slug === "string" ? body.slug : "",
  });
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  if (await groupSlugTaken(validated.fields.slug)) {
    return NextResponse.json({ error: "Cet identifiant est déjà utilisé." }, { status: 409 });
  }
  const group = await createReadyPdfPackGroup(validated.fields);
  return NextResponse.json({ group }, { status: 201 });
}
