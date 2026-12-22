import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { buildLevelOpeningMail } from "@/lib/mail-template";
import {
  buildWaitlistCsv,
  escapeCsvCell,
  isUpcomingLevel,
  isWaitlistEmail,
  normalizeWaitlistEmail,
  WAITLIST_MAX_EMAIL_LENGTH,
} from "../../lib/packs/level-waitlist";
import { UPCOMING_PACK_LEVELS } from "../../lib/packs/ready-pdf-pack-filter";

function read(path: string) {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

test("l'adresse est normalisee avant tout enregistrement", () => {
  assert.equal(normalizeWaitlistEmail("  Maitresse@Ecole.FR  "), "maitresse@ecole.fr");
  assert.equal(normalizeWaitlistEmail("deja@propre.fr"), "deja@propre.fr");
});

test("une adresse valide est acceptee, une adresse bancale est refusee", () => {
  assert.ok(isWaitlistEmail("maitresse@ecole.fr"));
  assert.ok(isWaitlistEmail("  Prenom.Nom@ac-grenoble.fr "));
  for (const mauvais of ["", "   ", "sansarobase.fr", "deux@@arobases.fr", "pas@domaine", "a@b"]) {
    assert.ok(!isWaitlistEmail(mauvais), mauvais);
  }
});

test("une adresse trop longue pour la colonne est refusee", () => {
  const limite = "a".repeat(WAITLIST_MAX_EMAIL_LENGTH - "@ecole.fr".length) + "@ecole.fr";
  assert.equal(limite.length, WAITLIST_MAX_EMAIL_LENGTH);
  assert.ok(isWaitlistEmail(limite));
  assert.ok(!isWaitlistEmail("a" + limite));
});

test("seuls les niveaux annonces ouvrent la liste d'attente", () => {
  for (const niveau of UPCOMING_PACK_LEVELS) {
    assert.ok(isUpcomingLevel(niveau), niveau);
  }
  // Les niveaux deja au catalogue n'ont pas de liste d'attente.
  for (const ouvert of ["PS", "MS", "GS", "CP"]) {
    assert.ok(!isUpcomingLevel(ouvert), ouvert);
  }
  for (const invente of ["", "ce1", "CM3", "6EME", "DROP TABLE"]) {
    assert.ok(!isUpcomingLevel(invente), invente);
  }
});

test("la route valide l'adresse, le niveau et limite le debit avant d'ecrire", () => {
  const route = read("app/api/niveaux/previens-moi/route.ts");
  assert.ok(route.includes("isWaitlistEmail"));
  assert.ok(route.includes("isUpcomingLevel"));
  assert.ok(route.includes("checkRateLimit"));
  assert.ok(route.includes("recordRateLimit"));
  assert.ok(route.includes("readJsonWithLimit"));
  // La verification du debit precede l'enregistrement, imports mis a part.
  const corps = route.slice(route.indexOf("export async function POST"));
  assert.ok(corps.indexOf("checkRateLimit") < corps.indexOf("joinLevelWaitlist"));
  assert.ok(corps.indexOf("isWaitlistEmail") < corps.indexOf("checkRateLimit"));
  // Meme reponse que l'adresse soit nouvelle ou deja inscrite.
  assert.ok(route.includes("WAITLIST_PUBLIC_MESSAGE"));
});

test("le debit de la liste d'attente est plafonne par connexion", () => {
  const limits = read("lib/rate-limit.ts");
  assert.ok(limits.includes('| "level_waitlist"'));
  assert.match(
    limits,
    /level_waitlist:\s*\{\s*\n\s*ip: \{ hour: \d+, day: \d+, minIntervalMs: [\d_]+ \}/,
  );
});

test("le consentement a la lettre d'information est separe et jamais pre-coche", () => {
  const form = read("components/packs/level-waitlist-form.tsx");
  // Case distincte de l'inscription au niveau, decochee au depart.
  assert.ok(form.includes("useState(false)"));
  assert.ok(form.includes('type="checkbox"'));
  assert.ok(form.includes("facultatif"));
  assert.ok(form.includes("désinscription"));
  // Le serveur n'accepte le consentement que sur un booleen vrai explicite.
  const route = read("app/api/niveaux/previens-moi/route.ts");
  assert.ok(route.includes("body?.newsletter === true"));
});

test("un second envoi sans la case ne retire pas un consentement deja donne", () => {
  const lib = read("lib/packs/level-waitlist.ts");
  assert.ok(lib.includes("params.newsletterConsent && !existing.newsletterConsent"));
  assert.ok(!lib.includes("newsletterConsent: false,\n      consentAt"));
});

test("les deux consentements sont traces separement en base", () => {
  const schema = read("prisma/schema.prisma");
  assert.ok(schema.includes("model LevelWaitlist"));
  assert.ok(schema.includes('@map("newsletter_consent")'));
  assert.ok(schema.includes('@map("consent_at")'));
  assert.ok(schema.includes('@map("consent_ip")'));
  assert.ok(schema.includes("uq_level_waitlist_email_level"));
});

test("aucun tiret cadratin dans les fichiers ajoutes", () => {
  for (const path of [
    "lib/packs/level-waitlist.ts",
    "components/packs/level-waitlist-form.tsx",
    "components/packs/upcoming-levels.tsx",
    "app/api/niveaux/previens-moi/route.ts",
  ]) {
    assert.ok(!read(path).includes("\u2014"), path);
  }
});

test("une cellule CSV qui ressemble a une formule est neutralisee", () => {
  // Sans cette protection, Excel executerait la cellule a l'ouverture.
  assert.equal(escapeCsvCell("=1+1"), '"\'=1+1"');
  assert.equal(escapeCsvCell("+33600000000"), '"\'+33600000000"');
  assert.equal(escapeCsvCell("-2"), '"\'-2"');
  assert.equal(escapeCsvCell("@SUM(A1)"), '"\'@SUM(A1)"');
  assert.equal(escapeCsvCell("maitresse@ecole.fr"), '"maitresse@ecole.fr"');
  // Un guillemet dans la valeur est double, jamais laisse tel quel.
  assert.equal(escapeCsvCell('dit "bonjour"'), '"dit ""bonjour"""');
});

test("le CSV porte un BOM, des points-virgules et une ligne par inscription", () => {
  const csv = buildWaitlistCsv([
    {
      email: "maitresse@ecole.fr",
      level: "CE1",
      newsletterConsent: true,
      consentAt: "2026-12-18T11:30:00.000Z",
      createdAt: "2026-12-18T11:30:00.000Z",
      notifiedAt: null,
    },
    {
      email: "autre@ecole.fr",
      level: "CM2",
      newsletterConsent: false,
      consentAt: "2026-12-17T09:05:00.000Z",
      createdAt: "2026-12-17T09:05:00.000Z",
      notifiedAt: null,
    },
  ]);
  assert.ok(csv.startsWith("\ufeff"), "BOM attendu pour Excel");
  const lignes = csv.trimEnd().split("\r\n");
  assert.equal(lignes.length, 3);
  assert.ok(lignes[0].includes('"E-mail";"Niveau"'));
  assert.ok(lignes[1].includes('"maitresse@ecole.fr";"CE1";"oui";"2026-12-18 11:30"'));
  assert.ok(lignes[2].includes('"autre@ecole.fr";"CM2";"non"'));
});

test("un CSV vide garde son entete", () => {
  const csv = buildWaitlistCsv([]);
  assert.equal(csv.trimEnd().split("\r\n").length, 1);
  assert.ok(csv.includes("Lettre d'information"));
});

test("les deux routes d'administration verifient le role avant de lire", () => {
  for (const path of [
    "app/api/admin/liste-attente/route.ts",
    "app/api/admin/liste-attente/export/route.ts",
  ]) {
    const route = read(path);
    assert.ok(route.includes("requireAdminRead"), path);
    const corps = route.slice(route.indexOf("export async function GET"));
    assert.ok(corps.indexOf("requireAdminRead") < corps.indexOf("listWaitlist"), path);
  }
});

test("l'export se telecharge et n'est jamais mis en cache", () => {
  const route = read("app/api/admin/liste-attente/export/route.ts");
  assert.ok(route.includes('"Content-Type": "text/csv; charset=utf-8"'));
  assert.ok(route.includes("attachment; filename="));
  assert.ok(route.includes('"Cache-Control": "no-store"'));
});

test("la liste d'attente est atteignable depuis la navigation de l'administration", () => {
  const nav = read("components/admin/admin-nav.tsx");
  assert.ok(nav.includes('href: "/admin/liste-attente"'));
  assert.ok(nav.includes("Liste d'attente"));
});

test("le mail d'ouverture dit le niveau, pourquoi il arrive, et qu'il est unique", () => {
  const mail = buildLevelOpeningMail({ level: "CE1", siteUrl: "https://usakoschool.example" });
  assert.equal(mail.subject, "Le CE1 est arrivé sur UsakoSchool");
  assert.ok(mail.text.includes("CE1"));
  // Motif de reception obligatoire dans un envoi consenti.
  assert.ok(mail.html.includes("tu as demandé à être prévenue"));
  assert.ok(mail.text.includes("seul message que tu recevras"));
  // Le lien pointe vers le catalogue du site, jamais ailleurs.
  assert.ok(mail.html.includes("https://usakoschool.example/packs"));
  assert.ok(!mail.html.includes("//packs"));
});

test("un niveau bricole ne fabrique pas de sujet de mail depuis l'exterieur", () => {
  // sanitizeHeader doit retirer tout retour a la ligne : sans cela, un niveau
  // injecte permettrait d'ajouter un en-tete au message.
  const mail = buildLevelOpeningMail({ level: "CE1\r\nBcc: ailleurs@exemple.fr" });
  assert.ok(!mail.subject.includes("\r"));
  assert.ok(!mail.subject.includes("\n"));
});

test("l'envoi exige une ecriture admin, pas une simple lecture", () => {
  const route = read("app/api/admin/liste-attente/prevenir/route.ts");
  assert.ok(route.includes("requireAdminWrite"));
  assert.ok(!route.includes("requireAdminRead"));
  const corps = route.slice(route.indexOf("export async function POST"));
  assert.ok(corps.indexOf("requireAdminWrite") < corps.indexOf("notifyLevelWaitlist"));
  // Le niveau est verifie avant le moindre envoi.
  assert.ok(corps.indexOf("isUpcomingLevel") < corps.indexOf("sendLevelOpeningPreview"));
});

test("l'essai part vers la seule adresse de l'administratrice et ne marque personne", () => {
  const notify = read("lib/packs/level-waitlist-notify.ts");
  const apercu = notify.slice(
    notify.indexOf("export async function sendLevelOpeningPreview"),
    notify.indexOf("export async function notifyLevelWaitlist"),
  );
  assert.ok(apercu.includes("[Essai]"));
  assert.ok(!apercu.includes("notifiedAt"));
  assert.ok(!apercu.includes("updateMany"));
  // La route n'utilise que l'adresse de la session, jamais une adresse recue.
  const route = read("app/api/admin/liste-attente/prevenir/route.ts");
  assert.ok(route.includes("to: guard.actor.email"));
  assert.ok(!route.includes("body?.to"));
});

test("personne n'est prevenu deux fois, et un echec laisse la ligne en attente", () => {
  const notify = read("lib/packs/level-waitlist-notify.ts");
  // Seules les lignes jamais prevenues sont tirees.
  assert.ok(notify.includes("notifiedAt: null"));
  // Une ligne n'est marquee qu'apres un envoi reussi.
  assert.ok(notify.includes("if (delivery.ok) {\n      delivres.push(row.id);"));
  assert.ok(notify.includes("where: { id: { in: delivres } }"));
  assert.ok(notify.includes("data: { notifiedAt: new Date() }"));
});

test("l'envoi est fait par lots bornes", () => {
  const notify = read("lib/packs/level-waitlist-notify.ts");
  assert.match(notify, /export const NOTIFY_BATCH_SIZE = \d+;/);
  assert.ok(notify.includes("take: NOTIFY_BATCH_SIZE"));
  // Ce qui reste est recompte pour que l'administration puisse relancer.
  assert.ok(notify.includes("remaining"));
});

test("chaque envoi reel laisse une trace dans le journal d'administration", () => {
  const route = read("app/api/admin/liste-attente/prevenir/route.ts");
  assert.ok(route.includes("recordAudit"));
  assert.ok(route.includes('action: "level_waitlist_notify"'));
});

test("le bouton d'envoi demande confirmation et distingue l'essai du reel", () => {
  const page = read("app/(public)/admin/liste-attente/page.tsx");
  assert.ok(page.includes("confirming"));
  assert.ok(page.includes("C&apos;est définitif."));
  assert.ok(page.includes("prevenir(value, true)"));
  assert.ok(page.includes("prevenir(value, false)"));
  // Le bouton reste inerte quand il n'y a personne a prevenir.
  assert.ok(page.includes("attente === 0"));
  // Le compte affiche avant l'envoi est celui des non prevenus.
  assert.ok(page.includes("pendingByLevel"));
});

test("aucun tiret cadratin dans les fichiers de l'envoi", () => {
  for (const path of [
    "lib/packs/level-waitlist-notify.ts",
    "app/api/admin/liste-attente/prevenir/route.ts",
    "app/(public)/admin/liste-attente/page.tsx",
  ]) {
    assert.ok(!read(path).includes("\u2014"), path);
  }
});
