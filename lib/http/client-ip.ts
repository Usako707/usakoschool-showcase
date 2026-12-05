// Adresse IP de la cliente, pour les limites anti-abus (inscription, connexion,
// liens d'achat, forum).
//
// La première valeur de X-Forwarded-For est écrite par le navigateur : une
// personne malveillante peut y mettre ce qu'elle veut à chaque requête et
// contourner les limites. Seules les valeurs ajoutées par nos proxys sont
// fiables : on lit donc la liste depuis la droite.
//
// Réglages (lus à l'exécution, un redémarrage suffit) :
// - TRUSTED_PROXY_COUNT : nombre de proxys de confiance devant l'appli qui
//   ajoutent chacun une entrée à X-Forwarded-For. 1 par défaut (le proxy
//   Infomaniak). L'IP retenue est la N-ième en partant de la droite.
// - CLIENT_IP_HEADER : nom d'un en-tête posé par le proxy et jamais repris du
//   navigateur (ex. x-real-ip). S'il est défini, il est utilisé tel quel.

const UNKNOWN_IP = "0.0.0.0";

// Lecture dynamique (clé calculée) : jamais figée au build.
function readRuntimeEnv(name: string) {
  return process.env[name];
}

function cleanIp(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value || value.length > 64) return null;
  // IPv4, IPv6, éventuellement avec un port ou des crochets.
  if (!/^[0-9a-fA-F:.[\]]+$/.test(value)) return null;
  return value;
}

function trustedProxyCount(): number {
  const parsed = Number.parseInt(readRuntimeEnv("TRUSTED_PROXY_COUNT") ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 10 ? parsed : 1;
}

export function clientIpFromHeaders(headers: Headers): string {
  const dedicated = readRuntimeEnv("CLIENT_IP_HEADER")?.trim().toLowerCase();
  if (dedicated) {
    return cleanIp(headers.get(dedicated)) ?? UNKNOWN_IP;
  }

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (entries.length > 0) {
      const index = Math.max(0, entries.length - trustedProxyCount());
      const ip = cleanIp(entries[index]);
      if (ip) return ip;
    }
  }

  return cleanIp(headers.get("x-real-ip")) ?? UNKNOWN_IP;
}

export function getClientIp(request: Request): string {
  return clientIpFromHeaders(request.headers);
}
