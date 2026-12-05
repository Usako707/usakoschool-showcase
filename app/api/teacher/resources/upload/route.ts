import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { limitLexiconImage } from "@/lib/images/print-image";
import {
  buildPrivateResourceFileUrl,
  getPrivateResourceRootPath,
} from "@/lib/resource-file-storage";
import { readFormDataWithLimit } from "@/lib/http/body-size";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { isVerificationUploadPurpose } from "@/lib/upload-quota";
import { releaseStoredUpload, reserveStoredUpload } from "@/lib/upload-quota-store";

export const runtime = "nodejs";

const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const STRICT_ALLOWED_INPUT_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const SUPPORTED_FILE_HINT =
  "Formats acceptés : PDF, images (PNG, JPG/JPEG, WEBP, GIF). Les ZIP et SVG sont bloqués pour sécurité.";

const CLAMAV_BINARY = process.env.CLAMAV_BINARY ?? "clamscan";
const FILE_ANTIVIRUS_MODE = process.env.FILE_ANTIVIRUS_MODE?.toLowerCase() ?? "";
const FILE_ANTIVIRUS_TIMEOUT_MS = Number.parseInt(
  process.env.FILE_ANTIVIRUS_TIMEOUT_MS || "8000",
  10,
);
const FILE_ANTIVIRUS_STRICT = process.env.FILE_ANTIVIRUS_STRICT === "1";
const CLAMAV_SCAN_ENABLED =
  FILE_ANTIVIRUS_MODE === "clamav" ||
  FILE_ANTIVIRUS_MODE === "enabled" ||
  FILE_ANTIVIRUS_MODE === "on";
const execFileAsync = promisify(execFile);

const PDF_SIGNATURE = Buffer.from("%PDF-");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const GIF87_SIGNATURE = Buffer.from("GIF87a");
const GIF89_SIGNATURE = Buffer.from("GIF89a");
const RIFF_SIGNATURE = Buffer.from("RIFF");
const WEBP_SIGNATURE = Buffer.from("WEBP");
const BLOCKED_PDF_TOKENS = ["/JavaScript", "/JS", "/OpenAction", "/Launch", "/AA"];

type ResourceFileType = "pdf" | "image";

type UploadErrorPayload = {
  error: string;
  code: string;
  hint?: string;
};

type VirusScanResult =
  | { status: "clean" }
  | {
      status: "infected";
      error: string;
      code: string;
      hint?: string;
    }
  | {
      status: "unavailable";
      error: string;
      code: string;
      hint?: string;
      details?: string;
    };

type DetectedUpload = {
  fileType: ResourceFileType;
  extension: ".pdf" | ".png" | ".jpg" | ".webp" | ".gif";
  mimeType: "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | "image/gif";
};

const MIME_ALIASES: Record<DetectedUpload["mimeType"], string[]> = {
  "application/pdf": ["application/pdf", "application/x-pdf"],
  "image/png": ["image/png"],
  "image/jpeg": ["image/jpeg", "image/jpg", "image/pjpeg"],
  "image/webp": ["image/webp"],
  "image/gif": ["image/gif"],
};

function startsWithBuffer(buffer: Buffer, prefix: Buffer, offset = 0) {
  return (
    buffer.length >= offset + prefix.length &&
    buffer.subarray(offset, offset + prefix.length).equals(prefix)
  );
}

function detectFileFromSignature(buffer: Buffer): DetectedUpload | null {
  if (startsWithBuffer(buffer, PDF_SIGNATURE)) {
    return { fileType: "pdf", extension: ".pdf", mimeType: "application/pdf" };
  }

  if (startsWithBuffer(buffer, PNG_SIGNATURE)) {
    return { fileType: "image", extension: ".png", mimeType: "image/png" };
  }

  if (startsWithBuffer(buffer, JPG_SIGNATURE)) {
    return { fileType: "image", extension: ".jpg", mimeType: "image/jpeg" };
  }

  if (startsWithBuffer(buffer, GIF87_SIGNATURE) || startsWithBuffer(buffer, GIF89_SIGNATURE)) {
    return { fileType: "image", extension: ".gif", mimeType: "image/gif" };
  }

  if (startsWithBuffer(buffer, RIFF_SIGNATURE) && startsWithBuffer(buffer, WEBP_SIGNATURE, 8)) {
    return { fileType: "image", extension: ".webp", mimeType: "image/webp" };
  }

  return null;
}

