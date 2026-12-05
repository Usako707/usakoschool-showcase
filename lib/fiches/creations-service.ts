import {
  FicheError,
  teacherFicheEntitlements,
  type TeacherFicheEntitlements,
} from "@/lib/fiches/access";
import {
  MAX_CREATIONS_PER_TEACHER,
  duplicateCreationName,
  isFicheTool,
  parseCreationConfig,
  parseCreationName,
  type CreationConfig,
  type FicheTool,
  type TeacherCreation,
  type TeacherCreationListItem,
} from "@/lib/fiches/creations";
import {
  REJECT_TEACHER_IMAGES,
  collectTeacherImageIds,
  type TeacherImageAccess,
  type TeacherImageAccessLoader,
} from "@/lib/teacher-images/format";

export type CreationRow = {
  id: bigint;
  ownerUserId: bigint;
  tool: FicheTool;
  name: string;
  config: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export type CreationRepository = {
  countByOwner(ownerUserId: bigint): Promise<number>;
  listByOwnerAndTool(ownerUserId: bigint, tool: FicheTool): Promise<CreationRow[]>;
  findById(id: bigint): Promise<CreationRow | null>;
  insert(input: {
    ownerUserId: bigint;
    tool: FicheTool;
    name: string;
    config: CreationConfig;
  }): Promise<CreationRow>;
  update(id: bigint, input: { name: string; config: CreationConfig }): Promise<CreationRow>;
  delete(id: bigint): Promise<void>;
};

type Failure = { error: string; status: number };

function fail(error: unknown, fallback: string): Failure {
  if (error instanceof FicheError) {
    return { error: error.message, status: 400 };
  }
  return { error: fallback, status: 500 };
}

function toCreation(row: CreationRow, config: CreationConfig): TeacherCreation {
  return {
    id: row.id.toString(),
    tool: row.tool,
    name: row.name,
    config,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// La liste sert à rouvrir une création : on vérifie seulement sa forme. Le droit Premium
// est contrôlé à chaque enregistrement, duplication et export PDF, pas à la lecture,
// pour qu'une création Premium reste visible après la fin d'un abonnement.
const STRUCTURE_ONLY = teacherFicheEntitlements(true);

const PREMIUM_NEEDED_MESSAGE =
  "Cette création utilise un modèle ou une option Premium. Elle reste visible, mais il faut un abonnement Premium actif pour {action}.";

/**
 * Valide une création avec les droits réels. Si elle n'est refusée que parce que le
 * compte n'a plus Premium, le message le dit clairement au lieu d'un refus vague.
 */
function parseForSave(
  tool: FicheTool,
  config: unknown,
  access: TeacherImageAccess,
  entitlements: TeacherFicheEntitlements,
  action: string,
): CreationConfig {
  try {
    return parseCreationConfig(tool, config, access, entitlements);
  } catch (error) {
    if (error instanceof FicheError && !entitlements.premium) {
      let validWithPremium = true;
      try {
        parseCreationConfig(tool, config, access, STRUCTURE_ONLY);
      } catch {
        validWithPremium = false;
      }
      if (validWithPremium) {
        throw new FicheError(PREMIUM_NEEDED_MESSAGE.replace("{action}", action));
      }
    }
    throw error;
  }
}

function toListItem(row: CreationRow, access: TeacherImageAccess): TeacherCreationListItem {
  try {
    return {
      ...toCreation(row, parseCreationConfig(row.tool, row.config, access, STRUCTURE_ONLY)),
      invalid: false,
    };
  } catch {
    return {
      id: row.id.toString(),
      tool: row.tool,
      name: row.name,
      config: null,
      invalid: true,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

async function ownedRow(
  repo: CreationRepository,
  userId: bigint,
  id: bigint,
): Promise<CreationRow | Failure> {
  const row = await repo.findById(id);
  if (!row || row.ownerUserId !== userId) {
    return { error: "Cette création est introuvable.", status: 404 };
  }
  return row;
}

export async function listTeacherCreations(
  repo: CreationRepository,
  userId: bigint,
  tool: unknown,
  loadImages?: TeacherImageAccessLoader,
): Promise<{ creations: TeacherCreationListItem[] } | Failure> {
  if (!isFicheTool(tool)) {
    return { error: "Cet outil est inconnu.", status: 400 };
  }
  const rows = await repo.listByOwnerAndTool(userId, tool);
  const access = await imageAccess(
    loadImages,
    rows.flatMap((row) => collectTeacherImageIds(row.config)),
  );
  return { creations: rows.map((row) => toListItem(row, access)) };
}

export async function createTeacherCreation(
  repo: CreationRepository,
  userId: bigint,
  raw: unknown,
  loadImages?: TeacherImageAccessLoader,
  // Droit Premium réel de la personne, calculé côté serveur. Sans précision : gratuit.
  entitlements: TeacherFicheEntitlements = teacherFicheEntitlements(),
): Promise<{ creation: TeacherCreation } | Failure> {
  try {
    const body = asBody(raw);
    if (!isFicheTool(body.tool)) {
      return { error: "Cet outil est inconnu.", status: 400 };
    }
    const name = parseCreationName(body.name);
    const access = await imageAccess(loadImages, collectTeacherImageIds(raw));
    const config = parseForSave(body.tool, body.config, access, entitlements, "l'enregistrer");
    const count = await repo.countByOwner(userId);
    if (count >= MAX_CREATIONS_PER_TEACHER) {
      return {
        error: "Tu as déjà 40 créations. Supprime-en une pour continuer.",
        status: 400,
      };
    }
    const row = await repo.insert({
      ownerUserId: userId,
      tool: body.tool,
      name,
      config,
    });
    return { creation: toCreation(row, config) };
  } catch (error) {
    return fail(error, "La création n'a pas pu être enregistrée.");
  }
}

export async function updateTeacherCreation(
  repo: CreationRepository,
  userId: bigint,
  id: bigint,
  raw: unknown,
  loadImages?: TeacherImageAccessLoader,
  entitlements: TeacherFicheEntitlements = teacherFicheEntitlements(),
): Promise<{ creation: TeacherCreation } | Failure> {
  const existing = await ownedRow(repo, userId, id);
  if ("error" in existing) {
    return existing;
  }
  try {
    const body = asBody(raw);
    const name = parseCreationName(body.name);
    const access = await imageAccess(loadImages, collectTeacherImageIds(body.config));
    const config = parseForSave(
      existing.tool,
      body.config,
      access,
      entitlements,
      "la modifier ou la renommer",
    );
    const row = await repo.update(id, { name, config });
    return { creation: toCreation(row, config) };
  } catch (error) {
    return fail(error, "La création n'a pas pu être modifiée.");
  }
}

export async function duplicateTeacherCreation(
  repo: CreationRepository,
  userId: bigint,
  id: bigint,
  loadImages?: TeacherImageAccessLoader,
  entitlements: TeacherFicheEntitlements = teacherFicheEntitlements(),
): Promise<{ creation: TeacherCreation } | Failure> {
  const existing = await ownedRow(repo, userId, id);
  if ("error" in existing) {
    return existing;
  }
  try {
    const access = await imageAccess(loadImages, collectTeacherImageIds(existing.config));
    const config = parseForSave(
      existing.tool,
      existing.config,
      access,
      entitlements,
      "la dupliquer",
    );
    const count = await repo.countByOwner(userId);
    if (count >= MAX_CREATIONS_PER_TEACHER) {
      return {
        error: "Tu as déjà 40 créations. Supprime-en une pour continuer.",
        status: 400,
      };
    }
    const row = await repo.insert({
      ownerUserId: userId,
      tool: existing.tool,
      name: duplicateCreationName(existing.name),
      config,
    });
    return { creation: toCreation(row, config) };
  } catch (error) {
    return fail(error, "La création n'a pas pu être dupliquée.");
  }
}

export async function deleteTeacherCreation(
  repo: CreationRepository,
  userId: bigint,
  id: bigint,
): Promise<{ ok: true } | Failure> {
  const existing = await ownedRow(repo, userId, id);
  if ("error" in existing) {
    return existing;
  }
  await repo.delete(id);
  return { ok: true };
}

async function imageAccess(
  loadImages: TeacherImageAccessLoader | undefined,
  ids: readonly string[],
): Promise<TeacherImageAccess> {
  if (!loadImages) {
    return REJECT_TEACHER_IMAGES;
  }
  return loadImages(ids);
}

function asBody(raw: unknown): { tool?: unknown; name?: unknown; config?: unknown } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new FicheError("La configuration est incomplète.");
  }
  return raw as { tool?: unknown; name?: unknown; config?: unknown };
}
