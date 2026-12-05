import {
  ColoriageError,
  type DrawingAccess,
  type DrawingTheme,
  type MysteryDrawing,
  type PaletteColor,
} from "@/lib/coloriages/types";

const THEMES: readonly DrawingTheme[] = ["animaux", "fruits", "vehicules", "meteo"];

const THEME_LABELS: Record<DrawingTheme, string> = {
  animaux: "Animaux",
  fruits: "Fruits",
  vehicules: "Véhicules",
  meteo: "Météo",
};

const COLOR_KEYS = "123456789abcdefghijklmnopqrstuvwxyz";
const MAX_EDGE = 40;

/** Mots qu'un enfant de 3 à 6 ans connaît déjà. Pas de « doré », ni de « crème ». */
export const BASIC_COLOR_NAMES = [
  "rouge",
  "orange",
  "jaune",
  "vert",
  "bleu",
  "violet",
  "rose",
  "marron",
  "beige",
  "gris",
  "noir",
  "blanc",
] as const;

const BASIC_NAME_SET = new Set<string>(BASIC_COLOR_NAMES);

export type PixelSecretFile = {
  rows: number;
  cols: number;
  grid: number[];
  palette: Record<string, string>;
  names?: Record<string, string>;
  id?: string;
  title?: string;
  theme?: DrawingTheme;
  themeLabel?: string;
  packSlug?: string;
  access?: DrawingAccess;
};

function fail(message: string): never {
  throw new ColoriageError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fail(`Le champ ${label} doit être un entier positif, par exemple 8.`);
  }
  return value;
}

function normalizeHex(value: unknown): string {
  if (typeof value !== "string" || !/^#?[0-9A-Fa-f]{6}$/.test(value)) {
    fail("Une couleur de la palette doit être un code hexadécimal, comme #F6C431.");
  }
  const body = value.startsWith("#") ? value.slice(1) : value;
  return `#${body.toUpperCase()}`;
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function hsl(hex: string): { h: number; s: number; l: number; min: number } {
  const [red, green, blue] = rgb(hex);
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l, min: Math.min(red, green, blue) };
}

/**
 * Nom de crayon simple. Le saumon et la pêche claire (#F7987C) sont « rose »,
 * un jaune orangé (#FFB703) est « jaune ».
 */
export function nearestColorName(hex: string): string {
  const { h, s, l, min } = hsl(hex.startsWith("#") ? hex : `#${hex}`);

  // Un bleu marine très sombre reste « noir ». Un blanc cassé reste « blanc ».
  if (l <= 0.2) return "noir";
  if (l >= 0.96) return "blanc";
  if (l >= 0.93 && s <= 0.4) return "blanc";
  if (s <= 0.16) {
    if (l >= 0.86) return "blanc";
    if (l <= 0.28) return "noir";
    return "gris";
  }
  if (l >= 0.82 && h >= 12 && h <= 70 && min >= 180) return "beige";
  // Un sable un peu plus soutenu (#C7B59F) reste « beige », pas « orange ».
  if (s <= 0.4 && l >= 0.58 && h >= 18 && h <= 55 && min >= 130) return "beige";
  if ((h <= 28 || h >= 330) && l >= 0.64 && s >= 0.2) return "rose";
  if (h >= 300 && h < 330 && l >= 0.55) return "rose";
  if (l < 0.46 && h >= 8 && h <= 50) return "marron";
  if (h < 15 || h >= 345) return "rouge";
  if (h < 38) return "orange";
  if (h < 72) return "jaune";
  if (h < 165) return "vert";
  if (h < 255) return "bleu";
  if (h < 320) return "violet";
  return "rose";
}

/**
 * Quand plusieurs couleurs de la légende portent le même nom simple,
 * le plus clair devient « clair », le plus foncé « foncé ».
 * À partir de trois, celles du milieu sont « moyen ».
 */
export function disambiguateColorNames(
  colors: readonly { key: string; name: string; hex: string }[],
): Map<string, string> {
  const groups = new Map<string, { key: string; hex: string; lightness: number }[]>();
  for (const color of colors) {
    const list = groups.get(color.name) ?? [];
    list.push({ key: color.key, hex: color.hex, lightness: hsl(color.hex).l });
    groups.set(color.name, list);
  }

  const names = new Map<string, string>();
  for (const [name, list] of groups) {
    if (list.length < 2) {
      for (const color of list) names.set(color.key, name);
      continue;
    }
    const sorted = [...list].sort((left, right) => {
      if (right.lightness !== left.lightness) return right.lightness - left.lightness;
      const byHex = left.hex.localeCompare(right.hex);
      return byHex !== 0 ? byHex : left.key.localeCompare(right.key);
    });
    sorted.forEach((color, index) => {
      const suffix =
        sorted.length === 2
          ? index === 0
            ? "clair"
            : "foncé"
          : index === 0
            ? "clair"
            : index === sorted.length - 1
              ? "foncé"
              : "moyen";
      names.set(color.key, `${name} ${suffix}`);
    });
  }
  return names;
}

