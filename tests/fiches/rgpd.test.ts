import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Empreintes SHA-256 (UTF-8) d'un ancien prénom, sous plusieurs formes
// (accents, casse, normalisation Unicode). Le prénom n'est pas écrit ici.
const FORBIDDEN_GIVEN_NAME_SHA256 = new Set([
  "4cf65da46da5acc6c0cfe19d9632010f6d5c4433c9672541e4da582e17f111c9",
  "a43109a5405bedf51f74309041c5cf697382a596c1c3208cc0aad38095438516",
  "49e02ad922add0e9f67198fe9b130774273e37ca3d7bade57288b2a8c1b2a095",
  "d59f62d4d2543226c7e58471cfa451b5c9c4a7918718226d83c1942615596705",
  "195b2617250d8f5fe82ef660d3e2cfb9ed61335ec8226a116363689232f49b15",
  "62dd8da2ca85396e592c9270b51c9e4a8482ee91278be0bba6446f64fb8cd266",
]);

function sha256Utf8(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function textContainsForbiddenGivenName(text: string) {
  const tokens = text.split(/[^\p{L}]+/u).filter(Boolean);
  for (const token of tokens) {
    const forms = [
      token,
      token.normalize("NFC"),
      token.normalize("NFD"),
      token.toLocaleLowerCase("fr"),
      token.normalize("NFC").toLocaleLowerCase("fr"),
      token.normalize("NFD").toLocaleLowerCase("fr"),
    ];
    for (const form of forms) {
      if (FORBIDDEN_GIVEN_NAME_SHA256.has(sha256Utf8(form))) {
        return true;
      }
      // Si le prénom est collé à d'autres lettres, on inspecte les fenêtres.
      if (form.length > 8) {
        for (const size of [7, 8]) {
          for (let index = 0; index + size <= form.length; index += 1) {
            if (FORBIDDEN_GIVEN_NAME_SHA256.has(sha256Utf8(form.slice(index, index + size)))) {
              return true;
            }
          }
        }
      }
    }
  }
  return false;
}


const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("suppression de compte : toutes les relations User sans cascade sont traitées", () => {
  const schema = read("prisma/schema.prisma");
  const deletion = read("lib/account-deletion.ts");
  const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)];
  const blocking: string[] = [];
  for (const [, name, body] of models) {
    for (const line of body.split("\n")) {
      if (/\bUser\??\s+@relation\(/.test(line) && !/onDelete:\s*(Cascade|SetNull)/.test(line)) {
        blocking.push(name);
      }
    }
  }
  assert.ok(blocking.length > 0);
  for (const name of new Set(blocking)) {
    const delegate = name[0].toLowerCase() + name.slice(1);
    assert.match(deletion, new RegExp(`tx\\.${delegate}\\.deleteMany`), `${name} non traité`);
  }
});

