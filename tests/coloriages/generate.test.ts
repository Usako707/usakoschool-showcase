import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { isDrawingUnlocked } from "../../lib/coloriages/access";
import {
  DRAWINGS,
  assertDrawingCatalog,
  drawingEdge,
  fallbackDrawing,
  findDrawing,
} from "../../lib/coloriages/drawings";
import {
  additionPairs,
  drawingAvailability,
  formatPrompt,
  generateMysterySheet,
  isDrawingOffered,
  multiplicationPairs,
  subtractionPairs,
} from "../../lib/coloriages/generate";
import { defaultSimplify, getLevel, LEVELS } from "../../lib/coloriages/levels";
import { buildMysteryPdf } from "../../lib/coloriages/pdf";
import {
  BASIC_COLOR_NAMES,
  disambiguateColorNames,
  drawingFromPixelSecret,
  nearestColorName,
} from "../../lib/coloriages/pixel-secret";
import { shouldDrawLightGrid, shouldDrawZoneEdge } from "../../lib/coloriages/grid-lines";
import {
  fitLabelText,
  gridCellMm,
  labelBoxMm,
  lineBoxMm,
  MAX_LABEL_PT,
  MIN_LABEL_PT,
  placeZoneLabels,
  textWidthMm,
} from "../../lib/coloriages/label-fit";
import {
  buildZones,
  chooseBackgroundKey,
  detectBackgroundKey,
  isNearBlack,
} from "../../lib/coloriages/zones";
import type {
  LevelId,
  MysteryDrawing,
  MysterySheet,
  OperationKind,
  PromptKind,
} from "../../lib/coloriages/types";
import { ColoriageError } from "../../lib/coloriages/types";

const ELEMENTARY: LevelId[] = ["CP", "CE1", "CE2"];
const MATERNELLE: LevelId[] = ["PS", "MS", "GS"];
const OPERATIONS: OperationKind[] = ["addition", "subtraction", "multiplication"];

function legendByColor(sheet: MysterySheet) {
  return new Map(sheet.legend.map((entry) => [entry.colorKey, entry]));
}

function assertLegendCoversGrid(sheet: MysterySheet) {
  const legend = legendByColor(sheet);
  assert.equal(legend.size, sheet.legend.length);
  const used = new Set<string>();

  for (const cell of sheet.cells) {
    if (cell.role !== "paint") {
      assert.equal(legend.has(cell.colorKey), false);
      assert.equal(cell.label, "");
      assert.equal(cell.symbol, null);
      assert.equal(cell.operation, null);
      assert.equal(cell.anchor, false);
      continue;
    }
    const entry = legend.get(cell.colorKey);
    assert.ok(entry, `couleur absente de la légende: ${cell.colorKey}`);
    used.add(cell.colorKey);
    if (cell.operation) {
      assert.equal(cell.operation.result, entry?.result);
      assert.equal(cell.label, formatPrompt(cell.operation));
    }
    if (sheet.promptKind === "number") {
      if (cell.anchor) {
        assert.equal(cell.label, String(entry?.result));
        assert.equal(cell.operation, null);
      } else {
        assert.equal(cell.label, "");
      }
    }
    if (sheet.promptKind === "symbol") {
      if (cell.anchor) {
        assert.equal(cell.symbol, entry?.symbol);
        assert.ok(cell.symbol);
      } else {
        assert.equal(cell.symbol, null);
      }
    }
  }

  for (const entry of sheet.legend) {
    assert.ok(used.has(entry.colorKey));
  }
}

function offeredDrawings(levelId: LevelId) {
  return DRAWINGS.filter((drawing) => isDrawingOffered(drawing, levelId));
}

test("le catalogue contient de vrais dessins, faciles à étendre", () => {
  assertDrawingCatalog(DRAWINGS);
  assert.deepEqual(DRAWINGS.map((drawing) => drawing.id).sort(), [
    "chat",
    "cheval",
    "cochon",
    "poule",
    "renard",
    "vache",
  ]);
  const themes = new Set(DRAWINGS.map((drawing) => drawing.theme));
  assert.deepEqual([...themes].sort(), ["animaux"]);
  assert.equal(findDrawing("soleil"), undefined);
  assert.equal(findDrawing("poussin"), undefined);
  assert.equal(findDrawing("lion"), undefined);
  assert.equal(findDrawing("chat")?.title, "Le chat");
  assert.equal(fallbackDrawing("soleil")?.id, "vache");
  for (const drawing of DRAWINGS) {
    assert.equal(drawing.access, "free");
    assert.equal(isDrawingUnlocked(drawing), true);
    assert.ok(drawing.palette.length >= 2);
    const edge = drawingEdge(drawing);
    assert.ok(edge >= 8 && edge <= 40);
    assert.ok(drawing.rows.length >= 8 && drawing.rows[0].length >= 8);
  }
});

test("les calculs tombent juste et la légende reste cohérente", () => {
  for (const levelId of ELEMENTARY) {
    const level = getLevel(levelId);
    for (const drawing of offeredDrawings(levelId)) {
      for (const promptKind of OPERATIONS) {
        const sheet = generateMysterySheet({ drawing, levelId, promptKind, seed: 11 });
        assert.equal(sheet.cells.length, sheet.rows * sheet.cols);
        assertLegendCoversGrid(sheet);

        const results = sheet.legend.map((entry) => entry.result);
        assert.equal(new Set(results).size, results.length);

        for (const cell of sheet.cells) {
          if (cell.role !== "paint") {
            assert.equal(cell.operation, null);
            assert.equal(cell.anchor, false);
            continue;
          }
          const operation = cell.operation;
          assert.ok(operation);
          assert.equal(operation.kind, promptKind);
          assert.equal(operation.result >= 0, true);

          if (operation.kind === "addition") {
            assert.ok(operation.left >= 0);
            assert.ok(operation.right >= 0);
            assert.ok(operation.left <= level.addition.maxOperand);
            assert.ok(operation.right <= level.addition.maxOperand);
            assert.equal(operation.left + operation.right, operation.result);
          }

          if (operation.kind === "subtraction") {
            assert.ok(operation.left >= 0);
            assert.ok(operation.right >= 0);
            assert.ok(operation.left >= operation.right);
            assert.ok(operation.left <= level.subtraction.maxMinuend);
            assert.equal(operation.left - operation.right, operation.result);
          }

          if (operation.kind === "multiplication") {
            const tables = new Set(level.multiplication.tables);
            assert.ok(operation.left >= 1 && operation.left <= 10);
            assert.ok(operation.right >= 1 && operation.right <= 10);
            assert.ok(tables.has(operation.left) || tables.has(operation.right));
            assert.equal(operation.left * operation.right, operation.result);
          }
        }
      }
    }
  }
});