function isReportedMimeCompatible(reportedMime: string, detectedMime: DetectedUpload["mimeType"]) {
  const normalized = (reportedMime || "").trim().toLowerCase();
  if (!normalized) {
    return true;
  }

  return MIME_ALIASES[detectedMime].includes(normalized);
}

function hasBlockedPdfMarkers(buffer: Buffer) {
  const text = buffer.toString("latin1");
  return BLOCKED_PDF_TOKENS.some((token) => text.includes(token));
}

async function scanForMalware(filePath: string): Promise<VirusScanResult> {
  if (!CLAMAV_SCAN_ENABLED) {
    return { status: "clean" };
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      CLAMAV_BINARY,
      ["--no-summary", "--infected", "--stdout", "--", filePath],
      {
        timeout: Number.isFinite(FILE_ANTIVIRUS_TIMEOUT_MS) ? FILE_ANTIVIRUS_TIMEOUT_MS : 8000,
      },
    );

    const output = `${stdout}${stderr}`;
    if (output.includes("FOUND")) {
      return {
        status: "infected",
        error: "Fichier bloqué par le scan de sécurité.",
        code: "FORUM_RESOURCE_ANTIVIRUS_DETECTION",
        hint: "Le contenu semble contenir un élément malveillant. Utilise un autre fichier.",
      };
    }

    return { status: "clean" };
  } catch (error) {
    const err = error as { code?: number; message?: string; stdout?: string; stderr?: string };
    const output = `${err.stdout ?? ""}${err.stderr ?? ""}`.toLowerCase();
    if (err.code === 1 && output.includes("infected")) {
      return {
        status: "infected",
        error: "Fichier bloqué par le scan de sécurité.",
        code: "FORUM_RESOURCE_ANTIVIRUS_DETECTION",
        hint: "Le contenu semble contenir un élément malveillant. Utilise un autre fichier.",
      };
    }

    const details = [err.message ?? "", err.stdout ?? "", err.stderr ?? ""]
      .map((entry) => entry?.trim())
      .filter(Boolean)
      .join(" | ");

    if (FILE_ANTIVIRUS_STRICT) {
      return {
        status: "unavailable",
        error: "Analyse antivirus indisponible.",
        code: "FORUM_RESOURCE_ANTIVIRUS_UNAVAILABLE",
        hint: "Le mode antivirus strict est actif. Vérifie la configuration serveur.",
        details: details || undefined,
      };
    }

    console.warn(
      "[upload] antivirus scan unavailable, continuing upload because strict mode is disabled.",
      {
        mode: FILE_ANTIVIRUS_MODE,
        details,
      },
    );
    return { status: "clean" };
  }
}

function canAccessTeacherResources(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function sanitizeBaseName(input: string) {
  const noExtension = input.replace(/\.[^/.]+$/, "");
  const normalized = noExtension
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, 60) || "ressource";
}

