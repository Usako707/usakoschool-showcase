import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOTS = [
  "lib/fiches",
  "lib/packs/relier-page.ts",
  "lib/gommettes",
  "lib/vocabulaire",
  "lib/progres",
  "lib/emploi-du-temps",
  "lib/lecture",
  "lib/maths-cp",
  "components/teacher/emploi-du-temps-atelier.tsx",
  "components/teacher/emploi-du-temps-page.tsx",
  "app/(public)/emploi-du-temps",
  "prisma/migrations/20261112_teacher_creations_emploi_du_temps",
  "components/teacher/atelier-ui.tsx",
  "components/teacher/teacher-space-page.tsx",
  "components/teacher/gommette-preview.tsx",
  "components/teacher/gommettes-atelier.tsx",
  "components/teacher/vocab-preview.tsx",
  "components/teacher/vocabulaire-atelier.tsx",
  "components/teacher/lecture-atelier.tsx",
  "components/teacher/lecture-preview.tsx",
  "components/teacher/lecture-letters-preview.tsx",
  "components/teacher/maths-cp-atelier.tsx",
  "components/teacher/maths-cp-preview.tsx",
  "components/teacher/progres-preview.tsx",
  "components/teacher/progres-atelier.tsx",
  "components/teacher/image-bank.tsx",
  "components/teacher/mes-creations.tsx",
  "components/teacher/vocab-custom-editor.tsx",
  "components/teacher/mes-images.tsx",
  "lib/teacher-images",
  "app/api/teacher/images",
  "components/teacher/math-custom-editor.tsx",
  "app/api/teacher/creations",
  "app/(public)/teacher/gommettes",
  "app/(public)/teacher/vocabulaire",
  "app/(public)/teacher/progres",
  "app/(public)/teacher/lecture",
  "app/(public)/teacher/maths-cp",
  "components/teacher/mon-pdf-tray.tsx",
  "components/teacher/coloriage-atelier.tsx",
  "app/(public)/teacher/coloriages",
  "tests/fiches",
  "public/fonts",
];

function filesUnder(relative: string): string[] {
  const absolute = path.join(process.cwd(), relative);
  const info = statSync(absolute);
  if (info.isFile()) {
    return [absolute];
  }
  const found: string[] = [];
  for (const entry of readdirSync(absolute)) {
    const next = path.join(absolute, entry);
    if (statSync(next).isDirectory()) {
      found.push(...filesUnder(path.relative(process.cwd(), next)));
    } else {
      found.push(next);
    }
  }
  return found;
}

test("les nouvelles fiches n'utilisent pas le tiret long", () => {
  const banned = ["\u2014", "\u2013"];
  for (const root of ROOTS) {
    for (const file of filesUnder(root)) {
      if (file.endsWith(".ttf") || file.endsWith(".txt")) continue;
      const text = readFileSync(file, "utf8");
      for (const mark of banned) {
        assert.equal(text.includes(mark), false, `${file} contient un tiret long`);
      }
    }
  }
});
