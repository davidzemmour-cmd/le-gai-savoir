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
