// Tests automatiques de la correction des dictees (sans IA, sans reseau).
// Lancer : node tests/dictee.test.mjs
import assert from "node:assert/strict";
import { corrigerDictee, noteDictee, pointsParFaute } from "../js/dictee.js";
import { textePourLecture } from "../js/oral.js";

const PH = ["Les enfants jouent dans le jardin.", "Ils mangent des pommes, puis ils rentrent.", "Le soir, tout est calme.", "La nuit tombe doucement.", "Les étoiles brillent.", "Demain, il fera beau."];
const juste = PH.join(" ");
const f = (texte, phrases = PH, stricte = true) => corrigerDictee(phrases, texte, { stricte });

// Texte parfait
assert.equal(f(juste).fautes, 0);
assert.equal(f(juste).note, 20);
// Retours a la ligne et espaces multiples : sans effet
assert.equal(f(PH.join("\n\n  ")).fautes, 0);
// Mot oublie : une faute, et les suivants ne sont pas decales
let r = f(juste.replace("jouent ", ""));
assert.equal(r.fautes, 1);
assert.equal(r.elements.filter((e) => e.type === "oublie").length, 1);
assert.equal(r.elements.find((e) => e.type === "oublie").attendu, "jouent");
// Mot en trop : une faute
r = f(juste.replace("le jardin", "le grand jardin"));
assert.equal(r.fautes, 1);
assert.equal(r.elements.find((e) => e.type === "trop").ecrit, "grand");
// Majuscule oubliee : demi-faute
assert.equal(f(juste.replace("Les enfants", "les enfants")).fautes, 0.5);
// Ponctuation oubliee, fausse : demi-faute chacune
assert.equal(f(juste.replace("pommes,", "pommes")).fautes, 0.5);
assert.equal(f(juste.replace("calme.", "calme!")).fautes, 0.5);
assert.equal(f(juste.replace("beau.", "beau")).fautes, 0.5);
// Accent oublie : faux en francais, demi-faute en langue etrangere
assert.equal(f(juste.replace("étoiles", "etoiles")).fautes, 1);
assert.equal(f(juste.replace("étoiles", "etoiles"), PH, false).fautes, 0.5);
// Grammaire / homophone / accord : mot faux
assert.equal(f(juste.replace("jouent", "joue")).fautes, 1);
assert.equal(f(juste.replace("Ils mangent", "Il mange")).fautes, 2);
assert.equal(f(juste.replace("des pommes", "d'est pommes")).fautes, 1); // un seul mot faux
// Trema, tilde, eszett : mot faux meme en langue etrangere
const de = ["Das Mädchen isst Fußball."];
assert.equal(corrigerDictee(de, "Das Madchen isst Fußball.", { stricte: false }).fautes, 1);
assert.equal(corrigerDictee(de, "Das Mädchen isst Fussball.", { stricte: false }).fautes, 1);
assert.equal(corrigerDictee(["El niño está aquí."], "El nino está aquí.", { stricte: false }).fautes, 1);
assert.equal(corrigerDictee(["El niño está aquí."], "El niño esta aquí.", { stricte: false }).fautes, 0.5);
// Guillemets et apostrophes equivalents
assert.equal(corrigerDictee(["Il dit : « C’est beau. »"], 'Il dit : "C\'est beau."', { stricte: true }).fautes, 0);
// Bareme
assert.equal(pointsParFaute(3), 2);
assert.equal(pointsParFaute(4), 2);
assert.equal(pointsParFaute(5), 1);
assert.equal(noteDictee(5, 6), 15); // complete : 4 fautes + 2 demi-fautes
assert.equal(noteDictee(5, 3), 10); // courte : meme total = 2 points par faute
assert.equal(noteDictee(40, 6), 0); // plancher
// Exemple du cahier des charges, de bout en bout (complete : 4 fautes, 2 demi-fautes)
let t = juste.replace("jouent ", "").replace("étoiles", "etoiles").replace("Ils mangent", "Il mange").replace("Les enfants", "les enfants").replace("pommes,", "pommes");
r = f(t);
assert.equal(r.fautes, 5);
assert.equal(r.note, 15);
// Texte vide : tout est oublie, note 0
assert.equal(f("").note, 0);
// Dictee longue (une page) : calcul instantane
const longue = Array.from({ length: 40 }, (_, k) => "Phrase numéro " + k + " avec quelques mots simples pour la dictée, puis la fin.");
const t0 = Date.now();
assert.equal(corrigerDictee(longue, longue.join(" ").replace("numéro 7", "7"), { stricte: true }).fautes, 1);
assert.ok(Date.now() - t0 < 500);

