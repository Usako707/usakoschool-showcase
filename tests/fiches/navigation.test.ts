import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { FicheError, teacherFicheEntitlements } from "../../lib/fiches/access";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { LECTURE_TEMPLATES } from "../../lib/lecture/templates";
import { generateMathsCpSheet } from "../../lib/maths-cp/generate";
import { MATHS_CP_TEMPLATES } from "../../lib/maths-cp/templates";
import {
  ACCESS_LABELS,
  HOME_BLOCKS,
  MENU_GROUPS,
  MATERNELLE_ENTRIES,
  CP_ENTRIES,
  CLASSE_MENU_TITLE,
  type AtelierEntry,
} from "../../lib/navigation/atelier-nav";

const EM_DASH = "\u2014";

function allEntries(): AtelierEntry[] {
  return HOME_BLOCKS.flatMap((block) => block.entries);
}

test("l'accueil a 3 blocs et reprend Lecture CP et Maths CP", () => {
  assert.deepEqual(
    HOME_BLOCKS.map((block) => block.title),
    ["Créer une fiche", "Organiser la classe", "Packs et jeux"],
  );
  const hrefs = allEntries().map((entry) => entry.href);
  assert.ok(hrefs.includes("/teacher/lecture"));
  assert.ok(hrefs.includes("/teacher/maths-cp"));
  assert.equal(new Set(hrefs).size, hrefs.length);
});

test("le menu Mon atelier est rangé par niveau : Maternelle, CP, puis Jeux à composer", () => {
  assert.deepEqual(
    MENU_GROUPS.map((group) => [group.title, group.entries.map((entry) => entry.label)]),
    [
      ["Maternelle (PS · MS · GS)", ["Gommettes et dominos", "Vocabulaire", "Coloriage mystère"]],
      ["CP", ["Lecture CP", "Maths CP"]],
      ["Jeux à composer", ["Packs de jeux", "Dobble"]],
    ],
  );
  // Les routes ne changent pas, seul le rangement et le nom « Maths » changent.
  assert.deepEqual(
    MENU_GROUPS.flatMap((group) => group.entries.map((entry) => entry.href)),
    [
      "/teacher/gommettes",
      "/teacher/vocabulaire",
      "/teacher/coloriages",
      "/teacher/lecture",
      "/teacher/maths-cp",
      "/teacher/packs",
      "/teacher/packs/dobble",
    ],
  );
  // Les titres de groupe servent de clés React : ils doivent être uniques.
  const titles = MENU_GROUPS.map((group) => group.title);
  assert.equal(new Set(titles).size, titles.length);
  assert.deepEqual(MATERNELLE_ENTRIES, MENU_GROUPS[0].entries);
  assert.deepEqual(CP_ENTRIES, MENU_GROUPS[1].entries);
  // Le menu déroulant et le menu mobile lisent la même liste MENU_GROUPS.
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  assert.ok(header.includes("MENU_GROUPS.map("));
  assert.ok(header.includes("...atelierGroups,"));
  assert.ok(header.includes("{renderDesktopGroups(atelierGroups)}"));
  assert.equal(header.includes("Créer une fiche"), false);
  const menuHrefs = MENU_GROUPS.flatMap((group) => group.entries.map((entry) => entry.href));
  assert.ok(menuHrefs.includes("/teacher/packs/dobble"));
  // Tout ce qui est au menu est aussi sur l'accueil (même source de vérité).
  const homeHrefs = new Set(allEntries().map((entry) => entry.href));
  for (const href of menuHrefs) {
    assert.ok(homeHrefs.has(href), href);
  }
});

test("Organiser la classe et Mon espace sont sortis de Mon atelier, sans perdre de page", () => {
  assert.equal(CLASSE_MENU_TITLE, "Organiser la classe");
  // Le menu Organiser la classe reprend Trombinoscope, Emploi du temps et Tableau de progrès.
  const classe = HOME_BLOCKS.find((block) => block.id === "classe");
  assert.deepEqual(
    classe?.entries.map((entry) => entry.href),
    ["/teacher/packs/trombinoscope", "/emploi-du-temps", "/teacher/progres"],
  );
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  assert.ok(header.includes('aria-controls="desktop-classe-submenu"'));
  assert.ok(header.includes('aria-controls="desktop-espace-submenu"'));
  assert.ok(header.includes("<span>Mon espace</span>"));
  assert.ok(header.includes("CLASSE_ENTRIES.map(atelierEntryToNavItem)"));
  // L'ancien lien direct Emploi du temps de la barre du haut est remplacé par ce menu.
  assert.equal(header.includes("href={scheduleLink.href}"), false);
});

test("les libellés du menu et des cartes sont les mêmes partout", () => {
  const labels = allEntries().map((entry) => entry.label);
  for (const expected of [
    "Coloriage mystère",
    "Gommettes et dominos",
    "Maths CP",
    "Lecture CP",
    "Trombinoscope",
  ]) {
    assert.ok(labels.includes(expected), expected);
  }
  // Plus de « Maths » tout court, qui se confondait avec « Maths CP ».
  assert.equal(labels.includes("Maths"), false);
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  assert.ok(header.includes('label: "Mes documents"'));
  assert.equal(header.includes('label: "Ressources"'), false);
});

