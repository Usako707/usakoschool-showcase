import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { buildUniquePackSlug } from "@/lib/packs/slug";

type TeacherRole = "teacher" | "parent" | "admin";

export type ForkNotice = {
  packId: string;
  title: string;
  sourcePackId: string;
  sourceTitle: string;
};

export type CatalogueSourcePack = {
  id: bigint;
  title: string;
  description: string | null;
  level: "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
  subject: string;
  theme: "Fantasy" | "General";
  status: "draft" | "review" | "published" | "archived";
  isReadyMade: boolean;
  publishedAt: Date | null;
  createdBy: bigint;
};

type MutationContext = {
  db: Prisma.TransactionClient;
  packId: bigint;
  itemId: bigint | null;
  assetId: bigint | null;
  forked: boolean;
  source: CatalogueSourcePack;
};

type RunPackMutationInput<T> = {
  packId: bigint;
  userId: bigint;
  role: TeacherRole;
  itemId?: bigint | null;
  assetId?: bigint | null;
  mutate: (context: MutationContext) => Promise<T>;
};

class MissingMutationTarget extends Error {
  kind: "item" | "asset";

  constructor(kind: "item" | "asset") {
    super(kind);
    this.kind = kind;
  }
}

const TITLE_MAX = 180;

function clip(value: string, max: number) {
  if (value.length <= max) {
    return value;
  }

  return value.slice(0, max).trimEnd();
}

