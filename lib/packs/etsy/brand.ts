import {
  createPdf,
  drawFrame,
  finishPdf,
  hexToRgb,
  INK,
  MUTED,
  PAGE_W,
  type PdfText,
} from "@/lib/fiches/pdf-kit";
import { containRect, readDataImageSize } from "@/lib/fiches/image-fit";
import type { PackStyle } from "@/lib/packs/etsy/config";

export type SommaireEntry =
  | { kind: "heading"; label: string }
  | { kind: "item"; label: string; page: number };

function fitWidth(text: PdfText, value: string, maxWidth: number, start: number, min: number) {
  let size = start;
  text.size(size);
  while (size > min && text.width(value) > maxWidth) {
    size -= 1;
    text.size(size);
  }
  return size;
}

export function buildCover(input: {
  style: PackStyle;
  title: string;
  subtitle: string;
  themeLabel: string;
  pageCount: number;
  worksheetPages: number;
  images: string[];
  intro?: string;
  footer?: string;
}): Uint8Array {
  const { pdf, text } = createPdf();
  const accent = hexToRgb(input.style.accent);
  const ink = hexToRgb(input.style.ink);
  drawFrame(pdf);
  pdf.setFillColor(...accent);
  pdf.roundedRect(14, 14, PAGE_W - 28, 62, 3, 3, "F");

  text.set("bold");
  text.size(12);
  text.color(ink);
  text.draw("Usako School", 22, 28);

  text.set("bold");
  const titleSize = fitWidth(text, input.title, PAGE_W - 56, 22, 14);
  text.size(titleSize);
  text.color(ink);
  text.draw(input.title, 22, 46);

  text.set("regular");
  text.size(12);
  text.color(ink);
  const meta = `${input.subtitle}  ·  ${input.themeLabel}`;
  fitWidth(text, meta, PAGE_W - 70, 12, 9);
  text.draw(meta, 22, 62);

  text.set("bold");
  text.size(11);
  text.color([255, 255, 255]);
  const badge = `${input.pageCount} pages`;
  const badgeW = Math.max(28, text.width(badge) + 8);
  pdf.setFillColor(...ink);
  pdf.roundedRect(PAGE_W - 22 - badgeW, 20, badgeW, 10, 2, 2, "F");
  text.draw(badge, PAGE_W - 22 - badgeW / 2, 27, { align: "center" });

  text.set("regular");
  text.size(12);
  text.color(INK);
  text.draw(
    `${input.worksheetPages} fiches élèves, puis les corrigés. Format A4, prêt à imprimer.`,
    16,
    90,
  );

  text.set("bold");
  text.size(13);
  text.draw("Images du thème", 16, 104);

  const images = input.images.slice(0, 6);
  const columns = 3;
  const gap = 6;
  const cellW = (PAGE_W - 32 - gap * (columns - 1)) / columns;
  const cellH = 48;
  images.forEach((data, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = 16 + column * (cellW + gap);
    const y = 112 + row * (cellH + gap);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.4);
    pdf.roundedRect(x, y, cellW, cellH, 2, 2, "S");
    const size = readDataImageSize(data);
    if (!size) return;
    const rect = containRect({ x: x + 3, y: y + 3, w: cellW - 6, h: cellH - 6 }, size);
    try {
      const format = data.startsWith("data:image/jpeg") ? "JPEG" : "PNG";
      pdf.addImage(data, format, rect.x, rect.y, rect.w, rect.h, undefined, "FAST");
    } catch {
      // Une image illisible laisse la case vide.
    }
  });

  text.set("regular");
  text.size(11);
  text.color(INK);
  const note = text.wrap(
    input.intro ??
      "Vocabulaire, gommettes, dominos et coloriages magiques sur le même thème. Les corrigés sont regroupés à la fin.",
    PAGE_W - 32,
  );
  let y = 112 + 2 * (cellH + gap) + 8;
  for (const line of note) {
    text.draw(line, 16, y);
    y += 6;
  }

  return new Uint8Array(finishPdf(pdf, text, input.footer));
}

