import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { FicheError, teacherFicheEntitlements } from "../../lib/fiches/access";
import { REJECT_TEACHER_IMAGES } from "../../lib/teacher-images/format";
import {
  duplicateCreationName,
  isGommetteConfig,
  isProgressConfig,
  isVocabConfig,
  MAX_CREATIONS_PER_TEACHER,
  parseCreationConfig,
  parseCreationName,
  type CreationConfig,
  type FicheTool,
} from "../../lib/fiches/creations";
import {
  createTeacherCreation,
  deleteTeacherCreation,
  duplicateTeacherCreation,
  listTeacherCreations,
  updateTeacherCreation,
  type CreationRepository,
  type CreationRow,
} from "../../lib/fiches/creations-service";
import { VOCAB_THEMES } from "../../lib/vocabulaire/themes";
import { DEFAULT_SKILLS } from "../../lib/progres/templates";

const teacher = 7n;
const other = 8n;
const PREMIUM = teacherFicheEntitlements(true);
const FREE = teacherFicheEntitlements(false);
const chat = VOCAB_THEMES[0].words[0];
const chien = VOCAB_THEMES[0].words[2];

function memoryRepo(): CreationRepository {
  const rows: CreationRow[] = [];
  let next = 1n;
  let clock = 0;
  const now = () => {
    clock += 1000;
    return new Date(clock);
  };
  return {
    async countByOwner(ownerUserId) {
      return rows.filter((row) => row.ownerUserId === ownerUserId).length;
    },
    async listByOwnerAndTool(ownerUserId, tool) {
      return rows
        .filter((row) => row.ownerUserId === ownerUserId && row.tool === tool)
        .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime());
    },
    async findById(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async insert(input) {
      const createdAt = now();
      const row: CreationRow = {
        ...input,
        id: next,
        config: structuredClone(input.config),
        createdAt,
        updatedAt: createdAt,
      };
      next += 1n;
      rows.push(row);
      return row;
    },
    async update(id, input) {
      const row = rows.find((item) => item.id === id);
      if (!row) {
        throw new Error("missing");
      }
      row.name = input.name;
      row.config = structuredClone(input.config);
      row.updatedAt = now();
      return row;
    },
    async delete(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) {
        rows.splice(index, 1);
      }
    },
  };
}

function vocabConfig(source: "theme" | "custom" = "theme"): CreationConfig {
  return {
    version: 1,
    templateId: "relier-image-mot",
    script: "script",
    source,
    themeId: "animaux",
    seed: 1,
    words:
      source === "custom"
        ? [
            { id: chat.id, label: "minou" },
            { id: chien.id, label: "chien" },
          ]
        : [],
  };
}

function gommetteConfig(): CreationConfig {
  return {
    version: 1,
    templateId: "compter-gommettes",
    levelId: "MS",
    seed: 2,
    source: "custom",
    choices: {
      kind: "counts",
      items: [
        { count: 1, imageId: chat.id },
        { count: 4, imageId: null },
      ],
    },
  };
}

function progressConfig(): CreationConfig {
  return {
    version: 1,
    templateId: "classe-cases",
    title: "Suivi de la classe",
    className: "Les loups",
    studentName: "",
    skillsText: DEFAULT_SKILLS.join("\n"),
    namesText: "Lina\nNoah",
    studentCount: 10,
    periodCount: 3,
  };
}

test("les noms et les trois configurations sont validés", () => {
  assert.equal(parseCreationName("  Mes animaux  "), "Mes animaux");
  assert.throws(() => parseCreationName("a"), FicheError);
  assert.equal(duplicateCreationName("Animaux").startsWith("Copie de "), true);

  const vocab = parseCreationConfig(
    "vocabulaire",
    vocabConfig("custom"),
    REJECT_TEACHER_IMAGES,
    PREMIUM,
  );
  const math = parseCreationConfig("gommettes", gommetteConfig(), REJECT_TEACHER_IMAGES, PREMIUM);
  const progress = parseCreationConfig("progres", progressConfig());
  assert.equal(isVocabConfig(vocab), true);
  assert.equal(isGommetteConfig(math), true);
  assert.equal(isProgressConfig(progress), true);
  if (isVocabConfig(vocab)) {
    assert.equal(vocab.words[0]?.label, "minou");
  }
});