export function personalPackTitle(sourceTitle: string, taken: Set<string>) {
  const build = (suffix: string) => {
    const room = Math.max(TITLE_MAX - suffix.length, 1);
    const base = sourceTitle.trim().slice(0, room).trimEnd() || "Pack";
    return clip(`${base}${suffix}`, TITLE_MAX);
  };

  const first = build(" (ma version)");
  if (!taken.has(first)) {
    return first;
  }

  for (let index = 2; index <= 30; index += 1) {
    const candidate = build(` (ma version ${index})`);
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return build(` (ma version ${Date.now().toString().slice(-5)})`);
}

export function personalPackDescription(sourceTitle: string, original: string | null) {
  const line = `Version personnelle du pack préfait « ${sourceTitle} ». Le catalogue d'origine reste inchangé.`;
  const rest = original?.trim();
  if (!rest) {
    return line;
  }

  if (rest.includes(line)) {
    return rest;
  }

  return `${line}\n\n${rest}`;
}

function isPublishedCatalogue(pack: { isReadyMade: boolean; status: string }) {
  return pack.isReadyMade && pack.status === "published";
}

function canMutateDirectly(role: TeacherRole, ownerId: bigint, userId: bigint) {
  return role === "admin" || ownerId === userId;
}

async function buildPersonalTitle(userId: bigint, sourceTitle: string) {
  const existing = await prisma.lexiconPack.findMany({
    where: {
      createdBy: userId,
      title: { contains: "(ma version)" },
    },
    select: { title: true },
  });

  return personalPackTitle(sourceTitle, new Set(existing.map((pack) => pack.title)));
}

export async function runPackMutation<T>(
  input: RunPackMutationInput<T>,
): Promise<{ error: NextResponse } | { value: T; fork: ForkNotice | null }> {
  if (input.role !== "teacher" && input.role !== "parent" && input.role !== "admin") {
    return {
      error: NextResponse.json({ error: "Connecte-toi pour utiliser ton atelier." }, { status: 403 }),
    };
  }

  const source = await prisma.lexiconPack.findUnique({
    where: { id: input.packId },
    select: {
      id: true,
      title: true,
      description: true,
      level: true,
      subject: true,
      theme: true,
      status: true,
      isReadyMade: true,
      publishedAt: true,
      createdBy: true,
    },
  });

  if (!source) {
    return { error: NextResponse.json({ error: "Pack introuvable." }, { status: 404 }) };
  }

  const shouldFork = isPublishedCatalogue(source);
  if (!shouldFork && !canMutateDirectly(input.role, source.createdBy, input.userId)) {
    return {
      error: NextResponse.json({ error: "Action non autorisée sur ce pack." }, { status: 403 }),
    };
  }

  const requestedItemId = input.itemId ?? null;
  const requestedAssetId = input.assetId ?? null;

  if (requestedAssetId && !requestedItemId) {
    return { error: NextResponse.json({ error: "Identifiants invalides." }, { status: 400 }) };
  }

  let forkMeta: { title: string; slug: string } | null = null;
  if (shouldFork) {
    const title = await buildPersonalTitle(input.userId, source.title);
    const slug = await buildUniquePackSlug(title);
    forkMeta = { title, slug };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (!shouldFork || !forkMeta) {
        const itemId = await requireItem(tx, source.id, requestedItemId);
        const assetId = await requireAsset(tx, itemId, requestedAssetId);
        const value = await input.mutate({
          db: tx,
          packId: source.id,
          itemId,
          assetId,
          forked: false,
          source,
        });

        return { value, fork: null as ForkNotice | null };
      }

      const sourceItems = await tx.lexiconItem.findMany({
        where: { packId: source.id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: { assets: { orderBy: [{ createdAt: "asc" }] } },
      });

      if (requestedItemId && !sourceItems.some((item) => item.id === requestedItemId)) {
        throw new MissingMutationTarget("item");
      }

      if (requestedAssetId) {
        const sourceItem = sourceItems.find((item) => item.id === requestedItemId);
        if (!sourceItem?.assets.some((asset) => asset.id === requestedAssetId)) {
          throw new MissingMutationTarget("asset");
        }
      }

      const created = await tx.lexiconPack.create({
        data: {
          slug: forkMeta.slug,
          title: forkMeta.title,
          description: personalPackDescription(source.title, source.description),
          level: source.level,
          subject: source.subject,
          theme: source.theme,
          status: "draft",
          isReadyMade: false,
          forkedFromPackId: source.id,
          createdBy: input.userId,
          publishedAt: null,
        },
        select: { id: true, title: true },
      });

      const itemIdMap = new Map<bigint, bigint>();
      const assetIdMap = new Map<bigint, bigint>();

      for (const item of sourceItems) {
        const copy = await tx.lexiconItem.create({
          data: {
            packId: created.id,
            label: item.label,
            phonetic: item.phonetic,
            hint: item.hint,
            sortOrder: item.sortOrder,
          },
          select: { id: true },
        });
        itemIdMap.set(item.id, copy.id);

        for (const asset of item.assets) {
          const assetCopy = await tx.lexiconAsset.create({
            data: {
              itemId: copy.id,
              source: asset.source,
              status: asset.status,
              imageUrl: asset.imageUrl,
              prompt: asset.prompt,
              createdBy: input.userId,
            },
            select: { id: true },
          });
          assetIdMap.set(asset.id, assetCopy.id);
        }
      }

      const mappedItemId = requestedItemId ? (itemIdMap.get(requestedItemId) ?? null) : null;
      const mappedAssetId = requestedAssetId ? (assetIdMap.get(requestedAssetId) ?? null) : null;
      if (requestedItemId && !mappedItemId) {
        throw new MissingMutationTarget("item");
      }
      if (requestedAssetId && !mappedAssetId) {
        throw new MissingMutationTarget("asset");
      }

      const value = await input.mutate({
        db: tx,
        packId: created.id,
        itemId: mappedItemId,
        assetId: mappedAssetId,
        forked: true,
        source,
      });

      return {
        value,
        fork: {
          packId: created.id.toString(),
          title: created.title,
          sourcePackId: source.id.toString(),
          sourceTitle: source.title,
        } satisfies ForkNotice,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof MissingMutationTarget) {
      const message =
        error.kind === "item"
          ? "Item introuvable dans ce pack."
          : "Asset introuvable pour cet item.";
      return { error: NextResponse.json({ error: message }, { status: 404 }) };
    }

    throw error;
  }
}

async function requireItem(tx: Prisma.TransactionClient, packId: bigint, itemId: bigint | null) {
  if (!itemId) {
    return null;
  }

  const item = await tx.lexiconItem.findFirst({
    where: { id: itemId, packId },
    select: { id: true },
  });

  if (!item) {
    throw new MissingMutationTarget("item");
  }

  return item.id;
}

async function requireAsset(
  tx: Prisma.TransactionClient,
  itemId: bigint | null,
  assetId: bigint | null,
) {
  if (!assetId) {
    return null;
  }

  if (!itemId) {
    throw new MissingMutationTarget("asset");
  }

  const asset = await tx.lexiconAsset.findFirst({
    where: { id: assetId, itemId },
    select: { id: true },
  });

  if (!asset) {
    throw new MissingMutationTarget("asset");
  }

  return asset.id;
}
