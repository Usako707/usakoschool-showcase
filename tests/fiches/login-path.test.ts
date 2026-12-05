import assert from "node:assert/strict";
import test from "node:test";

import { canAccessTeacherArea } from "../../lib/access-policy";
import {
  canonicalLoginPath,
  isNextRscRequest,
  shouldRedirectLoggedInLoginPage,
  TEACHER_LOGIN_PATH,
} from "../../lib/login-path";

test("l'atelier s'ouvre pour un parent, un enseignant (vérifié ou non) et un admin", () => {
  assert.equal(canAccessTeacherArea("parent"), true);
  assert.equal(canAccessTeacherArea("teacher"), true);
  assert.equal(canAccessTeacherArea("admin"), true);
});

test("une adresse /login inexistante est renvoyée vers /teacher/login", () => {
  assert.equal(canonicalLoginPath("/login"), TEACHER_LOGIN_PATH);
  assert.equal(canonicalLoginPath("/login/"), TEACHER_LOGIN_PATH);
  assert.equal(canonicalLoginPath("/teacher/login"), null);
  assert.equal(canonicalLoginPath("/teacher/packs"), null);
});

test("une prefetch RSC de la page de connexion ne redirige pas un compte déjà connecté", () => {
  assert.equal(isNextRscRequest({ searchParams: new URLSearchParams("_rsc=5fr6U8") }), true);
  assert.equal(isNextRscRequest({ headers: new Headers({ rsc: "1" }) }), true);
  assert.equal(isNextRscRequest({ headers: new Headers({ "next-router-prefetch": "1" }) }), true);
  assert.equal(
    isNextRscRequest({ searchParams: new URLSearchParams(), headers: new Headers() }),
    false,
  );
  assert.equal(shouldRedirectLoggedInLoginPage(true), false);
  assert.equal(shouldRedirectLoggedInLoginPage(false), true);
});
