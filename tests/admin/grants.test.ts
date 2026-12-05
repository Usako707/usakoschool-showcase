import assert from "node:assert/strict";
import { test } from "node:test";

import {
  activeGrantedPackIds,
  grantExpiry,
  hasActivePremiumGrant,
  parseGrantBody,
  parseRevokeBody,
} from "../../lib/admin/grants";
import { stripeDashboardUrl, stripeIdMode } from "../../lib/admin/stripe-links";

const EMAIL = "Maitresse@Ecole.fr";

test("offre Premium valide avec confirmation par e-mail", () => {
  const parsed = parseGrantBody(
    { kind: "premium", days: 30, reason: "Partenariat", confirmEmail: " maitresse@ecole.fr " },
    EMAIL,
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.value.days, 30);
});

test("offre refusée sans la bonne adresse de confirmation", () => {
  const parsed = parseGrantBody(
    { kind: "premium", days: 30, reason: "Partenariat", confirmEmail: "autre@ecole.fr" },
    EMAIL,
  );
  assert.equal(parsed.ok, false);
});

test("champs inattendus, type inconnu, durée et raison invalides refusés", () => {
  const base = { reason: "Merci", confirmEmail: EMAIL };
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 5, userId: "1" }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "admin", days: 5 }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium" }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 0 }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 2.5 }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 99999 }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 5, reason: "x" }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "pack", packId: "abc" }, EMAIL).ok, false);
  assert.equal(parseGrantBody({ ...base, kind: "premium", days: 5, packId: "3" }, EMAIL).ok, false);
  assert.equal(parseGrantBody(null, EMAIL).ok, false);
});

test("pack offert sans durée accepté", () => {
  const parsed = parseGrantBody(
    { kind: "pack", packId: "12", reason: "Cadeau", confirmEmail: EMAIL },
    EMAIL,
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value.packId, 12n);
    assert.equal(parsed.value.days, null);
  }
});

test("retrait : raison et confirmation obligatoires", () => {
  assert.equal(
    parseRevokeBody({ reason: "Fin du partenariat", confirmEmail: EMAIL }, EMAIL).ok,
    true,
  );
  assert.equal(parseRevokeBody({ reason: "", confirmEmail: EMAIL }, EMAIL).ok, false);
  assert.equal(parseRevokeBody({ reason: "Fin", confirmEmail: "x@y.fr" }, EMAIL).ok, false);
});

test("accès actifs : retirés et expirés ignorés", () => {
  const now = new Date("2026-11-24T12:00:00Z");
  const past = new Date("2026-11-01T00:00:00Z");
  const future = grantExpiry(10, now);
  const grants = [
    { kind: "premium", packId: null, expiresAt: past, revokedAt: null },
    { kind: "pack", packId: 4n, expiresAt: null, revokedAt: null },
    { kind: "pack", packId: 5n, expiresAt: null, revokedAt: past },
    { kind: "pack", packId: 6n, expiresAt: past, revokedAt: null },
  ];
  assert.equal(hasActivePremiumGrant(grants, now), false);
  assert.deepEqual(activeGrantedPackIds(grants, now), ["4"]);
  assert.equal(
    hasActivePremiumGrant(
      [{ kind: "premium", packId: null, expiresAt: future, revokedAt: null }],
      now,
    ),
    true,
  );
});

test("liens Stripe : mode lu dans l'identifiant, identifiants douteux refusés", () => {
  assert.equal(stripeIdMode("cs_test_abc", "live"), "test");
  assert.equal(
    stripeDashboardUrl("cus_ABC123", "live"),
    "https://dashboard.stripe.com/customers/cus_ABC123",
  );
  assert.equal(
    stripeDashboardUrl("pi_123", "test"),
    "https://dashboard.stripe.com/test/payments/pi_123",
  );
  assert.equal(
    stripeDashboardUrl("cs_live_a1", "test"),
    "https://dashboard.stripe.com/search?query=cs_live_a1",
  );
  assert.equal(stripeDashboardUrl("javascript:alert(1)", "live"), null);
  assert.equal(stripeDashboardUrl("", "live"), null);
});
