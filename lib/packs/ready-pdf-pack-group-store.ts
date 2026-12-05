import { prisma } from "@/lib/db";
import { PACK_ORDER, toReadyPdfPack, WITH_FILES } from "@/lib/packs/ready-pdf-pack-store";
import {
  buildGroupBundleOffer,
  sortGroupPacks,
  type GroupBundleOffer,
  type GroupFields,
  type GroupMember,
  type ReadyPdfPackGroup,
} from "@/lib/packs/ready-pdf-pack-groups";

// Accès base des groupes de niveaux (packs PDF prêts à imprimer).

const NO_GROUP = { groupId: null, groupOrder: 0, variantLabel: null, groupBundle: false };

type GroupRow = {
  id: bigint;
  slug: string;
  title: string;
  bundlePriceCents: number | null;
  packs: Parameters<typeof toReadyPdfPack>[0][];
};

function toGroup(row: GroupRow): ReadyPdfPackGroup {
  return {
    id: row.id.toString(),
    slug: row.slug,
    title: row.title,
    bundlePriceCents: row.bundlePriceCents,
    packs: sortGroupPacks(row.packs.map(toReadyPdfPack)),
  };
}

const WITH_PACKS = { packs: { orderBy: PACK_ORDER, include: WITH_FILES } };

export async function listReadyPdfPackGroups(): Promise<ReadyPdfPackGroup[]> {
  const rows = await prisma.readyPdfPackGroup.findMany({
    orderBy: [{ title: "asc" }, { id: "asc" }],
    include: WITH_PACKS,
  });
  return rows.map(toGroup);
}

export async function findReadyPdfPackGroup(id: bigint): Promise<ReadyPdfPackGroup | null> {
  const row = await prisma.readyPdfPackGroup.findUnique({ where: { id }, include: WITH_PACKS });
  return row ? toGroup(row) : null;
}

// Fiche produit publique : seulement les packs visibles du groupe.
export async function findVisibleReadyPdfPackGroupBySlug(
  slug: string,
): Promise<ReadyPdfPackGroup | null> {
  const row = await prisma.readyPdfPackGroup.findUnique({
    where: { slug },
    include: {
      packs: { where: { visible: true }, orderBy: PACK_ORDER, include: WITH_FILES },
    },
  });
  if (!row || row.packs.length === 0) return null;
  return toGroup(row);
}

// Même règle que pour les packs : un identifiant d'adresse ne sert qu'une fois.
export async function groupSlugTaken(slug: string, exceptId?: bigint): Promise<boolean> {
  const group = await prisma.readyPdfPackGroup.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (group !== null && group.id !== exceptId) return true;
  const pack = await prisma.readyPdfPack.findUnique({ where: { slug }, select: { id: true } });
  return pack !== null;
}

export async function createReadyPdfPackGroup(fields: GroupFields): Promise<ReadyPdfPackGroup> {
  const row = await prisma.readyPdfPackGroup.create({ data: fields, include: WITH_PACKS });
  return toGroup(row);
}

// Enregistre le groupe : nom, identifiant, et la liste complète de ses packs
// dans l'ordre des vignettes. Les packs absents de la liste sont retirés du groupe
// (ils restent dans la boutique comme packs seuls).
export async function updateReadyPdfPackGroup(
  id: bigint,
  fields: GroupFields,
  members: GroupMember[],
  // undefined : prix du lot inchangé ; null : pas de lot.
  bundlePriceCents?: number | null,
): Promise<void> {
  const memberIds = members.map((member) => BigInt(member.id));
  await prisma.$transaction([
    prisma.readyPdfPackGroup.update({
      where: { id },
      data: bundlePriceCents === undefined ? fields : { ...fields, bundlePriceCents },
    }),
    prisma.readyPdfPack.updateMany({
      where: { groupId: id, id: { notIn: memberIds } },
      data: NO_GROUP,
    }),
    ...members.map((member, index) =>
      prisma.readyPdfPack.updateMany({
        where: { id: BigInt(member.id) },
        data: {
          groupId: id,
          groupOrder: (index + 1) * 10,
          variantLabel: member.variantLabel,
          groupBundle: member.bundle,
        },
      }),
    ),
  ]);
}

// Supprime le groupe seulement : ses packs redeviennent des packs seuls.
export async function deleteReadyPdfPackGroup(id: bigint): Promise<void> {
  await prisma.$transaction([
    prisma.readyPdfPack.updateMany({ where: { groupId: id }, data: NO_GROUP }),
    prisma.readyPdfPackGroup.delete({ where: { id } }),
  ]);
}

// Vérifie que tous les packs envoyés existent.
export async function allPacksExist(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const count = await prisma.readyPdfPack.count({
    where: { id: { in: ids.map((id) => BigInt(id)) } },
  });
  return count === ids.length;
}

// Lot de tous les niveaux d'un groupe, pour le paiement : null si le groupe
// n'existe pas, n'a pas de prix de lot ou moins de 2 packs achetables.
export async function findGroupBundleOfferBySlug(
  slug: string,
): Promise<{ group: ReadyPdfPackGroup; offer: GroupBundleOffer } | null> {
  const group = await findVisibleReadyPdfPackGroupBySlug(slug);
  if (!group) return null;
  const offer = buildGroupBundleOffer(group);
  return offer ? { group, offer } : null;
}
