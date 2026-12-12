import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";

import { NextRequest } from "next/server";

import { FORGOT_PASSWORD_NEUTRAL_MESSAGE } from "@/lib/auth/password-reset";
import {
  REQUEST_LIMITS,
  limitByIp,
  peekRequestSlot,
  resetRequestLimits,
  takeRequestSlot,
} from "@/lib/http/request-limit";

beforeEach(() => resetRequestLimits());

const IP = "203.0.113.7";

function jsonRequest(url: string, body: unknown, ip = IP, method = "POST") {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

function fill(name: string, key: string, limit: { max: number; windowMs: number }) {
  for (let i = 0; i < limit.max; i += 1) assert.equal(takeRequestSlot(name, key, limit).ok, true);
}

test("fenetre glissante : refuse au-dela du maximum, repart apres la fenetre", () => {
  const limit = { max: 3, windowMs: 1000 };
  for (let i = 0; i < 3; i += 1) assert.equal(takeRequestSlot("t", "k", limit, 1000 + i).ok, true);
  const refused = takeRequestSlot("t", "k", limit, 1500);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.ok(refused.retryAfterSeconds >= 1);
  assert.equal(
    takeRequestSlot("t", "autre", limit, 1500).ok,
    true,
    "une autre cle n'est pas touchee",
  );
  assert.equal(takeRequestSlot("t", "k", limit, 2001).ok, true);
});

test("peek ne compte pas", () => {
  const limit = { max: 1, windowMs: 1000 };
  for (let i = 0; i < 5; i += 1) assert.equal(peekRequestSlot("t", "k", limit).ok, true);
  takeRequestSlot("t", "k", limit);
  assert.equal(peekRequestSlot("t", "k", limit).ok, false);
});

test("usage normal : 5 echecs de connexion ne bloquent pas, le 9e oui", () => {
  const limit = REQUEST_LIMITS.loginFailuresByIpEmail;
  assert.ok(limit.max >= 5 && limit.max <= 10);
  assert.equal(limit.windowMs, 15 * 60 * 1000);
  for (let i = 0; i < 5; i += 1) takeRequestSlot("f", "ip|a@b.fr", limit);
  assert.equal(peekRequestSlot("f", "ip|a@b.fr", limit).ok, true);
  for (let i = 5; i < limit.max; i += 1) takeRequestSlot("f", "ip|a@b.fr", limit);
  assert.equal(peekRequestSlot("f", "ip|a@b.fr", limit).ok, false);
});

test("limitByIp renvoie un 429 en francais avec Retry-After", async () => {
  const limit = { max: 2, windowMs: 60_000 };
  const request = jsonRequest("/x", {});
  assert.equal(limitByIp(request, "demo", limit), null);
  assert.equal(limitByIp(request, "demo", limit), null);
  const response = limitByIp(request, "demo", limit);
  assert.ok(response);
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) >= 1);
  const payload = (await response.json()) as { error: string };
  assert.match(payload.error, /Patiente/);
  assert.ok(!/[\u2013\u2014]/.test(payload.error));
  assert.ok(!/\bvous\b/i.test(payload.error));
  // Une autre connexion internet n'est pas bloquee.
  assert.equal(limitByIp(jsonRequest("/x", {}, "198.51.100.1"), "demo", limit), null);
});

test("limitByIp en page HTML pour les formulaires sans JavaScript", async () => {
  const limit = { max: 0, windowMs: 60_000 };
  const response = limitByIp(jsonRequest("/x", {}), "html", limit, {
    html: true,
    backHref: "/packs",
  });
  assert.ok(response);
  assert.equal(response.status, 429);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/);
  assert.match(await response.text(), /href="\/packs"/);
});