test("une soustraction ne donne jamais un résultat négatif", () => {
  for (const levelId of ELEMENTARY) {
    for (const drawing of offeredDrawings(levelId)) {
      for (const seed of [1, 2, 3, 9, 42]) {
        const sheet = generateMysterySheet({
          drawing,
          levelId,
          promptKind: "subtraction",
          seed,
        });
        for (const cell of sheet.cells) {
          if (cell.role !== "paint") {
            assert.equal(cell.operation, null);
            continue;
          }
          assert.ok(cell.operation);
          assert.ok(cell.operation.left >= cell.operation.right);
          assert.ok(cell.operation.result >= 0);
          assert.equal(cell.operation.left - cell.operation.right, cell.operation.result);
        }
      }
    }
  }
});

test("la maternelle utilise des chiffres ou des symboles, avec peu de couleurs pour les petits", () => {
  for (const levelId of MATERNELLE) {
    const level = getLevel(levelId);
    const drawings = offeredDrawings(levelId);
    assert.ok(drawings.length > 0, levelId);

    for (const drawing of drawings) {
      assert.ok(drawing.palette.length <= level.maxColors);
      const edge = drawingEdge(drawing);
      assert.ok(edge >= level.minEdge && edge <= level.maxEdge);
      if (levelId === "PS" || levelId === "MS") {
        assert.ok(drawing.palette.length <= 5);
      }
      if (levelId === "PS") assert.ok(edge <= 10);
      if (levelId === "MS") assert.ok(edge <= 20);
      if (levelId === "GS") {
        assert.ok(edge >= 11 && edge <= 32);
      }

      for (const promptKind of ["number", "symbol"] as const) {
        const sheet = generateMysterySheet({ drawing, levelId, promptKind, seed: 4 });
        assertLegendCoversGrid(sheet);
        if (promptKind === "number") {
          for (const entry of sheet.legend) {
            assert.ok(entry.result !== null);
            assert.ok(entry.result >= 1);
            assert.ok(entry.result <= level.numberMax);
          }
        }
        if (promptKind === "symbol") {
          const symbols = sheet.legend.map((entry) => entry.symbol);
          assert.equal(new Set(symbols).size, symbols.length);
        }
      }
    }
  }
});

test("le même germe redonne la même fiche, un autre germe change les calculs", () => {
  const drawing = DRAWINGS.find((item) => item.id === "vache");
  assert.ok(drawing);
  const first = generateMysterySheet({
    drawing,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 7,
  });
  const same = generateMysterySheet({
    drawing,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 7,
  });
  const other = generateMysterySheet({
    drawing,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 8,
  });
  assert.deepEqual(first, same);
  assert.notDeepEqual(
    first.cells.map((cell) => cell.label),
    other.cells.map((cell) => cell.label),
  );
});

test("les grands dessins d'Usako sont réservés à la GS, et le fond blanc reste vierge", () => {
  const expected = [
    { id: "cheval", title: "Le cheval", rows: 30, cols: 26, hex: "#FEFEFE" },
    { id: "poule", title: "La poule", rows: 28, cols: 22, hex: "#F2F2F2" },
  ] as const;

  for (const spec of expected) {
    const drawing = DRAWINGS.find((item) => item.id === spec.id);
    assert.ok(drawing);
    assert.equal(drawing.title, spec.title);
    assert.equal(drawing.theme, "animaux");
    assert.equal(drawing.access, "free");
    assert.equal(drawing.rows.length, spec.rows);
    assert.equal(drawing.rows[0]?.length, spec.cols);
    assert.ok(drawingEdge(drawing) > 20);

    const white = drawing.palette.find((color) => color.hex === spec.hex);
    assert.ok(white);
    assert.equal(detectBackgroundKey(drawing.rows), white.key);
    assert.equal(isDrawingOffered(drawing, "PS"), false);
    assert.equal(isDrawingOffered(drawing, "MS"), false);
    assert.equal(drawingAvailability(drawing, "PS"), "too-detailed");
    assert.equal(isDrawingOffered(drawing, "GS"), true);
    assert.equal(isDrawingOffered(drawing, "CP"), true);

    const sheet = generateMysterySheet({
      drawing,
      levelId: "GS",
      promptKind: "number",
      seed: 4,
      simplify: "regions",
      cellSize: "l",
    });
    assert.equal(sheet.backgroundKey, white.key);
    assert.equal(
      sheet.legend.some((entry) => entry.colorKey === white.key),
      false,
    );
    const background = sheet.cells.filter((cell) => cell.role === "background");
    assert.ok(background.length > sheet.cells.length / 4);
    for (const cell of background) {
      assert.equal(cell.label, "");
      assert.equal(cell.anchor, false);
      assert.equal(cell.colorKey, white.key);
    }
    const painted = sheet.cells.filter((cell) => cell.role === "paint");
    const zoneSizes = new Map<number, number>();
    for (const cell of painted) {
      zoneSizes.set(cell.zoneId, (zoneSizes.get(cell.zoneId) ?? 0) + 1);
    }
    assert.ok(zoneSizes.size > 0);
    assert.ok(zoneSizes.size < painted.length / 2, drawing.id);
    for (const size of zoneSizes.values()) {
      assert.ok(size <= 36, `${drawing.id} zone de ${size} cases`);
    }
    for (const [zoneId, size] of zoneSizes) {
      const anchors = painted.filter((cell) => cell.zoneId === zoneId && cell.anchor);
      assert.equal(anchors.length, 1);
      assert.match(anchors[0]?.label ?? "", /^[1-9][0-9]?$/);
      if (size === 1) {
        assert.equal(anchors[0]?.spanW, 1);
        assert.equal(anchors[0]?.spanH, 1);
      }
    }
    const black = drawing.palette.find(
      (color) => color.hex === "#030202" || color.hex === "#060606",
    );
    assert.ok(black);
    assert.equal(sheet.outlineBlack, true);
    const blackCells = sheet.cells.filter((cell) => cell.colorKey === black.key);
    assert.ok(blackCells.length > 0);
    assert.ok(blackCells.every((cell) => cell.role === "outline" && cell.label === ""));
    assert.equal(
      sheet.legend.some((entry) => entry.colorKey === black.key),
      false,
    );
    assertLegendCoversGrid(sheet);

    const perCell = generateMysterySheet({
      drawing,
      levelId: "CP",
      promptKind: "addition",
      seed: 4,
      simplify: "off",
      cellSize: "l",
    });
    const cpPaint = perCell.cells.filter((cell) => cell.role === "paint");
    assert.equal(cpPaint.filter((cell) => cell.anchor).length, cpPaint.length);
  }
});

