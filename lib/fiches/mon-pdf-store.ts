"use client";

import { useSyncExternalStore } from "react";

import {
  addMonPdfItem,
  clearMonPdfItems,
  countPdfPages,
  MON_PDF_ATELIER_LABELS,
  moveMonPdfItem,
  removeMonPdfItem,
  type MonPdfAddResult,
  type MonPdfAtelier,
  type MonPdfDraft,
  type MonPdfItem,
  type MonPdfVariant,
} from "@/lib/fiches/mon-pdf";

const STORAGE_KEY = "usako-mon-pdf-v1";
const CHANGE_EVENT = "usako-mon-pdf-change";
const EMPTY: MonPdfItem[] = [];

let items: MonPdfItem[] = EMPTY;
let hydrated = false;

type StoredItem = {
  id: string;
  atelier: MonPdfAtelier;
  atelierLabel: string;
  title: string;
  variant: MonPdfVariant;
  pageCount: number;
  bytes: string;
};

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    const slice = bytes.subarray(index, index + size);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(""));
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function isAtelier(value: unknown): value is MonPdfAtelier {
  return (
    value === "coloriage" ||
    value === "gommettes" ||
    value === "vocabulaire" ||
    value === "lecture" ||
    value === "maths-cp"
  );
}

function parseStored(raw: string): MonPdfItem[] {
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(parsed)) {
    return EMPTY;
  }
  const restored: MonPdfItem[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<StoredItem>;
    if (!isAtelier(record.atelier)) continue;
    if (record.variant !== "eleve" && record.variant !== "corrige") continue;
    if (typeof record.id !== "string" || typeof record.title !== "string") continue;
    if (typeof record.pageCount !== "number" || record.pageCount < 1) continue;
    if (typeof record.bytes !== "string" || record.bytes.length === 0) continue;
    try {
      restored.push({
        id: record.id,
        atelier: record.atelier,
        atelierLabel: MON_PDF_ATELIER_LABELS[record.atelier],
        title: record.title,
        variant: record.variant,
        pageCount: record.pageCount,
        bytes: base64ToBytes(record.bytes),
      });
    } catch {
      // Entrée illisible : on passe à la suivante.
    }
  }
  return restored;
}

function readSession(): MonPdfItem[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = parseStored(raw);
    return parsed.length > 0 ? parsed : EMPTY;
  } catch {
    return EMPTY;
  }
}

function writeSession(next: readonly MonPdfItem[]) {
  try {
    if (next.length === 0) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    const payload: StoredItem[] = next.map((item) => ({
      id: item.id,
      atelier: item.atelier,
      atelierLabel: item.atelierLabel,
      title: item.title,
      variant: item.variant,
      pageCount: item.pageCount,
      bytes: bytesToBase64(item.bytes),
    }));
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Quota dépassé : la liste reste en mémoire pour cette session de navigation.
  }
}

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  items = readSession();
  hydrated = true;
}

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function setItems(next: MonPdfItem[]) {
  items = next.length > 0 ? next : EMPTY;
  writeSession(items);
  emit();
}

export function getMonPdfItems(): MonPdfItem[] {
  if (typeof window === "undefined") return EMPTY;
  hydrate();
  return items;
}

export function subscribeMonPdf(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  hydrate();
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useMonPdfItems(): MonPdfItem[] {
  return useSyncExternalStore(subscribeMonPdf, getMonPdfItems, () => EMPTY);
}

export async function addGeneratedFicheToMonPdf(input: {
  atelier: MonPdfAtelier;
  title: string;
  variant: MonPdfVariant;
  bytes: ArrayBuffer | Uint8Array;
}): Promise<MonPdfAddResult> {
  hydrate();
  const pageCount = await countPdfPages(input.bytes);
  const draft: MonPdfDraft = {
    atelier: input.atelier,
    title: input.title,
    variant: input.variant,
    pageCount,
    bytes: input.bytes,
  };
  const result = addMonPdfItem(items, draft);
  if (result.ok) {
    setItems(result.items);
  }
  return result;
}

export function removeMonPdfFiche(id: string) {
  hydrate();
  setItems(removeMonPdfItem(items, id));
}

export function moveMonPdfFiche(id: string, direction: "up" | "down") {
  hydrate();
  setItems(moveMonPdfItem(items, id, direction));
}

export function clearMonPdf() {
  hydrate();
  setItems(clearMonPdfItems());
}

export function resetMonPdfStoreForTests() {
  items = EMPTY;
  hydrated = false;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}
