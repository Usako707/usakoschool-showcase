"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import {
  GA_CONSENT_STORAGE_KEY,
  GA_COOKIE_EXPIRES_SECONDS,
  GA_OPEN_CHOICES_EVENT,
  type GaConsent,
  gaConsentDefaultScript,
  googleAnalyticsCookieNames,
  parseStoredConsent,
  resolveGaMeasurementId,
  serializeConsent,
  shouldEnableAnalytics,
} from "@/lib/analytics/google-analytics";

// Mesure d'audience Google Analytics 4, avec bandeau de choix.
//
// Aucun script Google n'est chargé tant que la personne n'a pas cliqué sur
// « Accepter ». « Refuser » est aussi visible et aussi simple qu'« Accepter ».
// Le choix est gardé dans le navigateur 6 mois, puis redemandé. Le lien
// « Choix des cookies » du pied de page rouvre le bandeau pour en changer.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const measurementId = resolveGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

// Choix gardé en mémoire quand le navigateur refuse le stockage local
// (navigation privée stricte) : il vaut alors pour cette page seulement.
let memoryConsent: GaConsent | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function analyticsActive(): boolean {
  return shouldEnableAnalytics({
    nodeEnv: process.env.NODE_ENV,
    hostname: window.location.hostname,
    measurementId,
  });
}

function readConsent(): GaConsent | null {
  if (memoryConsent) return memoryConsent;
  try {
    return parseStoredConsent(window.localStorage.getItem(GA_CONSENT_STORAGE_KEY), Date.now());
  } catch {
    return null;
  }
}

// Instantanés pour useSyncExternalStore : "off" (mesure inactive),
// "unknown" (pas encore de choix), "accepted" ou "refused".
type Snapshot = "off" | "unknown" | GaConsent;

function clientSnapshot(): Snapshot {
  if (!analyticsActive()) return "off";
  return readConsent() ?? "unknown";
}

function serverSnapshot(): Snapshot {
  return "off";
}

function writeConsent(status: GaConsent) {
  memoryConsent = status;
  try {
    window.localStorage.setItem(GA_CONSENT_STORAGE_KEY, serializeConsent(status, Date.now()));
  } catch {
    // Stockage refusé : le choix reste en mémoire.
  }
  notify();
}

function setDisabled(id: string, disabled: boolean) {
  (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = disabled;
}

function removeGoogleAnalyticsCookies() {
  const names = googleAnalyticsCookieNames(document.cookie);
  const host = window.location.hostname;
  const domains = ["", host, `.${host}`];
  const parts = host.split(".");
  if (parts.length > 2) domains.push(`.${parts.slice(-2).join(".")}`);
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    }
  }
}

function loadGoogleAnalytics(id: string) {
  setDisabled(id, false);
  if (document.getElementById("google-analytics-gtag")) {
    window.gtag?.("consent", "update", { analytics_storage: "granted" });
    return;
  }

  const inline = document.createElement("script");
  inline.id = "google-analytics-consent";
  inline.text = gaConsentDefaultScript();
  document.head.appendChild(inline);

  const script = document.createElement("script");
  script.id = "google-analytics-gtag";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);

  window.gtag?.("js", new Date());
  window.gtag?.("config", id, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_expires: GA_COOKIE_EXPIRES_SECONDS,
  });
}

function stopGoogleAnalytics(id: string) {
  // gtag vérifie ce drapeau avant chaque envoi.
  setDisabled(id, true);
  window.gtag?.("consent", "update", { analytics_storage: "denied" });
  removeGoogleAnalyticsCookies();
}

export function GoogleAnalytics() {
  const snapshot = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (snapshot === "accepted" && measurementId) loadGoogleAnalytics(measurementId);
  }, [snapshot]);

  useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener(GA_OPEN_CHOICES_EVENT, reopen);
    return () => window.removeEventListener(GA_OPEN_CHOICES_EVENT, reopen);
  }, []);

  if (!measurementId || snapshot === "off") return null;
  if (snapshot !== "unknown" && !open) return null;

  const choose = (status: GaConsent) => {
    if (status === "accepted") loadGoogleAnalytics(measurementId);
    else stopGoogleAnalytics(measurementId);
    setOpen(false);
    writeConsent(status);
  };

  const buttonBase = {
    borderRadius: "999px",
    padding: "8px 18px",
    fontWeight: 700,
    cursor: "pointer",
    border: "2px solid var(--color-primary)",
    minWidth: "110px",
  } as const;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="mesure-audience-titre"
      aria-describedby="mesure-audience-texte"
      style={{
        position: "fixed",
        left: "12px",
        right: "12px",
        bottom: "12px",
        zIndex: 1000,
        margin: "0 auto",
        maxWidth: "640px",
        background: "#ffffff",
        color: "var(--color-ink)",
        border: "2px solid var(--color-primary-light)",
        borderRadius: "var(--border-radius-card)",
        boxShadow: "var(--box-shadow-soft)",
        padding: "16px 18px",
      }}
    >
      <p id="mesure-audience-titre" className="font-title" style={{ fontWeight: 700, margin: 0 }}>
        Un petit coup d&apos;oeil sur les visites ?
      </p>
      <p id="mesure-audience-texte" style={{ margin: "6px 0 12px", fontSize: "0.95rem" }}>
        Avec ton accord, Google Analytics nous aide à savoir quelles pages sont utiles, sans
        publicité. Si tu refuses, rien n&apos;est envoyé à Google. Tu peux changer d&apos;avis quand
        tu veux avec « Choix des cookies », en bas de page.{" "}
        <Link href="/confidentialite" style={{ textDecoration: "underline" }}>
          En savoir plus
        </Link>
      </p>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "flex-end" }}>
        <button
          type="button"
          onClick={() => choose("refused")}
          className="font-title"
          style={{ ...buttonBase, background: "#ffffff", color: "var(--color-primary-strong)" }}
        >
          Refuser
        </button>
        <button
          type="button"
          onClick={() => choose("accepted")}
          className="font-title"
          style={{ ...buttonBase, background: "var(--color-primary)", color: "#ffffff" }}
        >
          Accepter
        </button>
      </div>
    </div>
  );
}