test("la vache d'Usako tient en PS avec des symboles, et en MS par zones", () => {
  const drawing = DRAWINGS.find((item) => item.id === "vache");
  assert.ok(drawing);
  assert.equal(drawing.title, "La vache");
  assert.equal(drawing.theme, "animaux");
  assert.equal(drawing.access, "free");
  assert.equal(drawing.rows.length, 10);
  assert.equal(drawing.rows[0]?.length, 10);
  assert.equal(isDrawingOffered(drawing, "PS"), true);
  assert.equal(isDrawingOffered(drawing, "MS"), true);
  const white = drawing.palette.find((color) => color.hex === "#F2F2F1");
  const jaune = drawing.palette.find((color) => color.hex === "#FFB703");
  const rose = drawing.palette.find((color) => color.hex === "#F7987C");
  assert.ok(white);
  assert.equal(jaune?.name, "jaune");
  assert.equal(rose?.name, "rose");
  assert.equal(chooseBackgroundKey(drawing.rows, drawing.palette), white.key);
  assert.equal(
    detectBackgroundKey(drawing.rows),
    drawing.palette.find((color) => color.name === "noir")?.key,
  );

  const petite = generateMysterySheet({
    drawing,
    levelId: "PS",
    promptKind: "symbol",
    seed: 3,
    simplify: "off",
    cellSize: "l",
  });
  assert.equal(petite.backgroundKey, white.key);
  assert.equal(
    petite.legend.some((entry) => entry.colorKey === white.key),
    false,
  );
  assert.ok(petite.legend.some((entry) => entry.colorName === "jaune"));
  assert.ok(petite.legend.some((entry) => entry.colorName === "rose"));
  assert.equal(
    petite.legend.some((entry) => entry.colorName === "doré" || entry.colorName === "orange"),
    false,
  );
  const psPaint = petite.cells.filter((cell) => cell.role === "paint");
  assert.equal(psPaint.filter((cell) => cell.anchor && cell.symbol).length, psPaint.length);
  assert.ok(petite.cells.some((cell) => cell.role === "background" && cell.label === ""));
  assert.equal(petite.outlineBlack, true);
  const black = drawing.palette.find((color) => color.name === "noir");
  assert.ok(black);
  assert.ok(
    petite.cells.some(
      (cell) => cell.role === "outline" && cell.colorKey === black.key && cell.label === "",
    ),
  );
  assert.equal(
    petite.legend.some((entry) => entry.colorKey === black.key),
    false,
  );

  const moyenne = generateMysterySheet({
    drawing,
    levelId: "MS",
    promptKind: "number",
    seed: 3,
    simplify: "regions",
    cellSize: "l",
  });
  assert.equal(moyenne.backgroundKey, white.key);
  const msPaint = moyenne.cells.filter((cell) => cell.role === "paint");
  const zones = new Map<number, number>();
  for (const cell of msPaint) zones.set(cell.zoneId, (zones.get(cell.zoneId) ?? 0) + 1);
  assert.ok(zones.size < msPaint.length);
  const singles = [...zones.entries()].filter(([, size]) => size === 1);
  for (const [zoneId] of singles) {
    const anchor = msPaint.find((cell) => cell.zoneId === zoneId && cell.anchor);
    assert.ok(anchor);
    assert.match(anchor.label, /^[1-9]$/);
  }
  assertLegendCoversGrid(moyenne);
  assert.ok(moyenne.legend.some((entry) => entry.colorName === "jaune"));
  assert.ok(moyenne.legend.some((entry) => entry.colorName === "rose"));
});

test("le chat, le cochon et le renard d'Usako sont en MS par zones", () => {
  const specs = [
    { id: "chat", title: "Le chat", rows: 13, cols: 15 },
    { id: "cochon", title: "Le cochon", rows: 16, cols: 19 },
    { id: "renard", title: "Le renard", rows: 14, cols: 20 },
  ] as const;

  for (const spec of specs) {
    const drawing = DRAWINGS.find((item) => item.id === spec.id);
    assert.ok(drawing);
    assert.equal(drawing.title, spec.title);
    assert.equal(drawing.theme, "animaux");
    assert.equal(drawing.access, "free");
    assert.equal(drawing.rows.length, spec.rows);
    assert.equal(drawing.rows[0]?.length, spec.cols);
    assert.equal(isDrawingOffered(drawing, "PS"), false);
    assert.equal(drawingAvailability(drawing, "PS"), "too-detailed");
    assert.equal(isDrawingOffered(drawing, "MS"), true);
    assert.equal(isDrawingOffered(drawing, "GS"), true);
    assert.equal(defaultSimplify("MS"), "regions");

    const white = drawing.palette.find((color) => color.hex === "#F2F2F1");
    assert.ok(white);
    assert.equal(white.name, "blanc");
    assert.equal(chooseBackgroundKey(drawing.rows, drawing.palette), white.key);

    const sheet = generateMysterySheet({
      drawing,
      levelId: "MS",
      promptKind: "number",
      seed: 4,
      simplify: "regions",
      cellSize: "l",
    });
    assert.equal(sheet.backgroundKey, white.key);
    assert.equal(
      sheet.legend.some((entry) => entry.colorKey === white.key),
      false,
    );
    const background = sheet.cells.filter((cell) => cell.role === "background");
    assert.ok(background.length > 0);
    for (const cell of background) {
      assert.equal(cell.label, "");
      assert.equal(cell.anchor, false);
      assert.equal(cell.colorKey, white.key);
    }
    const painted = sheet.cells.filter((cell) => cell.role === "paint");
    const zones = new Set(painted.map((cell) => cell.zoneId));
    assert.ok(zones.size > 0);
    assert.ok(zones.size < painted.length, drawing.id);
    assertLegendCoversGrid(sheet);
  }
});

test("les légendes n'utilisent que des noms de couleurs simples", () => {
  assert.equal(nearestColorName("#FFB703"), "jaune");
  assert.equal(nearestColorName("#F7987C"), "rose");
  assert.equal(nearestColorName("#F4B804"), "jaune");
  assert.equal(nearestColorName("#C7B59F"), "beige");
  assert.equal(nearestColorName("#BE5529"), "marron");
  assert.equal(nearestColorName("#FBEDD5"), "beige");
  const allowed = new Set<string>(BASIC_COLOR_NAMES);
  for (const drawing of DRAWINGS) {
    for (const color of drawing.palette) {
      assert.equal(allowed.has(color.name), true, `${drawing.id} ${color.hex} → ${color.name}`);
    }
  }
});

