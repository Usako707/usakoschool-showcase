import { randomUUID } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

export const PRIVATE_RESOURCE_FILE_URL_PREFIX = "private://resources/";
export const LEGACY_PUBLIC_RESOURCE_FILE_URL_PREFIX = "/uploads/resources/";

const PRIVATE_RESOURCE_ROOT = path.resolve(process.cwd(), "storage", "resources");
const PUBLIC_ROOT = path.resolve(process.cwd(), "public");

function normalizeRelativePath(raw: string) {
  return raw.replace(/\\/g, "/").replace(/^\/+/, "");
}

function resolveInsideRoot(root: string, relativePath: string) {
  const normalizedRelative = normalizeRelativePath(relativePath);
  const resolved = path.resolve(root, normalizedRelative);

  if (resolved === root || !resolved.startsWith(`${root}${path.sep}`)) {
    return null;
  }

  return resolved;
}

export function getPrivateResourceRootPath() {
  return PRIVATE_RESOURCE_ROOT;
}

export function isPrivateResourceFileUrl(fileUrl: string) {
  return fileUrl.startsWith(PRIVATE_RESOURCE_FILE_URL_PREFIX);
}

export function isLegacyPublicResourceFileUrl(fileUrl: string) {
  return fileUrl.startsWith(LEGACY_PUBLIC_RESOURCE_FILE_URL_PREFIX);
}

export function isManagedResourceFileUrl(fileUrl: string) {
  return isPrivateResourceFileUrl(fileUrl) || isLegacyPublicResourceFileUrl(fileUrl);
}

export function buildPrivateResourceFileUrl(relativePath: string) {
  return `${PRIVATE_RESOURCE_FILE_URL_PREFIX}${normalizeRelativePath(relativePath)}`;
}

export function resolveManagedResourcePath(fileUrl: string): string | null {
  if (isPrivateResourceFileUrl(fileUrl)) {
    const relativePath = fileUrl.slice(PRIVATE_RESOURCE_FILE_URL_PREFIX.length);
    return resolveInsideRoot(PRIVATE_RESOURCE_ROOT, relativePath);
  }

  if (isLegacyPublicResourceFileUrl(fileUrl)) {
    const relativePath = fileUrl.slice(1);
    return resolveInsideRoot(PUBLIC_ROOT, relativePath);
  }

  return null;
}

export function extractManagedResourceFilename(fileUrl: string): string | null {
  if (isPrivateResourceFileUrl(fileUrl)) {
    const relativePath = normalizeRelativePath(fileUrl.slice(PRIVATE_RESOURCE_FILE_URL_PREFIX.length));
    const fileName = path.posix.basename(relativePath);
    return fileName && path.posix.extname(fileName) ? fileName : null;
  }

  if (isLegacyPublicResourceFileUrl(fileUrl)) {
    const relativePath = normalizeRelativePath(fileUrl.slice(1));
    const fileName = path.posix.basename(relativePath);
    return fileName && path.posix.extname(fileName) ? fileName : null;
  }

  return null;
}

export type ManagedResourceFileType = "pdf" | "zip" | "image";

export async function duplicateManagedResourceFile(fileUrl: string): Promise<string | null> {
  const sourcePath = resolveManagedResourcePath(fileUrl);
  if (!sourcePath) {
    return null;
  }

  const extension = path.extname(sourcePath).toLowerCase();
  if (!extension || extension.length > 8) {
    return null;
  }

  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}-copie${extension}`;
  const folder = path.join(PRIVATE_RESOURCE_ROOT, year, month);
  await mkdir(folder, { recursive: true });
  await copyFile(sourcePath, path.join(folder, fileName));

  return buildPrivateResourceFileUrl(path.posix.join(year, month, fileName));
}

export function inferManagedResourceFileType(fileUrl: string): ManagedResourceFileType | null {
  const fileName = extractManagedResourceFilename(fileUrl);
  if (!fileName) {
    return null;
  }

  const extension = path.posix.extname(fileName).toLowerCase();

  if (extension === ".pdf") {
    return "pdf";
  }

  if (extension === ".zip") {
    return "zip";
  }

  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].includes(extension)) {
    return "image";
  }

  return null;
}
