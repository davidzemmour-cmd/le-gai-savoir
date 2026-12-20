// =====================================================================
// Le Gai Savoir - correction d'une dictee, sans IA, mot a mot (version 1.9.0)
// Fonctions pures (aucun acces a la page) : le meme calcul est recopie dans l'Edge Function
// "corriger-controle" de Supabase, qui fait foi pour la note enregistree.
//
// Regles :
//  - un mot oublie, un mot en trop, un mot faux (grammaire, accord, conjugaison, homophone,
//    orthographe) = 1 faute ;
//  - majuscule oubliee ou en trop = demi-faute ; ponctuation oubliee ou fausse = demi-faute ;
//  - accent seul oublie : faute en francais, demi-faute dans une langue etrangere ;
//  - u, o, a avec trema, n avec tilde et ß oublies ou remplaces : mot faux, dans toutes les langues ;
//  - les retours a la ligne ne comptent pas.
// Bareme : on part de 20 ; 1 point retire par faute en dictee complete, 2 en dictee courte
// (4 phrases ou moins) ; une demi-faute vaut la moitie ; plancher a 0.
// L'alignement est fait par programmation dynamique : un mot oublie ne decale pas les suivants.
// =====================================================================

export const MAX_PHRASES_COURTE = 4;

// Nombre de points retires par faute entiere
export const pointsParFaute = (nbPhrases) => (nbPhrases <= MAX_PHRASES_COURTE ? 2 : 1);

const MOT = "[\\p{L}\\p{M}\\p{N}]+(?:['’\\-][\\p{L}\\p{M}\\p{N}]+)*";
const JETON = new RegExp("(" + MOT + ")|([^\\s\\p{L}\\p{M}\\p{N}]+)", "gu");

const apostropheDroite = (t) => t.replace(/[’‘`´]/g, "'");

// Ponctuation mise sous une forme comparable : guillemets, tirets et points de suspension equivalents
function formePonctuation(run) {
  return apostropheDroite(run)
    .replace(/[«»“”„"‹›]/g, '"')
    .replace(/[–—―‐-]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, "");
}

// Decoupe un texte en mots, chacun suivi de la ponctuation qui le suit ("apres").
// "debut" : ponctuation avant le premier mot.
export function decouper(texte) {
  const mots = [];
  let debut = "";
  for (const m of String(texte ?? "").matchAll(JETON)) {
    if (m[1] !== undefined) mots.push({ mot: apostropheDroite(m[1]), brut: m[1], apres: "" });
    else if (mots.length) mots[mots.length - 1].apres += m[2];
    else debut += m[2];
  }
  return { mots, debut };
}

// Retire les accents ordinaires, garde le trema de a/o/u, le tilde de n et ß
function sansAccentsOrdinaires(texte) {
  let sortie = "", base = "";
  for (const c of texte.normalize("NFD")) {
    if (/\p{M}/u.test(c)) {
      if ((c === "\u0308" && /[aouAOU]/.test(base)) || (c === "\u0303" && /[nN]/.test(base))) sortie += c;
    } else { sortie += c; base = c; }
  }
  return sortie.normalize("NFC");
}

// Compare le mot attendu et le mot ecrit : { valeur: 0 | 0.5 | 1, motif }
export function comparerMots(attendu, ecrit, stricte) {
  if (attendu === ecrit) return { valeur: 0, motif: "" };
  if (attendu.toLowerCase() === ecrit.toLowerCase()) return { valeur: 0.5, motif: "majuscule" };
  if (sansAccentsOrdinaires(attendu.toLowerCase()) === sansAccentsOrdinaires(ecrit.toLowerCase())) {
    const casse = sansAccentsOrdinaires(attendu) !== sansAccentsOrdinaires(ecrit);
    if (stricte) return { valeur: 1, motif: "accent" };
    return { valeur: casse ? 1 : 0.5, motif: casse ? "accent et majuscule" : "accent" };
  }
  return { valeur: 1, motif: "mot" };
}

// Corrige une dictee.
//   phrases : tableau des phrases attendues (texte juste de chaque phrase)
//   ecrit   : tout le texte de l'eleve
//   options : { stricte } (true en francais : un accent oublie est une faute entiere)
// Renvoie { elements, fautes, nbPhrases, note }.
// elements, dans l'ordre de lecture :
//   { type: "mot", phrase, attendu, ecrit, apres, valeur, motif, ponct }  ponct : { attendu, ecrit } si fausse (demi-faute)
//   { type: "oublie", phrase, attendu, ponct? }
//   { type: "trop", phrase, ecrit }
export function corrigerDictee(phrases, ecrit, options = {}) {
  const stricte = !!options.stricte;
  const att = [];
  phrases.forEach((p, k) => { for (const m of decouper(p).mots) att.push({ ...m, phrase: k }); });
  const dec = decouper(ecrit);
  const ec = dec.mots;
  const n = att.length, m = ec.length;

  const sub = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => comparerMots(att[i].mot, ec[j].mot, stricte)));
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) d[i][0] = i;
  for (let j = 1; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    d[i][j] = Math.min(d[i - 1][j - 1] + sub[i - 1][j - 1].valeur, d[i - 1][j] + 1, d[i][j - 1] + 1);
  }

  // Chemin retenu, du dernier mot au premier ; en cas d'egalite on prefere l'association des deux mots
  const chemin = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + sub[i - 1][j - 1].valeur) { chemin.push(["mot", i - 1, j - 1]); i--; j--; }
    else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { chemin.push(["oublie", i - 1, -1]); i--; }
    else { chemin.push(["trop", -1, j - 1]); j--; }
  }
  chemin.reverse();

  const elements = [];
  let fautes = 0;
  let phraseCourante = 0;
  for (const [type, i, j] of chemin) {
    if (type === "mot") {
      const { valeur, motif } = sub[i][j];
      phraseCourante = att[i].phrase;
      const el = { type: "mot", phrase: phraseCourante, attendu: att[i].brut, ecrit: ec[j].brut, apres: ec[j].apres, valeur, motif };
      fautes += valeur;
      if (formePonctuation(att[i].apres) !== formePonctuation(ec[j].apres)) {
        el.ponct = { attendu: att[i].apres, ecrit: ec[j].apres };
        fautes += 0.5;
      }
      elements.push(el);
    } else if (type === "oublie") {
      phraseCourante = att[i].phrase;
      elements.push({ type: "oublie", phrase: phraseCourante, attendu: att[i].brut, apres: att[i].apres });
      fautes += 1;
    } else {
      elements.push({ type: "trop", phrase: phraseCourante, ecrit: ec[j].brut, apres: ec[j].apres });
      fautes += 1;
    }
  }
  // Signe place avant le premier mot (guillemet ouvrant, « ¿ »...) : une demi-faute s'il manque ou differe
  const debutAttendu = att.length ? decouper(phrases.join(" ")).debut : "";
  let debut = null;
  if (formePonctuation(debutAttendu) !== formePonctuation(dec.debut)) {
    debut = { attendu: debutAttendu, ecrit: dec.debut };
    fautes += 0.5;
  }

  return { elements, debut, fautes, nbPhrases: phrases.length, note: noteDictee(fautes, phrases.length), motsAttendus: n, motsEcrits: m };
}

// Note sur 20 : plancher a 0, arrondie au quart de point
export function noteDictee(fautes, nbPhrases) {
  const brute = Math.max(0, 20 - pointsParFaute(nbPhrases) * fautes);
  return Math.round(brute * 4) / 4;
}