function drawSommaireColumn(
  text: PdfText,
  entries: SommaireEntry[],
  x: number,
  width: number,
  top: number,
) {
  const gap = 8.15;
  let y = top;
  for (const entry of entries) {
    if (entry.kind === "heading") {
      y += 1.2;
      text.set("bold");
      text.size(11);
      text.color(INK);
      text.draw(entry.label, x, y);
      y += gap;
      continue;
    }
    const pageLabel = String(entry.page);
    text.set("bold");
    text.size(9);
    const pageW = text.width(pageLabel);
    text.set("regular");
    text.size(9);
    text.color(INK);
    if (text.width(entry.label) > width - pageW - 5) text.size(8);
    text.draw(entry.label, x, y);
    const labelW = text.width(entry.label);
    text.set("bold");
    text.size(9);
    text.draw(pageLabel, x + width, y, { align: "right" });
    text.set("regular");
    text.size(8);
    text.color(MUTED);
    let dot = x + labelW + 1.4;
    const right = x + width - pageW - 1.6;
    while (dot < right) {
      text.draw(".", dot, y);
      dot += 1.7;
    }
    y += gap;
  }
}

export function buildSommaire(
  title: string,
  entries: SommaireEntry[],
  options?: { footer?: string; kicker?: string },
): Uint8Array {
  const { pdf, text } = createPdf();
  drawFrame(pdf);
  text.set("bold");
  text.size(22);
  text.color(INK);
  text.draw("Sommaire", 16, 24);
  text.set("regular");
  text.size(12);
  text.color(MUTED);
  const kicker = options?.kicker ? `${title} · ${options.kicker}` : title;
  fitWidth(text, kicker, PAGE_W - 32, 12, 9);
  text.draw(kicker, 16, 32);

  const split = entries.findIndex(
    (entry) => entry.kind === "heading" && entry.label === "Corrigés",
  );
  if (entries.length > 24 && split > 0) {
    drawSommaireColumn(text, entries.slice(0, split), 16, 86, 44);
    drawSommaireColumn(text, entries.slice(split), 112, 82, 44);
    return new Uint8Array(finishPdf(pdf, text, options?.footer));
  }

  const gap = entries.length > 26 ? 7 : 8;
  let y = 46;
  for (const entry of entries) {
    if (entry.kind === "heading") {
      y += 2;
      text.set("bold");
      text.size(13);
      text.color(INK);
      text.draw(entry.label, 16, y);
      y += gap;
      continue;
    }
    text.set("regular");
    text.size(11);
    text.color(INK);
    const pageLabel = String(entry.page);
    text.draw(entry.label, 18, y);
    text.draw(pageLabel, PAGE_W - 16, y, { align: "right" });
    const left = 20 + text.width(entry.label);
    const right = PAGE_W - 18 - text.width(pageLabel);
    text.color(MUTED);
    let dot = left + 1.5;
    while (dot < right) {
      text.draw(".", dot, y);
      dot += 2.1;
    }
    y += gap;
  }

  return new Uint8Array(finishPdf(pdf, text, options?.footer));
}

export function buildDivider(subtitle: string, footer?: string): Uint8Array {
  const { pdf, text } = createPdf();
  drawFrame(pdf);
  text.set("bold");
  text.size(28);
  text.color(INK);
  text.draw("Corrigés", PAGE_W / 2, 120, { align: "center" });
  text.set("regular");
  text.size(13);
  text.color(INK);
  const lines = text.wrap(
    "Les réponses des fiches, dans le même ordre que le sommaire.",
    PAGE_W - 48,
  );
  let y = 134;
  for (const line of lines) {
    text.draw(line, PAGE_W / 2, y, { align: "center" });
    y += 7;
  }
  text.size(12);
  text.color(MUTED);
  text.draw(subtitle, PAGE_W / 2, y + 6, { align: "center" });
  return new Uint8Array(finishPdf(pdf, text, footer));
}

export function buildLegal(footer?: string): Uint8Array {
  const { pdf, text } = createPdf();
  drawFrame(pdf);
  text.set("bold");
  text.size(22);
  text.color(INK);
  text.draw("Conditions d'utilisation", 16, 28);

  const paragraphs = [
    "Ce pack est destiné à un usage personnel et à un usage en classe.",
    "La personne qui l'achète peut imprimer les fiches pour ses enfants ou pour ses élèves, autant de fois que nécessaire pour cet usage.",
    "La revente du fichier, son partage et sa publication en ligne ne sont pas autorisés, même à titre gratuit.",
    "Chaque fiche reste la propriété d'Usako School.",
  ];
  text.set("regular");
  text.size(13);
  text.color(INK);
  let y = 48;
  for (const paragraph of paragraphs) {
    const lines = text.wrap(paragraph, PAGE_W - 36);
    for (const line of lines) {
      text.draw(line, 18, y);
      y += 7;
    }
    y += 6;
  }
  text.set("bold");
  text.size(14);
  text.draw("Usako School", 18, y + 8);
  return new Uint8Array(finishPdf(pdf, text, footer));
}
