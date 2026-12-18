import { readFileSync } from "node:fs";

import { z } from "zod";

import { assertNoLongDash } from "@/lib/packs/etsy/plain";

export const LEVEL_IDS = ["PS", "MS", "GS", "CP", "CE1", "CE2"] as const;

export const packConfigSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    title: z.string().trim().min(3).max(80),
    subtitle: z.string().trim().min(2).max(48).optional(),
    themeId: z.string().trim().min(1),
    levelId: z.enum(LEVEL_IDS),
    themeLabel: z.string().trim().min(2).max(60).optional(),
    wordIds: z.array(z.string().trim().min(1)).min(2).max(24).optional(),
    allowWordIds: z.array(z.string().trim().min(1)).min(1).max(24).optional(),
    blockWordIds: z.array(z.string().trim().min(1)).min(1).max(24).optional(),
    drawingIds: z.array(z.string().trim().min(1)).min(1).max(16).optional(),
    seed: z.number().int().min(1).max(1_000_000).default(4),
    focus: z.enum(["lettres", "nombres", "noel", "hiver", "nouvel-an-chinois"]).optional(),
    numberMax: z.union([z.literal(5), z.literal(10)]).optional(),
  })
  .strict();

export type PackConfig = z.infer<typeof packConfigSchema>;

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const packStyleSchema = z
  .object({
    size: z.number().int().min(800).max(4000).default(2000),
    fontRegular: z.string().min(1).default("public/fonts/Nunito-Medium.ttf"),
    fontBold: z.string().min(1).default("public/fonts/Nunito-ExtraBold.ttf"),
    backgroundTop: hex,
    backgroundBottom: hex,
    ink: hex,
    muted: hex,
    paper: hex,
    frame: hex,
    accent: hex,
    badge: hex,
    check: hex,
    blush: hex,
    mint: hex,
    butter: hex,
    tiltBack: z.number().min(-25).max(25).default(-16),
    tiltMid: z.number().min(-25).max(25).default(-6),
    tiltFront: z.number().min(-25).max(25).default(8),
  })
  .strict();

export type PackStyle = z.infer<typeof packStyleSchema>;

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function loadPackConfig(file: string): PackConfig {
  const config = packConfigSchema.parse(readJson(file));
  assertNoLongDash(`${config.title} ${config.subtitle ?? ""} ${config.themeLabel ?? ""}`, file);
  return config;
}

export function loadStyle(file: string): PackStyle {
  return packStyleSchema.parse(readJson(file));
}
