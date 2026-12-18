import { FicheError } from "@/lib/fiches/access";

import type { VocabTheme, VocabWord } from "@/lib/vocabulaire/types";

function words(
  pack: string,
  entries: ReadonlyArray<readonly [string, string, string?]>,
): VocabWord[] {
  return entries.map(([id, label, file]) => ({
    id: `${pack}-${id}`,
    label,
    imageUrl: `/assets/packs/${pack}/${file ?? id}.png`,
  }));
}

// maman et papa tiennent lieu de mère et de père.
// Leurs dessins se confondent avec tante, oncle, sœur, cousine, frère et cousin.
// Enfant, frère et cousin sont le même garçon : seule la couleur du tee-shirt change.
export const FAMILY_LOOKALIKES: readonly (readonly [string, string])[] = [
  ["famille-maman", "famille-tante"],
  ["famille-soeur", "famille-cousine"],
  ["famille-frere", "famille-cousin"],
  ["famille-papa", "famille-oncle"],
  ["famille-enfant", "famille-frere"],
  ["famille-enfant", "famille-cousin"],
];

// Dessins trop proches d'un mot plus clair du même catalogue.
// Ils restent dans la galerie des packs. Les fiches où l'élève associe
// une image à un mot ne les tirent pas au hasard.
export const MATCHING_EXCLUSIONS: readonly {
  id: string;
  label: string;
  resembles: string;
}[] = [
  { id: "animaux-chaton", label: "chaton", resembles: "chat" },
  { id: "animaux-chatte", label: "chatte", resembles: "chat" },
  { id: "animaux-matou", label: "matou", resembles: "chat" },
  { id: "animaux-chiot", label: "chiot", resembles: "chien" },
  { id: "animaux-chienne", label: "chienne", resembles: "chien" },
  { id: "animaux-toutou", label: "toutou", resembles: "chien" },
  { id: "animaux-veau", label: "veau", resembles: "vache" },
  { id: "animaux-taureau", label: "taureau", resembles: "vache" },
  { id: "animaux-genisse", label: "génisse", resembles: "vache" },
];

export const MATCHING_EXCLUDED_IDS: ReadonlySet<string> = new Set(
  MATCHING_EXCLUSIONS.map((item) => item.id),
);