// Ponctuation dite a voix haute
assert.equal(textePourLecture("Bonjour, le monde.", "fr-FR"), "Bonjour, virgule, le monde, point.");
assert.match(textePourLecture("Il dit : « Oui ! »", "fr-FR"), /deux-points.*ouvrez les guillemets.*point d'exclamation.*fermez les guillemets/);
assert.match(textePourLecture("Hello, world.", "en-GB"), /comma.*full stop/);
assert.match(textePourLecture("Hallo, Welt.", "de-DE"), /Komma.*Punkt/);
assert.match(textePourLecture("Hola, mundo.", "es-ES"), /coma.*punto/);
assert.match(textePourLecture("Bonjour.", "fr-FR", { alinea: true }), /^À la ligne/);
// Les apostrophes et les traits d'union ne sont pas de la ponctuation
assert.equal(textePourLecture("C'est peut-être l'été.", "fr-FR"), "C'est peut-être l'été, point.");
console.log("Tous les tests de la dictée passent.");

// ---- Cartes de revision d'une dictee (1.10.0) ----
{
  const { cartesDeDictee } = await import("../js/exercices.js");
  const phrases = Array.from({ length: 6 }, (_, i) => "Le chat " + (i % 2 ? "mange" : "dort") + " mot" + i + " sagement.");
  const q = {
    donnees: { phrases: phrases.map((t, i) => ({ id: "p" + i, audio: t })) },
    bonne_reponse: { phrases: Object.fromEntries(phrases.map((t, i) => ["p" + i, t])) },
  };
  // Aucune faute : aucune carte
  q.reponse_donnee = { texte: phrases.join(" ") };
  assert.equal(cartesDeDictee(q, "Français").length, 0);
  // Quelques mots rates : une carte par mot, avec trou, verso et audio
  q.reponse_donnee = { texte: phrases.join(" ").replace("sagement", "sagemant") };
  const c = cartesDeDictee(q, "Français");
  assert.ok(c.length >= 1 && c[0].recto.includes("_____") && c[0].audio.includes("Le chat") && c[0].verso.startsWith("sagement"));
  // Plus de 10 mots rates : 10 cartes au maximum
  q.reponse_donnee = { texte: "rien" };
  assert.equal(cartesDeDictee(q, "Français").length, 10);
  console.log("cartes de dictee : ok");
}

// ---- Affichage des nombres (1.10.0) : meme format partout ----
{
  const { nombre } = await import("../js/outils.js");
  assert.equal(nombre(16), "16");
  assert.equal(nombre("16.00"), "16");   // la base renvoie des textes comme "16.00"
  assert.equal(nombre(0), "0");
  assert.equal(nombre("0.00"), "0");
  assert.equal(nombre(16.25), "16,25");  // note au quart de point, jamais arrondie au dixième
  assert.equal(nombre(15.5), "15,5");
  assert.ok(!/^1[.,]/.test(nombre(16)));
  console.log("nombres : ok");
}

// ---- Cartes « Dictée » : creation, pas de doublon, ordre dans Réviser (1.10.1) ----
{
  const { cartesDeDictee } = await import("../js/exercices.js");
  const { cartesDuJour, nombreDuJour } = await import("../js/outils.js");
  const phrases = ["La vieille horloge du salon a cessé de sonner.", "Le vent souffle sur le massif."];
  const q = {
    donnees: { phrases: phrases.map((t, i) => ({ id: "p" + i, audio: t })) },
    bonne_reponse: { phrases: { p0: phrases[0], p1: phrases[1] } },
    reponse_donnee: { texte: "La vieille horloge du salon a cesse de sonner. Le vent souffle sur le macif." },
  };
  // Une dictée avec des mots ratés crée bien ses cartes (🔊 = audio, trou, verso)
  const a = cartesDeDictee(q, "Français");
  assert.ok(a.length >= 2 && a.length <= 10);
  assert.ok(a.every((c) => c.audio && c.recto.includes("_____") && c.verso));
  // Rouvrir la même dictée renvoie exactement les mêmes cartes (le serveur n'en crée qu'une fois :
  // « cartes_depuis_dictee » s'arrête si la dictée a déjà des cartes)
  assert.deepEqual(cartesDeDictee(q, "Français"), a);
  // Ordre dans Réviser : cartes « Dictée » d'abord, hors limite ; les autres s'arrêtent à la limite
  const dictee = a.map((c, i) => ({ id: "d" + i, notion: "Dictée" }));
  const autres = Array.from({ length: 15 }, (_, i) => ({ id: "a" + i }));
  const jour = cartesDuJour(dictee, autres, 5);
  assert.equal(jour.length, dictee.length + 5);
  assert.ok(jour.slice(0, dictee.length).every((c) => c.notion === "Dictée"));
  assert.equal(jour[dictee.length].id, "a0");
  // Compteur de l'accueil : même nombre que la séance (28 dues dont 5 dictée, limite 5 → 10)
  assert.equal(nombreDuJour(28, 5, 5), 10);
  assert.equal(nombreDuJour(28, 0, 5), 5);
  assert.equal(nombreDuJour(3, 3, 5), 3);
  assert.equal(nombreDuJour(0, 0, 5), 0);
  console.log("cartes dictée dans Réviser : ok");
}
