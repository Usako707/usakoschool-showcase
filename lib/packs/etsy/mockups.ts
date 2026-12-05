import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { PackStyle } from "@/lib/packs/etsy/config";
import { escapeHtml } from "@/lib/packs/etsy/plain";

export type MockupModel = {
  title: string;
  subtitle: string;
  pageCount: number;
  worksheetPages: number;
  checklist: string[];
  captions: string[];
  coverImage: string;
  stackImages: string[];
  gridImages: string[];
};

function which(bin: string): boolean {
  try {
    execFileSync("which", [bin], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function chromeBin(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    if (which(bin)) return bin;
  }
  throw new Error("Chrome ou Chromium est introuvable. Définis CHROME_PATH si besoin.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  if (bytes.length < 24 || bytes[0] !== 0x89) {
    throw new Error(`Image illisible: ${file}`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

async function shoot(htmlPath: string, pngPath: string, size: number): Promise<void> {
  const userData = mkdtempSync(path.join(tmpdir(), "usako-chrome-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--no-first-run",
    "--disable-extensions",
    "--force-device-scale-factor=1",
    `--window-size=${size},${size}`,
    `--user-data-dir=${userData}`,
    `--screenshot=${pngPath}`,
    pathToFileURL(htmlPath).href,
  ];
  rmSync(pngPath, { force: true });
  const child = spawn(chromeBin(), args, { detached: true, stdio: "ignore" });
  const started = Date.now();
  let last = -1;
  let stable = 0;
  try {
    while (Date.now() - started < 25000) {
      let current = 0;
      try {
        current = statSync(pngPath).size;
      } catch {
        current = 0;
      }
      if (current > 2000 && current === last) stable += 1;
      else stable = 0;
      last = current;
      if (stable >= 3) break;
      await sleep(150);
    }
  } finally {
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }
    rmSync(userData, { recursive: true, force: true });
  }
  const actual = pngSize(pngPath);
  if (actual.width !== size || actual.height !== size) {
    throw new Error(`Image ${actual.width}x${actual.height}, attendu ${size}x${size}.`);
  }
}

function fileHref(file: string): string {
  return pathToFileURL(file).href;
}

function shell(style: PackStyle, root: string, body: string): string {
  const regular = fileHref(path.resolve(root, style.fontRegular));
  const bold = fileHref(path.resolve(root, style.fontBold));
  const size = style.size;
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<style>
@font-face { font-family: "Pack"; src: url("${regular}") format("truetype"); font-weight: 500; font-style: normal; }
@font-face { font-family: "Pack"; src: url("${bold}") format("truetype"); font-weight: 800; font-style: normal; }
:root {
  --top: ${style.backgroundTop};
  --bottom: ${style.backgroundBottom};
  --ink: ${style.ink};
  --muted: ${style.muted};
  --paper: ${style.paper};
  --frame: ${style.frame};
  --accent: ${style.accent};
  --badge: ${style.badge};
  --check: ${style.check};
  --blush: ${style.blush};
  --mint: ${style.mint};
  --butter: ${style.butter};
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  width: ${size}px;
  height: ${size}px;
  overflow: hidden;
  background: ${style.backgroundTop};
}
body {
  font-family: "Pack", sans-serif;
  color: var(--ink);
  background: linear-gradient(165deg, var(--top), var(--bottom));
  position: relative;
}
.blob { position: absolute; border-radius: 50%; }
.frame {
  position: absolute;
  inset: 36px;
  border: 8px solid var(--frame);
  border-radius: 48px;
  pointer-events: none;
}
.inner { position: absolute; inset: 72px; }
.brand { font-weight: 800; font-size: 42px; letter-spacing: 0.2px; }
</style>
</head>
<body>
<div class="blob" style="width:420px;height:420px;background:var(--blush);left:-80px;top:-60px;"></div>
<div class="blob" style="width:360px;height:360px;background:var(--mint);right:-70px;top:180px;"></div>
<div class="blob" style="width:300px;height:300px;background:var(--butter);left:180px;bottom:-80px;"></div>
<div class="frame"></div>
<div class="inner">
${body}
</div>
</body>
</html>`;
}

function coverBody(style: PackStyle, model: MockupModel): string {
  const [back, mid] = model.stackImages;
  const front = model.coverImage;
  return `
<div class="cover">
<div class="brand">Usako School</div>
<div class="stage">
  ${back ? `<img class="page back" alt="" src="${escapeHtml(back)}">` : ""}
  ${mid ? `<img class="page mid" alt="" src="${escapeHtml(mid)}">` : ""}
  <img class="page front" alt="" src="${escapeHtml(front)}">
</div>
<div class="caption">
  <div class="kicker">${escapeHtml(model.subtitle)}</div>
  <div class="title">${escapeHtml(model.title)}</div>
  <div class="badge"><strong>${model.pageCount}</strong><span>pages</span></div>
</div>
</div>
<style>
.cover { height: 100%; display: flex; flex-direction: column; }
.stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  margin: 6px 0 18px;
  overflow: hidden;
}
.page {
  position: absolute;
  left: 50%;
  bottom: 150px;
  height: calc(100% - 170px);
  width: auto;
  max-width: 68%;
  aspect-ratio: 210 / 297;
  object-fit: contain;
  object-position: center bottom;
  transform-origin: 50% 100%;
  background: white;
  border-radius: 18px;
  border: 10px solid white;
  box-shadow: 0 28px 48px rgba(28, 40, 87, 0.18);
}
.back { z-index: 1; transform: translateX(-70%) rotate(${style.tiltBack}deg); }
.mid { z-index: 3; transform: translateX(-50%) rotate(${style.tiltMid}deg); }
.front { z-index: 2; transform: translateX(-30%) rotate(${style.tiltFront}deg); }
.caption {
  position: relative;
  flex: 0 0 auto;
  margin-top: 10px;
  background: var(--paper);
  border-radius: 36px;
  min-height: 220px;
  padding: 32px 240px 32px 44px;
  box-shadow: 0 16px 40px rgba(28, 40, 87, 0.08);
}
.kicker { font-weight: 800; font-size: 36px; color: var(--muted); }
.title { font-weight: 800; font-size: 68px; line-height: 1.05; margin-top: 8px; }
.badge {
  position: absolute;
  right: 36px;
  top: 50%;
  transform: translateY(-50%);
  width: 188px;
  height: 188px;
  border-radius: 50%;
  background: var(--ink);
  color: var(--paper);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 0 10px var(--badge);
}
.badge strong { font-size: 64px; font-weight: 800; line-height: 1; }
.badge span { font-size: 28px; font-weight: 800; }
</style>`;
}

function gridBody(model: MockupModel): string {
  const cells = model.gridImages
    .slice(0, 6)
    .map((src, index) => {
      const caption = model.captions[index] ?? `Fiche ${index + 1}`;
      return `<figure class="thumb"><img alt="" src="${escapeHtml(src)}"><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
    })
    .join("");
  return `
<div class="brand">Aperçu</div>
<p class="sub">${escapeHtml(model.title)} · ${escapeHtml(model.subtitle)}</p>
<div class="grid">${cells}</div>
<style>
.sub { margin: 8px 0 0; font-size: 36px; font-weight: 500; color: var(--muted); }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 26px 28px; margin-top: 28px; }
.thumb { margin: 0; background: var(--paper); border-radius: 22px; padding: 14px 14px 16px; box-shadow: 0 16px 32px rgba(28, 40, 87, 0.1); }
.thumb img { width: 100%; height: 500px; object-fit: cover; object-position: top; border-radius: 12px; background: white; }
.thumb figcaption { margin: 12px 4px 0; text-align: center; font-weight: 800; font-size: 28px; line-height: 1.2; min-height: 68px; }
</style>`;
}

function listBody(model: MockupModel): string {
  const items = model.checklist
    .map((item) => `<li><span class="tick">&#10003;</span><span>${escapeHtml(item)}</span></li>`)
    .join("");
  return `
<div class="brand">Ce que contient le pack</div>
<p class="sub">${escapeHtml(model.title)} · ${escapeHtml(model.subtitle)} · ${model.worksheetPages} fiches</p>
<ul class="list">${items}</ul>
<p class="foot">Usako School</p>
<style>
.sub { margin: 12px 0 0; font-size: 36px; font-weight: 500; color: var(--muted); }
.list { list-style: none; margin: 48px 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 28px 40px; }
.list li {
  display: flex;
  align-items: center;
  gap: 18px;
  background: var(--paper);
  border-radius: 24px;
  padding: 22px 24px;
  font-size: 34px;
  font-weight: 800;
  line-height: 1.2;
  box-shadow: 0 12px 28px rgba(28, 40, 87, 0.08);
}
.tick {
  flex: 0 0 64px;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--check);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34px;
}
.foot { position: absolute; left: 72px; bottom: 88px; margin: 0; font-weight: 800; font-size: 36px; }
</style>`;
}

export function rasterizePages(
  pdfPath: string,
  pages: number[],
  directory: string,
): Map<number, string> {
  if (!which("pdftoppm")) {
    throw new Error("pdftoppm est introuvable. Installe poppler-utils pour les aperçus.");
  }
  const unique = [...new Set(pages)].filter((page) => page > 0).sort((a, b) => a - b);
  if (unique.length === 0) throw new Error("Aucune page à rasteriser.");
  const first = unique[0] ?? 1;
  const last = unique[unique.length - 1] ?? first;
  const prefix = path.join(directory, "page");
  execFileSync(
    "pdftoppm",
    ["-png", "-r", "130", "-f", String(first), "-l", String(last), pdfPath, prefix],
    {
      stdio: "ignore",
    },
  );
  const found = new Map<number, string>();
  for (const name of readdirSync(directory)) {
    const match = name.match(/-(\d+)\.png$/);
    if (!match) continue;
    const page = Number(match[1]);
    found.set(page, path.join(directory, name));
  }
  return found;
}

export async function renderMockups(input: {
  root: string;
  outDir: string;
  style: PackStyle;
  model: MockupModel;
}): Promise<void> {
  const jobs: Array<{ name: string; html: string }> = [
    {
      name: "mockup-1.png",
      html: shell(input.style, input.root, coverBody(input.style, input.model)),
    },
    { name: "mockup-2.png", html: shell(input.style, input.root, gridBody(input.model)) },
    { name: "mockup-3.png", html: shell(input.style, input.root, listBody(input.model)) },
  ];
  for (const job of jobs) {
    const htmlPath = path.join(input.outDir, `.${job.name}.html`);
    const pngPath = path.join(input.outDir, job.name);
    writeFileSync(htmlPath, job.html);
    await shoot(htmlPath, pngPath, input.style.size);
    rmSync(htmlPath, { force: true });
  }
}