/** Un nom déjà simple est gardé. « doré », « crème » ou « bleu clair » sont recalculés. */
export function childColorName(given: unknown, hex: string): string {
  if (typeof given === "string") {
    const trimmed = given.trim().toLocaleLowerCase("fr-FR");
    if (BASIC_NAME_SET.has(trimmed)) return trimmed;
  }
  return nearestColorName(hex);
}

function slug(value: string): string {
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "dessin";
}

/**
 * Lit un dessin du simulateur PixelSecret.
 * Format : { rows, cols, grid, palette } avec une liste plate d'indices de couleur.
 */
export function drawingFromPixelSecret(input: unknown): MysteryDrawing {
  if (!isRecord(input)) {
    fail(
      "Ce JSON ne correspond pas à un dessin PixelSecret. Il faut un objet avec rows, cols, grid et palette.",
    );
  }

  const rows = positiveInt(input.rows, "rows");
  const cols = positiveInt(input.cols, "cols");
  if (rows > MAX_EDGE || cols > MAX_EDGE) {
    fail(`Ce dessin dépasse ${MAX_EDGE} cases de côté.`);
  }
  if (!Array.isArray(input.grid) || input.grid.length !== rows * cols) {
    const got = Array.isArray(input.grid) ? input.grid.length : 0;
    fail(
      `La grille doit contenir ${rows * cols} nombres (rows fois cols), ligne par ligne. Celle-ci en a ${got}. Il n'y a pas de case manquante.`,
    );
  }
  if (!isRecord(input.palette)) {
    fail('La palette est absente. Ajoute un objet palette, par exemple "1": "#F6C431".');
  }

  const hexByIndex = new Map<number, string>();
  for (const [key, value] of Object.entries(input.palette)) {
    if (!/^\d+$/.test(key)) {
      fail('Une clé de palette n\'est pas un indice. Utilise "1", "2", et ainsi de suite.');
    }
    hexByIndex.set(Number(key), normalizeHex(value));
  }

  const names = isRecord(input.names) ? input.names : {};
  const used: number[] = [];
  const seen = new Set<number>();
  for (const entry of input.grid) {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 0) {
      fail("La grille doit contenir des indices entiers, un par case.");
    }
    if (!hexByIndex.has(entry)) {
      fail(
        entry === 0
          ? 'La case 0 n\'est pas une case vide. Ajoute "0" dans la palette, ou remplace ce 0 par un indice de couleur.'
          : "Une case utilise un indice absent de la palette. Chaque nombre de grid doit avoir une couleur.",
      );
    }
    if (!seen.has(entry)) {
      seen.add(entry);
      used.push(entry);
    }
  }
  used.sort((left, right) => left - right);

  if (used.length < 2) {
    fail("Il faut au moins deux couleurs dans le dessin.");
  }
  if (used.length > COLOR_KEYS.length) {
    fail("Il y a trop de couleurs dans ce dessin.");
  }

  const keyByIndex = new Map<number, string>();
  const palette: PaletteColor[] = used.map((index, position) => {
    const key = COLOR_KEYS[position];
    keyByIndex.set(index, key);
    const given = names[String(index)];
    const name = childColorName(given, hexByIndex.get(index) ?? "#000000");
    return { key, name, hex: hexByIndex.get(index) ?? "#000000" };
  });

  const rowStrings: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    let line = "";
    for (let col = 0; col < cols; col += 1) {
      const index = input.grid[row * cols + col] as number;
      line += keyByIndex.get(index);
    }
    rowStrings.push(line);
  }

  const theme = THEMES.includes(input.theme as DrawingTheme)
    ? (input.theme as DrawingTheme)
    : "animaux";
  const themeLabel =
    typeof input.themeLabel === "string" && input.themeLabel.trim()
      ? input.themeLabel.trim()
      : THEME_LABELS[theme];
  const title =
    typeof input.title === "string" && input.title.trim() ? input.title.trim() : "Dessin importé";
  const id = typeof input.id === "string" && input.id.trim() ? slug(input.id) : slug(title);
  const access = input.access === "premium" ? "premium" : "free";
  const packSlug =
    typeof input.packSlug === "string" && input.packSlug.trim()
      ? slug(input.packSlug)
      : `catalogue-${theme}`;

  return {
    id,
    title,
    theme,
    themeLabel,
    packSlug,
    access,
    rows: rowStrings,
    palette,
  };
}

const EXAMPLE_ROWS = [
  "22222222",
  "21111112",
  "21311312",
  "21111112",
  "21122112",
  "21311312",
  "21111112",
  "22222222",
];

/** Petit dessin valide, pour le bouton « Télécharger un modèle ». */
export function pixelSecretExample(): PixelSecretFile {
  return {
    title: "Modèle",
    rows: EXAMPLE_ROWS.length,
    cols: EXAMPLE_ROWS[0]?.length ?? 0,
    grid: EXAMPLE_ROWS.flatMap((line) => [...line].map((char) => Number(char))),
    palette: {
      "1": "#F6C431",
      "2": "#1A1A2E",
      "3": "#3B82F6",
    },
  };
}

export function pixelSecretExampleJson(): string {
  return `${JSON.stringify(pixelSecretExample(), null, 2)}\n`;
}
