import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import {
  FREE_UPLOAD_QUOTA_BYTES,
  PREMIUM_UPLOAD_QUOTA_BYTES,
  countedLexiconAssetUrls,
  earliestOwner,
  evaluateUploadQuota,
  formatByteSize,
  isCatalogueQuotaUrl,
  isVerificationUploadPurpose,
  planBackfill,
  quotaBytesForAccount,
  resolveUploadQuotaBytes,
  shouldCountLexiconAsset,
  shouldDropCatalogueLedgerRow,
  storageGaugeHint,
  storageGaugeLabel,
  uniqueCountedUrls,
  uploadQuotaRefusalMessage,
  type FileClaim,
} from "../../lib/upload-quota";

const MO = 1024 * 1024;

test("le quota gratuit fait 50 Mo et le plafond Premium 1 Go", () => {
  assert.equal(FREE_UPLOAD_QUOTA_BYTES, 50 * MO);
  assert.equal(PREMIUM_UPLOAD_QUOTA_BYTES, 1024 * MO);
  assert.equal(formatByteSize(FREE_UPLOAD_QUOTA_BYTES), "50 Mo");
  assert.equal(formatByteSize(PREMIUM_UPLOAD_QUOTA_BYTES), "1 Go");
  assert.equal(resolveUploadQuotaBytes(null), FREE_UPLOAD_QUOTA_BYTES);
  assert.equal(resolveUploadQuotaBytes(undefined), FREE_UPLOAD_QUOTA_BYTES);
  assert.equal(resolveUploadQuotaBytes(PREMIUM_UPLOAD_QUOTA_BYTES), PREMIUM_UPLOAD_QUOTA_BYTES);
  assert.equal(
    resolveUploadQuotaBytes(BigInt(PREMIUM_UPLOAD_QUOTA_BYTES)),
    PREMIUM_UPLOAD_QUOTA_BYTES,
  );
});

test("le quota suit l'abonnement Premium, et revient à 50 Mo après résiliation", () => {
  assert.equal(quotaBytesForAccount(null, true), PREMIUM_UPLOAD_QUOTA_BYTES);
  assert.equal(quotaBytesForAccount(FREE_UPLOAD_QUOTA_BYTES, true), PREMIUM_UPLOAD_QUOTA_BYTES);
  assert.equal(quotaBytesForAccount(PREMIUM_UPLOAD_QUOTA_BYTES, false), FREE_UPLOAD_QUOTA_BYTES);
  assert.equal(quotaBytesForAccount(FREE_UPLOAD_QUOTA_BYTES, false), FREE_UPLOAD_QUOTA_BYTES);
});

test("la jauge s'affiche en francais, avec une virgule", () => {
  const used = Math.round(12.4 * MO);
  assert.equal(formatByteSize(used), "12,4 Mo");
  assert.equal(storageGaugeLabel(used, FREE_UPLOAD_QUOTA_BYTES), "12,4 Mo sur 50 Mo");
  assert.equal(storageGaugeLabel(0, FREE_UPLOAD_QUOTA_BYTES), "0 Mo sur 50 Mo");
  assert.equal(storageGaugeLabel(200 * MO, PREMIUM_UPLOAD_QUOTA_BYTES), "200 Mo sur 1 Go");
  assert.equal(storageGaugeHint(used, FREE_UPLOAD_QUOTA_BYTES), null);
  assert.match(storageGaugeHint(FREE_UPLOAD_QUOTA_BYTES, FREE_UPLOAD_QUOTA_BYTES) ?? "", /Premium/);
  assert.equal(
    storageGaugeHint(PREMIUM_UPLOAD_QUOTA_BYTES, PREMIUM_UPLOAD_QUOTA_BYTES),
    "Limite atteinte.",
  );
});

test("un envoi qui depasse le plafond est refuse, les fichiers deja la restent", () => {
  const quota = FREE_UPLOAD_QUOTA_BYTES;
  assert.equal(evaluateUploadQuota(quota - MO, MO, quota).ok, true);
  assert.equal(evaluateUploadQuota(quota, 1, quota).ok, false);
  assert.equal(evaluateUploadQuota(quota - 10, 11, quota).ok, false);

  const refused = evaluateUploadQuota(quota, MO, quota);
  assert.equal(refused.ok, false);
  if (refused.ok) {
    return;
  }

  assert.equal(refused.status, 413);
  assert.equal(refused.code, "UPLOAD_QUOTA_EXCEEDED");
  assert.match(refused.error, /50 Mo/);
  assert.match(refused.error, /Premium/);
  assert.match(refused.error, /1 Go/);
  assert.match(refused.error, /restent disponibles/);
  assert.equal(refused.error.includes("supprim"), false);
  assert.equal(uploadQuotaRefusalMessage(PREMIUM_UPLOAD_QUOTA_BYTES).includes("1 Go"), true);
});

