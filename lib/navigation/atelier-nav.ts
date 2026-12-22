// Une seule liste pour le menu « Mon atelier », l'accueil et la page /teacher.
// Si on ajoute un atelier, on l'ajoute ici et il apparaît partout.

export type AtelierAccess = "free" | "mixed" | "catalogue";

export type AtelierEntry = {
  href: string;
  label: string;
  icon: string;
  description: string;
  access: AtelierAccess;
  // Pour ne pas allumer « Packs de jeux » quand on est sur le trombinoscope ou le Dobble.
  exact?: boolean;
};

export type AtelierBlock = {
  id: "creer" | "jeux" | "classe";
  title: string;
  intro: string;
  entries: AtelierEntry[];
};

export const ACCESS_LABELS: Record<AtelierAccess, string> = {
  free: "Gratuit",
  mixed: "1 modèle gratuit, les autres en Premium",
  catalogue: "Packs gratuits et PDF payants",
};

export const COLORIAGE_ENTRY: AtelierEntry = {
  href: "/teacher/coloriages",
  label: "Coloriage mystère",
  icon: "🎨",
  description:
    "Par couleurs, par chiffres ou par calculs, de la PS au CE2. Fiche élève et corrigé.",
  access: "free",
};

export const MATHS_ENTRY: AtelierEntry = {
  href: "/teacher/gommettes",
  label: "Gommettes et dominos",
  icon: "🔢",
  description: "Gommettes, dominos et jeux à découper, de la petite à la grande section.",
  access: "mixed",
};

export const VOCABULAIRE_ENTRY: AtelierEntry = {
  href: "/teacher/vocabulaire",
  label: "Vocabulaire",
  icon: "🔤",
  description: "Relier, écrire le mot ou découper des étiquettes, avec un thème ou tes images.",
  access: "mixed",
};

export const LECTURE_ENTRY: AtelierEntry = {
  href: "/teacher/lecture",
  label: "Lecture CP",
  icon: "📖",
  description: "Une grille de syllabes et une petite phrase pour chaque son.",
  access: "mixed",
};

export const MATHS_CP_ENTRY: AtelierEntry = {
  href: "/teacher/maths-cp",
  label: "Maths CP",
  icon: "🧮",
  description: "Décomposer les nombres, dessiner des pommes, relier.",
  access: "mixed",
};

export const PACKS_ENTRY: AtelierEntry = {
  href: "/teacher/packs",
  label: "Packs de jeux",
  icon: "🧩",
  description: "Crée tes packs de mots et d'images, puis imprime memory, loto et jeu des familles.",
  access: "free",
  exact: true,
};

export const DOBBLE_ENTRY: AtelierEntry = {
  href: "/teacher/packs/dobble",
  label: "Dobble",
  icon: "🃏",
  description: "Un jeu de cartes Dobble avec tes symboles ou tes images, à imprimer et découper.",
  access: "free",
};

export const TROMBINOSCOPE_ENTRY: AtelierEntry = {
  href: "/teacher/packs/trombinoscope",
  label: "Trombinoscope",
  icon: "📸",
  description: "Photos, prénoms et phrases de tes élèves, plus les étiquettes porte-manteau.",
  access: "free",
};

export const EMPLOI_DU_TEMPS_ENTRY: AtelierEntry = {
  href: "/emploi-du-temps",
  label: "Emploi du temps",
  icon: "🗓️",
  description: "Un emploi du temps pensé pour la maternelle, à personnaliser et à imprimer.",
  access: "free",
};

export const PROGRES_ENTRY: AtelierEntry = {
  href: "/teacher/progres",
  label: "Tableau de progrès",
  icon: "⭐",
  description: "Un tableau de compétences pour la classe ou pour un élève.",
  access: "mixed",
};

export const CATALOGUE_ENTRY: AtelierEntry = {
  href: "/packs",
  label: "Catalogue",
  icon: "📦",
  description: "Des packs déjà prêts à télécharger, et des PDF payants déjà mis en page.",
  access: "catalogue",
};

export const MATERNELLE_ENTRIES: AtelierEntry[] = [MATHS_ENTRY, VOCABULAIRE_ENTRY, COLORIAGE_ENTRY];

export const CP_ENTRIES: AtelierEntry[] = [LECTURE_ENTRY, MATHS_CP_ENTRY];

export const CREER_ENTRIES: AtelierEntry[] = [...MATERNELLE_ENTRIES, ...CP_ENTRIES];

export const JEUX_ENTRIES: AtelierEntry[] = [PACKS_ENTRY, DOBBLE_ENTRY];

export const CLASSE_ENTRIES: AtelierEntry[] = [
  TROMBINOSCOPE_ENTRY,
  EMPLOI_DU_TEMPS_ENTRY,
  PROGRES_ENTRY,
];

// Les trois blocs de l'accueil et de la page /teacher.
export const HOME_BLOCKS: AtelierBlock[] = [
  {
    id: "creer",
    title: "Créer une fiche",
    intro: "Choisis un atelier, règle la fiche, imprime l'élève et le corrigé.",
    entries: CREER_ENTRIES,
  },
  {
    id: "classe",
    title: "Organiser la classe",
    intro: "Les documents de la classe, prêts à imprimer.",
    entries: CLASSE_ENTRIES,
  },
  {
    id: "jeux",
    title: "Packs et jeux",
    intro: "Des packs tout prêts, ou des jeux à composer toi-même.",
    entries: [CATALOGUE_ENTRY, ...JEUX_ENTRIES],
  },
];

// Les groupes du menu « Mon atelier » (menu déroulant et menu mobile), rangés par niveau.
export const MENU_GROUPS: { title: string; entries: AtelierEntry[] }[] = [
  { title: "Maternelle (PS · MS · GS)", entries: MATERNELLE_ENTRIES },
  { title: "CP", entries: CP_ENTRIES },
  { title: "Jeux à composer", entries: JEUX_ENTRIES },
];

// « Organiser la classe » est un menu à part (barre du haut, visible même sans compte)
// qui reprend la place du lien « Emploi du temps » : Trombinoscope, Emploi du temps,
// Tableau de progrès. Plus de doublon avec l'ancien lien.
export const CLASSE_MENU_TITLE = "Organiser la classe";