test("deux teintes du même nom deviennent clair et foncé", () => {
  const roses = disambiguateColorNames([
    { key: "fonce", name: "rose", hex: "#F7A9A9" },
    { key: "clair", name: "rose", hex: "#F9DCDC" },
    { key: "seul", name: "noir", hex: "#060606" },
  ]);
  assert.equal(roses.get("clair"), "rose clair");
  assert.equal(roses.get("fonce"), "rose foncé");
  assert.equal(roses.get("seul"), "noir");

  const three = disambiguateColorNames([
    { key: "sombre", name: "bleu", hex: "#1A3A8A" },
    { key: "milieu", name: "bleu", hex: "#5B7FD6" },
    { key: "pale", name: "bleu", hex: "#C5D4F5" },
  ]);
  assert.equal(three.get("pale"), "bleu clair");
  assert.equal(three.get("milieu"), "bleu moyen");
  assert.equal(three.get("sombre"), "bleu foncé");

  const four = disambiguateColorNames([
    { key: "a", name: "vert", hex: "#063B12" },
    { key: "b", name: "vert", hex: "#2E8B45" },
    { key: "c", name: "vert", hex: "#7DCEA0" },
    { key: "d", name: "vert", hex: "#E5F6EA" },
  ]);
  assert.equal(four.get("d"), "vert clair");
  assert.equal(four.get("a"), "vert foncé");
  assert.equal(four.get("b"), "vert moyen");
  assert.equal(four.get("c"), "vert moyen");

  const tied = disambiguateColorNames([
    { key: "b", name: "gris", hex: "#888888" },
    { key: "a", name: "gris", hex: "#888888" },
  ]);
  assert.equal(tied.get("a"), "gris clair");
  assert.equal(tied.get("b"), "gris foncé");

  const cochon = findDrawing("cochon");
  const chat = findDrawing("chat");
  assert.ok(cochon);
  assert.ok(chat);
  assert.equal(cochon.palette.find((color) => color.hex === "#F9DCDC")?.name, "rose");
  assert.equal(cochon.palette.find((color) => color.hex === "#F7A9A9")?.name, "rose");

  const levels: LevelId[] = ["PS", "MS", "GS", "CP", "CE1", "CE2"];
  const kinds: PromptKind[] = ["symbol", "number", "addition", "subtraction", "multiplication"];
  for (const levelId of levels) {
    for (const promptKind of kinds) {
      const sheet = generateMysterySheet({
        drawing: cochon,
        levelId,
        promptKind,
        seed: 4,
        simplify: levelId === "PS" ? "off" : "regions",
        cellSize: "l",
      });
      const byHex = new Map(sheet.legend.map((entry) => [entry.hex, entry.colorName]));
      assert.equal(byHex.get("#F9DCDC"), "rose clair", `${levelId} ${promptKind}`);
      assert.equal(byHex.get("#F7A9A9"), "rose foncé", `${levelId} ${promptKind}`);
      assert.equal(
        sheet.legend.some((entry) => entry.colorName === "rose"),
        false,
        `${levelId} ${promptKind}`,
      );
    }
  }

  const moyenne = generateMysterySheet({
    drawing: cochon,
    levelId: "MS",
    promptKind: "number",
    seed: 4,
    simplify: "regions",
    cellSize: "l",
  });
  for (const variant of ["eleve", "corrige"] as const) {
    const pdf = Buffer.from(buildMysteryPdf(cochon, moyenne, variant)).toString("latin1");
    assert.match(pdf, /rose clair/, variant);
    assert.match(pdf, /fonc(?:\xE9|\\351)/, variant);
  }

  const chatSheet = generateMysterySheet({
    drawing: chat,
    levelId: "GS",
    promptKind: "symbol",
    seed: 4,
    simplify: "regions",
    cellSize: "l",
  });
  const chatNames = new Map(chatSheet.legend.map((entry) => [entry.hex, entry.colorName]));
  assert.equal(chatNames.get("#CEDEEB"), "bleu clair");
  assert.equal(chatNames.get("#636995"), "bleu foncé");
});

test("un dessin trop détaillé est refusé pour la petite section", () => {
  const horse = DRAWINGS.find((item) => item.id === "cheval");
  assert.ok(horse);
  assert.equal(isDrawingOffered(horse, "PS"), false);
  assert.equal(isDrawingOffered(horse, "MS"), false);
  assert.equal(drawingAvailability(horse, "PS"), "too-detailed");
  assert.equal(isDrawingOffered(horse, "GS"), true);
});

test("un dessin premium reste verrouillé tant que l'abonnement n'est pas là", () => {
  const source = DRAWINGS.find((item) => item.id === "vache");
  assert.ok(source);
  const premium: MysteryDrawing = { ...source, id: "premium-reserve", access: "premium" };
  assert.equal(isDrawingUnlocked(premium), false);
  assert.equal(isDrawingUnlocked(premium, { premium: true }), true);
  assert.equal(drawingAvailability(premium, "PS"), "premium");
  assert.throws(
    () =>
      generateMysterySheet({
        drawing: premium,
        levelId: "PS",
        promptKind: "number",
        seed: 1,
      }),
    ColoriageError,
  );
  const sheet = generateMysterySheet({
    drawing: premium,
    levelId: "PS",
    promptKind: "number" satisfies PromptKind,
    seed: 1,
    entitlements: { premium: true },
  });
  assert.equal(sheet.drawingId, "premium-reserve");
});

