// =====================================================================
// Le Gai Savoir - langues de la dictee et annee d'etude de chaque langue
//
// profils.langues (script SQL dictee 1) : { "anglais": "CP", "espagnol": "5e" }
//   cle = langue etudiee, valeur = classe ou l'etude a commence.
//   Le francais est toujours propose. Champ vide (null) = reglage par defaut :
//   anglais depuis le CP. La deuxieme langue (espagnol ou allemand) est
//   cochee par les parents dans les Reglages ; elle commence par defaut en 5e.
// L'annee d'etude se deduit de la classe actuelle : elle avance toute seule
// quand les parents changent la classe a la rentree.
// =====================================================================

export const CLASSES = ["CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "2nde", "1re", "Tle", "adulte"];

// Langues de la nouvelle dictee (latin et grec restent dans les controles)
export const LANGUES_DICTEE = [
  { code: "francais", libelle: "Français", debut: null },
  { code: "anglais", libelle: "Anglais", debut: "CP" },
  { code: "espagnol", libelle: "Espagnol", debut: "5e" },
  { code: "allemand", libelle: "Allemand", debut: "5e" },
];
export const LANGUES_ETRANGERES = LANGUES_DICTEE.filter((l) => l.code !== "francais");

const rang = (classe) => {
  const i = CLASSES.indexOf(classe);
  return i < 0 ? CLASSES.length - 1 : i;
};

// Classe de debut proposee quand un parent coche une langue : le debut habituel,
// sans depasser la classe actuelle de l'enfant
export function debutParDefaut(code, niveau) {
  const l = LANGUES_DICTEE.find((x) => x.code === code);
  if (!l || !l.debut) return null;
  return rang(l.debut) <= rang(niveau) ? l.debut : CLASSES[rang(niveau)];
}

// Langues etrangeres etudiees : { code: classeDeDebut }
export function languesEtudiees(profil) {
  const brut = profil && profil.langues;
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return { anglais: debutParDefaut("anglais", profil?.niveau) };
  const res = {};
  for (const l of LANGUES_ETRANGERES) {
    if (brut[l.code] !== undefined && brut[l.code] !== null) res[l.code] = CLASSES.includes(brut[l.code]) ? brut[l.code] : debutParDefaut(l.code, profil.niveau);
  }
  return res;
}

// Langues proposees a l'eleve pour une dictee, francais en tete
export function languesDuProfil(profil) {
  const etudiees = languesEtudiees(profil);
  return LANGUES_DICTEE.filter((l) => l.code === "francais" || etudiees[l.code]);
}

// Annee d'etude (1 = premiere annee) ; null pour le francais
export function anneeLangue(profil, code) {
  if (code === "francais") return null;
  const debut = languesEtudiees(profil)[code];
  if (!debut) return null;
  return Math.max(1, rang(profil.niveau) - rang(debut) + 1);
}

export function libelleAnnee(n) {
  if (!n) return "";
  return n === 1 ? "1re année" : n + "e année";
}
