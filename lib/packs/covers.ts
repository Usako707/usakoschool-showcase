const READY_COVER_BY_KEY: Record<string, string> = {
  animaux: "/assets/packs/cover-animaux.png",
  couleurs: "/assets/packs/cover-couleurs.png",
  emotions: "/assets/packs/cover-emotions.png",
  vehicules: "/assets/packs/cover-vehicules.png",
  scolaire: "/assets/packs/cover-scolaire.png",
  saisons: "/assets/packs/cover-saisons.png",
  meteo: "/assets/packs/cover-meteo.png",
  vetements: "/assets/packs/cover-vetements.png",
  legumes: "/assets/packs/cover-legumes.png",
  fruits: "/assets/packs/cover-fruits.png",
  famille: "/assets/packs/cover-famille.png",
  corps: "/assets/packs/cover-corps.png",
  formes: "/assets/packs/cover-formes.png",
  "catalogue-animaux": "/assets/packs/cover-animaux.png",
  "catalogue-couleurs": "/assets/packs/cover-couleurs.png",
  "catalogue-emotions": "/assets/packs/cover-emotions.png",
  "catalogue-vehicules": "/assets/packs/cover-vehicules.png",
  "catalogue-scolaire": "/assets/packs/cover-scolaire.png",
  "catalogue-saisons": "/assets/packs/cover-saisons.png",
  "catalogue-meteo": "/assets/packs/cover-meteo.png",
  "catalogue-vetements": "/assets/packs/cover-vetements.png",
  "catalogue-legumes": "/assets/packs/cover-legumes.png",
  "catalogue-fruits": "/assets/packs/cover-fruits.png",
  "catalogue-famille": "/assets/packs/cover-famille.png",
  "catalogue-corps": "/assets/packs/cover-corps.png",
  "catalogue-formes": "/assets/packs/cover-formes.png",
  "materiel scolaire": "/assets/packs/cover-scolaire.png",
  "corps humain": "/assets/packs/cover-corps.png",
};

function normalizeCoverKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function resolvePackCoverUrl(pack: { title: string; slug: string }): string | null {
  const slugKey = normalizeCoverKey(pack.slug);
  if (READY_COVER_BY_KEY[slugKey]) {
    return READY_COVER_BY_KEY[slugKey];
  }

  const titleKey = normalizeCoverKey(pack.title);
  if (READY_COVER_BY_KEY[titleKey]) {
    return READY_COVER_BY_KEY[titleKey];
  }

  for (const [key, url] of Object.entries(READY_COVER_BY_KEY)) {
    if (slugKey.includes(key) || titleKey.includes(key)) {
      return url;
    }
  }

  return null;
}
