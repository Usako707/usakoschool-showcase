import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { isEffectivelyPremium } from "../../lib/premium/access";
import { isPremium, type PremiumAccount } from "../../lib/premium/subscription";

const NOW = new Date("2026-11-29T09:00:00+01:00");
const FUTURE = new Date("2026-12-29T09:00:00+01:00");

function emptyAccount(): PremiumAccount {
  return {
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    premiumStatus: "inactive",
    premiumCurrentPeriodEnd: null,
  };
}

test("un compte admin a le Premium effectif, sans abonnement ni offre", () => {
  assert.equal(isEffectivelyPremium({ role: "admin" }), true);
  assert.equal(
    isEffectivelyPremium({
      role: "admin",
      stripePremium: false,
      schoolPremium: false,
      grantPremium: false,
    }),
    true,
  );
});

test("un compte non admin a besoin d'un abonnement Stripe, d'un siège École ou d'une offre", () => {
  assert.equal(isEffectivelyPremium({ role: "teacher" }), false);
  assert.equal(isEffectivelyPremium({ role: "parent" }), false);
  assert.equal(isEffectivelyPremium({}), false);
  assert.equal(
    isEffectivelyPremium({
      role: "teacher",
      stripePremium: false,
      schoolPremium: false,
      grantPremium: false,
    }),
    false,
  );
  assert.equal(isEffectivelyPremium({ role: "teacher", stripePremium: true }), true);
  assert.equal(isEffectivelyPremium({ role: "parent", schoolPremium: true }), true);
  assert.equal(isEffectivelyPremium({ role: "teacher", grantPremium: true }), true);
});

test("isPremium reste le statut payé, sans tenir compte du rôle admin", () => {
  assert.equal(isPremium(emptyAccount(), NOW), false);
  assert.equal(
    isPremium({ ...emptyAccount(), premiumStatus: "active", premiumCurrentPeriodEnd: FUTURE }, NOW),
    true,
  );
});

test("les portes d'accès Premium passent par la même règle, y compris le rôle", () => {
  const store = readFileSync("lib/premium/store.ts", "utf8");
  const me = readFileSync("app/api/auth/me/route.ts", "utf8");
  const quota = readFileSync("lib/upload-quota-store.ts", "utf8");
  const page = readFileSync("app/(public)/teacher/premium/page.tsx", "utf8");
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  const hook = readFileSync("components/teacher/use-premium.ts", "utf8");

  assert.ok(store.includes("isEffectivelyPremium"));
  assert.ok(store.includes("roleForEffectivePremium"));
  assert.ok(me.includes("hasEffectivePremium(userId, user)"));
  assert.ok(quota.includes("isEffectivelyPremium"));
  assert.ok(quota.includes("role: user.role"));
  assert.ok(page.includes("isEffectivelyPremium"));
  assert.ok(page.includes("role: user.role"));
  assert.ok(header.includes('authUser?.premium ? "Gérer mon abonnement" : "Passer Premium"'));
  assert.ok(hook.includes("data.user?.premium"));

  for (const source of [store, me, quota, page]) {
    assert.equal(source.includes("\u2014"), false);
    assert.equal(source.includes("\u2013"), false);
  }
});