test("les fichiers existants sont comptes une seule fois, chez le premier proprietaire", () => {
  const teacher = 2n;
  const catalogue = 1n;
  const shared = "private://resources/2026/01/chat.png";
  const own = "private://resources/2026/10/fiche.pdf";
  const gallery = "/assets/packs/animaux/chat.png";
  const legacy = "/uploads/resources/2024/01/vieux.pdf";
  const when = (day: string) => new Date(`${day}T00:00:00.000Z`);

  const claims = new Map<string, FileClaim[]>([
    [
      shared,
      [
        { fileUrl: shared, ownerUserId: teacher, createdAt: when("2026-10-02") },
        { fileUrl: shared, ownerUserId: catalogue, createdAt: when("2026-01-01") },
      ],
    ],
    [own, [{ fileUrl: own, ownerUserId: teacher, createdAt: when("2026-10-03") }]],
    [
      legacy,
      [
        { fileUrl: legacy, ownerUserId: 9n, createdAt: when("2024-01-01") },
        { fileUrl: legacy, ownerUserId: 4n, createdAt: when("2024-01-01") },
      ],
    ],
  ]);

  const inserts = planBackfill({
    candidateUrls: [shared, own, gallery, shared, "https://exemple.test/a.png", legacy],
    knownUrls: new Set<string>(),
    claimsByUrl: claims,
    sizes: new Map([
      [shared, 5000],
      [own, 8000],
      [gallery, 99999],
      [legacy, 1200],
    ]),
  });

  assert.deepEqual(
    inserts.map((row) => [row.fileUrl, row.ownerUserId, row.byteSize]),
    [
      [shared, catalogue, 5000],
      [own, teacher, 8000],
      [legacy, 4n, 1200],
    ],
  );

  const alreadyKnown = planBackfill({
    candidateUrls: [shared, own],
    knownUrls: new Set([own]),
    claimsByUrl: claims,
    sizes: new Map([
      [shared, 5000],
      [own, 8000],
    ]),
  });
  assert.deepEqual(
    alreadyKnown.map((row) => row.fileUrl),
    [shared],
  );

  const missingFile = planBackfill({
    candidateUrls: [own],
    knownUrls: new Set<string>(),
    claimsByUrl: claims,
    sizes: new Map([[own, 0]]),
  });
  assert.deepEqual(missingFile, []);
  assert.deepEqual(uniqueCountedUrls([gallery, own, own]), [own]);
  assert.equal(earliestOwner([]), null);
});

