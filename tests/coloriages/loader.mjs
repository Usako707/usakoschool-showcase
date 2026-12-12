import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "../..");

function withTypeScriptExtension(specifier) {
  if (/\.(ts|js|mjs|cjs|json|node)$/.test(specifier)) {
    return specifier;
  }
  return `${specifier}.ts`;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const absolute = path.join(root, specifier.slice(2));
    return nextResolve(pathToFileURL(withTypeScriptExtension(absolute)).href, context);
  }

  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    return nextResolve(withTypeScriptExtension(specifier), context);
  }

  // Next 16 n'a pas de table "exports" : en ESM pur, "next/server" demande l'extension.
  if (/^next\/[a-z-]+$/.test(specifier)) {
    return nextResolve(`${specifier}.js`, context);
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const text = await readFile(new URL(url), "utf8");
    return {
      format: "module",
      shortCircuit: true,
      source: `export default ${JSON.stringify(JSON.parse(text))};\n`,
    };
  }
  return nextLoad(url, context);
}
