import { PDFDocument } from "pdf-lib";

import { getMathLevel } from "@/lib/gommettes/levels";

import {
  checklistFor,
  prepareActivities,
  type Activity,
  type ActivityGroup,
} from "@/lib/packs/etsy/activities";
import {
  buildCover,
  buildDivider,
  buildLegal,
  buildSommaire,
  type SommaireEntry,
} from "@/lib/packs/etsy/brand";
import type { PackConfig, PackStyle } from "@/lib/packs/etsy/config";
import { buildListing, type Listing } from "@/lib/packs/etsy/listing";

export type FicheIndex = {
  label: string;
  page: number;
  pages: number;
};

export type ThemedPack = {
  pdf: Uint8Array;
  pageCount: number;
  worksheetPages: number;
  fiches: FicheIndex[];
  checklist: string[];
  listing: Listing;
  subtitle: string;
  themeLabel: string;
  warnings: string[];
  previewPages: number[];
};

async function pageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount();
}

function selectActivities(activities: Activity[], counts: number[]): Activity[] {
  if (activities.length !== 20) {
    throw new Error(`Le pack contient ${activities.length} fiches. Il en faut 20.`);
  }
  activities.forEach((activity, index) => {
    const pages = counts[index] ?? 0;
    if (pages !== 1) {
      throw new Error(
        `La fiche « ${activity.label} » fait ${pages} pages. Chaque fiche élève doit tenir sur une page.`,
      );
    }
  });
  const labels = new Set(activities.map((activity) => activity.label));
  if (labels.size !== activities.length) {
    throw new Error("Deux fiches portent le même titre.");
  }
  return activities;
}

export async function buildThemedPack(
  config: PackConfig,
  style: PackStyle,
  root: string,
): Promise<ThemedPack> {
  const level = getMathLevel(config.levelId);
  const subtitle = config.subtitle ?? level.label;
  const prepared = await prepareActivities(config, root);
  const studentCounts = await Promise.all(
    prepared.activities.map((item) => pageCount(item.student)),
  );
  const answerCounts = await Promise.all(prepared.activities.map((item) => pageCount(item.answer)));
  const selected = selectActivities(prepared.activities, studentCounts);
  const selectedIndex = new Map(selected.map((item) => [item, true]));

  const fiches: FicheIndex[] = [];
  const answers: FicheIndex[] = [];
  let page = 3;
  prepared.activities.forEach((activity, index) => {
    if (!selectedIndex.has(activity)) return;
    const pages = studentCounts[index] ?? 1;
    fiches.push({ label: activity.label, page, pages });
    page += pages;
  });
  const worksheetPages = page - 3;
  const dividerPage = page;
  page += 1;
  prepared.activities.forEach((activity, index) => {
    if (!selectedIndex.has(activity)) return;
    const pages = answerCounts[index] ?? 1;
    answers.push({ label: `Corrigé. ${activity.label}`, page, pages });
    page += pages;
  });
  const legalPage = page;
  const pageTotal = legalPage;

  const entries: SommaireEntry[] = [{ kind: "heading", label: "Fiches" }];
  for (const fiche of fiches) {
    entries.push({ kind: "item", label: fiche.label, page: fiche.page });
  }
  entries.push({ kind: "heading", label: "Corrigés" });
  entries.push({ kind: "item", label: "Page des corrigés", page: dividerPage });
  for (const answer of answers) {
    entries.push({ kind: "item", label: answer.label, page: answer.page });
  }
  entries.push({ kind: "heading", label: "Fin du pack" });
  entries.push({ kind: "item", label: "Conditions d'utilisation", page: legalPage });

  const groups: ActivityGroup[] = [];
  for (const activity of selected) groups.push(activity.group);
  const checklist = checklistFor(groups, config.numberMax ?? 10, config.levelId, config.focus);

  const intro =
    config.focus === "lettres"
      ? "Majuscules à tracer, script à relier, première lettre, alphabet et gommettes. Les corrigés sont regroupés à la fin."
      : config.focus === "nombres"
        ? config.numberMax === 5
          ? "Chiffres à tracer de 1 à 5, quantités jusqu'à 5, dominos, gommettes et un coloriage. Les corrigés sont regroupés à la fin."
          : "Chiffres à tracer, quantités jusqu'à 10, dominos, gommettes et un coloriage. Les corrigés sont regroupés à la fin."
        : config.focus === "noel"
          ? "Compter jusqu'à 10, graphisme, images à relier au mot, lettres à tracer et coloriages magiques. Les corrigés sont regroupés à la fin."
          : config.focus === "nouvel-an-chinois"
            ? config.numberMax === 5
              ? "Compter jusqu'à 5, graphisme, mots de la fête, lanterne à décorer et deux coloriages. Consignes pour l'adulte et corrigés regroupés à la fin."
              : "Compter jusqu'à 10, graphisme, mots de la fête à relier et à écrire, suites logiques et deux coloriages. Consignes pour l'adulte et corrigés regroupés à la fin."
          : config.focus === "hiver"
            ? "Compter les flocons, graphisme, formes du bonhomme, émotions et coloriages magiques. Les corrigés sont regroupés à la fin."
          : config.levelId === "PS"
            ? "Vocabulaire, gommettes, jeu à découper, grand ou petit, classer, ombres, labyrinthe et coloriages magiques. Les corrigés sont regroupés à la fin."
            : undefined;
  const packFooter =
    config.focus === "nombres" || config.focus === "noel" || config.focus === "hiver" || config.focus === "nouvel-an-chinois"
      ? `Usako School · ${subtitle}`
      : undefined;
  const cover = buildCover({
    style,
    title: config.title,
    subtitle,
    themeLabel: prepared.themeLabel,
    pageCount: pageTotal,
    worksheetPages,
    images: prepared.images,
    intro,
    footer: packFooter,
  });
  const sommaire = buildSommaire(config.title, entries, {
    footer: packFooter,
    kicker: config.focus === "nombres" || config.focus === "noel" || config.focus === "hiver" || config.focus === "nouvel-an-chinois" ? subtitle : undefined,
  });
  const divider = buildDivider(`${config.title}, ${subtitle}`, packFooter);
  const legal = buildLegal(packFooter);

  const merged = await PDFDocument.create();
  merged.setTitle(`${config.title}, ${subtitle}`);
  merged.setAuthor("Usako School");
  merged.setCreator("Usako School");
  merged.setSubject("Fiches à imprimer");
  merged.setLanguage("fr-FR");

  const chunks: Uint8Array[] = [cover, sommaire];
  for (const activity of selected) chunks.push(activity.student);
  chunks.push(divider);
  for (const activity of selected) chunks.push(activity.answer);
  chunks.push(legal);

  for (const chunk of chunks) {
    const source = await PDFDocument.load(chunk);
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const sheet of pages) merged.addPage(sheet);
  }

  const pdf = await merged.save();
  const listing = buildListing({
    config,
    subtitle,
    pageCount: pdf.length > 0 ? merged.getPageCount() : pageTotal,
    worksheetPages,
    checklist,
  });

  const previewPages: number[] = [];
  for (const fiche of fiches) {
    for (let offset = 0; offset < fiche.pages && previewPages.length < 6; offset += 1) {
      previewPages.push(fiche.page + offset);
    }
  }

  return {
    pdf,
    pageCount: merged.getPageCount(),
    worksheetPages,
    fiches,
    checklist,
    listing,
    subtitle,
    themeLabel: prepared.themeLabel,
    warnings: prepared.warnings,
    previewPages,
  };
}
