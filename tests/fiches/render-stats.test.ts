import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ficheRenderCounter,
  recordFicheRender,
  recordFicheRenderWithin,
  renderStatsDay,
  type FicheRenderCounter,
} from "../../lib/fiches/render-stats";
import { loadFicheRenderGroups } from "../../lib/admin/stats";

test("renderStatsDay ramène n'importe quelle heure à minuit UTC", () => {
  const matin = renderStatsDay(new Date("2026-12-15T06:12:43.912Z"));
  const soir = renderStatsDay(new Date("2026-12-15T23:59:59.999Z"));

  assert.equal(matin.toISOString(), "2026-12-15T00:00:00.000Z");
  assert.equal(soir.toISOString(), matin.toISOString());
});

test("deux exports du même jour tombent sur la même clé de compteur", () => {
  const a = ficheRenderCounter({
    tool: "lecture",
    variant: "eleve",
    role: "teacher",
    now: new Date("2026-12-15T08:00:00.000Z"),
  });
  const b = ficheRenderCounter({
    tool: "lecture",
    variant: "eleve",
    role: "teacher",
    now: new Date("2026-12-15T21:30:00.000Z"),
  });

  assert.deepEqual(a, b);
});

test("le compteur ne retient rien de personnel", () => {
  const counter = ficheRenderCounter({
    tool: "maths_cp",
    variant: "corrige",
    role: "parent",
    now: new Date("2026-12-15T10:00:00.000Z"),
  });

  assert.deepEqual(Object.keys(counter).sort(), ["day", "role", "tool", "variant"]);
});

test("un échec d'écriture ne remonte jamais à l'appelant", async () => {
  await recordFicheRender({ tool: "lecture", variant: "eleve", role: "teacher" }, async () => {
    throw new Error("base injoignable");
  });
});

test("l'écriture reçoit bien la clé construite", async () => {
  const vus: FicheRenderCounter[] = [];

  await recordFicheRender(
    {
      tool: "gommettes",
      variant: "eleve",
      role: "teacher",
      now: new Date("2026-12-15T14:05:00.000Z"),
    },
    async (counter) => {
      vus.push(counter);
    },
  );

  assert.equal(vus.length, 1);
  assert.equal(vus[0].tool, "gommettes");
  assert.equal(vus[0].day.toISOString(), "2026-12-15T00:00:00.000Z");
});

const exportLecture = { tool: "lecture", variant: "eleve", role: "teacher" };

test("une écriture rapide rend la main tout de suite, sans attendre le délai", async () => {
  const debut = Date.now();
  await recordFicheRenderWithin(exportLecture, 1000, async () => {});
  assert.ok(Date.now() - debut < 500, "ne doit pas attendre le délai d'une seconde");
});

test("une base lente ne retient pas le PDF plus que le délai", async () => {
  const debut = Date.now();
  await recordFicheRenderWithin(
    exportLecture,
    50,
    () => new Promise((resolve) => setTimeout(resolve, 400)),
  );
  const duree = Date.now() - debut;
  assert.ok(duree < 300, `attendu moins de 300 ms, obtenu ${duree} ms`);
});

test("une écriture qui échoue après le délai ne provoque pas de rejet non géré", async () => {
  const rejets: unknown[] = [];
  const noter = (raison: unknown) => rejets.push(raison);
  process.on("unhandledRejection", noter);
  try {
    await recordFicheRenderWithin(
      exportLecture,
      20,
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("base injoignable")), 80);
        }),
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
  } finally {
    process.off("unhandledRejection", noter);
  }
  assert.deepEqual(rejets, []);
});

test("une écriture qui échoue avant le délai ne remonte pas à l'appelant", async () => {
  await recordFicheRenderWithin(exportLecture, 1000, async () => {
    throw new Error("table absente");
  });
});

test("la lecture des stats de fiches renvoie des listes vides si la table manque", async () => {
  const groupes = await loadFicheRenderGroups(new Date("2026-11-16T00:00:00.000Z"), async () => {
    throw new Error("The table `fiche_render_daily` does not exist");
  });
  assert.deepEqual(groupes, {
    fichesByTool: [],
    fichesByTool30: [],
    fichesByRole: [],
    fichesByVariant: [],
  });
});

test("la lecture des stats de fiches rend les chiffres quand la base répond", async () => {
  const attendus = {
    fichesByTool: [{ tool: "lecture", _sum: { total: 3 } }],
    fichesByTool30: [{ tool: "lecture", _sum: { total: 2 } }],
    fichesByRole: [{ role: "teacher", _sum: { total: 3 } }],
    fichesByVariant: [{ variant: "eleve", _sum: { total: 3 } }],
  };
  const groupes = await loadFicheRenderGroups(new Date(), async () => attendus);
  assert.equal(groupes, attendus);
});
