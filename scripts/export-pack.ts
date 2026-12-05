/**
 * Exporte un pack de fiches thématiques : un PDF A4, trois images
 * de présentation et une annonce pour Etsy ou Teachers Pay Teachers.
 *
 * Exemples :
 *   npx tsx scripts/export-pack.ts --theme animaux --level PS
 *   npx tsx scripts/export-pack.ts packs/animaux-ferme-ps.json
 *   npx tsx scripts/export-pack.ts --config packs/animaux-ferme-gs.json
 *
 * Le style des images se règle dans packs/style.json.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { getMathLevel } from "@/lib/gommettes/levels";
import type { LevelId } from "@/lib/gommettes/types";
import { buildThemedPack } from "@/lib/packs/etsy/assemble";
import { LEVEL_IDS, loadPackConfig, loadStyle, packConfigSchema } from "@/lib/packs/etsy/config";
import { rasterizePages, renderMockups } from "@/lib/packs/etsy/mockups";
import { getVocabTheme } from "@/lib/vocabulaire/themes";

type Flags = {
  theme: string;
  level: string;
  config: string;
  style: string;
  out: string;
  title: string;
  slug: string;
  help: boolean;
};

function parseArgs(argv: string[]): Flags {
  const flags: Flags = {
    theme: "",
    level: "",
    config: "",
    style: "",
    out: "exports",
    title: "",
    slug: "",
    help: false,
  };
  const rest: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    const next = () => {
      const value = argv[index + 1];
      if (!value) throw new Error(`Option sans valeur: ${arg}`);
      index += 1;
      return value;
    };
    if (arg === "--theme") flags.theme = next();
    else if (arg === "--level") flags.level = next();
    else if (arg === "--config") flags.config = next();
    else if (arg === "--style") flags.style = next();
    else if (arg === "--out") flags.out = next();
    else if (arg === "--title") flags.title = next();
    else if (arg === "--slug") flags.slug = next();
    else if (arg === "--help" || arg === "-h") flags.help = true;
    else rest.push(arg);
  }
  if (!flags.config && rest.length === 1) flags.config = rest[0] ?? "";
  if (rest.length > 1) {
    throw new Error("Un seul fichier de configuration à la fois.");
  }
  return flags;
}

function helpText(): string {
  return [
    "Usage :",
    "  npx tsx scripts/export-pack.ts --theme animaux --level PS",
    "  npx tsx scripts/export-pack.ts packs/animaux-ferme-ps.json",
    "",
    "Options :",
    "  --config   fichier JSON du pack",
    "  --theme    thème de vocabulaire (animaux, legumes, ...)",
    "  --level    PS, MS, GS, CP, CE1 ou CE2",
    "  --title    titre du pack",
    "  --slug     dossier de sortie",
    "  --style    fichier de style (défaut packs/style.json)",
    "  --out      dossier parent (défaut exports)",
  ].join("\n");
}

function shortCaption(label: string): string {
  return label
    .replace("Relier l'image au mot, ", "Relier, ")
    .replace("Coloriage magique, ", "")
    .replace("Associer le domino au résultat", "Associer le domino")
    .replace("Étiquettes à découper", "Étiquettes")
    .replace("Dominos à additionner", "Dominos");
}

function isLevel(value: string): value is LevelId {
  return (LEVEL_IDS as readonly string[]).includes(value);
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    console.log(helpText());
    return;
  }
  const root = process.cwd();
  const style = loadStyle(path.resolve(root, flags.style || "packs/style.json"));
  const config = flags.config
    ? loadPackConfig(path.resolve(root, flags.config))
    : packConfigSchema.parse({
        slug: flags.slug || `${flags.theme}-${flags.level.toLowerCase()}`,
        title: flags.title || (flags.theme ? getVocabTheme(flags.theme).title : ""),
        subtitle: flags.level && isLevel(flags.level) ? getMathLevel(flags.level).label : undefined,
        themeId: flags.theme,
        levelId: flags.level,
      });
  if (flags.title) config.title = flags.title;
  if (flags.slug) config.slug = flags.slug;
  if (!flags.config && (!flags.theme || !flags.level)) {
    throw new Error("Indique un fichier JSON, ou bien --theme et --level.");
  }

  const pack = await buildThemedPack(config, style, root);
  const outDir = path.resolve(root, flags.out, config.slug);
  mkdirSync(outDir, { recursive: true });
  const pdfPath = path.join(outDir, `${config.slug}.pdf`);
  writeFileSync(pdfPath, pack.pdf);
  writeFileSync(path.join(outDir, "listing.txt"), pack.listing.text);

  const scratch = mkdtempSync(path.join(tmpdir(), "usako-pack-"));
  try {
    const wanted = [1, ...pack.previewPages];
    const rendered = rasterizePages(pdfPath, wanted, scratch);
    const href = (page: number) => {
      const file = rendered.get(page);
      if (!file) throw new Error(`Page ${page} absente du rendu.`);
      return file;
    };
    const captions = pack.fiches.flatMap((fiche) =>
      Array.from({ length: fiche.pages }, () => shortCaption(fiche.label)),
    );
    await renderMockups({
      root,
      outDir,
      style,
      model: {
        title: config.title,
        subtitle: pack.subtitle,
        pageCount: pack.pageCount,
        worksheetPages: pack.worksheetPages,
        checklist: pack.checklist,
        captions: captions.slice(0, 6),
        coverImage: href(1),
        stackImages: pack.previewPages.slice(0, 2).map((page) => href(page)),
        gridImages: pack.previewPages.slice(0, 6).map((page) => href(page)),
      },
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log(`${config.slug}`);
  console.log(
    `PDF ${path.relative(root, pdfPath)} (${pack.pageCount} pages, ${pack.worksheetPages} fiches)`,
  );
  for (const fiche of pack.fiches) {
    console.log(`  p.${fiche.page} ${fiche.label} (${fiche.pages})`);
  }
  console.log("Images mockup-1.png, mockup-2.png, mockup-3.png");
  console.log("Annonce listing.txt");
  for (const warning of pack.warnings) console.log(`Note: ${warning}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