test("le partage vers les ressources est refusé", () => {
  assert.throws(
    () => parseCreationConfig("vocabulaire", { ...vocabConfig(), share: true }),
    /partage/,
  );
  assert.throws(
    () => parseCreationConfig("progres", { ...progressConfig(), resourceId: "12" }),
    /partage/,
  );
});

test("une enseignante enregistre, retrouve, modifie, duplique et supprime ses créations", async () => {
  const repo = memoryRepo();
  const created = await createTeacherCreation(repo, teacher, {
    tool: "vocabulaire",
    name: "Animaux de la classe",
    config: vocabConfig(),
  });
  assert.equal("creation" in created, true);
  if (!("creation" in created)) return;

  const listed = await listTeacherCreations(repo, teacher, "vocabulaire");
  assert.equal("creations" in listed, true);
  if (!("creations" in listed)) return;
  assert.equal(listed.creations.length, 1);
  assert.equal(listed.creations[0]?.name, "Animaux de la classe");

  const hidden = await listTeacherCreations(repo, other, "vocabulaire");
  if (!("creations" in hidden)) return;
  assert.equal(hidden.creations.length, 0);

  const updated = await updateTeacherCreation(
    repo,
    teacher,
    BigInt(created.creation.id),
    {
      name: "Animaux modifiés",
      config: vocabConfig("custom"),
    },
    undefined,
    PREMIUM,
  );
  assert.equal("creation" in updated, true);
  if (!("creation" in updated) || !isVocabConfig(updated.creation.config)) return;
  assert.equal(updated.creation.name, "Animaux modifiés");
  assert.equal(updated.creation.config.source, "custom");

  const stranger = await updateTeacherCreation(repo, other, BigInt(created.creation.id), {
    name: "Vol",
    config: vocabConfig(),
  });
  assert.equal("error" in stranger && stranger.status, 404);

  const copy = await duplicateTeacherCreation(
    repo,
    teacher,
    BigInt(created.creation.id),
    undefined,
    PREMIUM,
  );
  assert.equal("creation" in copy, true);
  if (!("creation" in copy)) return;
  assert.equal(copy.creation.name, "Copie de Animaux modifiés");
  assert.notEqual(copy.creation.id, created.creation.id);

  const removed = await deleteTeacherCreation(repo, teacher, BigInt(copy.creation.id));
  assert.deepEqual(removed, { ok: true });
  const denied = await deleteTeacherCreation(repo, other, BigInt(created.creation.id));
  assert.equal("error" in denied && denied.status, 404);

  const after = await listTeacherCreations(repo, teacher, "vocabulaire");
  if (!("creations" in after)) return;
  assert.equal(after.creations.length, 1);
  assert.equal(after.creations[0]?.id, created.creation.id);
});

test("gommettes et progrès s'enregistrent dans leur propre liste", async () => {
  const repo = memoryRepo();
  await createTeacherCreation(
    repo,
    teacher,
    {
      tool: "gommettes",
      name: "Dominos de Lina",
      config: gommetteConfig(),
    },
    undefined,
    PREMIUM,
  );
  await createTeacherCreation(repo, teacher, {
    tool: "progres",
    name: "Suivi loups",
    config: progressConfig(),
  });
  const math = await listTeacherCreations(repo, teacher, "gommettes");
  const progress = await listTeacherCreations(repo, teacher, "progres");
  const vocab = await listTeacherCreations(repo, teacher, "vocabulaire");
  if (!("creations" in math) || !("creations" in progress) || !("creations" in vocab)) return;
  assert.equal(math.creations.length, 1);
  assert.equal(progress.creations.length, 1);
  assert.equal(vocab.creations.length, 0);
  assert.equal(math.creations[0]?.config && isGommetteConfig(math.creations[0].config), true);
});

test("la limite de créations est respectée", async () => {
  const repo = memoryRepo();
  for (let index = 0; index < MAX_CREATIONS_PER_TEACHER; index += 1) {
    const result = await createTeacherCreation(repo, teacher, {
      tool: "progres",
      name: `Suivi ${index + 10}`,
      config: progressConfig(),
    });
    assert.equal("creation" in result, true);
  }
  const blocked = await createTeacherCreation(repo, teacher, {
    tool: "progres",
    name: "Une de trop",
    config: progressConfig(),
  });
  assert.equal("error" in blocked, true);
});

