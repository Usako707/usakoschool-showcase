import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { deflateSync } from "node:zlib";

import { containRect, readDataImageSize } from "../../lib/fiches/image-fit";
import {
  isVocabConfig,
  parseCreationConfig,
  type CreationConfig,
} from "../../lib/fiches/creations";
import {
  createTeacherCreation,
  duplicateTeacherCreation,
  listTeacherCreations,
  type CreationRepository,
  type CreationRow,
} from "../../lib/fiches/creations-service";
import { createTeacherImageDisk, teacherImageDirectory } from "../../lib/teacher-images/files";
import {
  REMOVED_IMAGE_LABEL,
  TEACHER_IMAGE_MAX_BYTES,
  TEACHER_IMAGE_MAX_EDGE,
  TEACHER_IMAGE_QUOTA,
  accessFromRows,
  inspectTeacherImage,
  teacherImageUrl,
  type TeacherImageAccessLoader,
} from "../../lib/teacher-images/format";
import {
  deleteTeacherImage,
  listTeacherImages,
  readTeacherImage,
  uploadTeacherImage,
  type TeacherImageRepository,
  type TeacherImageRow,
} from "../../lib/teacher-images/service";
import type { TeacherImageFiles } from "../../lib/teacher-images/files";
import { atelierFicheEntitlements, teacherFicheEntitlements } from "../../lib/fiches/access";
import { generateVocabSheet } from "../../lib/vocabulaire/generate";
import { buildVocabPdf } from "../../lib/vocabulaire/pdf";
import { VOCAB_THEMES } from "../../lib/vocabulaire/themes";

const teacher = 7n;
const other = 8n;
const chat = VOCAB_THEMES[0].words[0];
const ownedId = `perso-${"a".repeat(32)}`;
const foreignId = `perso-${"b".repeat(32)}`;
const missingId = `perso-${"c".repeat(32)}`;

test("les signatures, la taille et les pixels sont contrôlés", () => {
  const png = inspectTeacherImage(pngHeader(12, 5));
  assert.equal(png.extension, "png");
  assert.equal(png.mimeType, "image/png");
  assert.deepEqual({ width: png.width, height: png.height }, { width: 12, height: 5 });

  const jpeg = inspectTeacherImage(jpegHeader(40, 15));
  assert.equal(jpeg.extension, "jpg");
  assert.equal(jpeg.mimeType, "image/jpeg");
  assert.deepEqual({ width: jpeg.width, height: jpeg.height }, { width: 40, height: 15 });

  for (const sample of [webpVp8x(18, 9), webpVp8(7, 3), webpVp8l(2, 2)]) {
    const webp = inspectTeacherImage(sample);
    assert.equal(webp.extension, "webp");
    assert.equal(webp.mimeType, "image/webp");
  }
  assert.equal(inspectTeacherImage(webpVp8x(18, 9)).width, 18);
  assert.equal(inspectTeacherImage(webpVp8(7, 3)).height, 3);
  assert.equal(inspectTeacherImage(webpVp8l(2, 2)).width, 2);

  assert.throws(
    () => inspectTeacherImage(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])),
    /PNG, JPEG ou WebP/,
  );
  const broken = pngHeader(1, 1);
  broken.set([0x49, 0x44, 0x41, 0x54], 12);
  assert.throws(() => inspectTeacherImage(broken), /PNG, JPEG ou WebP/);

  const exact = new Uint8Array(TEACHER_IMAGE_MAX_BYTES);
  exact.set(pngHeader(2, 2));
  assert.equal(inspectTeacherImage(exact).width, 2);
  const tooBig = new Uint8Array(TEACHER_IMAGE_MAX_BYTES + 1);
  tooBig.set(pngHeader(2, 2));
  assert.throws(() => inspectTeacherImage(tooBig), /2 Mo/);

  assert.equal(inspectTeacherImage(pngHeader(TEACHER_IMAGE_MAX_EDGE, 10)).width, 4096);
  assert.throws(() => inspectTeacherImage(pngHeader(TEACHER_IMAGE_MAX_EDGE + 1, 10)), /4096/);
  assert.throws(() => inspectTeacherImage(jpegHeader(10, 5000)), /4096/);
  assert.throws(() => inspectTeacherImage(webpVp8x(4097, 4)), /4096/);
  assert.throws(() => inspectTeacherImage(pngHeader(0, 10)), /illisible/);
});