test("les fiches PDF élève et corrigé sont de vrais documents", () => {
  const drawing = DRAWINGS.find((item) => item.id === "vache");
  assert.ok(drawing);
  const sheet = generateMysterySheet({ drawing, levelId: "PS", promptKind: "number", seed: 2 });
  for (const variant of ["eleve", "corrige"] as const) {
    const pdfBytes: Buffer = Buffer.from(buildMysteryPdf(drawing, sheet, variant));
    assert.equal(pdfBytes.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.ok(pdfBytes.byteLength > 1000);
  }
});

function pairCount(sheet: MysterySheet, result: number) {
  const level = getLevel(sheet.levelId);
  if (sheet.promptKind === "addition") {
    return additionPairs(result, level.addition.maxOperand).length;
  }
  if (sheet.promptKind === "subtraction") {
    return subtractionPairs(result, level.subtraction.maxMinuend).length;
  }
  return multiplicationPairs(result, level.multiplication.tables).length;
}

function assertNeighborsVary(sheet: MysterySheet) {
  const at = new Map(sheet.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
  for (const cell of sheet.cells) {
    const result = cell.operation?.result;
    if (result === undefined || pairCount(sheet, result) < 3) {
      continue;
    }
    for (const [rowOffset, colOffset] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const other = at.get(`${cell.row + rowOffset}:${cell.col + colOffset}`);
      if (!other || other.colorKey !== cell.colorKey) {
        continue;
      }
      assert.notEqual(
        other.label,
        cell.label,
        `${sheet.drawingId} ${cell.row},${cell.col} répète ${cell.label}`,
      );
    }
  }
}

test("les calculs voisins varient quand le résultat a plusieurs écritures", () => {
  const chat = DRAWINGS.find((item) => item.id === "vache");
  assert.ok(chat);
  for (const seed of [1, 2, 7, 8, 15]) {
    const sheet = generateMysterySheet({
      drawing: chat,
      levelId: "CE1",
      promptKind: "multiplication",
      seed,
    });
    const counts = new Map<string, number>();
    const labels = new Map<string, Set<string>>();
    for (const cell of sheet.cells) {
      if (cell.role !== "paint" || !cell.anchor) continue;
      counts.set(cell.colorKey, (counts.get(cell.colorKey) ?? 0) + 1);
      const used = labels.get(cell.colorKey) ?? new Set<string>();
      used.add(cell.label);
      labels.set(cell.colorKey, used);
    }
    let largestKey = "";
    let largestCount = 0;
    for (const [key, count] of counts) {
      if (count > largestCount) {
        largestKey = key;
        largestCount = count;
      }
    }
    assert.ok((labels.get(largestKey)?.size ?? 0) >= 3);
    for (const entry of sheet.legend) {
      assert.ok(entry.result !== null);
      assert.ok(pairCount(sheet, entry.result) >= 4);
    }
    assertNeighborsVary(sheet);
  }

  for (const levelId of ELEMENTARY) {
    for (const promptKind of OPERATIONS) {
      const sheet = generateMysterySheet({
        drawing: chat,
        levelId,
        promptKind,
        seed: 4,
      });
      assertNeighborsVary(sheet);
    }
  }
});

test("un JSON PixelSecret devient un dessin utilisable", () => {
  const fixture = path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json");
  const raw = JSON.parse(readFileSync(fixture, "utf8"));
  const drawing = drawingFromPixelSecret(raw);
  assert.equal(drawing.rows.length, 19);
  assert.equal(drawing.rows[0]?.length, 22);
  assert.equal(drawing.palette.length, 5);
  assert.equal(drawing.title, "Dessin importé");
  assert.equal(isDrawingOffered(drawing, "PS"), false);
  assert.equal(isDrawingOffered(drawing, "MS"), false);
  assert.equal(isDrawingOffered(drawing, "GS"), true);
  assert.equal(isDrawingOffered(drawing, "CE1"), true);
  const sheet = generateMysterySheet({
    drawing,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 3,
  });
  assertLegendCoversGrid(sheet);
  assertNeighborsVary(sheet);

  assert.throws(
    () => drawingFromPixelSecret({ rows: 2, cols: 2, grid: [1], palette: {} }),
    ColoriageError,
  );
});

test("la simplification fusionne les pixels voisins et découpe en blocs", () => {
  const flat = ["aaaa", "aaaa", "aaaa", "aaaa"];
  const regions = buildZones(flat, "regions");
  assert.equal(new Set(regions.zoneId.flat()).size, 1);
  assert.equal(regions.anchors.length, 1);

  const blocks = buildZones(flat, "block2");
  assert.equal(blocks.anchors.length, 4);
  for (const anchor of blocks.anchors) {
    assert.equal(anchor.cells.length, 4);
  }

  const mixed = ["aaab", "aaab", "aaab", "aaab"];
  const split = buildZones(mixed, "regions");
  assert.equal(split.anchors.length, 2);
});

test("le coffre simplifié a une seule consigne par zone", () => {
  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json"), "utf8"),
  );
  const coffre = { ...drawingFromPixelSecret(raw), title: "Le coffre" };
  const maternelle = generateMysterySheet({
    drawing: coffre,
    levelId: "PS",
    promptKind: "number",
    seed: 2,
    simplify: "regions",
    cellSize: "l",
  });
  const cream = coffre.palette.find((color) => color.name === "blanc");
  assert.ok(cream);
  assert.equal(detectBackgroundKey(coffre.rows), cream.key);
  assert.equal(maternelle.backgroundKey, cream.key);
  assert.equal(maternelle.outlineBlack, true);
  const anchors = maternelle.cells.filter((cell) => cell.anchor);
  const paintCells = maternelle.cells.filter((cell) => cell.role === "paint");
  assert.equal(maternelle.simplify, "regions");
  assert.ok(anchors.length > 0);
  assert.ok(anchors.length < paintCells.length);
  assert.ok(
    maternelle.cells.some((cell) => cell.role === "background" && cell.colorKey === cream.key),
  );
  assert.equal(
    maternelle.legend.some((entry) => entry.colorKey === cream.key),
    false,
  );
  for (const cell of maternelle.cells) {
    if (cell.colorKey === cream.key) {
      assert.equal(cell.label, "");
      assert.equal(cell.anchor, false);
    } else if (cell.anchor) {
      assert.ok(cell.label);
    } else if (cell.role === "paint") {
      assert.equal(cell.label, "");
    }
  }
  assertLegendCoversGrid(maternelle);

  const blocks = generateMysterySheet({
    drawing: coffre,
    levelId: "PS",
    promptKind: "number",
    seed: 2,
    simplify: "block2",
    cellSize: "l",
  });
  assert.ok(blocks.cells.filter((cell) => cell.anchor).length >= anchors.length);

  const ce1 = generateMysterySheet({
    drawing: coffre,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 5,
    simplify: "off",
    cellSize: "m",
  });
  const ce1Paint = ce1.cells.filter((cell) => cell.role === "paint");
  assert.equal(ce1Paint.filter((cell) => cell.anchor).length, ce1Paint.length);
  assert.ok(ce1.cells.some((cell) => cell.role === "background"));
  assertLegendCoversGrid(ce1);
  assertNeighborsVary(ce1);
  const ce1Blocks = generateMysterySheet({
    drawing: coffre,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 5,
    simplify: "block2",
    cellSize: "m",
  });
  assert.ok(ce1Blocks.cells.filter((cell) => cell.anchor).length < ce1Paint.length);
  for (const variant of ["eleve", "corrige"] as const) {
    const pdfBytes: Buffer = Buffer.from(buildMysteryPdf(coffre, maternelle, variant));
    assert.equal(pdfBytes.subarray(0, 5).toString("latin1"), "%PDF-");
  }
});

test("le CP et le CE commencent en blocs de 2×2", () => {
  assert.equal(defaultSimplify("PS"), "off");
  assert.equal(defaultSimplify("MS"), "regions");
  assert.equal(defaultSimplify("GS"), "regions");
  assert.equal(defaultSimplify("CP"), "block2");
  assert.equal(defaultSimplify("CE1"), "block2");
  assert.equal(defaultSimplify("CE2"), "block2");
});

test("le noir peut rester un contour, et aucun fond recolore le tour", () => {
  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json"), "utf8"),
  );
  const coffre = drawingFromPixelSecret(raw);
  const cream = coffre.palette.find((color) => color.name === "blanc");
  const black = coffre.palette.find((color) => color.name === "noir");
  assert.ok(cream);
  assert.ok(black);

  const outlined = generateMysterySheet({
    drawing: coffre,
    levelId: "PS",
    promptKind: "number",
    seed: 1,
    simplify: "regions",
    outlineBlack: true,
  });
  assert.equal(outlined.outlineBlack, true);
  assert.equal(outlined.backgroundKey, cream.key);
  assert.ok(outlined.cells.some((cell) => cell.role === "outline" && cell.colorKey === black.key));
  assert.equal(
    outlined.legend.some((entry) => entry.colorKey === black.key || entry.colorKey === cream.key),
    false,
  );
  for (const cell of outlined.cells) {
    if (cell.role === "outline" || cell.role === "background") {
      assert.equal(cell.label, "");
      assert.equal(cell.anchor, false);
    }
  }
  assert.ok(outlined.legend.length >= 1);
  assert.ok(outlined.legend.length < coffre.palette.length);

  const plein = generateMysterySheet({
    drawing: coffre,
    levelId: "PS",
    promptKind: "number",
    seed: 1,
    simplify: "regions",
    backgroundKey: null,
    outlineBlack: false,
  });
  assert.equal(plein.backgroundKey, cream.key);
  assert.equal(
    plein.legend.some((entry) => entry.colorKey === cream.key),
    false,
  );
  assert.ok(plein.cells.some((cell) => cell.colorKey === cream.key && cell.role === "background"));
  assert.ok(plein.legend.some((entry) => entry.colorKey === black.key));
  assert.ok(plein.cells.some((cell) => cell.colorKey === black.key && cell.anchor && cell.label));
});