test("connexion : 429 apres trop d'echecs pour le meme e-mail et la meme connexion", async () => {
  const { POST } = await import("@/app/api/auth/login/route");
  fill("login-failures-ip-email", `${IP}|alice@example.com`, REQUEST_LIMITS.loginFailuresByIpEmail);
  const response = await POST(
    jsonRequest("/api/auth/login", { email: "Alice@Example.com", password: "mot-de-passe-1" }),
  );
  assert.equal(response.status, 429);
  assert.ok(response.headers.get("retry-after"));
  const payload = (await response.json()) as { error: string };
  assert.match(payload.error, /Trop d'essais/);
});

test("connexion : 429 quand une connexion internet fait trop de tentatives", async () => {
  const { POST } = await import("@/app/api/auth/login/route");
  fill("login-attempts-ip", IP, REQUEST_LIMITS.loginAttemptsByIp);
  const response = await POST(
    jsonRequest("/api/auth/login", { email: "bob@example.com", password: "mot-de-passe-1" }),
  );
  assert.equal(response.status, 429);
});

test("mot de passe oublie : 429 par connexion internet", async () => {
  const { POST } = await import("@/app/api/auth/mot-de-passe-oublie/route");
  fill("forgot-password-ip", IP, REQUEST_LIMITS.forgotPasswordByIp);
  const response = await POST(jsonRequest("/api/auth/mot-de-passe-oublie", { email: "a@b.fr" }));
  assert.equal(response.status, 429);
  assert.ok(response.headers.get("retry-after"));
});

test("mot de passe oublie : au-dela de la limite par adresse, meme reponse neutre (200)", async () => {
  const { POST } = await import("@/app/api/auth/mot-de-passe-oublie/route");
  fill("forgot-password-email", "alice@example.com", REQUEST_LIMITS.forgotPasswordByEmail);
  const response = await POST(
    jsonRequest("/api/auth/mot-de-passe-oublie", { email: "Alice@example.com" }),
  );
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { message: string };
  assert.equal(payload.message, FORGOT_PASSWORD_NEUTRAL_MESSAGE);
});

test("mot de passe oublie : une adresse invalide recoit 400, pas la reponse neutre", async () => {
  const { POST } = await import("@/app/api/auth/mot-de-passe-oublie/route");
  const response = await POST(
    jsonRequest("/api/auth/mot-de-passe-oublie", { email: "pas-un-mail" }),
  );
  assert.equal(response.status, 400);
});

test("reinitialisation : 429 apres trop d'essais", async () => {
  const { POST } = await import("@/app/api/auth/reinitialiser-mot-de-passe/route");
  fill("reset-password-ip", IP, REQUEST_LIMITS.resetPasswordByIp);
  const response = await POST(
    jsonRequest("/api/auth/reinitialiser-mot-de-passe", { token: "x", password: "mot-de-passe-1" }),
  );
  assert.equal(response.status, 429);
});

test("sondage du retour de paiement : 429 en cas de rafale", async () => {
  const { GET } = await import("@/app/api/pdf-prets/achats/session/route");
  fill("purchase-session-ip", IP, REQUEST_LIMITS.purchaseSessionByIp);
  const response = await GET(jsonRequest("/api/pdf-prets/achats/session?id=cs_x", null, IP, "GET"));
  assert.equal(response.status, 429);
});

test("catalogue-print : 429 en cas de rafale, avant tout traitement d'image", async () => {
  const { GET } = await import("@/app/api/teacher/catalogue-print/route");
  fill("catalogue-print-ip", IP, REQUEST_LIMITS.cataloguePrintByIp);
  const response = await GET(
    jsonRequest("/api/teacher/catalogue-print?src=/assets/packs/x.png", null, IP, "GET"),
  );
  assert.equal(response.status, 429);
});

test("les routes de paiement et d'achat appellent bien la limite", () => {
  const routes = [
    "app/api/pdf-prets/paiement/route.ts",
    "app/api/pdf-prets/checkout/route.ts",
    "app/api/pdf-prets/panier/route.ts",
    "app/api/pdf-prets/achats/session/route.ts",
    "app/api/premium/checkout/route.ts",
    "app/api/premium/portal/route.ts",
    "app/api/school/checkout/route.ts",
    "app/api/school/portal/route.ts",
    "app/api/teacher/catalogue-print/route.ts",
  ];
  for (const route of routes) {
    const source = readFileSync(path.resolve(route), "utf8");
    assert.match(source, /limitByIp\(/, `${route} doit limiter les requetes`);
  }
});

test("inscription et connexion gardent aussi leurs quotas durables en base", () => {
  const register = readFileSync(path.resolve("app/api/auth/register/route.ts"), "utf8");
  assert.match(register, /checkRateLimit\(\{ action: "register"/);
  const login = readFileSync(path.resolve("app/api/auth/login/route.ts"), "utf8");
  assert.match(login, /checkRateLimit\(\{ action: "login_failure"/);
});
