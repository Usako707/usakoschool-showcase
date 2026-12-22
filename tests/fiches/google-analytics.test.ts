import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  GA_CONSENT_MAX_AGE_MS,
  GA_MEASUREMENT_ID_DEFAULT,
  gaConsentDefaultScript,
  googleAnalyticsCookieNames,
  isLocalHostname,
  parseStoredConsent,
  resolveGaMeasurementId,
  serializeConsent,
  shouldEnableAnalytics,
} from "../../lib/analytics/google-analytics";
import { contentSecurityPolicy } from "../../lib/http/security-headers";

function directive(csp: string, name: string): string[] {
  const part = csp.split("; ").find((entry) => entry.startsWith(`${name} `));
  assert.ok(part, `${name} introuvable dans la CSP`);
  return part.split(" ").slice(1);
}

test("CSP : Google Analytics autorisé pour charger gtag.js", () => {
  for (const isDev of [false, true]) {
    const csp = contentSecurityPolicy(isDev);
    assert.ok(directive(csp, "script-src").includes("https://www.googletagmanager.com"));
  }
});

test("CSP : envois Google Analytics autorisés, y compris vers les serveurs européens", () => {
  const connect = directive(contentSecurityPolicy(false), "connect-src");
  for (const source of [
    "https://www.google-analytics.com",
    "https://*.google-analytics.com",
    "https://analytics.google.com",
    "https://*.analytics.google.com",
    "https://www.googletagmanager.com",
  ]) {
    assert.ok(connect.includes(source), source);
  }
});

test("CSP : images de mesure Google Analytics autorisées", () => {
  const img = directive(contentSecurityPolicy(false), "img-src");
  for (const source of [
    "https://www.google-analytics.com",
    "https://*.google-analytics.com",
    "https://www.googletagmanager.com",
  ]) {
    assert.ok(img.includes(source), source);
  }
});

test("CSP : reste serrée, pas de joker Google et Stripe toujours autorisé", () => {
  const csp = contentSecurityPolicy(false);
  assert.doesNotMatch(csp, /https:\/\/\*\.google\.com/);
  assert.doesNotMatch(csp, /doubleclick|googleadservices/);
  assert.ok(directive(csp, "script-src").includes("https://js.stripe.com"));
  assert.ok(directive(csp, "connect-src").includes("https://api.stripe.com"));
  assert.ok(directive(csp, "default-src").includes("'self'"));
});

test("identifiant de mesure : G-F23GPL7FP4 par défaut, sans réglage serveur", () => {
  assert.equal(GA_MEASUREMENT_ID_DEFAULT, "G-F23GPL7FP4");
  assert.equal(resolveGaMeasurementId(undefined), "G-F23GPL7FP4");
  assert.equal(resolveGaMeasurementId(""), "G-F23GPL7FP4");
  assert.equal(resolveGaMeasurementId("  "), "G-F23GPL7FP4");
});

test("identifiant de mesure : remplaçable, coupable avec off, ignoré si invalide", () => {
  assert.equal(resolveGaMeasurementId("G-ABC123"), "G-ABC123");
  assert.equal(resolveGaMeasurementId("off"), null);
  assert.equal(resolveGaMeasurementId("OFF"), null);
  assert.equal(resolveGaMeasurementId("<script>"), null);
  assert.equal(resolveGaMeasurementId("UA-1234-5"), null);
});

