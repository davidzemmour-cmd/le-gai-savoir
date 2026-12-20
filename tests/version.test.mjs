// Test automatique : les numeros de version doivent rester coherents (sans reseau).
// Lancer : node tests/version.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const js = lire("js/version.js");
const json = JSON.parse(lire("version.json"));
const sw = lire("sw.js");

const interne = Number(js.match(/export const VERSION = (\d+)/)[1]);
const affichee = js.match(/VERSION_AFFICHEE = "([\d.]+)"/)[1];
const cache = sw.match(/const CACHE = "gai-savoir-v(\d+)"/)[1];

assert.equal(json.version, interne, "version.json et version.js : meme numero interne");
assert.equal(json.affichee, affichee, "version.json et version.js : meme numero affiche");
assert.equal(Number(cache), interne, "CACHE de sw.js : meme numero interne");
assert.match(affichee, /^\d+\.\d+\.\d+$/);

// 1.10.2 : la dictee ne passe plus par cartes_depuis_controle (seules les cartes de mots rates existent)
const ctrl = lire("js/ecrans/controle.js");
assert.match(ctrl, /if \(dicteeSeule\) return cartesDeLaDictee/);
// 1.11.0 : l'attente de Reviser affiche compteur de secondes, etape en cours et duree maximale
const { htmlPreparationCartes } = await import("../js/outils.js");
const h = htmlPreparationCartes(7.4, [{ texte: "Etape A", statut: "fait" }, { texte: "Etape B", statut: "en_cours" }], "Jusqu'à deux minutes au plus.");
assert.match(h, /Préparation de vos cartes…/);
assert.match(h, /<div class="chrono">7 s<\/div>/);
assert.match(h, /<li class="en_cours"><span class="puce"><\/span>Etape B<\/li>/);
assert.match(h, /deux minutes au plus/);
assert.match(h, /ne fermez pas cette page/);
assert.match(htmlPreparationCartes(-3, [], "x"), />0 s</);
const rev = lire("js/ecrans/reviser.js");
assert.doesNotMatch(rev, /<div class="attente">Préparation de vos cartes/);
assert.match(rev, /htmlPreparationCartes\(/);
console.log("OK version", affichee);
