import assert from "node:assert/strict";
import test from "node:test";

import { buildResetMailText } from "@/lib/auth/password-reset";
import {
  buildEmailVerificationMail,
  buildResetMail,
  buildSchoolInviteMail,
  buildTeacherVerificationMail,
  DEFAULT_MAIL_FOOTER_REASON,
  escapeHtml,
  isSafeHttpUrl,
  renderSchoolMail,
  sanitizeHeader,
} from "@/lib/mail-template";
import { buildPurchaseEmail, buildPurchaseEmailText } from "@/lib/packs/ready-pdf-purchases";

const SITE = "https://usakoschool.example";

test("escapeHtml encode les caractères spéciaux", () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="alert('1')"> & "école"`),
    "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; &quot;école&quot;",
  );
});

test("sanitizeHeader retire les retours à la ligne d'un sujet", () => {
  assert.equal(
    sanitizeHeader("Bonjour\r\nBcc: evildoer@example.com"),
    "Bonjour Bcc: evildoer@example.com",
  );
});

test("isSafeHttpUrl n'accepte que http et https", () => {
  assert.equal(isSafeHttpUrl("https://usakoschool.fr/x"), true);
  assert.equal(isSafeHttpUrl("http://localhost:3000/x"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,hi"), false);
});

test("le gabarit échappe un nom d'école dangereux et expose le bouton", () => {
  const schoolName = `École <script>alert("xss")</script>`;
  const mail = renderSchoolMail({
    title: `Invitation à rejoindre l'école ${schoolName}`,
    siteUrl: SITE,
    footerReason: DEFAULT_MAIL_FOOTER_REASON,
    blocks: [
      { type: "paragraph", text: `Bienvenue à ${schoolName}` },
      { type: "button", label: "Rejoindre l'école", href: `${SITE}/rejoindre?token=abc` },
    ],
  });
  assert.equal(mail.html.includes("<script>"), false);
  assert.ok(mail.html.includes("&lt;script&gt;"));
  assert.ok(mail.html.includes(`href="${SITE}/rejoindre?token=abc"`));
  assert.ok(mail.html.includes("Rejoindre l&#39;école"));
  assert.ok(mail.text.includes(schoolName));
  assert.ok(mail.text.includes(`${SITE}/rejoindre?token=abc`));
  assert.ok(mail.html.includes(`${SITE}/assets/usako-witch.png`));
  assert.ok(mail.html.includes('alt="Usako School"'));
  assert.ok(mail.html.includes("Apprendre en jouant"));
  assert.ok(mail.html.includes("#8662af"));
  assert.ok(mail.html.includes("#f7c948"));
  assert.ok(!mail.html.includes("\u2014"));
  assert.ok(!mail.text.includes("\u2014"));
  assert.ok(!mail.html.includes("inscrite"));
  assert.ok(!mail.text.includes("inscrite"));
});

test("un href dangereux n'est pas rendu dans le HTML", () => {
  const mail = renderSchoolMail({
    title: "Test",
    siteUrl: SITE,
    blocks: [{ type: "button", label: "Cliquer", href: "javascript:alert(1)" }],
  });
  assert.equal(mail.html.includes("javascript:"), false);
  assert.equal(mail.html.includes("Cliquer"), false);
  assert.equal(mail.text.includes("javascript:"), false);
});

test("le bloc code apparait dans le HTML et dans le texte", () => {
  const mail = buildEmailVerificationMail("482917", SITE);
  assert.ok(mail.html.includes("482917"));
  assert.ok(mail.html.includes("email-code"));
  assert.ok(mail.html.includes("Ton code"));
  assert.ok(mail.text.includes("Ton code : 482917"));
  assert.ok(mail.text.includes("Ton code pour confirmer ton adresse est 482917"));
  assert.equal(mail.subject, "Confirme ton adresse Usako School");
  assert.ok(mail.text.includes(DEFAULT_MAIL_FOOTER_REASON));
  assert.ok(!mail.html.includes("inscrite"));
});

test("le mail de mot de passe oublié contient le bouton et le lien en texte", () => {
  const link = `${SITE}/reinitialiser-mot-de-passe?token=abcTOKEN_-0123456789abcdefghijk`;
  const mail = buildResetMail(link, SITE);
  assert.ok(mail.html.includes(`href="${link}"`));
  assert.ok(mail.html.includes("Choisir mon mot de passe"));
  assert.ok(mail.text.includes(link));
  assert.equal(mail.subject, "Choisis un nouveau mot de passe Usako School");
  const fromReset = buildResetMailText(link);
  assert.equal(fromReset.html, mail.html);
  assert.ok(fromReset.text.includes(link));
  assert.ok(!/\u2013|\u2014/.test(mail.html + mail.text + mail.subject));
});

test("le mail enseignant garde le texte du code", () => {
  const mail = buildTeacherVerificationMail("000123", SITE);
  assert.ok(mail.text.includes("Ton code de vérification est 000123. Il expire dans 15 minutes."));
  assert.ok(mail.html.includes("000123"));
  assert.equal(mail.subject, "Code de vérification Usako School");
});

test("le mail d'invitation échappe le nom de l'école dans le HTML, pas dans le texte", () => {
  const mail = buildSchoolInviteMail({
    schoolName: `Les "Lilas" & Cie`,
    ownerDisplay: `Marie <admin>`,
    inviteUrl: `${SITE}/teacher/ecole/rejoindre?token=tok`,
    invitedEmail: "ami@example.com",
    siteUrl: SITE,
  });
  assert.ok(mail.html.includes("Les &quot;Lilas&quot; &amp; Cie"));
  assert.ok(mail.html.includes("Marie &lt;admin&gt;"));
  assert.ok(mail.text.includes(`Les "Lilas" & Cie`));
  assert.ok(mail.text.includes("Marie <admin>"));
  assert.ok(mail.html.includes(`href="${SITE}/teacher/ecole/rejoindre?token=tok"`));
  assert.ok(mail.subject.includes(`Les "Lilas" & Cie`));
  assert.equal(mail.subject.includes("\n"), false);
});

test("le texte de l'e-mail d'achat contient les liens et la page pour en demander de nouveaux", () => {
  const input = {
    packs: [
      {
        title: "Flocons et bonhomme de neige",
        level: "PS",
        files: [
          { name: "Fiches", url: "https://exemple.test/api/pdf-prets/telecharger/1?jeton=abc" },
        ],
      },
    ],
    siteUrl: "https://exemple.test",
    hours: 48,
  };
  const mail = buildPurchaseEmail(input);
  const text = buildPurchaseEmailText(input);
  assert.equal(text, mail.text);
  assert.match(text, /Flocons et bonhomme de neige \(PS\)/);
  assert.match(text, /telecharger\/1\?jeton=abc/);
  assert.match(text, /https:\/\/exemple\.test\/retrouver-achat/);
  assert.match(text, /48 heures/);
  assert.match(text, /Tu as un compte \? Connecte-toi pour retrouver tes PDF dans Mes achats/);
  assert.match(text, /https:\/\/exemple\.test\/teacher\/register/);
  assert.ok(mail.html.includes("https://exemple.test/api/pdf-prets/telecharger/1?jeton=abc"));
  assert.ok(mail.html.includes("Fiches"));
  assert.ok(!text.includes("\u2014"));
  assert.ok(!mail.html.includes("\u2014"));
});