test("mesure d'audience : seulement en production et jamais en local", () => {
  const id = "G-F23GPL7FP4";
  assert.equal(
    shouldEnableAnalytics({ nodeEnv: "production", hostname: "usakoschool.fr", measurementId: id }),
    true,
  );
  assert.equal(
    shouldEnableAnalytics({
      nodeEnv: "production",
      hostname: "www.usakoschool.fr",
      measurementId: id,
    }),
    true,
  );
  assert.equal(
    shouldEnableAnalytics({
      nodeEnv: "development",
      hostname: "usakoschool.fr",
      measurementId: id,
    }),
    false,
  );
  assert.equal(
    shouldEnableAnalytics({ nodeEnv: "test", hostname: "usakoschool.fr", measurementId: id }),
    false,
  );
  for (const host of ["localhost", "app.localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]) {
    assert.equal(isLocalHostname(host), true, host);
    assert.equal(
      shouldEnableAnalytics({ nodeEnv: "production", hostname: host, measurementId: id }),
      false,
      host,
    );
  }
  assert.equal(isLocalHostname("usakoschool.fr"), false);
  assert.equal(
    shouldEnableAnalytics({
      nodeEnv: "production",
      hostname: "usakoschool.fr",
      measurementId: null,
    }),
    false,
  );
});

test("choix de mesure : relu, et redemandé au bout de 6 mois ou si abîmé", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(parseStoredConsent(serializeConsent("accepted", now), now), "accepted");
  assert.equal(parseStoredConsent(serializeConsent("refused", now), now), "refused");
  assert.equal(parseStoredConsent(null, now), null);
  assert.equal(parseStoredConsent("pas du json", now), null);
  assert.equal(
    parseStoredConsent(
      JSON.stringify({ status: "maybe", updatedAt: new Date(now).toISOString() }),
      now,
    ),
    null,
  );
  assert.equal(parseStoredConsent(JSON.stringify({ status: "accepted" }), now), null);
  const old = serializeConsent("accepted", now - GA_CONSENT_MAX_AGE_MS - 1000);
  assert.equal(parseStoredConsent(old, now), null);
  const recent = serializeConsent("accepted", now - GA_CONSENT_MAX_AGE_MS + 60_000);
  assert.equal(parseStoredConsent(recent, now), "accepted");
});

test("retrait du choix : les cookies Google Analytics sont repérés", () => {
  assert.deepEqual(
    googleAnalyticsCookieNames(
      "usako_session=abc; _ga=GA1.1.1; _ga_F23GPL7FP4=GS1.1; _gid=x; autre=1",
    ),
    ["_ga", "_ga_F23GPL7FP4", "_gid"],
  );
  assert.deepEqual(googleAnalyticsCookieNames(""), []);
});

test("Consent Mode v2 : tout refusé par défaut, publicité comprise", () => {
  const script = gaConsentDefaultScript();
  assert.match(script, /'consent', 'default'/);
  for (const key of ["ad_storage", "ad_user_data", "ad_personalization", "analytics_storage"]) {
    assert.match(script, new RegExp(`${key}: 'denied'`));
  }
  assert.match(script, /'consent', 'update', \{ analytics_storage: 'granted' \}/);
});

test("bandeau : rien de Google avant un accord, refus aussi simple qu'accepter", () => {
  const component = readFileSync("components/analytics/google-analytics.tsx", "utf8");
  // Le script Google n'est injecté que par loadGoogleAnalytics, appelé
  // seulement pour un choix « accepted » déjà enregistré ou cliqué.
  assert.match(component, /if \(snapshot === "accepted" && measurementId\) loadGoogleAnalytics/);
  // Le choix enregistré n'est relu que si la mesure est active (production, pas en local).
  assert.match(component, /if \(!analyticsActive\(\)\) return "off";/);
  assert.match(
    component,
    /if \(status === "accepted"\) loadGoogleAnalytics\(measurementId\);\s*else stopGoogleAnalytics/,
  );
  assert.equal((component.match(/googletagmanager\.com/g) ?? []).length, 1);
  assert.match(component, />\s*Refuser\s*</);
  assert.match(component, />\s*Accepter\s*</);
  assert.match(component, /allow_google_signals: false/);
  assert.match(component, /allow_ad_personalization_signals: false/);

  const layout = readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /<GoogleAnalytics \/>/);
  assert.doesNotMatch(layout, /googletagmanager/);

  const footer = readFileSync("components/layout/site-footer.tsx", "utf8");
  assert.match(footer, /<CookieChoicesButton \/>/);
});

test("confidentialité : la page décrit Google Analytics et le bandeau", () => {
  const privacy = readFileSync("app/(public)/confidentialite/page.tsx", "utf8");
  assert.match(privacy, /Google\s+Analytics/);
  assert.match(privacy, /Choix des cookies/);
  assert.doesNotMatch(privacy, /ni outil de mesure/);
  assert.doesNotMatch(privacy, /il n&apos;y a donc pas de bandeau/);
  assert.doesNotMatch(privacy, /\u2014/);
});
