import type { LevelId } from "@/lib/gommettes/types";

import type { PackConfig } from "@/lib/packs/etsy/config";
import { assertNoLongDash } from "@/lib/packs/etsy/plain";

const LEVEL_TAG: Record<LevelId, string> = {
  PS: "petite section",
  MS: "moyenne section",
  GS: "grande section",
  CP: "cp elementaire",
  CE1: "ce1 elementaire",
  CE2: "ce2 elementaire",
};

const THEME_TAG: Record<string, string> = {
  animaux: "animaux ferme",
  legumes: "legumes automne",
  corps: "corps humain",
  famille: "famille",
  emotions: "emotions",
  meteo: "meteo",
  scolaire: "materiel scolaire",
  vehicules: "vehicules",
  vetements: "vetements",
  noel: "noel",
  "nouvel-an-chinois": "nouvel an chinois",
};

const COMMON_TAGS = [
  "coloriage magique",
  "gommettes",
  "dominos maths",
  "vocabulaire",
  "fiche a imprimer",
  "enseignant",
  "parents",
  "pdf a4",
  "usako school",
  "compter",
  "atelier calme",
  "nombres",
  "graphisme",
  "a imprimer",
];

export type Listing = {
  title: string;
  tags: string[];
  description: string;
  text: string;
};

function audience(levelId: LevelId): string {
  if (levelId === "PS" || levelId === "MS" || levelId === "GS") return "maternelle";
  return "elementaire";
}

function levelTags(config: PackConfig, subtitle: string): string[] {
  if (subtitle === "MS-GS") return ["ms-gs", "moyenne section", "grande section"];
  return [LEVEL_TAG[config.levelId]];
}

function titleAudience(levelId: LevelId): string {
  if (levelId === "CP") return "CP";
  if (levelId === "CE1") return "CE1";
  if (levelId === "CE2") return "CE2";
  return "maternelle";
}

function takeTags(candidates: string[]): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const value = candidate.trim();
    if (value.length === 0 || value.length > 20) {
      throw new Error(`Tag invalide (${value.length} caracteres): ${value}`);
    }
    const key = value.toLocaleLowerCase("fr-FR");
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(value);
    if (tags.length === 13) return tags;
  }
  throw new Error(`Pas assez de tags (${tags.length}).`);
}

function etsyTitle(config: PackConfig, subtitle: string, coloring: boolean): string {
  const crowd = titleAudience(config.levelId);
  const colorBit = coloring ? ", coloriage magique" : "";
  const shortColor = coloring ? ", coloriage" : "";
  const candidates =
    config.focus === "lettres"
      ? [
          `${config.title} ${subtitle} : fiches ${crowd}, alphabet, lettres, PDF à imprimer`,
          `${config.title} ${subtitle} : alphabet, lettres, PDF à imprimer`,
        ]
      : config.focus === "nombres"
        ? [
            `${config.title} ${subtitle} : compter, gommettes, dominos${colorBit}, PDF à imprimer`,
            `${config.title} ${subtitle} : nombres, gommettes${shortColor}, PDF`,
          ]
        : config.focus === "noel"
          ? [
              `${config.title} ${subtitle} : compter, graphisme, lettres${colorBit}, PDF à imprimer`,
              `${config.title} ${subtitle} : compter, graphisme, lettres, PDF`,
            ]
          : config.focus === "hiver"
            ? [
                `${config.title} ${subtitle} : compter, graphisme, formes${colorBit}, PDF à imprimer`,
                `${config.title} ${subtitle} : flocons, formes, émotions, PDF`,
              ]
          : config.levelId === "PS"
            ? [
                `${config.title} ${subtitle} : fiches ${crowd}, vocabulaire, gommettes${colorBit}, PDF à imprimer`,
                `${config.title} ${subtitle} : vocabulaire, gommettes${shortColor}, PDF`,
              ]
            : [
                `${config.title} ${subtitle} : fiches ${crowd}, vocabulaire, gommettes, dominos${colorBit}, PDF à imprimer`,
                `${config.title} ${subtitle} : vocabulaire, gommettes, dominos${colorBit}, PDF`,
                `${config.title} ${subtitle} : fiches PDF, vocabulaire, gommettes${shortColor}`,
              ];
  for (const candidate of candidates) {
    if (candidate.length <= 140) return assertNoLongDash(candidate, "titre Etsy");
  }
  throw new Error("Le titre Etsy depasse 140 caracteres.");
}

