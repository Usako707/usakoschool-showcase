import assert from "node:assert/strict";
import { test } from "node:test";

import sharp from "sharp";

import { containRect, readDataImageSize } from "../../lib/fiches/image-fit";
import { atelierFicheEntitlements } from "../../lib/fiches/access";
import { dotPositions } from "../../lib/gommettes/dots";
import { generateMathSheet } from "../../lib/gommettes/generate";
import { buildMathPdf } from "../../lib/gommettes/pdf";
import { whitenNearWhite } from "../../lib/gommettes/near-white";
import {
  dotDiameter,
  gridStickerRects,
  packedStampRects,
  stickerRects,
} from "../../lib/gommettes/stamps";
import { VOCAB_THEMES } from "../../lib/vocabulaire/themes";

const WIDE = { width: 1280, height: 720 };
const TALL = { width: 720, height: 1280 };
const CLUSTER = { w: 42, h: 38 };

function ratio(width: number, height: number): number {
  return width / height;
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return (
    a.x < b.x + b.w - 0.2 && b.x < a.x + a.w - 0.2 && a.y < b.y + b.h - 0.2 && b.y < a.y + a.h - 0.2
  );
}

test("containRect cadre l'image sans la déformer", () => {
  const wide = containRect({ x: 10, y: 20, w: 30, h: 30 }, WIDE);
  assert.ok(Math.abs(ratio(wide.w, wide.h) - ratio(WIDE.width, WIDE.height)) < 0.001);
  assert.ok(Math.abs(wide.w - 30) < 0.001);
  assert.ok(wide.h < 30);
  assert.ok(Math.abs(wide.x - 10) < 0.001);
  assert.ok(wide.y > 20);
  assert.ok(Math.abs(wide.y + wide.h / 2 - 35) < 0.001);

  const tall = containRect({ x: 0, y: 0, w: 40, h: 20 }, TALL);
  assert.ok(Math.abs(ratio(tall.w, tall.h) - ratio(TALL.width, TALL.height)) < 0.001);
  assert.ok(tall.h <= 20.001);
  assert.ok(tall.w < 20);
  assert.ok(tall.x > 0);

  const empty = containRect({ x: 1, y: 2, w: 3, h: 4 }, { width: 0, height: 10 });
  assert.deepEqual(empty, { x: 1, y: 2, w: 3, h: 4 });
});

test("les gommettes image gardent leur ratio et ne se chevauchent pas", () => {
  for (const count of [1, 2, 3, 4, 5, 6, 10, 12]) {
    for (const image of [WIDE, TALL]) {
      const rects = stickerRects(count, CLUSTER.w, CLUSTER.h, image, count);
      assert.equal(rects.length, dotPositions(count).length);
      for (const rect of rects) {
        assert.ok(Math.abs(ratio(rect.w, rect.h) - ratio(image.width, image.height)) < 0.02);
        assert.ok(rect.x >= -0.05 && rect.y >= -0.05);
        assert.ok(rect.x + rect.w <= CLUSTER.w + 0.05);
        assert.ok(rect.y + rect.h <= CLUSTER.h + 0.05);
      }
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          assert.equal(overlaps(rects[i], rects[j]), false, `chevauchement pour ${count}`);
        }
      }
    }
  }
});

test("une fiche utilise la même taille de gommette pour 1, 2 et 3", () => {
  const box = { w: 46, h: 46 };
  const dot = dotDiameter(3, 42, 38);
  const stamps = [1, 2, 3].map((count) => stickerRects(count, box.w, box.h, WIDE, 3));
  assert.ok(Math.abs(stamps[0][0].w - stamps[1][0].w) < 0.05);
  assert.ok(Math.abs(stamps[0][0].w - stamps[2][0].w) < 0.05);
  assert.ok(Math.abs(stamps[0][0].h - stamps[2][0].h) < 0.05);
  assert.ok(stamps[0][0].h + 0.05 >= dot, `${stamps[0][0].h} contre point ${dot}`);
  assert.ok(stamps[0][0].w > stamps[0][0].h);
  for (const rects of stamps) {
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        assert.equal(overlaps(rects[i], rects[j]), false);
      }
    }
  }
});