export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherResources(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  // Lecture plafonnée en flux, même sans Content-Length.
  const read = await readFormDataWithLimit(request, MAX_UPLOAD_SIZE_BYTES + 64 * 1024);
  if (!read.ok) {
    return read.reason === "too_large"
      ? NextResponse.json({ error: "Fichier trop volumineux (max 10 Mo)." }, { status: 413 })
      : NextResponse.json({ error: "Formulaire invalide." }, { status: 400 });
  }
  const formData = read.form;
  const rawFile = formData.get("file");

  if (!(rawFile instanceof File)) {
    return NextResponse.json({ error: "Fichier manquant." }, { status: 400 });
  }

  if (rawFile.size <= 0) {
    return NextResponse.json({ error: "Le fichier est vide." }, { status: 400 });
  }

  if (rawFile.size > MAX_UPLOAD_SIZE_BYTES) {
    return NextResponse.json({ error: "Fichier trop volumineux (max 10 Mo)." }, { status: 413 });
  }

  const sourceExtension = path.extname(rawFile.name ?? "").toLowerCase();
  if (sourceExtension && !STRICT_ALLOWED_INPUT_EXTENSIONS.has(sourceExtension)) {
    return NextResponse.json(
      {
        error: "Type de fichier non supporté.",
        code: "FORUM_RESOURCE_UNSUPPORTED_FILE_TYPE",
        hint: SUPPORTED_FILE_HINT,
      } satisfies UploadErrorPayload,
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await rawFile.arrayBuffer());
  const detected = detectFileFromSignature(buffer);

  if (!detected) {
    return NextResponse.json(
      {
        error: "Type de fichier non supporté.",
        code: "FORUM_RESOURCE_UNSUPPORTED_FILE_SIGNATURE",
        hint: SUPPORTED_FILE_HINT,
      } satisfies UploadErrorPayload,
      { status: 400 },
    );
  }

  if (!isReportedMimeCompatible(rawFile.type, detected.mimeType)) {
    return NextResponse.json(
      {
        error: "Le MIME du fichier ne correspond pas au contenu détecté.",
        code: "FORUM_RESOURCE_MIME_SIGNATURE_MISMATCH",
        hint: "Réenregistre le fichier dans son format réel puis réessaie.",
      } satisfies UploadErrorPayload,
      { status: 400 },
    );
  }

  if (detected.fileType === "pdf" && hasBlockedPdfMarkers(buffer)) {
    return NextResponse.json(
      {
        error: "Le PDF contient des actions actives bloquées pour sécurité.",
        code: "FORUM_RESOURCE_PDF_ACTIVE_CONTENT_BLOCKED",
        hint: "Exporte un PDF simple sans script ni action automatique.",
      } satisfies UploadErrorPayload,
      { status: 400 },
    );
  }

  let stored = buffer;
  let storedDetected = detected;
  if (formData.get("imageUse") === "lexicon" && detected.fileType === "image") {
    try {
      const limited = await limitLexiconImage(buffer);
      if (limited) {
        stored = Buffer.from(limited.buffer);
        storedDetected = {
          fileType: "image",
          extension: limited.extension,
          mimeType: limited.mimeType,
        };
      }
    } catch (error) {
      console.warn("[upload] reduction de l'image ignoree", error);
    }
  }

  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const storageRoot = getPrivateResourceRootPath();
  const outputFolder = path.join(storageRoot, year, month);
  await mkdir(outputFolder, { recursive: true });

  const safeBaseName = sanitizeBaseName(rawFile.name || "ressource");
  const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}-${safeBaseName}${storedDetected.extension}`;
  const outputFilePath = path.join(outputFolder, fileName);
  const fileUrl = buildPrivateResourceFileUrl(path.posix.join(year, month, fileName));
  const verificationProof = isVerificationUploadPurpose(formData.get("uploadPurpose"));

  if (!verificationProof) {
    try {
      const reserved = await reserveStoredUpload({
        userId,
        fileUrl,
        byteSize: stored.length,
      });
      if (!reserved.ok) {
        return NextResponse.json(
          { error: reserved.error, code: reserved.code },
          { status: reserved.status },
        );
      }
    } catch (error) {
      console.error("[upload] verification du quota impossible", error);
      return NextResponse.json(
        { error: "Impossible de vérifier l'espace de fichiers. Réessaie dans un instant." },
        { status: 503 },
      );
    }
  }

  try {
    await writeFile(outputFilePath, stored);
  } catch (error) {
    await releaseStoredUpload(fileUrl).catch(() => {});
    console.error("[upload] ecriture impossible", error);
    return NextResponse.json({ error: "Impossible d'enregistrer le fichier." }, { status: 500 });
  }

  const malwareScan = await scanForMalware(outputFilePath);

  if (malwareScan.status !== "clean") {
    await rm(outputFilePath, { force: true }).catch(() => {});
    await releaseStoredUpload(fileUrl).catch(() => {});

    return NextResponse.json(
      {
        error: malwareScan.error,
        code: malwareScan.code,
        hint: malwareScan.hint,
      },
      { status: malwareScan.status === "unavailable" ? 503 : 400 },
    );
  }

  return NextResponse.json(
    {
      fileUrl,
      fileType: storedDetected.fileType,
      fileSize: stored.length,
      originalName: rawFile.name,
    },
    { status: 201 },
  );
}
