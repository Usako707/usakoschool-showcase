"use client";

import { useSyncExternalStore } from "react";

import {
  cartItemKey,
  MAX_CART_ITEMS,
  parseCartItems,
  type CartItemInput,
} from "@/lib/packs/ready-pdf-cart-items";

// Panier côté navigateur, gardé dans localStorage (il survit au rechargement et
// à la connexion). Il ne contient que des références et un prix indicatif :
// le serveur revérifie tout (prix, packs déjà achetés) à l'ouverture du panier
// et au paiement. Après connexion, les articles déjà achetés en sont retirés.

export type StoredCartItem = CartItemInput & {
  title: string;
  // Prix indicatif affiché sur le bouton ; le vrai prix vient du serveur.
  priceCents: number | null;
};

const STORAGE_KEY = "usako-panier-v1";
// Paiement de panier lancé : le panier est vidé au retour sur la page de remerciement.
const PAID_FLAG_KEY = "usako-panier-paiement";
export const CART_CHANGED_EVENT = "usako-panier-change";
// Article ajouté : l'icône du panier rebondit et un petit message s'affiche.
// Le tiroir, lui, ne s'ouvre qu'au clic sur l'icône.
export const CART_ADDED_EVENT = "usako-panier-ajout";

const EMPTY: StoredCartItem[] = [];
let cachedRaw: string | null = null;
let cachedItems: StoredCartItem[] = EMPTY;

function readRaw(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function parseStored(raw: string): StoredCartItem[] {
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(parsed)) return EMPTY;
  const refs = parseCartItems(parsed);
  const byKey = new Map(
    parsed
      .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object")
      .map((entry) => [cartItemKey(entry as CartItemInput), entry]),
  );
  return refs.map((ref) => {
    const entry = byKey.get(cartItemKey(ref)) ?? {};
    return {
      ...ref,
      title: typeof entry.title === "string" ? entry.title.slice(0, 200) : "",
      priceCents: typeof entry.priceCents === "number" ? entry.priceCents : null,
    };
  });
}

export function readCart(): StoredCartItem[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = readRaw();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedItems = parseStored(raw);
  }
  return cachedItems;
}

function writeCart(items: readonly StoredCartItem[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_CART_ITEMS)));
  } catch {
    /* stockage plein ou bloqué : le panier reste en mémoire de la page */
  }
  window.dispatchEvent(new Event(CART_CHANGED_EVENT));
}

export function addToCart(item: StoredCartItem): boolean {
  const items = readCart();
  const key = cartItemKey(item);
  if (items.some((entry) => cartItemKey(entry) === key)) return false;
  if (items.length >= MAX_CART_ITEMS) return false;
  writeCart([...items, item]);
  window.dispatchEvent(new Event(CART_ADDED_EVENT));
  return true;
}

export function removeFromCart(key: string) {
  writeCart(readCart().filter((entry) => cartItemKey(entry) !== key));
}

export function removeManyFromCart(keys: readonly string[]) {
  if (keys.length === 0) return;
  const drop = new Set(keys);
  writeCart(readCart().filter((entry) => !drop.has(cartItemKey(entry))));
}

export function clearCart() {
  writeCart([]);
}

export function markCartPaymentStarted() {
  try {
    window.localStorage.setItem(PAID_FLAG_KEY, "1");
  } catch {
    /* rien */
  }
}

// Retour sur la page de remerciement après un paiement de panier : on le vide.
export function clearCartAfterPayment() {
  try {
    if (window.localStorage.getItem(PAID_FLAG_KEY) !== "1") return;
    window.localStorage.removeItem(PAID_FLAG_KEY);
  } catch {
    return;
  }
  clearCart();
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onChange();
  };
  window.addEventListener(CART_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CART_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart(): StoredCartItem[] {
  return useSyncExternalStore(subscribe, readCart, () => EMPTY);
}