test("les dominos remplissent chaque moitié", () => {
  const half = { w: 56, h: 33 };
  const one = packedStampRects(1, half.w, half.h, WIDE);
  const six = packedStampRects(6, half.w, half.h, WIDE);
  const diceSix = stickerRects(6, half.w, half.h, WIDE, 6);
  assert.equal(one.length, 1);
  assert.equal(six.length, 6);
  assert.ok(one[0].w > half.w * 0.85, `une image de ${one[0].w} mm`);
  assert.ok(one[0].h > 24, `hauteur ${one[0].h}`);
  assert.ok(six[0].h > diceSix[0].h + 1, `${six[0].h} contre dé ${diceSix[0].h}`);
  for (const rects of [one, six]) {
    for (const rect of rects) {
      assert.ok(Math.abs(ratio(rect.w, rect.h) - ratio(WIDE.width, WIDE.height)) < 0.02);
      assert.ok(rect.x >= -0.05 && rect.y >= -0.05);
      assert.ok(rect.x + rect.w <= half.w + 0.05);
      assert.ok(rect.y + rect.h <= half.h + 0.05);
    }
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        assert.equal(overlaps(rects[i], rects[j]), false);
      }
    }
  }
});

test("les images d'un tableau restent dans leur cellule", () => {
  const rects = gridStickerRects(3, 4, 80, 40, WIDE);
  assert.equal(rects.length, 12);
  for (const rect of rects) {
    assert.ok(Math.abs(ratio(rect.w, rect.h) - ratio(WIDE.width, WIDE.height)) < 0.02);
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      assert.equal(overlaps(rects[i], rects[j]), false);
    }
  }
  const dot = Math.max(0.9, Math.min(80 / 5, 40 / 4) * 0.38) * 2;
  assert.ok(rects[0].w > dot);
});

test("le pdf de comptage dessine le chat sans l'aplatir", async () => {
  const png = await sharp({
    create: {
      width: 32,
      height: 18,
      channels: 3,
      background: { r: 220, g: 80, b: 40 },
    },
  })
    .png()
    .toBuffer();
  const data = `data:image/png;base64,${png.toString("base64")}`;
  assert.deepEqual(readDataImageSize(data), { width: 32, height: 18 });
  const chat = VOCAB_THEMES[0].words.find((word) => word.id === "animaux-chat");
  assert.ok(chat);
  const sheet = generateMathSheet({
    templateId: "compter-gommettes",
    levelId: "PS",
    seed: 1,
    custom: {
      kind: "counts",
      items: [
        { count: 1, imageId: chat.id },
        { count: 3, imageId: chat.id },
      ],
    },
    entitlements: atelierFicheEntitlements(true),
  });
  const raw = Buffer.from(buildMathPdf(sheet, "eleve", { [chat.imageUrl]: data })).toString(
    "latin1",
  );
  assert.equal(raw.slice(0, 5), "%PDF-");
  const placed = [...raw.matchAll(/([\d.]+) 0 0 ([\d.]+) [\d.]+ [\d.]+ cm/g)].map((match) => ({
    w: Number(match[1]),
    h: Number(match[2]),
  }));
  assert.equal(placed.length, 4, `placements ${placed.length}`);
  const single = placed[0];
  assert.ok(single);
  for (const stamp of placed) {
    assert.ok(Math.abs(ratio(stamp.w, stamp.h) - 32 / 18) < 0.03, `${stamp.w}x${stamp.h}`);
  }
  assert.ok(single.h > 20, `une image de ${single.h} mm`);
  for (const stamp of placed.slice(1)) {
    assert.ok(Math.abs(stamp.w - placed[1].w) < 0.05);
    assert.ok(single.h > stamp.h + 4, `${single.h} devrait dépasser ${stamp.h}`);
  }
});

test("un fond presque blanc devient blanc", async () => {
  const raw = Buffer.alloc(6 * 3);
  raw.fill(250);
  raw[0] = 248;
  raw[1] = 246;
  raw[2] = 244;
  raw[3] = 220;
  raw[4] = 40;
  raw[5] = 30;
  const png = await sharp(raw, { raw: { width: 2, height: 1, channels: 3 } })
    .png()
    .toBuffer();
  const data = `data:image/png;base64,${png.toString("base64")}`;
  const whitened = whitenNearWhite(data);
  const back = await sharp(Buffer.from(whitened.slice(whitened.indexOf(",") + 1), "base64"))
    .raw()
    .toBuffer();
  assert.deepEqual([...back.subarray(0, 3)], [255, 255, 255]);
  assert.deepEqual([...back.subarray(3, 6)], [220, 40, 30]);
});