test("la migration de quota passe apres les images maitresse", () => {
  const folders = readdirSync("prisma/migrations").filter((name) => !name.startsWith("."));
  const images = "20261018_teacher_images";
  const quota = "20261026_teacher_upload_quota";
  assert.equal(folders.includes(images), true);
  assert.equal(folders.includes(quota), true);
  assert.equal(quota > images, true);

  const migration = readFileSync(`prisma/migrations/${quota}/migration.sql`, "utf8");
  assert.match(
    migration,
    /ADD COLUMN `upload_quota_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 52428800/,
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS `teacher_stored_uploads`/);
  assert.match(migration, /1073741824/);
  assert.equal(migration.toLowerCase().includes("stripe"), false);

  const schema = readFileSync("prisma/schema.prisma", "utf8");
  assert.match(schema, /uploadQuotaBytes\s+BigInt\s+@default\(52428800\)/);
  assert.match(schema, /model TeacherStoredUpload/);

  const sources = [
    migration,
    schema,
    readFileSync("lib/upload-quota.ts", "utf8"),
    readFileSync("lib/upload-quota-store.ts", "utf8"),
    readFileSync("components/teacher/storage-gauge.tsx", "utf8"),
    readFileSync("app/api/teacher/quota/route.ts", "utf8"),
    readFileSync("lib/teacher-storage-events.ts", "utf8"),
  ];
  for (const source of sources) {
    assert.equal(source.includes("\u2014"), false);
    assert.equal(source.includes("\u2013"), false);
  }
});

test("le justificatif de verification n'est ni compte ni refuse", () => {
  assert.equal(isVerificationUploadPurpose("verification"), true);
  assert.equal(isVerificationUploadPurpose("resource"), false);
  assert.equal(isVerificationUploadPurpose(null), false);
  assert.equal(isVerificationUploadPurpose(undefined), false);

  const upload = readFileSync("app/api/teacher/resources/upload/route.ts", "utf8");
  const guard = upload.indexOf("if (!verificationProof)");
  const reserveCall = upload.indexOf("await reserveStoredUpload");
  assert.equal(guard >= 0, true);
  assert.equal(reserveCall > guard, true);
  assert.equal(upload.includes('isVerificationUploadPurpose(formData.get("uploadPurpose"))'), true);

  const page = readFileSync("app/(public)/teacher/verification/page.tsx", "utf8");
  assert.equal(page.includes('formData.set("uploadPurpose", "verification")'), true);

  const store = readFileSync("lib/upload-quota-store.ts", "utf8");
  assert.equal(store.includes("proofClaims"), false);
  assert.equal(store.includes("pendingProofSubmittedAt"), false);
  assert.equal(store.includes("dropUnreferencedLedger"), true);
  assert.equal(store.includes("forgetUnreferencedProofUpload"), true);

  const verification = readFileSync("lib/teacher-verification.ts", "utf8");
  assert.equal(verification.includes("forgetUnreferencedProofUpload(params.fileUrl)"), true);
  assert.equal(verification.includes("forgetUnreferencedProofUpload(fileUrl)"), true);

  for (const source of [upload, page, store, verification]) {
    assert.equal(source.includes("\u2014"), false);
    assert.equal(source.includes("\u2013"), false);
  }
});

test("les images des packs prefait ne comptent pas dans le quota", () => {
  const catalogue = "private://resources/2026/10/chat-catalogue.png";
  const personal = "private://resources/2026/11/chien-perso.png";
  const gallery = "/assets/packs/animaux/chat.png";
  const catalogueUrls = new Set([catalogue]);

  assert.equal(isCatalogueQuotaUrl(catalogue, catalogueUrls), true);
  assert.equal(isCatalogueQuotaUrl(` ${catalogue} `, catalogueUrls), true);
  assert.equal(isCatalogueQuotaUrl(personal, catalogueUrls), false);
  assert.equal(isCatalogueQuotaUrl("", catalogueUrls), false);

  assert.equal(
    shouldCountLexiconAsset({
      imageUrl: catalogue,
      isReadyMadePack: true,
      catalogueUrls,
    }),
    false,
  );
  assert.equal(
    shouldCountLexiconAsset({
      imageUrl: catalogue,
      isReadyMadePack: false,
      catalogueUrls,
    }),
    false,
  );
  assert.equal(
    shouldCountLexiconAsset({
      imageUrl: personal,
      isReadyMadePack: false,
      catalogueUrls,
    }),
    true,
  );

  assert.deepEqual(
    countedLexiconAssetUrls(
      [
        { imageUrl: catalogue, isReadyMadePack: true },
        { imageUrl: catalogue, isReadyMadePack: false },
        { imageUrl: personal, isReadyMadePack: false },
        { imageUrl: gallery, isReadyMadePack: false },
      ],
      catalogueUrls,
    ),
    [personal],
  );

  const teacher = 2n;
  const admin = 1n;
  const when = (day: string) => new Date(`${day}T00:00:00.000Z`);
  const inserts = planBackfill({
    candidateUrls: [catalogue, personal],
    knownUrls: new Set<string>(),
    claimsByUrl: new Map([
      [catalogue, [{ fileUrl: catalogue, ownerUserId: admin, createdAt: when("2026-10-02") }]],
      [personal, [{ fileUrl: personal, ownerUserId: teacher, createdAt: when("2026-11-12") }]],
    ]),
    sizes: new Map([
      [catalogue, 9 * MO],
      [personal, 8000],
    ]),
    excludedUrls: catalogueUrls,
  });
  assert.deepEqual(
    inserts.map((row) => [row.fileUrl, row.ownerUserId, row.byteSize]),
    [[personal, teacher, 8000]],
  );

  assert.equal(
    shouldDropCatalogueLedgerRow({
      isCatalogueUrl: true,
      usedByResource: false,
      usedByForumAttachment: false,
    }),
    true,
  );
  assert.equal(
    shouldDropCatalogueLedgerRow({
      isCatalogueUrl: true,
      usedByResource: true,
      usedByForumAttachment: false,
    }),
    false,
  );
  assert.equal(
    shouldDropCatalogueLedgerRow({
      isCatalogueUrl: true,
      usedByResource: false,
      usedByForumAttachment: true,
    }),
    false,
  );
  assert.equal(
    shouldDropCatalogueLedgerRow({
      isCatalogueUrl: false,
      usedByResource: false,
      usedByForumAttachment: false,
    }),
    false,
  );

  const store = readFileSync("lib/upload-quota-store.ts", "utf8");
  assert.equal(store.includes("dropCatalogueOnlyLedger"), true);
  assert.equal(store.includes("isReadyMade: true"), true);
  assert.equal(store.includes("isCatalogueManagedUrl"), true);
  assert.equal(store.includes("shouldCountLexiconAsset"), true);
  assert.equal(store.includes("countedLexiconAssetUrls"), true);
  const syncAt = store.indexOf("async function syncKnownUploads");
  const dropAt = store.indexOf("await dropCatalogueOnlyLedger(tx, userId)");
  const snapshotAt = store.indexOf("return readSnapshot(tx, userId)");
  assert.equal(syncAt >= 0, true);
  assert.equal(dropAt > syncAt, true);
  assert.equal(snapshotAt > dropAt, true);
  assert.equal(store.includes("\u2014"), false);
  assert.equal(store.includes("\u2013"), false);
});
