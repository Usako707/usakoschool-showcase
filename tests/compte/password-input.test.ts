import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// Petit oeil "afficher / masquer" sur les champs mot de passe.

const root = path.resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);
const componentPath = path.join(root, "components/ui/password-input.tsx");
const componentSource = readFileSync(componentPath, "utf8");

type Rendered = { createElement: typeof import("react").createElement; html: string };

let cached: Rendered | null = null;

// Compile le composant (JSX) avec esbuild, deja installe via tsx, puis le rend
// en HTML comme le fait le serveur Next.
function renderComponent(): Rendered {
  if (cached) return cached;
  const dir = mkdtempSync(path.join(root, "node_modules", ".password-input-"));
  try {
    const outfile = path.join(dir, "password-input.cjs");
    const esbuild = require("esbuild") as typeof import("esbuild");
    esbuild.buildSync({
      stdin: {
        contents: [
          'export { createElement } from "react";',
          'export { renderToStaticMarkup } from "react-dom/server";',
          'export { PasswordInput } from "@/components/ui/password-input";',
        ].join("\n"),
        resolveDir: root,
        loader: "ts",
      },
      bundle: true,
      outfile,
      format: "cjs",
      platform: "node",
      jsx: "automatic",
      alias: { "@": root },
      external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"],
      logLevel: "silent",
    });
    const mod = require(outfile) as {
      createElement: typeof import("react").createElement;
      renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
      PasswordInput: (props: Record<string, unknown>) => unknown;
    };
    const html = mod.renderToStaticMarkup(
      mod.createElement(mod.PasswordInput as never, {
        id: "password",
        name: "password",
        autoComplete: "current-password",
        required: true,
        defaultValue: "secret",
        className: "w-full rounded-xl",
        style: { padding: "12px 16px", borderRadius: "12px" },
      }),
    );
    cached = { createElement: mod.createElement, html };
    return cached;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function tag(html: string, name: string): string {
  const match = html.match(new RegExp("<" + name + "\\b[^>]*>"));
  assert.ok(match, "Balise <" + name + "> introuvable dans : " + html);
  return match[0];
}

test("oeil : le mot de passe est masque par defaut", () => {
  const { html } = renderComponent();
  const input = tag(html, "input");
  assert.match(input, /type="password"/);
  const button = tag(html, "button");
  assert.match(button, /aria-label="Afficher le mot de passe"/);
  assert.match(button, /aria-pressed="false"/);
});

test("oeil : le bouton est type=button pour ne jamais soumettre le formulaire", () => {
  const { html } = renderComponent();
  assert.match(tag(html, "button"), /type="button"/);
  assert.doesNotMatch(tag(html, "button"), /type="submit"/);
});

test("oeil : le clic bascule entre password et text, avec le bon libelle", () => {
  // Le composant choisit le type et le libelle a partir de l'etat "visible",
  // et le clic inverse cet etat.
  assert.match(componentSource, /type=\{visible \? "text" : "password"\}/);
  assert.match(componentSource, /onClick=\{\(\) => setVisible\(\(value\) => !value\)\}/);
  assert.match(
    componentSource,
    /aria-label=\{visible \? PASSWORD_TOGGLE_LABELS\.hide : PASSWORD_TOGGLE_LABELS\.show\}/,
  );
  assert.match(componentSource, /aria-pressed=\{visible\}/);
  assert.match(componentSource, /useState\(false\)/);
  assert.match(componentSource, /show: "Afficher le mot de passe"/);
  assert.match(componentSource, /hide: "Masquer le mot de passe"/);
});

test("oeil : les props du champ sont conservees et le texte garde sa place", () => {
  const { html } = renderComponent();
  const input = tag(html, "input");
  assert.match(input, /id="password"/);
  assert.match(input, /name="password"/);
  assert.match(input, /autoComplete="current-password"/i);
  assert.match(input, /required/);
  assert.match(input, /class="w-full rounded-xl"/);
  assert.match(input, /border-radius:12px/);
  assert.match(input, /padding-right:44px/);
});

function listTsx(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) found.push(...listTsx(full));
    else if (name.endsWith(".tsx")) found.push(full);
  }
  return found;
}

test("oeil : plus aucun champ mot de passe sans oeil dans le site", () => {
  const leftovers: string[] = [];
  for (const file of [
    ...listTsx(path.join(root, "app")),
    ...listTsx(path.join(root, "components")),
  ]) {
    if (file === componentPath) continue;
    const source = readFileSync(file, "utf8");
    if (/type=(?:"password"|\{[^}]*"password"[^}]*\})/.test(source)) {
      leftovers.push(path.relative(root, file));
    }
  }
  assert.deepEqual(leftovers, []);
});

test("oeil : present sur la connexion, l'inscription, la reinitialisation, Mon compte et la suppression", () => {
  const expected: Record<string, number> = {
    "app/(public)/teacher/login/page.tsx": 1,
    "app/(public)/teacher/register/page.tsx": 1,
    "components/account/reset-password-form.tsx": 2,
    "components/account/change-password-form.tsx": 3,
    "components/account/delete-account-form.tsx": 1,
  };
  for (const [file, count] of Object.entries(expected)) {
    const source = readFileSync(path.join(root, file), "utf8");
    assert.equal(source.split("<PasswordInput").length - 1, count, file);
  }
});
