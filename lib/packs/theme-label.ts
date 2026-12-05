// Libellé affiché pour un thème déjà stocké. Fantasy n'est plus proposable
// dans les formulaires, mais les lignes existantes gardent cette valeur.
export function resourceThemeLabel(theme: string | null | undefined) {
  if (theme === "General") {
    return "Général";
  }

  if (theme === "Fantasy") {
    return "Fantaisie";
  }

  return "Général";
}
