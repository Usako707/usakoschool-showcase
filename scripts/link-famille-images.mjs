/**
 * Link Famille PNGs onto catalogue-famille LexiconItems.
 * Usage: node scripts/link-famille-images.mjs
 * Idempotent; does not delete items.
 * Expects PNGs in public/assets/packs/famille/. Missing files are reported, not fatal.
 */
import { randomUUID } from "node:crypto";
import { access, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT, "public", "assets", "packs", "famille");
const STORAGE_ROOT = path.join(ROOT, "storage", "resources");
const PRIVATE_PREFIX = "private://resources/";
const PACK_SLUG = "catalogue-famille";

// file = PNG basename under packs/famille; match = normalizeLabel(item.label)
// After mamie/papi rename, grand-mère/grand-père keep mamie.png/papi.png.
// Old grandmere.png/grandpere.png and tonton/tata stay on disk for gallery only.
const FAMILLE_LINKS = [
  { file: "maman", match: "maman" },
  { file: "papa", match: "papa" },
  { file: "bebe", match: "bebe" },
  { file: "enfant", match: "enfant" },
  { file: "mamie", match: "grandmere" },
  { file: "papi", match: "grandpere" },
  { file: "frere", match: "frere" },
  { file: "soeur", match: "soeur" },
  { file: "cousin", match: "cousin" },
  { file: "cousine", match: "cousine" },
  { file: "oncle", match: "oncle" },
  { file: "tante", match: "tante" },
];
const FAMILLE_FILES = FAMILLE_LINKS.map((x) => x.file);
const FAMILLE_MATCHES = new Set(FAMILLE_LINKS.map((x) => x.match));

function normalizeLabel(label) {
  return String(label || "")
    .replace(/Œ/g, "oe")
    .replace(/œ/g, "oe")
    .replace(/Æ/g, "ae")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "");
}

function buildPrivateUrl(year, month, fileName) {
  return PRIVATE_PREFIX + year + "/" + month + "/" + fileName;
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
  let resolved = await prisma.lexiconPack.findUnique({
    where: { slug: PACK_SLUG },
    select: { id: true, slug: true, title: true, createdBy: true },
  });
  if (!resolved) {
    const all = await prisma.lexiconPack.findMany({
      select: { id: true, slug: true, title: true, createdBy: true },
    });
    resolved =
      all.find((p) => {
        const n = normalizeLabel(p.title);
        const s = normalizeLabel(p.slug);
        return n.includes("famille") || s.includes("famille");
      }) || null;
  }
  if (!resolved) throw new Error("Pack Famille introuvable.");

  console.log("Pack:", resolved.slug, "/", resolved.title, "id=" + resolved.id);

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
  for (const item of items) byNorm.set(normalizeLabel(item.label), item);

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

  for (const { file: base, match } of FAMILLE_LINKS) {
    const srcPath = path.join(ASSETS_DIR, base + ".png");
    if (!(await fileExists(srcPath))) {
      missingFiles.push(base + ".png");
      continue;
    }
    const item = byNorm.get(match);
    if (!item) {
      unmatched.push(base);
      continue;
    }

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

    const fileName = Date.now() + "-" + randomUUID().slice(0, 8) + "-" + base + ".png";
    const destPath = path.join(outputFolder, fileName);
    await copyFile(srcPath, destPath);
    const imageUrl = buildPrivateUrl(year, month, fileName);

    await prisma["$transaction"](async (tx) => {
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
    await new Promise((r) => setTimeout(r, 2));
  }

  const unmatchedItems = items
    .filter((it) => !FAMILLE_MATCHES.has(normalizeLabel(it.label)))
    .map((it) => it.label);

  console.log(
    JSON.stringify(
      {
        packSlug: resolved.slug,
        packTitle: resolved.title,
        itemCount: items.length,
        linked,
        skipped,
        unmatchedFiles: unmatched,
        unmatchedItems,
        missingFiles,
        results,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma["$disconnect"]();
  });
