// Google Analytics 4 (mesure d'audience), chargé seulement après accord.
//
// L'identifiant de mesure est public (il apparaît dans la page) : il est
// écrit ici pour que le site en ligne marche sans réglage sur Infomaniak.
// NEXT_PUBLIC_GA_MEASUREMENT_ID permet de le remplacer, ou de couper la
// mesure avec la valeur "off".
//
// Rien n'est chargé en développement, pendant les tests, ni sur localhost.

export const GA_MEASUREMENT_ID_DEFAULT = "G-F23GPL7FP4";

export const GA_CONSENT_STORAGE_KEY = "usakoschool-mesure-audience";

// La CNIL demande de redemander le choix au bout de 6 mois.
export const GA_CONSENT_MAX_AGE_MS = 182 * 24 * 60 * 60 * 1000;

// Cookies Google Analytics : 13 mois au plus (recommandation CNIL).
export const GA_COOKIE_EXPIRES_SECONDS = 395 * 24 * 60 * 60;

export type GaConsent = "accepted" | "refused";

export const GA_CONSENT_EVENT = "usakoschool:mesure-audience";
export const GA_OPEN_CHOICES_EVENT = "usakoschool:mesure-audience:ouvrir";

export function resolveGaMeasurementId(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return GA_MEASUREMENT_ID_DEFAULT;
  if (value.toLowerCase() === "off") return null;
  return /^G-[A-Z0-9]+$/.test(value) ? value : null;
}

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host.startsWith("127.") ||
    host === "::1" ||
    host === "0.0.0.0"
  );
}

export function shouldEnableAnalytics(input: {
  nodeEnv: string | undefined;
  hostname: string;
  measurementId: string | null;
}): boolean {
  if (input.nodeEnv !== "production") return false;
  if (!input.measurementId) return false;
  return !isLocalHostname(input.hostname);
}

export function parseStoredConsent(raw: string | null, now: number): GaConsent | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const { status, updatedAt } = parsed as { status?: unknown; updatedAt?: unknown };
    if (status !== "accepted" && status !== "refused") return null;
    if (typeof updatedAt !== "string") return null;
    const time = Date.parse(updatedAt);
    if (!Number.isFinite(time)) return null;
    if (now - time > GA_CONSENT_MAX_AGE_MS) return null;
    return status;
  } catch {
    return null;
  }
}

export function serializeConsent(status: GaConsent, now: number): string {
  return JSON.stringify({ status, updatedAt: new Date(now).toISOString() });
}

// Noms des cookies Google Analytics présents (_ga, _ga_<flux>, _gid).
export function googleAnalyticsCookieNames(cookieHeader: string): string[] {
  return cookieHeader
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter(
      (name) => name === "_ga" || name.startsWith("_ga_") || name === "_gid" || name === "_gat",
    );
}

// Script inline exécuté avant gtag.js : Consent Mode v2, tout refusé par
// défaut (publicité comprise), puis mesure acceptée puisque le script n'est
// injecté qu'après un accord.
export function gaConsentDefaultScript(): string {
  return [
    "window.dataLayer = window.dataLayer || [];",
    "window.gtag = window.gtag || function gtag(){ window.dataLayer.push(arguments); };",
    "window.gtag('consent', 'default', {",
    "  ad_storage: 'denied',",
    "  ad_user_data: 'denied',",
    "  ad_personalization: 'denied',",
    "  analytics_storage: 'denied'",
    "});",
    "window.gtag('consent', 'update', { analytics_storage: 'granted' });",
  ].join("\n");
}
