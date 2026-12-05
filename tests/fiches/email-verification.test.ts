import assert from "node:assert/strict";
import test from "node:test";

import {
  accountEmailIsVerified,
  claimableEmail,
  safeReturnPath,
} from "../../lib/auth/email-verified";

const base = {
  email: "lya@example.com",
  emailVerifiedAt: null,
  verifiedAt: null,
  verificationMethod: null,
  verificationEmail: null,
};

test("une adresse non confirmée ne permet pas de retrouver les achats sans compte", () => {
  assert.equal(accountEmailIsVerified(base), false);
  assert.equal(claimableEmail(base, "lya@example.com"), null);
});

test("une adresse confirmée par code permet de retrouver les achats", () => {
  const user = { ...base, emailVerifiedAt: new Date() };
  assert.equal(accountEmailIsVerified(user), true);
  assert.equal(claimableEmail(user, " Lya@Example.com "), "lya@example.com");
});

test("la vérification académique compte seulement si c'est la même adresse", () => {
  const same = {
    ...base,
    verifiedAt: new Date(),
    verificationMethod: "academic_email",
    verificationEmail: "LYA@example.com",
  };
  assert.equal(accountEmailIsVerified(same), true);
  assert.equal(
    accountEmailIsVerified({ ...same, verificationEmail: "lya@ac-paris.fr" }),
    false,
  );
  assert.equal(accountEmailIsVerified({ ...same, verificationMethod: "school_proof" }), false);
});

test("l'e-mail de session doit être celui du compte", () => {
  const user = { ...base, emailVerifiedAt: new Date() };
  assert.equal(claimableEmail(user, "autre@example.com"), null);
  assert.equal(claimableEmail(null, "lya@example.com"), null);
  assert.equal(claimableEmail(user, null), null);
});

test("le lien de retour reste sur le site", () => {
  assert.equal(safeReturnPath("/packs?tri=prix"), "/packs?tri=prix");
  assert.equal(safeReturnPath("/mes-achats"), "/mes-achats");
  assert.equal(safeReturnPath("https://evil.test"), null);
  assert.equal(safeReturnPath("//evil.test"), null);
  assert.equal(safeReturnPath("/\\evil.test"), null);
  assert.equal(safeReturnPath(""), null);
  assert.equal(safeReturnPath(null), null);
});
