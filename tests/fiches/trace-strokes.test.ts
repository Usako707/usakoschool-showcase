import assert from "node:assert/strict";
import { test } from "node:test";

import {
  countInteriorEdges,
  layoutStrokeCues,
  strokeCuesOverlap,
  tracingStrokeCount,
} from "../../lib/packs/etsy/trace-font";

const COUNTS: Record<string, number> = {
  A: 3,
  B: 3,
  C: 1,
  D: 2,
  E: 4,
  F: 3,
  G: 2,
  H: 3,
  I: 1,
  J: 1,
  K: 3,
  L: 2,
  M: 4,
  N: 3,
  O: 1,
  P: 2,
  Q: 2,
  R: 3,
  S: 1,
  T: 2,
  U: 1,
  V: 2,
  W: 4,
  X: 2,
  Y: 3,
  Z: 3,
  "0": 1,
  "1": 2,
  "2": 1,
  "3": 1,
  "4": 2,
  "5": 3,
  "6": 1,
  "7": 3,
  "8": 1,
  "9": 1,
};

test("chaque lettre et chaque chiffre a un numéro par trait", () => {
  for (const [char, count] of Object.entries(COUNTS)) {
    assert.equal(tracingStrokeCount(char), count, char);
  }
  assert.equal(tracingStrokeCount("10"), 3);
});

test("les flèches restent au départ et ne se chevauchent pas", () => {
  const chars = Object.keys(COUNTS);
  for (const height of [28, 46, 70]) {
    const width = height * 0.72;
    for (const char of chars) {
      const box = { x: 10, y: 10, w: width, h: height };
      const cues = layoutStrokeCues(char, box);
      assert.equal(cues.length, COUNTS[char], `${char} ${height}`);
      assert.equal(strokeCuesOverlap(char, box), 0, `${char} h${height}`);
      cues.forEach((cue, index) => {
        const tail = Math.hypot(cue.tailX - cue.startX, cue.tailY - cue.startY);
        assert.ok(tail <= 4.05, `${char} trait ${index + 1} queue à ${tail.toFixed(2)} mm`);
        const sx = cue.tipX - cue.tailX;
        const sy = cue.tipY - cue.tailY;
        const shaft = Math.hypot(sx, sy);
        assert.ok(shaft >= 3.4 && shaft <= 4.45, `${char} hampe ${shaft.toFixed(2)}`);
        const cross = (cue.tailX - cue.startX) * sy - (cue.tailY - cue.startY) * sx;
        assert.ok(Math.abs(cross) <= 0.2, `${char} trait ${index + 1} hors du pointillé`);
        const forward = (cue.tailX - cue.startX) * sx + (cue.tailY - cue.startY) * sy;
        assert.ok(forward >= -0.05, `${char} trait ${index + 1} à l'envers`);
        const numbered = COUNTS[char] > 1 || char === "8";
        if (!numbered) assert.equal(cue.number, 0);
        else {
          assert.equal(cue.number, index + 1);
          const nx = cue.numberX - cue.tailX;
          const ny = cue.numberY - cue.tailY;
          const back = Math.hypot(nx, ny);
          assert.ok(
            back >= 1.2 && back <= 1.7,
            `${char} numéro à ${back.toFixed(2)} mm de la queue`,
          );
          const cross = nx * sy - ny * sx;
          assert.ok(Math.abs(cross) <= 0.05, `${char} numéro hors de l'axe`);
          assert.ok(nx * sx + ny * sy < 0, `${char} numéro devant la flèche`);
        }
      });
    }
  }
  const seven = layoutStrokeCues("7", { x: 0, y: 0, w: 40, h: 56 });
  const bar = seven[2];
  assert.ok(bar);
  const barTail = Math.hypot(bar.tailX - bar.startX, bar.tailY - bar.startY);
  assert.ok(barTail <= 1.2, "la flèche 3 du 7 part au début de la barre");
  assert.ok(bar.tipX > bar.startX + 2.5, "la flèche 3 du 7 pointe vers la droite");
  assert.ok(bar.tipX < bar.startX + 6.2, "la flèche 3 du 7 reste en début de barre");
  assert.ok(Math.abs(bar.tipY - bar.startY) <= 0.4);

  const wide = { x: 0, y: 0, w: 40, h: 56 };
  for (const char of ["B", "D", "P", "R"]) {
    const cue = layoutStrokeCues(char, wide)[1];
    assert.ok(cue);
    assert.ok(cue.tipX > cue.tailX + 2.5, `${char} flèche 2 vers la droite`);
    assert.ok(Math.abs(cue.tipY - cue.tailY) <= 0.35, `${char} flèche 2 horizontale`);
  }
  for (const char of ["H", "K", "L"]) {
    const cue = layoutStrokeCues(char, wide)[0];
    assert.ok(cue);
    assert.ok(Math.abs(cue.numberX - cue.tailX) <= 0.45, `${char} numéro au-dessus de la flèche`);
    assert.ok(cue.numberY < cue.tailY - 1.2, `${char} numéro au-dessus de la flèche`);
  }
  const five = layoutStrokeCues("5", wide)[2];
  assert.ok(five);
  assert.ok(five.tipX > five.tailX + 2, "la flèche 3 du 5 part vers la droite");
  assert.ok(Math.abs(five.tipY - five.tailY) <= 0.35, "la flèche 3 du 5 est horizontale");
  const eight = layoutStrokeCues("8", wide)[0];
  assert.ok(eight);
  assert.equal(eight.number, 1, "la flèche du haut du 8 porte le numéro 1");
  assert.ok(eight.tipX < eight.tailX - 2, "la flèche du 8 part vers la gauche");
  assert.ok(Math.abs(eight.tipY - eight.tailY) <= 0.35, "la flèche du 8 est horizontale");
});

test("le contour pointillé ne traverse pas l'encre", () => {
  const chars = Object.keys(COUNTS);
  const large = { x: 0, y: 0, w: 70, h: 90 };
  const bad = chars.filter((char) => countInteriorEdges(char, large) > 0);
  assert.deepEqual(bad, [], `pointillés intérieurs: ${bad.join(" ")}`);
  const small = { x: 0, y: 0, w: 22, h: 28 };
  for (const char of ["1", "4", "7"]) {
    assert.equal(countInteriorEdges(char, small), 0, `${char} petit`);
  }
});
