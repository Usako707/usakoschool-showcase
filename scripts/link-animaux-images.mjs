/**
 * Link animal PNGs onto catalogue-animaux LexiconItems.
 * Usage: node scripts/link-animaux-images.mjs
 * Idempotent; does not delete items.
 *
 * Mirrors teacher upload pattern:
 * - copy file to storage/resources/YYYY/MM/{ts}-{uuid8}-{basename}.png
 * - LexiconAsset.imageUrl = private://resources/YYYY/MM/{fileName}
 * - source=upload, status=approved; demote prior approved assets to draft
 */
import { randomUUID } from "node:crypto";
import { access, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT, "public", "assets", "packs", "animaux");
const STORAGE_ROOT = path.join(ROOT, "storage", "resources");
const PRIVATE_PREFIX = "private://resources/";
const PACK_SLUG = "catalogue-animaux";

const ANIMAL_FILES = [
  "chat",
  "chaton",
  "chien",
  "chiot",
  "oiseau",
  "poussin",
  "poule",
  "coq",
  "vache",
  "taureau",
  "veau",
];

function normalizeLabel(label) {
  return String(label || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "");
}

function buildPrivateUrl(year, month, fileName) {
  return `${PRIVATE_PREFIX}${year}/${month}/${fileName}`;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const pack =
    (await prisma.lexiconPack.findUnique({
      where: { slug: PACK_SLUG },
      select: { id: true, slug: true, title: true, createdBy: true },
    })) ||
    (await prisma.lexiconPack.findFirst({
      where: {
        OR: [
          { title: { contains: "nimaux" } },
          { slug: { contains: "animaux" } },
        ],
      },
      select: { id: true, slug: true, title: true, createdBy: true },
    }));

  // Also try accented title via normalized match in JS if needed
  let resolved = pack;
  if (!resolved) {
    const all = await prisma.lexiconPack.findMany({
      select: { id: true, slug: true, title: true, createdBy: true },
    });
    resolved = all.find((p) => {
      const n = normalizeLabel(p.title);
      const s = normalizeLabel(p.slug);
      return n.includes("animaux") || s.includes("animaux");
    });
  }

  if (!resolved) {
    throw new Error("Pack Animaux / catalogue-animaux introuvable.");
  }

  console.log(`Pack: ${resolved.slug} / ${resolved.title} (id=${resolved.id})`);

  const items = await prisma.lexiconItem.findMany({
    where: { packId: resolved.id },
    include: {
      assets: {
        select: { id: true, imageUrl: true, status: true, source: true },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { sortOrder: "asc" },
  });

  const byNorm = new Map();
  for (const item of items) {
    byNorm.set(normalizeLabel(item.label), item);
  }

  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const outputFolder = path.join(STORAGE_ROOT, year, month);
  await mkdir(outputFolder, { recursive: true });

  let linked = 0;
  let skipped = 0;
  const unmatched = [];
  const missingFiles = [];
  const results = [];

  for (const base of ANIMAL_FILES) {
    const srcPath = path.join(ASSETS_DIR, `${base}.png`);
    if (!(await fileExists(srcPath))) {
      missingFiles.push(`${base}.png`);
      continue;
    }

    const item = byNorm.get(base);
    if (!item) {
      unmatched.push(base);
      continue;
    }

    // Idempotent: if an approved asset already points at a file whose basename
    // contains the animal key and the file still exists, skip recreate.
    const approved = item.assets.filter((a) => a.status === "approved");
    let alreadyOk = false;
    for (const asset of approved) {
      const url = asset.imageUrl || "";
      if (!url.startsWith(PRIVATE_PREFIX)) continue;
      const rel = url.slice(PRIVATE_PREFIX.length);
      const disk = path.join(STORAGE_ROOT, ...rel.split("/"));
      if (await fileExists(disk)) {
        const bn = path.posix.basename(rel).toLowerCase();
        if (bn.includes(base)) {
          alreadyOk = true;
          break;
        }
      }
    }
    if (alreadyOk) {
      skipped += 1;
      results.push({ label: item.label, file: base, action: "skip-existing" });
      continue;
    }

    const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}-${base}.png`;
    const destPath = path.join(outputFolder, fileName);
    await copyFile(srcPath, destPath);
    const imageUrl = buildPrivateUrl(year, month, fileName);

    await prisma.$transaction(async (tx) => {
      await tx.lexiconAsset.updateMany({
        where: { itemId: item.id, status: "approved" },
        data: { status: "draft" },
      });
      await tx.lexiconAsset.create({
        data: {
          itemId: item.id,
          source: "upload",
          status: "approved",
          imageUrl,
          prompt: null,
          createdBy: resolved.createdBy,
        },
      });
    });

    linked += 1;
    results.push({ label: item.label, file: base, action: "linked", imageUrl });
    // tiny delay so Date.now() differs if many in same ms
    await new Promise((r) => setTimeout(r, 2));
  }

  const unmatchedItems = items
    .filter((it) => !ANIMAL_FILES.includes(normalizeLabel(it.label)))
    .map((it) => it.label);

  console.log(JSON.stringify({
    packSlug: resolved.slug,
    packTitle: resolved.title,
    itemCount: items.length,
    linked,
    skipped,
    unmatchedFiles: unmatched,
    unmatchedItems,
    missingFiles,
    results,
  }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