// Annonce dédiée au pack Nouvel An chinois (titre, tags et description du plan).
function nouvelAnListing(input: {
  config: PackConfig;
  subtitle: string;
  pageCount: number;
  worksheetPages: number;
}): Listing {
  const { config, subtitle, pageCount, worksheetPages } = input;
  const ms = config.levelId === "MS";
  const short = ms ? "MS" : "GS";
  const title = assertNoLongDash(
    "Nouvel An chinois " +
      short +
      " : fiches maternelle, dragon, lanternes, compter, graphisme, coloriage, PDF",
    "titre Etsy",
  );
  if (title.length > 140) throw new Error("Le titre Etsy depasse 140 caracteres.");
  const tags = [
    "nouvel an chinois",
    "annee de la chevre",
    "fiches maternelle",
    "moyenne section",
    "grande section",
    "coloriage enfant",
    "graphisme maternelle",
    "compter maternelle",
    "dragon chinois",
    "lanternes chinoises",
    "fiche a imprimer",
    "ecole a la maison",
    "pdf a4",
  ];
  for (const tag of tags) {
    if (tag.length > 20) throw new Error("Tag trop long : " + tag);
  }
  const other = ms ? "grande section (nombres jusqu'à 10)" : "moyenne section (nombres jusqu'à 5)";
  const description = [
    "FICHIER NUMÉRIQUE À TÉLÉCHARGER. Aucun envoi postal : vous recevez le PDF après l'achat et vous l'imprimez chez vous.",
    "",
    "Nouvel An chinois, " +
      subtitle +
      ". Pack de fiches A4 pour fêter l'année de la Chèvre (février 2027) en maternelle, à l'école ou à la maison.",
    "Cette version est pour la " +
      subtitle.toLowerCase() +
      (ms ? " (nombres jusqu'à 5)." : " (nombres jusqu'à 10).") +
      " La version " +
      other +
      " est vendue séparément.",
    "",
    "Le PDF compte " +
      pageCount +
      " pages : couverture, sommaire, " +
      worksheetPages +
      " fiches, puis les corrigés dans le même ordre et les conditions d'utilisation.",
    "Chaque fiche porte une consigne écrite pour l'adulte, à lire à l'enfant.",
    "",
    "Contenu :",
    "- 5 fiches de numération (lanternes, raviolis, enveloppes, pétards, chèvres)",
    "- 5 fiches de graphisme (cordons de lanternes, dragon qui ondule, écailles, feu d'artifice, danse du lion)",
    "- 2 fiches pour relier l'image au mot",
    "- 2 fiches de découpage et collage (étiquettes, lanterne à décorer)",
    ms ? "- 1 fiche pour tracer les chiffres de 1 à 5" : "- 1 fiche pour tracer les mots LANTERNE et DRAGON",
    "- 1 fiche pour trouver la première lettre",
    ms ? "- 1 fiche de gommettes sur les lanternes" : "- 1 fiche pour écrire le mot sous l'image",
    "- 1 fiche de suites logiques (la guirlande de la fête), avec des gommettes à découper",
    "- 2 coloriages (la chèvre, le lion)",
    "- Les corrigés de toutes les fiches",
    "",
    "Usage : personnel et en classe, pour les enfants ou les élèves de la personne qui achète le fichier. Impression autorisée autant de fois que nécessaire pour cet usage.",
    "La revente, le partage du fichier et la publication en ligne ne sont pas autorisés, même à titre gratuit.",
    "",
    "Usako School",
  ].join("\n");
  assertNoLongDash(tags.join("\n"), "tags");
  assertNoLongDash(description, "description");
  const text = [
    "Titre (140 caracteres max)",
    title,
    "",
    "Tags (13, 20 caracteres max)",
    ...tags,
    "",
    "Prix : 3,50 EUR",
    "",
    "Description",
    description,
    "",
  ].join("\n");
  return { title, tags, description, text: assertNoLongDash(text, "listing.txt") };
}