test("le fond choisi est exactement la couleur laissée sans consigne", () => {
  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json"), "utf8"),
  );
  const coffre = drawingFromPixelSecret(raw);
  const cream = coffre.palette.find((color) => color.name === "blanc");
  const black = coffre.palette.find((color) => color.name === "noir");
  const gold = coffre.palette.find((color) => color.name === "jaune");
  assert.ok(cream);
  assert.ok(black);
  assert.ok(gold);
  assert.equal(detectBackgroundKey(coffre.rows), cream.key);

  const base = {
    drawing: coffre,
    levelId: "PS" as const,
    promptKind: "symbol" as const,
    seed: 1,
    simplify: "regions" as const,
    cellSize: "l" as const,
    outlineBlack: true,
  };

  const symbolsOf = (backgroundKey: string | null | undefined) => {
    const sheet = generateMysterySheet({ ...base, backgroundKey });
    const labeled = new Set(
      sheet.cells.filter((cell) => cell.anchor && cell.symbol).map((cell) => cell.colorKey),
    );
    return { sheet, labeled };
  };

  const detected = symbolsOf(undefined);
  assert.equal(detected.sheet.backgroundKey, cream.key);
  assert.equal(detected.labeled.has(cream.key), false);
  assert.equal(detected.labeled.has(black.key), false);
  assert.equal(detected.labeled.has(gold.key), true);
  assert.ok(
    detected.sheet.cells.some((cell) => cell.colorKey === black.key && cell.role === "outline"),
  );

  const none = symbolsOf(null);
  assert.equal(none.sheet.backgroundKey, cream.key);
  assert.equal(none.labeled.has(cream.key), false);
  assert.equal(none.labeled.has(black.key), false);
  assert.equal(none.labeled.has(gold.key), true);
  assert.ok(
    none.sheet.cells.some((cell) => cell.colorKey === cream.key && cell.role === "background"),
  );
  assert.ok(
    none.sheet.cells.some((cell) => cell.colorKey === black.key && cell.role === "outline"),
  );

  const creamSheet = symbolsOf(cream.key);
  assert.equal(creamSheet.sheet.backgroundKey, cream.key);
  assert.equal(creamSheet.labeled.has(cream.key), false);
  assert.equal(creamSheet.labeled.has(gold.key), true);

  const goldSheet = symbolsOf(gold.key);
  assert.equal(goldSheet.sheet.backgroundKey, cream.key);
  assert.equal(goldSheet.labeled.has(gold.key), false);
  assert.equal(goldSheet.labeled.has(cream.key), false);
  assert.ok(
    goldSheet.sheet.cells.some((cell) => cell.colorKey === cream.key && cell.role === "background"),
  );
  assert.ok(
    goldSheet.sheet.cells.some((cell) => cell.colorKey === gold.key && cell.role === "background"),
  );

  const blackSheet = symbolsOf(black.key);
  assert.equal(blackSheet.sheet.backgroundKey, cream.key);
  assert.equal(blackSheet.labeled.has(black.key), false);
  assert.equal(blackSheet.labeled.has(cream.key), false);
  assert.ok(
    blackSheet.sheet.cells.some(
      (cell) => cell.colorKey === black.key && cell.role === "background",
    ),
  );
  assert.equal(
    blackSheet.sheet.cells.some((cell) => cell.role === "outline"),
    false,
  );

  for (const variant of ["eleve", "corrige"] as const) {
    const bytes = Buffer.from(buildMysteryPdf(coffre, goldSheet.sheet, variant));
    assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
    const other = Buffer.from(buildMysteryPdf(coffre, detected.sheet, variant));
    assert.notEqual(Buffer.compare(bytes, other), 0);
  }
});

test("en petite section le chiffre quitte la zone trop fine", () => {
  const drawing: MysteryDrawing = {
    id: "bande",
    title: "Bande",
    theme: "meteo",
    themeLabel: "Météo",
    packSlug: "catalogue-meteo",
    access: "free",
    rows: ["aaax", "aaax", "axxx", "xxxx"],
    palette: [
      { key: "a", name: "jaune", hex: "#F4B804" },
      { key: "x", name: "bleu", hex: "#3B82F6" },
    ],
  };
  const sheet = generateMysterySheet({
    drawing,
    levelId: "PS",
    promptKind: "number",
    seed: 1,
    simplify: "regions",
    cellSize: "l",
  });
  const anchor = sheet.cells.find((cell) => cell.anchor && cell.colorKey === "a");
  assert.ok(anchor);
  assert.ok(anchor.label);
  assert.ok(Math.min(anchor.spanW, anchor.spanH) >= 2);

  const blocks = generateMysterySheet({
    drawing: {
      ...drawing,
      rows: ["xxaa", "xxaa", "xxaa", "aaaa"],
    },
    levelId: "PS",
    promptKind: "number",
    seed: 1,
    simplify: "block2",
    cellSize: "l",
    backgroundKey: null,
  });
  const labeled = blocks.cells.filter((cell) => cell.anchor);
  assert.ok(labeled.length > 0);
  assertLabelsInside(blocks);
  for (const cell of labeled) {
    assert.ok(Math.max(cell.spanW, cell.spanH) >= 2);
    assert.ok(cell.label);
  }
});

