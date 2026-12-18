import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const route = readFileSync("app/api/admin/clients/[userId]/badge/route.ts", "utf8");
const lib = readFileSync("lib/teacher-verification.ts", "utf8");
const ui = readFileSync("components/admin/teacher-badge-actions.tsx", "utf8");
const page = readFileSync("app/(public)/admin/clients/[userId]/page.tsx", "utf8");

function adminBadgeFunction() {
  const start = lib.indexOf("export async function setTeacherBadgeByAdmin");
  assert.ok(start > 0);
  return lib.slice(start);
}

test("la route du badge est réservée aux admins, côté serveur, même origine exigée", () => {
  assert.ok(route.includes("requireAdminWrite(request)"));
  assert.ok(route.includes('if ("denied" in auth) return auth.denied;'));
  // Un non-admin est refusé avant toute lecture du compte.
  assert.ok(route.indexOf("requireAdminWrite") < route.indexOf("setTeacherBadgeByAdmin({"));
});

test("la validation du badge par l'administration vérifie le compte enseignant", () => {
  const fn = adminBadgeFunction();
  assert.ok(route.includes('action !== "validate" && action !== "remove"'));
  assert.ok(fn.includes('user.role !== "teacher"'));
  assert.ok(fn.includes("verifiedAt: new Date()"));
  assert.ok(fn.includes('failure("Ce compte a déjà le badge.", 409)'));
});

test("le retrait du badge demande une confirmation et remet le compte comme jamais vérifié", () => {
  const fn = adminBadgeFunction();
  assert.ok(route.includes('action === "remove" && body?.confirm !== true'));
  const removal = fn.slice(fn.lastIndexOf('verifiedAt: null') - 400);
  for (const field of [
    "verifiedAt: null",
    "verificationMethod: null",
    "verificationEmail: null",
    "sponsoredByUserId: null",
    "...clearedChallenge",
  ]) {
    assert.ok(removal.includes(field), field);
  }
  assert.ok(ui.includes("Oui, retirer le badge"));
  assert.ok(ui.includes("Annuler"));
  assert.ok(ui.includes("{ action, confirm: true }"));
});

test("la fiche admin d'un compte enseignant propose Valider le badge ou Retirer le badge", () => {
  assert.ok(page.includes("<TeacherBadgeActions"));
  assert.ok(page.includes('user.role === "teacher"'));
  assert.ok(ui.includes("Valider le badge"));
  assert.ok(ui.includes("Retirer le badge"));
});

test("aucun tiret long dans les textes du badge admin", () => {
  for (const source of [route, ui, page]) assert.equal(source.includes("\u2014"), false);
});
