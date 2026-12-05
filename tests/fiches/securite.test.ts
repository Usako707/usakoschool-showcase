import assert from "node:assert/strict";
import { test } from "node:test";

import { createSessionToken, verifySessionToken } from "../../lib/auth/session";
import { clientIpFromHeaders } from "../../lib/http/client-ip";
import {
  readBodyWithLimit,
  readFormDataWithLimit,
  readJsonWithLimit,
} from "../../lib/http/body-size";
import { contentSecurityPolicy, securityHeaders } from "../../lib/http/security-headers";

function chunkedRequest(chunks: string[]): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  // Pas de Content-Length : envoi « chunked ».
  return new Request("http://localhost/api", {
    method: "POST",
    body: stream,
    headers: { "content-type": "application/json" },
    duplex: "half",
  } as RequestInit & { duplex: "half" });
}

test("IP cliente : la première valeur de X-Forwarded-For (écrite par le navigateur) est ignorée", () => {
  delete process.env.CLIENT_IP_HEADER;
  delete process.env.TRUSTED_PROXY_COUNT;
  const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" });
  assert.equal(clientIpFromHeaders(headers), "203.0.113.7");
});

test("IP cliente : TRUSTED_PROXY_COUNT lit la bonne entrée depuis la droite", () => {
  process.env.TRUSTED_PROXY_COUNT = "2";
  const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" });
  assert.equal(clientIpFromHeaders(headers), "203.0.113.7");
  delete process.env.TRUSTED_PROXY_COUNT;
});

test("IP cliente : CLIENT_IP_HEADER et valeurs invalides", () => {
  process.env.CLIENT_IP_HEADER = "x-real-ip";
  assert.equal(
    clientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.1.1.1" })),
    "198.51.100.4",
  );
  assert.equal(clientIpFromHeaders(new Headers({ "x-real-ip": "<script>" })), "0.0.0.0");
  delete process.env.CLIENT_IP_HEADER;
  assert.equal(clientIpFromHeaders(new Headers()), "0.0.0.0");
});

test("corps plafonné : un envoi chunked sans Content-Length est arrêté", async () => {
  const big = chunkedRequest(["a".repeat(600), "b".repeat(600)]);
  const result = await readBodyWithLimit(big, 1000);
  assert.deepEqual(result, { ok: false, reason: "too_large" });

  const small = await readJsonWithLimit(chunkedRequest(['{"panier":', "[1]}"]), 1000);
  assert.deepEqual(small, { ok: true, data: { panier: [1] } });
});

test("corps plafonné : Content-Length trop grand refusé avant lecture", async () => {
  const request = new Request("http://localhost/api", {
    method: "POST",
    body: "{}",
    headers: { "content-length": "999999" },
  });
  assert.deepEqual(await readBodyWithLimit(request, 1000), { ok: false, reason: "too_large" });
});

test("corps plafonné : JSON invalide donne null, FormData relu", async () => {
  assert.deepEqual(await readJsonWithLimit(chunkedRequest(["pas du json"]), 1000), {
    ok: true,
    data: null,
  });

  const form = new FormData();
  form.set("slug", "pack-automne");
  const request = new Request("http://localhost/api", { method: "POST", body: form });
  const read = await readFormDataWithLimit(request, 64 * 1024);
  assert.equal(read.ok, true);
  assert.equal(read.ok && read.form.get("slug"), "pack-automne");
});

test("CSP : Stripe autorisé, cadre limité au site, pas d'eval en production", () => {
  const csp = contentSecurityPolicy(false);
  assert.match(csp, /script-src [^;]*https:\/\/js\.stripe\.com/);
  assert.match(csp, /frame-src [^;]*https:\/\/js\.stripe\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/api\.stripe\.com/);
  assert.match(csp, /form-action 'self' https:\/\/checkout\.stripe\.com/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.match(contentSecurityPolicy(true), /unsafe-eval/);

  const names = securityHeaders(false).map((header) => header.key);
  for (const name of [
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Frame-Options",
    "X-Content-Type-Options",
    "Referrer-Policy",
  ]) {
    assert.ok(names.includes(name), name);
  }
});

test("session : la version de session est signée dans le jeton", async () => {
  process.env.AUTH_SECRET = "test-only-secret-for-unit-tests-0123456789";
  const token = await createSessionToken({
    sub: "42",
    email: "maitresse@example.fr",
    role: "teacher",
    sessionVersion: 3,
  });
  const session = await verifySessionToken(token);
  assert.equal(session?.sessionVersion, 3);
  assert.equal(session?.sub, "42");

  // Jeton d'avant le champ : version 0, comme la valeur par défaut en base.
  const legacy = await createSessionToken({ sub: "7", email: "a@example.fr", role: "parent" });
  assert.equal((await verifySessionToken(legacy))?.sessionVersion, 0);

  assert.equal(await verifySessionToken(`${token}x`), null);
});