function assertLabelsInside(sheet: MysterySheet, allowCompact = false) {
  const minPt = sheet.levelId === "PS" ? 9 : 7;
  const cellMm = gridCellMm(sheet.cols, sheet.rows, sheet.cellSize, sheet.legend.length);
  const compact = (value: string) => value.replace(/\s+/g, "");
  for (const cell of sheet.cells) {
    if (!cell.anchor || !cell.label) continue;
    const box = labelBoxMm(cell.spanW, cell.spanH, cellMm);
    const fit = fitLabelText(cell.label, box.width, box.height, minPt);
    if (allowCompact && !fit.fitsAtMinimum) {
      assert.equal(compact(cell.labelLines.join("")), compact(cell.label));
      const inside = cell.labelLines.every((line) => textWidthMm(line, 4) <= box.width + 0.05);
      assert.equal(
        inside && cell.labelLines.length * lineBoxMm(4) <= box.height + 0.05,
        true,
        `${sheet.drawingId} ${sheet.levelId} « ${cell.label} » dépasse ${cell.spanW}×${cell.spanH}`,
      );
      continue;
    }
    assert.equal(
      fit.fitsAtMinimum,
      true,
      `${sheet.drawingId} ${sheet.levelId} « ${cell.label} » dans ${cell.spanW}×${cell.spanH}`,
    );
    assert.deepEqual(cell.labelLines, fit.lines);
    assert.equal(compact(cell.labelLines.join("")), compact(cell.label));
    for (const line of cell.labelLines) {
      assert.ok(textWidthMm(line, fit.fontPt) <= box.width + 0.05);
    }
    assert.ok(cell.labelLines.length * lineBoxMm(fit.fontPt) <= box.height + 0.05);
    assert.ok(cell.boxLeft >= 0 && cell.boxLeft < cell.spanW);
    assert.ok(cell.boxUp >= 0 && cell.boxUp < cell.spanH);
  }
}

test("aucun calcul ne sort de sa zone", () => {
  const tight = fitLabelText("10 × 4", 6.2, 6.2, 7, 16);
  assert.equal(tight.fitsAtMinimum, true);
  assert.equal(tight.lines.length, 2);
  for (const line of tight.lines) {
    assert.ok(textWidthMm(line, tight.fontPt) <= 6.22);
  }
  assert.ok(tight.lines.length * lineBoxMm(tight.fontPt) <= 6.22);

  const wide = fitLabelText("10 × 4", 12, 8, 7, 16);
  assert.deepEqual(wide.lines, ["10 × 4"]);

  const rows = ["aa", "aa"];
  const plan = buildZones(rows, "off");
  const placed = placeZoneLabels({
    plan,
    rows,
    labelByZone: new Map(plan.anchors.map((anchor) => [anchor.id, "10 × 4"])),
    operationByZone: new Map(),
    cellMm: 5,
    minPt: 8,
    paintableKeys: new Set(["a"]),
  });
  assert.ok(placed.layoutByZone.size < plan.anchors.length);
  for (const layout of placed.layoutByZone.values()) {
    const box = labelBoxMm(layout.spanW, layout.spanH, 5);
    const fit = fitLabelText("10 × 4", box.width, box.height, 8);
    assert.equal(fit.fitsAtMinimum, true);
    assert.deepEqual(layout.lines, fit.lines);
  }

  const raw = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "fixtures", "pixel-secret-chat.json"), "utf8"),
  );
  const coffre = { ...drawingFromPixelSecret(raw), title: "Le coffre" };
  const ce1 = generateMysterySheet({
    drawing: coffre,
    levelId: "CE1",
    promptKind: "multiplication",
    seed: 5,
    simplify: "block2",
    cellSize: "m",
  });
  assertLabelsInside(ce1);
  const ps = generateMysterySheet({
    drawing: coffre,
    levelId: "PS",
    promptKind: "number",
    seed: 2,
    simplify: "regions",
    cellSize: "l",
    outlineBlack: true,
  });
  assertLabelsInside(ps);

  for (const drawing of DRAWINGS) {
    for (const simplify of ["off", "block2"] as const) {
      const sheet = generateMysterySheet({
        drawing,
        levelId: "CE1",
        promptKind: "multiplication",
        seed: 3,
        simplify,
        cellSize: "m",
      });
      assertLabelsInside(sheet, drawingEdge(drawing) > 20);
    }
    try {
      const petite = generateMysterySheet({
        drawing,
        levelId: "PS",
        promptKind: "number",
        seed: 1,
        simplify: "regions",
        cellSize: "l",
        outlineBlack: true,
      });
      assertLabelsInside(petite);
    } catch (error) {
      assert.ok(error instanceof ColoriageError);
    }
  }
});

test("les contours sont déjà coloriés et le blanc n'est pas coloriable", () => {
  const cases: Array<{ levelId: LevelId; promptKind: PromptKind }> = [
    { levelId: "PS", promptKind: "symbol" },
    { levelId: "MS", promptKind: "number" },
    { levelId: "GS", promptKind: "number" },
    { levelId: "CP", promptKind: "addition" },
    { levelId: "CE1", promptKind: "subtraction" },
    { levelId: "CE2", promptKind: "multiplication" },
  ];

  for (const drawing of DRAWINGS) {
    const white = drawing.palette.filter(
      (color) => color.name === "blanc" || nearestColorName(color.hex) === "blanc",
    );
    const black = drawing.palette.filter(
      (color) => color.name === "noir" || isNearBlack(color.hex),
    );
    assert.ok(white.length > 0, drawing.id);
    assert.ok(black.length > 0, drawing.id);

    for (const item of cases) {
      if (!isDrawingOffered(drawing, item.levelId)) continue;
      const sheet = generateMysterySheet({
        drawing,
        levelId: item.levelId,
        promptKind: item.promptKind,
        seed: 3,
        simplify: defaultSimplify(item.levelId),
        cellSize: "l",
      });
      assert.equal(sheet.outlineBlack, true, `${drawing.id} ${item.levelId}`);
      assert.ok(
        white.some((color) => color.key === sheet.backgroundKey),
        `${drawing.id} fond`,
      );
      for (const color of white) {
        assert.equal(
          sheet.legend.some((entry) => entry.colorKey === color.key),
          false,
          `${drawing.id} légende blanc`,
        );
        const cells = sheet.cells.filter((cell) => cell.colorKey === color.key);
        assert.ok(cells.length > 0, drawing.id);
        assert.ok(
          cells.every((cell) => cell.role === "background" && cell.label === "" && !cell.anchor),
        );
      }
      for (const color of black) {
        assert.equal(
          sheet.legend.some((entry) => entry.colorKey === color.key),
          false,
          `${drawing.id} légende noir`,
        );
        const cells = sheet.cells.filter((cell) => cell.colorKey === color.key);
        assert.ok(cells.length > 0, drawing.id);
        assert.ok(
          cells.every((cell) => cell.role === "outline" && cell.label === "" && !cell.anchor),
        );
      }
      assertLegendCoversGrid(sheet);
      if (item.levelId === "PS" || item.levelId === "CP") {
        for (const variant of ["eleve", "corrige"] as const) {
          const bytes = Buffer.from(buildMysteryPdf(drawing, sheet, variant));
          assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
        }
      }
    }
  }
});