test("suppression de compte : achats anonymisés par compte, jamais par e-mail", () => {
  const deletion = read("lib/account-deletion.ts");
  assert.match(deletion, /readyPdfPackPurchase\.updateMany\(\{\s*where: \{ userId \}/);
  assert.match(deletion, /email: ANONYMIZED_PURCHASE_EMAIL/);
  assert.match(deletion, /@anonyme\.invalid/);
  assert.match(deletion, /role === "admin"/);
});

test("suppression de compte : mot de passe et confirmation exigés", () => {
  const route = read("app/api/compte/supprimer/route.ts");
  assert.match(route, /bcrypt\.compare/);
  assert.match(route, /confirmation !== true/);
  assert.match(route, /clearAuthCookie/);
});

test("pages légales : liens dans le pied de page et champs à compléter", () => {
  const footer = read("components/layout/site-footer.tsx");
  for (const href of ["/mentions-legales", "/cgv", "/confidentialite", "/mon-compte"]) {
    assert.ok(footer.includes(`"${href}"`));
  }
  assert.match(read("app/layout.tsx"), /<SiteFooter \/>/);
  const legal = read("app/(public)/mentions-legales/page.tsx");
  const privacy = read("app/(public)/confidentialite/page.tsx");
  const host = read("components/legal/infomaniak-host.tsx");
  const identity = read("components/legal/publisher-identity.tsx");
  const cgv = read("app/(public)/cgv/page.tsx");
  const sitemap = read("app/sitemap.ts");
  assert.ok(identity.includes("Usako BOURDON"));
  assert.ok(!textContainsForbiddenGivenName(identity));
  assert.ok(identity.includes("Entrepreneur individuel (micro-entrepreneur)"));
  assert.ok(identity.includes("989 210 521"));
  assert.ok(identity.includes("Annecy 989 210 521 (immatriculée le 15/07/2025)"));
  assert.ok(identity.includes("80 Allée des Eperons, 74330 Sillingy, France"));
  assert.ok(identity.includes('"contact"'));
  assert.ok(identity.includes('"usakoschool.fr"'));
  // L'adresse ne doit jamais revenir en entier : elle serait recoltee par les robots.
  assert.ok(!identity.includes("contact@usakoschool.fr"));
  assert.ok(!identity.includes("mailto:"));
  assert.ok(identity.includes("TVA non applicable, art. 293 B du CGI"));
  assert.match(identity, /SIREN/);
  assert.ok(!identity.includes("SIRET :"));
  assert.ok(!legal.includes("[NOM / RAISON SOCIALE]"));
  assert.ok(!legal.includes("[SIRET]"));
  assert.ok(!cgv.includes("[SIRET]"));
  assert.ok(legal.includes("PublisherIdentityList"));
  assert.ok(legal.includes("PUBLISHER_NAME"));
  assert.ok(cgv.includes("PublisherIdentityList"));
  assert.ok(privacy.includes("PUBLISHER_SIREN"));
  assert.ok(host.includes("Infomaniak Network SA"));
  assert.ok(host.includes("Rue Eugène Marziano 25"));
  assert.ok(host.includes("contact.infomaniak.com"));
  assert.ok(!host.includes("TÉLÉPHONE DE L"));
  assert.ok(legal.includes("InfomaniakHostDetails"));
  assert.ok(privacy.includes("InfomaniakHostDetails"));
  assert.ok(privacy.includes("Stripe"));
  assert.ok(privacy.includes("/mon-compte"));
  assert.ok(privacy.includes("10 ans (article L123-22 du code de commerce)"));
  assert.ok(!privacy.includes("DURÉE À CONFIRMER"));
  assert.ok(privacy.includes("Infomaniak Network SA (mail.infomaniak.com)"));
  assert.ok(!privacy.includes("[PRESTATAIRE D'ENVOI D'E-MAILS]"));
  assert.ok(!privacy.includes("[PRESTATAIRE D&apos;ENVOI D&apos;E-MAILS]"));
  assert.ok(legal.includes("[DATE DE MISE EN LIGNE]"));
  assert.ok(cgv.includes("[DATE DE MISE EN LIGNE]"));
  assert.ok(!cgv.includes("[NOM ET COORDONNÉES DU MÉDIATEUR DE LA CONSOMMATION]"));
  assert.ok(cgv.includes("CM2C"));
  assert.ok(cgv.includes("49 rue de Ponthieu, 75008 Paris"));
  assert.ok(cgv.includes("01 89 47 00 14"));
  assert.ok(cgv.includes("litiges [at] cm2c.net"));
  assert.ok(!cgv.includes("ec.europa.eu/consumers/odr"));
  assert.ok(cgv.includes("https://www.cm2c.net/declarer-un-litige.php"));
  assert.ok(cgv.includes("221-28 13"));
  for (const path of ["/mentions-legales", "/confidentialite", "/cgv"]) {
    assert.ok(sitemap.includes(path), path);
  }
});

test("case d'acceptation CGV : même texte au paiement et dans les CGV", () => {
  const consent = read("lib/legal/withdrawal-consent.ts");
  const modal = read("components/packs/ready-pdf-payment-modal.tsx");
  const cart = read("components/packs/ready-pdf-cart.tsx");
  const cgv = read("app/(public)/cgv/page.tsx");
  assert.match(consent, /DIGITAL_WITHDRAWAL_CONSENT_TEXT/);
  assert.match(consent, /L\. 221-28 13°/);
  assert.match(modal, /DigitalWithdrawalConsent/);
  assert.match(cart, /DigitalWithdrawalConsent/);
  assert.match(cgv, /DIGITAL_WITHDRAWAL_CONSENT_TEXT/);
});

test("pas de tiret cadratin dans les nouveaux textes", () => {
  for (const path of [
    "app/(public)/mentions-legales/page.tsx",
    "app/(public)/confidentialite/page.tsx",
    "app/(public)/cgv/page.tsx",
    "app/(public)/mon-compte/page.tsx",
    "app/not-found.tsx",
    "app/error.tsx",
    "app/global-error.tsx",
    "components/account/delete-account-form.tsx",
    "components/layout/site-footer.tsx",
    "components/layout/friendly-error.tsx",
    "components/legal/infomaniak-host.tsx",
    "components/legal/publisher-identity.tsx",
    "components/legal/digital-withdrawal-consent.tsx",
    "lib/legal/withdrawal-consent.ts",
    "lib/account-deletion.ts",
    "app/api/compte/supprimer/route.ts",
    "components/packs/ready-pdf-payment-modal.tsx",
    "components/packs/ready-pdf-cart.tsx",
  ]) {
    assert.ok(!read(path).includes("\u2014"), path);
  }
});