test("la migration dépend des utilisateurs et ne partage rien", () => {
  const sql = readFileSync(
    "prisma/migrations/20261016_teacher_fiche_creations/migration.sql",
    "utf8",
  );
  assert.match(sql, /CREATE TABLE `teacher_creations`/);
  assert.match(sql, /REFERENCES `users`\(`id`\)/);
  assert.match(sql, /owner_user_id/);
  assert.equal(sql.includes("resource_shares"), false);
  assert.equal(sql.includes("ENABLE ROW LEVEL SECURITY"), false);
  const header = readFileSync("components/navigation/site-header.tsx", "utf8");
  const activeClasses = header
    .split("\n")
    .filter((line) => line.includes("/teacher/classes") && !line.trim().startsWith("//"));
  assert.deepEqual(activeClasses, []);
});

test("les outils restent séparés dans le type", () => {
  const tools: FicheTool[] = ["vocabulaire", "gommettes", "progres", "emploi_du_temps"];
  assert.deepEqual(tools, ["vocabulaire", "gommettes", "progres", "emploi_du_temps"]);
});

test("sans Premium, le serveur refuse d'enregistrer un contenu Premium", async () => {
  const repo = memoryRepo();
  const custom = await createTeacherCreation(
    repo,
    teacher,
    { tool: "vocabulaire", name: "Mes mots", config: vocabConfig("custom") },
    undefined,
    FREE,
  );
  assert.equal("error" in custom && custom.status, 400);
  assert.match("error" in custom ? custom.error : "", /Premium actif pour l'enregistrer/);
  const customMath = await createTeacherCreation(
    repo,
    teacher,
    { tool: "gommettes", name: "Mes gommettes", config: gommetteConfig() },
    undefined,
    FREE,
  );
  assert.equal("error" in customMath && customMath.status, 400);
  // Sans droit précisé, c'est le cas gratuit.
  const byDefault = await createTeacherCreation(repo, teacher, {
    tool: "vocabulaire",
    name: "Mes mots",
    config: vocabConfig("custom"),
  });
  assert.equal("error" in byDefault, true);
  // Le modèle gratuit reste enregistrable sans Premium.
  const free = await createTeacherCreation(
    repo,
    teacher,
    { tool: "vocabulaire", name: "Animaux gratuits", config: vocabConfig() },
    undefined,
    FREE,
  );
  assert.equal("creation" in free, true);
});

test("sans Premium, on ne peut ni passer en personnalisé ni dupliquer du Premium", async () => {
  const repo = memoryRepo();
  const saved = await createTeacherCreation(
    repo,
    teacher,
    { tool: "vocabulaire", name: "Mes mots", config: vocabConfig("custom") },
    undefined,
    PREMIUM,
  );
  assert.equal("creation" in saved, true);
  if (!("creation" in saved)) return;
  const id = BigInt(saved.creation.id);

  // Abonnement terminé : la création reste visible dans la liste.
  const listed = await listTeacherCreations(repo, teacher, "vocabulaire");
  assert.equal("creations" in listed && listed.creations[0]?.invalid, false);

  const copy = await duplicateTeacherCreation(repo, teacher, id, undefined, FREE);
  assert.equal("error" in copy && copy.status, 400);
  assert.match("error" in copy ? copy.error : "", /abonnement Premium actif pour la dupliquer/);
  const edited = await updateTeacherCreation(
    repo,
    teacher,
    id,
    { name: "Encore", config: vocabConfig("custom") },
    undefined,
    FREE,
  );
  assert.equal("error" in edited && edited.status, 400);
  assert.match(
    "error" in edited ? edited.error : "",
    /abonnement Premium actif pour la modifier ou la renommer/,
  );
  const toFree = await updateTeacherCreation(
    repo,
    teacher,
    id,
    { name: "Gratuit", config: vocabConfig() },
    undefined,
    FREE,
  );
  assert.equal("creation" in toFree, true);
});