test("chaque calcul a sa case, avec une police régulière et une légende juste", () => {
  const drawing: MysteryDrawing | undefined = findDrawing("renard");
  assert.ok(drawing);
  const beige = drawing.palette.find((color) => color.hex === "#C7B59F");
  const marron = drawing.palette.find((color) => color.hex === "#BE5529");
  assert.equal(beige?.name, "beige");
  assert.equal(marron?.name, "marron");

  const kinds: PromptKind[] = ["addition", "subtraction", "multiplication"];
  const simplifies = ["block2", "regions"] as const;
  for (const promptKind of kinds) {
    for (const simplify of simplifies) {
      const sheet = generateMysterySheet({
        drawing,
        levelId: "CP",
        promptKind,
        seed: 3,
        simplify,
        cellSize: "l",
      });
      for (const entry of sheet.legend) {
        const expectedHex: string | undefined = drawing.palette.find(
          (item) => item.key === entry.colorKey,
        )?.hex;
        assert.equal(expectedHex, entry.hex, entry.colorName);
        assert.equal(entry.colorName.includes("blanc"), false);
      }
      assert.ok(
        sheet.legend.some((entry) => entry.colorKey === beige?.key && entry.colorName === "beige"),
      );
      assert.ok(
        sheet.legend.some(
          (entry) => entry.colorKey === marron?.key && entry.colorName === "marron",
        ),
      );

      const at = new Map(sheet.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
      let zoneCuts = 0;
      const sizes: number[] = [];
      for (const cell of sheet.cells) {
        assert.equal(shouldDrawLightGrid(cell.role), cell.role === "paint");
        if (cell.role === "outline") {
          assert.equal(shouldDrawZoneEdge(cell, at.get(`${cell.row}:${cell.col + 1}`)), false);
        }
        if (cell.role !== "paint") continue;
        for (const [rowOffset, colOffset] of [
          [0, 1],
          [1, 0],
        ] as const) {
          const near = at.get(`${cell.row + rowOffset}:${cell.col + colOffset}`);
          if (shouldDrawZoneEdge(cell, near)) zoneCuts += 1;
        }
        if (cell.anchor) {
          const box = labelBoxMm(
            cell.spanW,
            cell.spanH,
            gridCellMm(sheet.cols, sheet.rows, sheet.cellSize, sheet.legend.length),
          );
          const label = cell.labelLines.join(" ") || cell.label;
          const fit = fitLabelText(label, box.width, box.height, MIN_LABEL_PT);
          sizes.push(fit.fontPt);
          assert.ok(fit.fontPt <= MAX_LABEL_PT, `${label} ${fit.fontPt}`);
        }
      }
      assert.ok(zoneCuts > 0, `${promptKind} ${simplify}`);
      assert.ok(sizes.length > 1);
      assert.ok(
        Math.max(...sizes) - Math.min(...sizes) <= 3,
        `${promptKind} ${simplify} ${sizes.join(",")}`,
      );
      assertLegendCoversGrid(sheet);
      for (const variant of ["eleve", "corrige"] as const) {
        const bytes: Buffer = Buffer.from(buildMysteryPdf(drawing, sheet, variant));
        assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
      }
    }
  }
});

test("on peut masquer la grille gris clair dans les zones", () => {
  const drawing: MysteryDrawing | undefined = findDrawing("renard");
  assert.ok(drawing);
  const base = {
    drawing,
    levelId: "CP" as const,
    promptKind: "addition" as const,
    seed: 3,
    simplify: "regions" as const,
    cellSize: "l" as const,
  };
  const withGrid = generateMysterySheet(base);
  const withoutGrid = generateMysterySheet({ ...base, lightGrid: false });
  assert.equal(withGrid.lightGrid, true);
  assert.equal(withoutGrid.lightGrid, false);
  assert.equal(withoutGrid.cells.length, withGrid.cells.length);
  assert.equal(
    withoutGrid.cells.filter((cell) => cell.role === "paint" && cell.anchor).length,
    withGrid.cells.filter((cell) => cell.role === "paint" && cell.anchor).length,
  );

  const at = new Map(withoutGrid.cells.map((cell) => [`${cell.row}:${cell.col}`, cell]));
  let zoneCuts = 0;
  for (const cell of withoutGrid.cells) {
    assert.equal(shouldDrawLightGrid(cell.role, withoutGrid.lightGrid), false);
    if (cell.role !== "paint") continue;
    for (const [rowOffset, colOffset] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const near = at.get(`${cell.row + rowOffset}:${cell.col + colOffset}`);
      if (shouldDrawZoneEdge(cell, near)) zoneCuts += 1;
    }
  }
  assert.ok(zoneCuts > 0);

  for (const variant of ["eleve", "corrige"] as const) {
    const withBytes: Buffer = Buffer.from(buildMysteryPdf(drawing, withGrid, variant));
    const withoutBytes: Buffer = Buffer.from(buildMysteryPdf(drawing, withoutGrid, variant));
    assert.equal(withBytes.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.equal(withoutBytes.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.notEqual(withBytes.equals(withoutBytes), true, variant);
  }
});

test("les niveaux maternelle et élémentaire sont bien séparés", () => {
  assert.deepEqual(
    LEVELS.filter((level) => level.group === "maternelle").map((level) => level.id),
    ["PS", "MS", "GS"],
  );
  assert.deepEqual(
    LEVELS.filter((level) => level.group === "elementaire").map((level) => level.id),
    ["CP", "CE1", "CE2"],
  );
});
