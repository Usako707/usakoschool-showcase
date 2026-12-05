// Garde-fous de taille côté serveur.
// proxy.ts tronque les corps au-delà de proxyClientMaxBodySize (12 Mo), sauf
// pour /api/admin/pdf-prets qui ne passe pas par le proxy. Chaque route qui lit
// un corps le plafonne donc elle-même, en flux : un envoi sans Content-Length
// (chunked) ne peut pas contourner la limite.

export const DEFAULT_USER_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** Plafond des envois admin de PDF prêts : 80 Mo de PDF + 4 aperçus de 5 Mo + marge. */
export const ADMIN_READY_PDF_MAX_BODY_BYTES = 105 * 1024 * 1024;

/** Vrai si l'en-tête Content-Length annonce un corps plus gros que `maxBytes`. */
export function exceedsDeclaredBodySize(request: Request, maxBytes: number): boolean {
  const raw = request.headers.get("content-length");
  if (!raw) return false;
  const declared = Number.parseInt(raw, 10);
  return Number.isFinite(declared) && declared > maxBytes;
}

export type BodyReadResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "too_large" | "unreadable" };

/**
 * Lit le corps en flux et s'arrête dès que `maxBytes` est dépassé.
 * Ne garde jamais plus de `maxBytes` octets en mémoire.
 */
export async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<BodyReadResult> {
  if (exceedsDeclaredBodySize(request, maxBytes)) {
    return { ok: false, reason: "too_large" };
  }
  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "unreadable" };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

export type JsonBodyResult =
  | { ok: true; data: unknown }
  | { ok: false; reason: "too_large" | "unreadable" };

/** JSON plafonné. `data` vaut null si le corps n'est pas du JSON valide. */
export async function readJsonWithLimit(
  request: Request,
  maxBytes: number,
): Promise<JsonBodyResult> {
  const body = await readBodyWithLimit(request, maxBytes);
  if (!body.ok) return body;
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(body.bytes)) as unknown };
  } catch {
    return { ok: true, data: null };
  }
}

export type FormBodyResult =
  | { ok: true; form: FormData }
  | { ok: false; reason: "too_large" | "unreadable" };

/** FormData (multipart ou urlencoded) plafonné. */
export async function readFormDataWithLimit(
  request: Request,
  maxBytes: number,
): Promise<FormBodyResult> {
  const body = await readBodyWithLimit(request, maxBytes);
  if (!body.ok) return body;
  try {
    const copy = new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": request.headers.get("content-type") ?? "" },
      body: body.bytes as BodyInit,
    });
    return { ok: true, form: await copy.formData() };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

export const BODY_TOO_LARGE_MESSAGE = "Requête trop volumineuse.";

/** Plafond par défaut des petits corps JSON (formulaires, actions admin). */
export const SMALL_JSON_MAX_BYTES = 64 * 1024;

/** Plafond des corps JSON des routes d'API (réglages, formulaires, listes). */
export const API_JSON_MAX_BYTES = 256 * 1024;

/** JSON plafonné à `maxBytes`, ou null si trop gros, illisible ou invalide. */
export async function readJsonOrNull(
  request: Request,
  maxBytes = SMALL_JSON_MAX_BYTES,
): Promise<unknown> {
  const read = await readJsonWithLimit(request, maxBytes);
  return read.ok ? read.data : null;
}