test("le fichier reçoit un nom aléatoire hors de public", async () => {
  const previous = process.env.TEACHER_IMAGE_DIR;
  const directory = mkdtempSync(path.join(tmpdir(), "mes-images-"));
  try {
    delete process.env.TEACHER_IMAGE_DIR;
    const fallback = teacherImageDirectory();
    assert.equal(fallback.endsWith(`${path.sep}storage${path.sep}teacher-images`), true);
    assert.equal(fallback.includes(`${path.sep}public${path.sep}`), false);
    process.env.TEACHER_IMAGE_DIR = path.join(process.cwd(), "public", "teacher-images");
    assert.throws(() => teacherImageDirectory(), /public/);

    const { repo, files } = memoryImages();
    const disk = createTeacherImageDisk(directory);
    const bytes = validPng(4, 2);
    const saved = await uploadTeacherImage(repo, disk, teacher, bytes);
    assert.equal("image" in saved, true);
    if (!("image" in saved)) return;
    assert.match(saved.image.fileName, /^perso-[0-9a-f]{32}\.png$/);
    assert.equal(saved.image.fileName.includes("vacances"), false);
    assert.deepEqual(readdirSync(directory), [saved.image.fileName]);
    assert.equal(path.resolve(directory).startsWith(path.resolve(process.cwd(), "public")), false);
    await assert.rejects(() => files.write("vacances.png", bytes), /introuvable/);
    await assert.rejects(() => disk.write("../vacances.png", bytes), /introuvable/);

    const route = readFileSync("app/api/teacher/images/route.ts", "utf8");
    assert.equal(route.includes("file.name"), false);
    const gitignore = readFileSync(".gitignore", "utf8");
    assert.match(gitignore, /storage\/teacher-images/);
    const env = readFileSync(".env.example", "utf8");
    assert.match(env, /TEACHER_IMAGE_DIR/);
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: { postinstall: string };
    };
    assert.equal(pkg.scripts.postinstall, "prisma generate");
  } finally {
    if (previous === undefined) {
      delete process.env.TEACHER_IMAGE_DIR;
    } else {
      process.env.TEACHER_IMAGE_DIR = previous;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

test("la lecture et la suppression restent chez la propriétaire", async () => {
  const { repo, files, stored } = memoryImages();
  const uploaded = await uploadTeacherImage(repo, files, teacher, pngHeader(16, 8));
  assert.equal("image" in uploaded, true);
  if (!("image" in uploaded)) return;
  const id = uploaded.image.id;
  const missingId = `perso-${"0".repeat(32)}`;

  const missingRead = await readTeacherImage(repo, files, other, missingId);
  const foreignRead = await readTeacherImage(repo, files, other, id);
  assert.deepEqual(foreignRead, missingRead);
  assert.deepEqual(foreignRead, { error: "Cette image est introuvable.", status: 404 });

  const ownerRead = await readTeacherImage(repo, files, teacher, id);
  assert.equal("image" in ownerRead, true);
  if (!("image" in ownerRead)) return;
  assert.equal(ownerRead.image.mimeType, "image/png");
  assert.equal(stored.has(ownerRead.image.fileName), true);

  const listed = await listTeacherImages(repo, teacher);
  const hidden = await listTeacherImages(repo, other);
  assert.deepEqual(
    listed.images.map((image) => image.id),
    [id],
  );
  assert.deepEqual(hidden.images, []);
  assert.deepEqual(Object.keys(listed.images[0] ?? {}).sort(), [
    "byteSize",
    "createdAt",
    "fileName",
    "id",
    "url",
  ]);

  const foreignDelete = await deleteTeacherImage(repo, files, other, id);
  assert.deepEqual(foreignDelete, missingRead);
  assert.equal(stored.has(uploaded.image.fileName), true);

  const removed = await deleteTeacherImage(repo, files, teacher, id);
  assert.deepEqual(removed, { ok: true });
  assert.equal(stored.has(uploaded.image.fileName), false);
  const after = await readTeacherImage(repo, files, teacher, id);
  assert.deepEqual(after, missingRead);
});

test("le quota est de 200 images", async () => {
  const { repo, files, writes } = memoryImages();
  for (let index = 0; index < TEACHER_IMAGE_QUOTA; index += 1) {
    repoRows(repo).push(imageRow(index, teacher));
  }
  const blocked = await uploadTeacherImage(repo, files, teacher, pngHeader(8, 8));
  assert.deepEqual(blocked, {
    error: "Tu as déjà 200 images. Supprime-en une pour continuer.",
    status: 400,
  });
  assert.deepEqual(writes, []);
  const otherUpload = await uploadTeacherImage(repo, files, other, pngHeader(8, 8));
  assert.equal("image" in otherUpload, true);
});

test("une création ne garde que l'identifiant et le mot", async () => {
  const owners = new Map<string, bigint>([
    [ownedId, teacher],
    [foreignId, other],
  ]);
  const loader: TeacherImageAccessLoader = async () =>
    accessFromRows(
      teacher,
      [...owners].map(([id, ownerUserId]) => ({ id, ownerUserId })),
    );
  const repo = memoryCreations();
  const saved = await createTeacherCreation(
    repo,
    teacher,
    {
      tool: "vocabulaire",
      name: "Nuages",
      config: vocabWith([
        { id: ownedId, label: "nuage" },
        { id: chat.id, label: "minou" },
      ]),
    },
    loader,
    teacherFicheEntitlements(true),
  );
  assert.equal("creation" in saved, true);
  if (!("creation" in saved) || !isVocabConfig(saved.creation.config)) return;
  assert.deepEqual(saved.creation.config.words, [
    { id: ownedId, label: "nuage" },
    { id: chat.id, label: "minou" },
  ]);
  assert.deepEqual(Object.keys(saved.creation.config.words[0] ?? {}).sort(), ["id", "label"]);
  assert.equal(JSON.stringify(saved.creation.config).includes("vacances"), false);
  assert.equal(JSON.stringify(saved.creation.config).includes(teacherImageUrl(ownedId)), false);

  const parsed = parseCreationConfig(
    "vocabulaire",
    vocabWith([
      { id: ownedId, label: "nuage" },
      { id: chat.id, label: "minou" },
    ]),
    accessFromRows(teacher, [{ id: ownedId, ownerUserId: teacher }]),
    teacherFicheEntitlements(true),
  );
  assert.equal(isVocabConfig(parsed), true);

  const sheet = generateVocabSheet({
    templateId: "relier-image-mot",
    themeId: "animaux",
    script: "script",
    seed: 3,
    words: [
      { id: ownedId, label: "nuage" },
      { id: chat.id, label: "minou" },
    ],
    images: accessFromRows(teacher, [{ id: ownedId, ownerUserId: teacher }]),
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.cards[0]?.imageUrl, teacherImageUrl(ownedId));
  assert.equal(sheet.cards[0]?.imageRemoved, undefined);
  assert.equal(sheet.cards[0]?.label, "nuage");

  const wide = validPng(4, 2);
  const dataUrl = `data:image/png;base64,${wide.toString("base64")}`;
  const size = readDataImageSize(dataUrl);
  assert.deepEqual(size, { width: 4, height: 2 });
  const box = containRect({ x: 0, y: 0, w: 72, h: 46 }, size ?? { width: 1, height: 1 });
  assert.ok(box.w <= 72);
  assert.ok(box.h <= 46);
  assert.ok(Math.abs(box.w / box.h - 2) < 0.001);
  const eleve = buildVocabPdf(sheet, "eleve", { [teacherImageUrl(ownedId)]: dataUrl });
  const corrige = buildVocabPdf(sheet, "corrige", { [teacherImageUrl(ownedId)]: dataUrl });
  assert.equal(Buffer.from(eleve).subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(Buffer.from(corrige).subarray(0, 5).toString("latin1"), "%PDF-");
});

test("l'image d'une autre maîtresse est refusée et une image retirée reste utilisable", async () => {
  const owners = new Map<string, bigint>([[foreignId, other]]);
  const loader: TeacherImageAccessLoader = async () =>
    accessFromRows(
      teacher,
      [...owners].map(([id, ownerUserId]) => ({ id, ownerUserId })),
    );
  const repo = memoryCreations();
  const refused = await createTeacherCreation(
    repo,
    teacher,
    {
      tool: "vocabulaire",
      name: "Interdite",
      config: vocabWith([
        { id: foreignId, label: "lune" },
        { id: chat.id, label: "minou" },
      ]),
    },
    loader,
    teacherFicheEntitlements(true),
  );
  assert.equal("error" in refused, true);
  if (!("error" in refused)) return;
  assert.equal(refused.status, 400);
  assert.match(refused.error, /introuvable/);

  assert.throws(
    () =>
      parseCreationConfig(
        "vocabulaire",
        vocabWith([
          { id: foreignId, label: "lune" },
          { id: chat.id, label: "minou" },
        ]),
        accessFromRows(teacher, [{ id: foreignId, ownerUserId: other }]),
        teacherFicheEntitlements(true),
      ),
    /introuvable/,
  );

  const saved = await createTeacherCreation(
    repo,
    teacher,
    {
      tool: "vocabulaire",
      name: "Lune",
      config: vocabWith([
        { id: missingId, label: "lune" },
        { id: chat.id, label: "minou" },
      ]),
    },
    loader,
    teacherFicheEntitlements(true),
  );
  assert.equal("creation" in saved, true);
  if (!("creation" in saved)) return;
  const copy = await duplicateTeacherCreation(
    repo,
    teacher,
    BigInt(saved.creation.id),
    loader,
    teacherFicheEntitlements(true),
  );
  assert.equal("creation" in copy, true);
  if (!("creation" in copy) || !isVocabConfig(copy.creation.config)) return;
  assert.deepEqual(copy.creation.config.words[0], { id: missingId, label: "lune" });

  const listed = await listTeacherCreations(repo, teacher, "vocabulaire", loader);
  assert.equal("creations" in listed, true);
  if (!("creations" in listed)) return;
  assert.equal(
    listed.creations.every((item) => item.invalid === false),
    true,
  );

  const sheet = generateVocabSheet({
    templateId: "ecrire-le-mot",
    themeId: "animaux",
    script: "capitales",
    seed: 1,
    words: [
      { id: missingId, label: "lune", removed: true },
      { id: chat.id, label: "minou" },
    ],
    entitlements: atelierFicheEntitlements(true),
  });
  assert.equal(sheet.cards[0]?.label, "lune");
  assert.equal(sheet.cards[0]?.formatted, "LUNE");
  assert.equal(sheet.cards[0]?.imageRemoved, true);
  const pdf = Buffer.from(buildVocabPdf(sheet, "eleve")).toString("latin1");
  assert.equal(pdf.includes("Image retir") || pdf.includes(REMOVED_IMAGE_LABEL), true);
  assert.equal(REMOVED_IMAGE_LABEL, "Image retirée");

  const gallery = readFileSync("components/teacher/mes-images.tsx", "utf8");
  assert.match(gallery, /Mes images/);
  assert.match(gallery, /Ajouter une image/);
  assert.match(gallery, /Supprimer cette image \?/);
  const migration = readFileSync("prisma/migrations/20261018_teacher_images/migration.sql", "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS `teacher_images`/);
  assert.match(migration, /`id` VARCHAR\(40\) NOT NULL/);
  assert.match(migration, /`owner_user_id` BIGINT UNSIGNED NOT NULL/);
  assert.match(migration, /`extension` VARCHAR\(8\)/);
  assert.match(migration, /`mime_type` VARCHAR\(40\)/);
  assert.match(migration, /`byte_size` INT UNSIGNED/);
  assert.match(migration, /DATETIME\(3\) NOT NULL DEFAULT CURRENT_TIMESTAMP\(3\)/);
  assert.match(migration, /KEY `idx_teacher_images_owner` \(`owner_user_id`, `created_at`\)/);
  assert.match(migration, /REFERENCES `users`\(`id`\) ON DELETE CASCADE/);
  assert.match(migration, /utf8mb4_unicode_ci/);
  const schema = readFileSync("prisma/schema.prisma", "utf8");
  const user = schema.slice(schema.indexOf("model User {"), schema.indexOf("model StudentProfile"));
  assert.match(user, /id\s+BigInt\s+@id @default\(autoincrement\(\)\) @db\.UnsignedBigInt/);
  assert.match(schema, /model TeacherImage \{/);
  assert.match(schema, /ownerUserId BigInt\s+@map\("owner_user_id"\) @db\.UnsignedBigInt/);
});

function vocabWith(words: Array<{ id: string; label: string }>): CreationConfig {
  return {
    version: 1,
    templateId: "relier-image-mot",
    script: "script",
    source: "custom",
    themeId: "animaux",
    seed: 1,
    words,
  };
}

function memoryCreations(): CreationRepository {
  const rows: CreationRow[] = [];
  let next = 1n;
  return {
    async countByOwner(ownerUserId) {
      return rows.filter((row) => row.ownerUserId === ownerUserId).length;
    },
    async listByOwnerAndTool(ownerUserId, tool) {
      return rows.filter((row) => row.ownerUserId === ownerUserId && row.tool === tool);
    },
    async findById(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async insert(input) {
      const now = new Date();
      const row: CreationRow = {
        ...input,
        id: next,
        config: structuredClone(input.config),
        createdAt: now,
        updatedAt: now,
      };
      next += 1n;
      rows.push(row);
      return row;
    },
    async update() {
      throw new Error("inutilisé");
    },
    async delete() {
      throw new Error("inutilisé");
    },
  };
}

function memoryImages(): {
  repo: TeacherImageRepository;
  files: TeacherImageFiles;
  stored: Map<string, Uint8Array>;
  writes: string[];
} {
  const rows: TeacherImageRow[] = [];
  const stored = new Map<string, Uint8Array>();
  const writes: string[] = [];
  const repo: TeacherImageRepository & { rows: TeacherImageRow[] } = {
    rows,
    async countByOwner(ownerUserId) {
      return rows.filter((row) => row.ownerUserId === ownerUserId).length;
    },
    async listByOwner(ownerUserId) {
      return rows.filter((row) => row.ownerUserId === ownerUserId);
    },
    async findById(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async insert(input) {
      const row: TeacherImageRow = { ...input, createdAt: new Date() };
      rows.push(row);
      return row;
    },
    async delete(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
  };
  return {
    repo,
    stored,
    writes,
    files: {
      async write(fileName, bytes) {
        if (!/^perso-[0-9a-f]{32}\.(png|jpg|webp)$/.test(fileName)) {
          throw new Error("Cette image est introuvable.");
        }
        writes.push(fileName);
        stored.set(fileName, bytes);
      },
      async read(fileName) {
        const bytes = stored.get(fileName);
        return bytes ? new Uint8Array(bytes) : null;
      },
      async remove(fileName) {
        stored.delete(fileName);
      },
    },
  };
}

function repoRows(repo: TeacherImageRepository): TeacherImageRow[] {
  return (repo as TeacherImageRepository & { rows: TeacherImageRow[] }).rows;
}

function imageRow(index: number, ownerUserId: bigint): TeacherImageRow {
  return {
    id: `perso-${index.toString(16).padStart(32, "0")}`,
    ownerUserId,
    extension: "png",
    mimeType: "image/png",
    byteSize: 24,
    createdAt: new Date(index),
  };
}

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function jpegHeader(width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    0x00,
    0x00,
    0x01,
    0x00,
    0x01,
    0x00,
    0x00,
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01,
    0x01,
    0x11,
    0xff,
    0xd9,
  ]);
}

function webpVp8x(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 255;
  bytes[25] = (w >> 8) & 255;
  bytes[26] = (w >> 16) & 255;
  bytes[27] = h & 255;
  bytes[28] = (h >> 8) & 255;
  bytes[29] = (h >> 16) & 255;
  return bytes;
}

function webpVp8(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20], 8);
  new DataView(bytes.buffer).setUint32(16, 10, true);
  bytes[23] = 0x9d;
  bytes[24] = 0x01;
  bytes[25] = 0x2a;
  new DataView(bytes.buffer).setUint16(26, width & 0x3fff, true);
  new DataView(bytes.buffer).setUint16(28, height & 0x3fff, true);
  return bytes;
}

function webpVp8l(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(25);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c], 8);
  new DataView(bytes.buffer).setUint32(16, 5, true);
  const w = width - 1;
  const h = height - 1;
  bytes[20] = 0x2f;
  bytes[21] = w & 255;
  bytes[22] = ((w >> 8) & 0x3f) | ((h & 0x03) << 6);
  bytes[23] = (h >> 2) & 255;
  bytes[24] = (h >> 10) & 0x0f;
  return bytes;
}

function validPng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(height * (1 + width * 3), 0);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function crc32(buffer: Buffer): number {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return ~crc >>> 0;
}
