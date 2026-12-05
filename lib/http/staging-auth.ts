import { NextResponse } from "next/server";

// Protection HTTP Basic du site de test (test.usako.fr).
// Inactive tant que STAGING_BASIC_AUTH_USER ou STAGING_BASIC_AUTH_PASSWORD est vide.
// Utilisée par proxy.ts, et par les routes admin des PDF prêts qui ne passent
// pas par le proxy (leurs gros envois ne doivent pas être tronqués).

const STAGING_BASIC_AUTH_HEADER = 'Basic realm="UsakoSchool test", charset="UTF-8"';

// Lecture dynamique (clé calculée) : le build ne remplace pas la valeur,
// donc changer .env puis redémarrer suffit, sans nouveau build.
function readRuntimeEnv(name: string) {
  return process.env[name];
}

function stagingBasicAuthCredentials() {
  const user = readRuntimeEnv("STAGING_BASIC_AUTH_USER");
  const password = readRuntimeEnv("STAGING_BASIC_AUTH_PASSWORD");

  if (!user || !password) {
    return null;
  }

  return { user, password };
}

function timingSafeEqualString(left: string, right: string) {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let difference = leftBytes.length ^ rightBytes.length;

  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return difference === 0;
}

function decodeBasicCredentials(header: string) {
  const match = /^Basic\s+(\S+)\s*$/i.exec(header);
  if (!match) {
    return null;
  }

  try {
    const binary = atob(match[1]);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const separator = decoded.indexOf(":");
    if (separator < 0) {
      return null;
    }

    return {
      user: decoded.slice(0, separator),
      password: decoded.slice(separator + 1),
    };
  } catch {
    return null;
  }
}

/** Réponse 401 si le basic auth du site de test est actif et absent ou faux, sinon null. */
export function stagingBasicAuthResponse(request: Request): NextResponse | null {
  const expected = stagingBasicAuthCredentials();
  if (!expected) {
    return null;
  }

  const provided = decodeBasicCredentials(request.headers.get("authorization") ?? "");
  const userMatches = timingSafeEqualString(provided?.user ?? "", expected.user);
  const passwordMatches = timingSafeEqualString(provided?.password ?? "", expected.password);

  if (userMatches && passwordMatches) {
    return null;
  }

  return new NextResponse("Authentification requise.", {
    status: 401,
    headers: {
      "WWW-Authenticate": STAGING_BASIC_AUTH_HEADER,
      "X-Robots-Tag": "noindex",
    },
  });
}
