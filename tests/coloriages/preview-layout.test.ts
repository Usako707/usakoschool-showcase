import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { getDrawing } from "../../lib/coloriages/drawings";
import { generateMysterySheet } from "../../lib/coloriages/generate";
import { gridCellMm, textWidthMm } from "../../lib/coloriages/label-fit";
import {
  drawingFromPixelSecret,
  pixelSecretExample,
  pixelSecretExampleJson,
} from "../../lib/coloriages/pixel-secret";
import {
  gridTilesWithoutGaps,
  labelBoxPx,
  previewCellPx,
  previewFontPx,
} from "../../lib/coloriages/preview-layout";
import { ColoriageError, type MysteryDrawing, type MysterySheet } from "../../lib/coloriages/types";

function widerThanPdf(text: string, fontPx: number) {
  return textWidthMm(text, (fontPx * 72) / 96) * (96 / 25.4) * 1.4;
}

function assertLabelsFit(sheet: MysterySheet, containerWidth: number) {
  const cellMm = gridCellMm(sheet.cols, sheet.rows, sheet.cellSize, sheet.legend.length);
  const cellPx = previewCellPx(containerWidth, sheet.cols, sheet.cellSize === "l" ? 34 : 24);
  assert.equal(gridTilesWithoutGaps(sheet.cols, sheet.rows, cellPx), true);
  const anchors = sheet.cells.filter((cell) => cell.anchor && cell.labelLines.length > 0);
  assert.ok(anchors.length > 0);
  for (const cell of anchors) {
    const box = labelBoxPx(cell.spanW, cell.spanH, cellPx, cellMm);
    const font = previewFontPx(
      cell.labelLines,
      cell.spanW,
      cell.spanH,
      cellPx,
      cellMm,
      widerThanPdf,
    );
    for (const line of cell.labelLines) {
      assert.ok(
        widerThanPdf(line, font) <= Math.max(1, box.width - 1) + 0.05,
        `${line} dépasse la zone ${cell.spanW}x${cell.spanH}`,
      );
    }
    assert.ok(cell.labelLines.length * font * 1.22 <= box.height + 0.05);
  }
}

function sheetFor(drawing: MysteryDrawing): MysterySheet {
  return generateMysterySheet({
    drawing,
    levelId: "PS",
    promptKind: "addition",
    seed: 1,
    simplify: "regions",
    cellSize: "l",
    outlineBlack: true,
  });
}

test("l'aperçu aligne les cases sans intervalle", () => {
  for (const width of [640, 733, 821, 900, 1200]) {
    for (const cols of [16, 19, 22]) {
      const cell = previewCellPx(width, cols, 16);
      assert.equal(Number.isInteger(cell), true);
      assert.equal(gridTilesWithoutGaps(cols, 19, cell), true);
      assert.equal(cell * cols, previewCellPx(width, cols, 16) * cols);
    }
  }
});

test("les calculs de la vache et du coffre tiennent dans l'aperçu", () => {
  const cow = sheetFor(getDrawing("vache"));
  assertLabelsFit(cow, 820);
  assertLabelsFit(cow, 733);

  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json"), "utf8"),
  );
  const coffre = { ...drawingFromPixelSecret(raw), title: "Le coffre" };
  const chest = sheetFor(coffre);
  assertLabelsFit(chest, 860);
  assertLabelsFit(chest, 733);

  const narrow = chest.cells.find((cell) => cell.anchor && cell.labelLines.join(" ").includes("+"));
  assert.ok(narrow);
});

test("le modèle PixelSecret se télécharge et s'importe", () => {
  const example = pixelSecretExample();
  const drawing = drawingFromPixelSecret(JSON.parse(pixelSecretExampleJson()));
  assert.equal(drawing.rows.length, example.rows);
  assert.equal(drawing.rows[0]?.length, example.cols);
  assert.ok(drawing.palette.length >= 2);
  assert.equal(drawing.title, "Modèle");
});

test("un JSON PixelSecret invalide explique l'erreur en français", () => {
  const cases: unknown[] = [
    null,
    { rows: 2, cols: 2, grid: [1], palette: { "1": "#F6C431" } },
    { rows: 2, cols: 2, grid: [0, 0, 0, 0], palette: { "1": "#F6C431", "2": "#1A1A2E" } },
    { rows: 2, cols: 2, grid: [1, 1, 1, 1], palette: { "1": "jaune" } },
  ];
  for (const input of cases) {
    assert.throws(
      () => drawingFromPixelSecret(input),
      (error: unknown) => {
        assert.ok(error instanceof ColoriageError);
        assert.ok(error.message.length > 20);
        assert.equal(error.message.includes("\u2014"), false);
        assert.equal(error.message.includes("\u2013"), false);
        return true;
      },
    );
  }
  assert.throws(
    () =>
      drawingFromPixelSecret({ rows: 2, cols: 2, grid: [0, 1, 1, 1], palette: { "1": "#FFFFFF" } }),
    (error: unknown) => {
      assert.ok(error instanceof ColoriageError);
      assert.match(error.message, /case vide/);
      return true;
    },
  );
});
