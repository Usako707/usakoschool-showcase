"use client";

import { useSyncExternalStore } from "react";

import {
  GA_OPEN_CHOICES_EVENT,
  resolveGaMeasurementId,
  shouldEnableAnalytics,
} from "@/lib/analytics/google-analytics";

// Lien du pied de page pour revenir sur son choix de mesure d'audience.
// Affiché seulement là où la mesure peut exister (site en ligne, pas en local).

const measurementId = resolveGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

const subscribe = () => () => {};

function clientVisible(): boolean {
  return shouldEnableAnalytics({
    nodeEnv: process.env.NODE_ENV,
    hostname: window.location.hostname,
    measurementId,
  });
}

function serverVisible(): boolean {
  return false;
}

export function CookieChoicesButton() {
  const visible = useSyncExternalStore(subscribe, clientVisible, serverVisible);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(GA_OPEN_CHOICES_EVENT))}
      style={{
        background: "none",
        border: "none",
        padding: 0,
        font: "inherit",
        color: "inherit",
        cursor: "pointer",
        textDecoration: "underline",
      }}
    >
      Choix des cookies
    </button>
  );
}
