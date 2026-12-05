import { NextRequest, NextResponse } from "next/server";

import { readJsonOrNull } from "@/lib/http/body-size";
import { parsePackId, requireAdmin } from "@/lib/packs/ready-pdf-admin";
import {
  allPacksExist,
  deleteReadyPdfPackGroup,
  findReadyPdfPackGroup,
  groupSlugTaken,
  updateReadyPdfPackGroup,
} from "@/lib/packs/ready-pdf-pack-group-store";
import {
  parseBundlePriceInput,
  parseGroupMembers,
  validateGroupFields,
} from "@/lib/packs/ready-pdf-pack-groups";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Groupe introuvable." }, { status: 404 });

async function groupId(context: Context): Promise<bigint | null> {
  const id = parsePackId((await context.params).id);
  if (id === null) return null;
  return (await findReadyPdfPackGroup(id)) ? id : null;
}

export async function GET(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const id = parsePackId((await context.params).id);
  const group = id === null ? null : await findReadyPdfPackGroup(id);
  return group ? NextResponse.json({ group }) : notFound();
}

// Enregistre tout le groupe (JSON { title, slug, bundlePrice, packs: [{ id, variantLabel, bundle }] }).
// bundlePrice : prix du lot de tous les niveaux ("8,90"), vide pour aucun lot, absent pour ne pas y toucher.
// L'ordre de packs est l'ordre des vignettes. Un pack absent est retiré du groupe.
export async function PATCH(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const id = await groupId(context);
  if (id === null) return notFound();

  const body = (await readJsonOrNull(request)) as {
    title?: unknown;
    slug?: unknown;
    packs?: unknown;
    bundlePrice?: unknown;
  } | null;
  const validated = validateGroupFields({
    title: typeof body?.title === "string" ? body.title : "",
    slug: typeof body?.slug === "string" ? body.slug : "",
  });
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const members = parseGroupMembers(body?.packs);
  if (!members.ok) return NextResponse.json({ error: members.error }, { status: 400 });
  const hasBundlePrice = body !== null && "bundlePrice" in body;
  const bundlePrice = parseBundlePriceInput(hasBundlePrice ? body?.bundlePrice : null);
  if (!bundlePrice.ok) return NextResponse.json({ error: bundlePrice.error }, { status: 400 });
  if (await groupSlugTaken(validated.fields.slug, id)) {
    return NextResponse.json({ error: "Cet identifiant est déjà utilisé." }, { status: 409 });
  }
  if (!(await allPacksExist(members.members.map((member) => member.id)))) {
    return NextResponse.json({ error: "Un des packs n'existe plus." }, { status: 400 });
  }

  await updateReadyPdfPackGroup(
    id,
    validated.fields,
    members.members,
    hasBundlePrice ? bundlePrice.cents : undefined,
  );
  return NextResponse.json({ group: await findReadyPdfPackGroup(id) });
}

// Supprime le groupe. Les packs restent, comme packs seuls.
export async function DELETE(request: NextRequest, context: Context) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const id = await groupId(context);
  if (id === null) return notFound();
  await deleteReadyPdfPackGroup(id);
  return NextResponse.json({ ok: true });
}
