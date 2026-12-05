import { NextRequest } from "next/server";

import { getClientIp } from "@/lib/http/client-ip";

export type ForumRole = "teacher" | "parent" | "admin";
export type ForumAction = "topic" | "comment" | "report" | "like";

type RateMap = Map<string, number>;

const actionCooldownByType: Record<ForumAction, number> = {
  topic: 40_000,
  comment: 8_000,
  report: 12_000,
  // Likes are user-driven interactions and can be toggled quickly in UI,
  // so we intentionally disable IP cooldown here to avoid 429 on quick clicks.
  like: 0,
};

const ipCooldowns: RateMap = new Map();

// IP fiable de la cliente (voir lib/http/client-ip.ts), jamais la première
// valeur de X-Forwarded-For, que le navigateur peut inventer.
export function getForumClientIp(request: NextRequest): string {
  return getClientIp(request);
}

export {
  canCreateForumTopic,
  canDownloadForumAttachment,
  canPostForumInteraction,
} from "@/lib/access-policy";

export function canModerateForumTopic(role: ForumRole): boolean {
  return role === "admin";
}

export function normalizeForumText(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

export function formatForumTextSnippet(input: string, maxLength = 260): string {
  if (input.length <= maxLength) {
    return input;
  }

  return `${input.slice(0, maxLength).trimEnd()}...`;
}

export function makeForumSlug(input: string): string {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, 170) || "topic";
}

export function checkHoneypot(value?: string | null): boolean {
  return !value || value.trim() === "";
}

export function checkIpCooldown(
  action: ForumAction,
  ipAddress: string,
  now = Date.now(),
): {
  allowed: boolean;
  retryAfterMs?: number;
  message?: string;
} {
  const key = `${action}:${ipAddress}`;
  const lastActionAt = ipCooldowns.get(key) ?? 0;
  const cooldownMs = actionCooldownByType[action];
  const elapsedMs = now - lastActionAt;

  if (elapsedMs < cooldownMs) {
    return {
      allowed: false,
      retryAfterMs: cooldownMs - elapsedMs,
      message: `Trop de demandes, réessaie dans ${Math.ceil((cooldownMs - elapsedMs) / 1000)} s.`,
    };
  }

  return { allowed: true };
}

export function touchIpCooldown(action: ForumAction, ipAddress: string, now = Date.now()) {
  ipCooldowns.set(`${action}:${ipAddress}`, now);
}