test("chaque carte dit si c'est gratuit ou Premium, sans tiret long", () => {
  for (const entry of allEntries()) {
    assert.ok(ACCESS_LABELS[entry.access], entry.href);
    for (const text of [entry.label, entry.description]) {
      assert.equal(text.includes(EM_DASH), false, text);
    }
  }
  for (const label of Object.values(ACCESS_LABELS)) {
    assert.equal(label.includes(EM_DASH), false);
  }
  const mixed = allEntries().filter((entry) => entry.access === "mixed");
  assert.ok(mixed.some((entry) => entry.href === "/teacher/lecture"));
  assert.ok(mixed.some((entry) => entry.href === "/teacher/maths-cp"));
});

test("trombinoscope et Dobble ne sont plus des onglets de Packs", () => {
  for (const file of [
    "app/(public)/teacher/packs/page.tsx",
    "app/(public)/teacher/packs/trombinoscope/page.tsx",
    "app/(public)/teacher/packs/dobble/page.tsx",
  ]) {
    assert.equal(readFileSync(file, "utf8").includes("PacksSubtabs"), false, file);
  }
});

test("le panier reste à droite, à côté du bouton Menu", () => {
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  const actions = header.indexOf('className="site-header-actions"');
  const cart = header.indexOf("<ReadyPdfCartHeaderButton />");
  const menu = header.indexOf('className="site-menu-toggle"');
  assert.ok(actions > 0 && cart > actions && menu > cart);
  assert.match(header, /marginLeft: "auto"/);
});

test("Lecture CP et Maths CP : un modèle Premium ne se génère pas sans Premium", () => {
  for (const template of LECTURE_TEMPLATES.filter((item) => item.access === "premium")) {
    assert.throws(
      () =>
        generateLectureSheet({
          templateId: template.id,
          soundId: "d",
          seed: 1,
          entitlements: teacherFicheEntitlements(),
        }),
      FicheError,
    );
  }
  for (const template of MATHS_CP_TEMPLATES.filter((item) => item.access === "premium")) {
    assert.throws(
      () =>
        generateMathsCpSheet({
          templateId: template.id,
          seed: 1,
          entitlements: teacherFicheEntitlements(),
        }),
      FicheError,
    );
  }
});

test("les ateliers Lecture CP et Maths CP lisent le vrai statut Premium", () => {
  for (const file of [
    "components/teacher/lecture-atelier.tsx",
    "components/teacher/maths-cp-atelier.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.includes("usePremium()"), file);
    assert.ok(source.includes("atelierFicheEntitlements(premium)"), file);
    assert.equal(source.includes("atelierFicheEntitlements()"), false, file);
    assert.ok(source.includes('item.access === "premium" && !premium'), file);
    assert.equal(source.includes("Tu peux encore"), false, file);
  }
});

test("connexion et inscription utilisent le même conteneur principal que les autres pages", () => {
  const shell = readFileSync("components/layout/auth-page-shell.tsx", "utf8");
  assert.ok(shell.includes("<main"));
  assert.ok(shell.includes("max-w-screen-2xl"));
  assert.ok(shell.includes("page-panel"));
  for (const file of [
    "app/(public)/teacher/login/page.tsx",
    "app/(public)/teacher/register/page.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.includes("<AuthPageShell>"), file);
    assert.equal(source.includes("<main"), false, file);
  }
});

test("/teacher est une vraie page d'entrée avec les 3 blocs", () => {
  const page = readFileSync("app/(public)/teacher/page.tsx", "utf8");
  assert.ok(page.includes("<AtelierBlocks />"));
  assert.ok(page.includes('redirect("/teacher/login")'));
  assert.equal(page.includes('redirect("/teacher/packs")'), false);
});

test("les niveaux CE1, CE2, CM1 et CM2 sont annoncés en Bientôt disponible", () => {
  const filters = readFileSync("components/packs/pack-search-filters.tsx", "utf8");
  const home = readFileSync("components/packs/level-waitlist-form.tsx", "utf8");
  for (const source of [filters, home]) {
    assert.ok(source.includes("UPCOMING_PACK_LEVELS"));
    assert.ok(source.includes("Bientôt disponible"));
    assert.ok(/aria-disabled="true"|bientôt disponible/.test(source));
    assert.equal(source.includes("\u2014"), false);
  }
  const bandeau = readFileSync("components/packs/upcoming-levels.tsx", "utf8");
  assert.ok(bandeau.includes("<LevelWaitlistForm />"));
  assert.equal(bandeau.includes("\u2014"), false);
  assert.ok(readFileSync("app/page.tsx", "utf8").includes("<UpcomingLevels />"));
  const lib = readFileSync("lib/packs/ready-pdf-pack-filter.ts", "utf8");
  assert.ok(lib.includes('["CE1", "CE2", "CM1", "CM2"]'));
});
