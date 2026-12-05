import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { API_JSON_MAX_BYTES, readBodyWithLimit, readJsonOrNull } from "@/lib/http/body-size";

const API_DIR = path.resolve("app/api");

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...routeFiles(full));
    else if (name === "route.ts") out.push(full);
  }
  return out;
}

test("aucune route d'API ne lit un corps JSON sans plafond", () => {
  const offenders = routeFiles(API_DIR).filter((file) =>
    /request\.json\(\)/.test(readFileSync(file, "utf8")),
  );
  assert.deepEqual(
    offenders.map((file) => path.relative(process.cwd(), file)),
    [],
  );
});

test("le webhook Stripe plafonne le corps avant de verifier la signature", () => {
  const source = readFileSync(path.join(API_DIR, "pdf-prets/webhook/route.ts"), "utf8");
  assert.ok(!/request\.text\(\)/.test(source));
  assert.ok(source.indexOf("readBodyWithLimit(") < source.indexOf("verifyStripeWebhookSignature("));
});

test("un JSON trop gros est refuse, un JSON normal passe", async () => {
  const big = new Request("http://localhost/x", {
    method: "POST",
    body: JSON.stringify({ texte: "a".repeat(API_JSON_MAX_BYTES + 10) }),
  });
  assert.equal(await readJsonOrNull(big, API_JSON_MAX_BYTES), null);

  const small = new Request("http://localhost/x", {
    method: "POST",
    body: JSON.stringify({ ok: true }),
  });
  assert.deepEqual(await readJsonOrNull(small, API_JSON_MAX_BYTES), { ok: true });
});

test("la lecture en flux s'arrete au plafond", async () => {
  const request = new Request("http://localhost/x", { method: "POST", body: "x".repeat(2048) });
  const result = await readBodyWithLimit(request, 1024);
  assert.deepEqual(result, { ok: false, reason: "too_large" });
});