export const VOCAB_THEMES: readonly VocabTheme[] = [
  {
    id: "animaux",
    title: "Animaux",
    words: words("animaux", [
      ["chat", "chat"],
      ["chaton", "chaton"],
      ["chien", "chien"],
      ["chiot", "chiot"],
      ["oiseau", "oiseau"],
      ["poussin", "poussin"],
      ["poule", "poule"],
      ["coq", "coq"],
      ["vache", "vache"],
      ["taureau", "taureau"],
      ["veau", "veau"],
    ]),
  },
  {
    id: "corps",
    title: "Corps humain",
    words: words("corps", [
      ["tete", "tête"],
      ["cheveux", "cheveux"],
      ["yeux", "yeux"],
      ["nez", "nez"],
      ["bouche", "bouche"],
      ["oreilles", "oreilles"],
      ["cou", "cou"],
      ["nuque", "nuque"],
      ["epaule", "épaule"],
      ["ventre", "ventre"],
      ["dos", "dos"],
      ["bras", "bras"],
      ["coude", "coude"],
      ["main", "main"],
      ["doigts", "doigts"],
      ["jambe", "jambe"],
      ["genou", "genou"],
      ["pied", "pied"],
      ["orteils", "orteils"],
    ]),
  },
  {
    id: "famille",
    title: "Famille",
    words: words("famille", [
      ["maman", "maman"],
      ["papa", "papa"],
      ["bebe", "bébé"],
      ["enfant", "enfant"],
      ["grand-mere", "grand-mère"],
      ["grand-pere", "grand-père"],
      ["frere", "frère"],
      ["soeur", "sœur"],
      ["cousin", "cousin"],
      ["cousine", "cousine"],
      ["oncle", "oncle"],
      ["tante", "tante"],
    ]),
  },
  {
    id: "emotions",
    title: "Émotions",
    words: words("emotions", [
      ["joie", "joie"],
      ["bonheur", "bonheur"],
      ["rire", "rire"],
      ["sourire", "sourire"],
      ["tristesse", "tristesse"],
      ["chagrin", "chagrin"],
      ["larme", "larme"],
      ["peine", "peine"],
      ["colere", "colère"],
      ["rage", "rage"],
      ["furie", "furie"],
      ["enervement", "énervement"],
      ["peur", "peur"],
      ["frayeur", "frayeur"],
      ["inquietude", "inquiétude"],
      ["anxiete", "anxiété"],
    ]),
  },
  {
    id: "legumes",
    title: "Légumes",
    words: words("legumes", [
      ["carotte", "carotte"],
      ["tomate", "tomate"],
      ["concombre", "concombre"],
      ["radis", "radis"],
      ["salade", "salade"],
      ["epinard", "épinard"],
      ["chou", "chou"],
      ["poireau", "poireau"],
      ["pomme-de-terre", "pomme de terre"],
      ["betterave", "betterave"],
      ["navet", "navet"],
      ["oignon", "oignon"],
      ["courgette", "courgette"],
      ["aubergine", "aubergine"],
      ["poivron", "poivron"],
      ["mais", "maïs"],
    ]),
  },
  {
    id: "meteo",
    title: "Météo",
    words: words("meteo", [
      ["soleil", "soleil"],
      ["nuage", "nuage"],
      ["pluie", "pluie"],
      ["vent", "vent"],
      ["orage", "orage"],
      ["eclair", "éclair"],
      ["tonnerre", "tonnerre"],
      ["arcenciel", "arc-en-ciel"],
      ["neige", "neige"],
      ["grele", "grêle"],
      ["givre", "givre"],
      ["brouillard", "brouillard"],
      ["bruine", "bruine"],
      ["averse", "averse"],
      ["tempete", "tempête"],
      ["eclaircie", "éclaircie"],
    ]),
  },
  {
    id: "scolaire",
    title: "Matériel scolaire",
    words: words("scolaire", [
      ["crayon", "crayon"],
      ["stylo", "stylo"],
      ["gomme", "gomme"],
      ["feutre", "feutre"],
      ["regle", "règle"],
      ["ciseaux", "ciseaux"],
      ["colle", "colle"],
      ["taillecrayon", "taille-crayon"],
      ["cartable", "cartable"],
      ["trousse", "trousse"],
      ["casier", "casier"],
      ["etagere", "étagère"],
      ["tableau", "tableau"],
      ["bureau", "bureau"],
      ["chaise", "chaise"],
      ["cahier", "cahier"],
    ]),
  },
  {
    id: "vehicules",
    title: "Véhicules",
    words: words("vehicules", [
      ["voiture", "voiture"],
      ["bus", "bus"],
      ["camion", "camion"],
      ["ambulance", "ambulance"],
      ["pompier", "pompier"],
      ["police", "police"],
      ["velo", "vélo"],
      ["moto", "moto"],
      ["trottinette", "trottinette"],
      ["tracteur", "tracteur"],
      ["avion", "avion"],
      ["helicoptere", "hélicoptère"],
      ["fusee", "fusée"],
      ["montgolfiere", "montgolfière"],
      ["bateau", "bateau"],
      ["voilier", "voilier"],
      ["kayak", "kayak"],
      ["sousmarin", "sous-marin"],
    ]),
  },
  {
    id: "vetements",
    title: "Vêtements",
    words: words("vetements", [
      ["pull", "pull"],
      ["t-shirt", "t-shirt"],
      ["chemise", "chemise"],
      ["veste", "veste"],
      ["pantalon", "pantalon"],
      ["jupe", "jupe"],
      ["short", "short"],
      ["robe", "robe"],
      ["chaussette", "chaussette"],
      ["chaussure", "chaussure"],
      ["botte", "botte"],
      ["sandale", "sandale"],
      ["bonnet", "bonnet"],
      ["echarpe", "écharpe"],
      ["gant", "gant"],
      ["casquette", "casquette"],
    ]),
  },
  {
    id: "noel",
    title: "Noël",
    words: words("noel", [
      ["sapin", "sapin"],
      ["cadeau", "cadeau"],
      ["boule", "boule"],
      ["lutin", "lutin"],
      ["renne", "renne"],
      ["bonnet", "bonnet"],
      ["neige", "neige"],
      ["bougie", "bougie"],
      ["cloche", "cloche"],
      ["houx", "houx"],
      ["flocon", "flocon"],
      ["ruban", "ruban"],
    ]),
  },
  {
    id: "nouvel-an-chinois",
    title: "Nouvel An chinois",
    words: words("nouvel-an-chinois", [
      ["lanterne", "lanterne"],
      ["dragon", "dragon"],
      ["chevre", "chèvre"],
      ["enveloppe", "enveloppe"],
      ["lion", "lion"],
      ["ravioli", "ravioli"],
      ["petard", "pétard"],
      ["baguettes", "baguettes"],
      ["eventail", "éventail"],
      ["tambour", "tambour"],
      ["mandarine", "mandarine"],
      ["feu", "feu d'artifice", "feu-artifice"],
    ]),
  },
];

const BY_ID = new Map(VOCAB_THEMES.map((theme) => [theme.id, theme]));
const WORD_BY_ID = new Map<string, VocabWord>();
const WORD_BY_URL = new Map<string, VocabWord>();

for (const theme of VOCAB_THEMES) {
  for (const word of theme.words) {
    WORD_BY_ID.set(word.id, word);
    WORD_BY_URL.set(word.imageUrl, word);
  }
}

export function getBankWord(id: string): VocabWord | null {
  return WORD_BY_ID.get(id) ?? null;
}

export function getBankWordByUrl(imageUrl: string): VocabWord | null {
  return WORD_BY_URL.get(imageUrl) ?? null;
}

export function getVocabTheme(id: string): VocabTheme {
  const theme = BY_ID.get(id);
  if (!theme) {
    throw new FicheError("Ce thème est introuvable.");
  }
  return theme;
}

export function assertVocabThemes(themes: readonly VocabTheme[] = VOCAB_THEMES): void {
  const ids = new Set<string>();
  const urls = new Set<string>();
  for (const theme of themes) {
    if (!theme.title.trim() || theme.words.length < 8) {
      throw new FicheError(`${theme.id}: il faut au moins huit mots.`);
    }
    const distinct = theme.words.filter((word) => !MATCHING_EXCLUDED_IDS.has(word.id));
    if (distinct.length < 6) {
      throw new FicheError(`${theme.id}: plus assez de mots distincts pour relier.`);
    }
    for (const word of theme.words) {
      if (ids.has(word.id)) {
        throw new FicheError(`Mot en double: ${word.id}`);
      }
      ids.add(word.id);
      if (!word.label.trim()) {
        throw new FicheError(`${word.id}: mot vide.`);
      }
      if (!word.imageUrl.startsWith("/assets/packs/") || !word.imageUrl.endsWith(".png")) {
        throw new FicheError(`${word.id}: image invalide.`);
      }
      if (urls.has(word.imageUrl)) {
        throw new FicheError(`Image en double: ${word.imageUrl}`);
      }
      urls.add(word.imageUrl);
    }
  }
}

assertVocabThemes();