export function buildListing(input: {
  config: PackConfig;
  subtitle: string;
  pageCount: number;
  worksheetPages: number;
  checklist: string[];
}): Listing {
  const { config, subtitle } = input;
  if (config.focus === "nouvel-an-chinois") return nouvelAnListing(input);
  const coloring = input.checklist.some((item) => item.toLowerCase().includes("coloriage"));
  const title = etsyTitle(config, subtitle, coloring);
  const themeTag = THEME_TAG[config.themeId] ?? config.themeId.slice(0, 20);
  const skipped = new Set(
    config.focus === "lettres"
      ? ["dominos maths", "vocabulaire", "compter", "nombres", "coloriage magique"]
      : config.focus === "nombres"
        ? ["vocabulaire"]
        : config.focus === "noel"
          ? ["dominos maths", "gommettes"]
          : config.focus === "hiver"
            ? ["dominos maths", "gommettes", "vocabulaire"]
          : [
              ...(config.levelId === "PS" ? ["dominos maths"] : []),
              ...(coloring ? [] : ["coloriage magique"]),
            ],
  );
  const commonTags = COMMON_TAGS.filter((tag) => !skipped.has(tag));
  const focusTags =
    config.focus === "lettres"
      ? ["alphabet", "lettres", "majuscules", "graphisme"]
      : config.focus === "nombres"
        ? [config.numberMax === 5 ? "nombres 1 a 5" : "nombres 1 a 10", "compter", "chiffres"]
        : config.focus === "noel"
          ? ["compter", "graphisme", "sapin"]
          : config.focus === "hiver"
            ? ["compter", "graphisme", "hiver"]
          : [];
  const tags = takeTags([
    ...levelTags(config, subtitle),
    audience(config.levelId),
    themeTag,
    ...focusTags,
    ...commonTags,
  ]);
  const lines = input.checklist.map((item) => `- ${item}`);
  const program =
    config.focus === "lettres"
      ? "Au programme : majuscules à tracer, lettres en script à relier, première lettre d'une image, alphabet et gommettes de lettres."
      : config.focus === "nombres"
        ? config.numberMax === 5
          ? "Au programme : chiffres à tracer de 1 à 5, quantités à compter jusqu'à 5, dominos, gommettes et un coloriage magique."
          : "Au programme : chiffres à tracer, quantités à compter jusqu'à 10, dominos, gommettes et un coloriage magique."
        : config.focus === "noel"
          ? "Au programme : compter les boules et les cadeaux jusqu'à 10, graphisme (guirlandes, flocons, rubans), images de Noël à relier au mot, lettres à tracer et coloriages magiques."
          : config.focus === "hiver"
            ? "Au programme : compter les flocons, graphisme des branches, formes du bonhomme de neige, émotions en pictogrammes et coloriages magiques avec corrigé."
          : config.levelId === "PS"
            ? coloring
              ? "Au programme : vocabulaire (relier l'image au mot, étiquettes), gommettes, jeu à découper, grand ou petit, classer, ombres, labyrinthe et coloriages magiques, sur le même thème."
              : "Au programme : vocabulaire (relier l'image au mot, étiquettes), gommettes, jeu à découper, grand ou petit, classer, ombres et labyrinthe, sur le même thème."
            : coloring
              ? "Au programme : vocabulaire (relier l'image au mot, écrire, étiquettes), comptage de gommettes, dominos et coloriage magique, sur le même thème."
              : "Au programme : vocabulaire (relier l'image au mot, écrire, étiquettes), comptage de gommettes et dominos, sur le même thème.";
  const description = [
    `${config.title}, ${subtitle}. Pack de fiches A4 à imprimer pour les enseignants et les parents.`,
    "",
    `Le PDF compte ${input.pageCount} pages, dont ${input.worksheetPages} fiches élèves, puis les corrigés dans le même ordre.`,
    program,
    "",
    "Contenu :",
    ...lines,
    "",
    "Usage : personnel et en classe, pour les enfants ou les élèves de la personne qui achète le fichier. Impression autorisée autant de fois que nécessaire pour cet usage.",
    "La revente, le partage du fichier et la publication en ligne ne sont pas autorisés, même à titre gratuit.",
    "",
    "Usako School",
  ].join("\n");

  assertNoLongDash(tags.join("\n"), "tags");
  assertNoLongDash(description, "description");

  const text = [
    "Titre (140 caracteres max)",
    title,
    "",
    "Tags (13, 20 caracteres max)",
    ...tags,
    "",
    "Description",
    description,
    "",
  ].join("\n");

  return { title, tags, description, text: assertNoLongDash(text, "listing.txt") };
}
