// Test automatique : la seule connexion est « Se connecter avec RadioApps » (sans reseau).
// Lancer : node tests/connexion.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const lire = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const fichiers = readdirSync(new URL("../js", import.meta.url), { recursive: true })
  .map(String).filter((f) => f.endsWith(".js"));

// Plus aucun appel ni ecran de l'ancien mot de passe
for (const f of fichiers) {
  assert.doesNotMatch(lire("js/" + f),
    /signInWithPassword|resetPasswordForEmail|updateUser|PASSWORD_RECOVERY|current-password|new-password|href="#\/nouveau-mot-de-passe/, f);
}

// Ecran de connexion : message d'information, bouton, phrase et signature RadioApps, aucun champ
const app = lire("js/app.js");
const ecran = app.slice(app.indexOf("function ecranConnexion("), app.indexOf("// Ecran : accueil"));
assert.match(ecran, /class="message info"/);
assert.match(ecran, /Se connecter avec RadioApps/);
assert.match(ecran, /La connexion se fait avec votre compte RadioApps\./);
assert.match(ecran, /PIED_RADIOAPPS/);
assert.doesNotMatch(ecran, /<input|<form/);

// Un ancien lien recu par e-mail n'ouvre plus de session ; la connexion RadioApps est gardee
assert.doesNotMatch(lire("js/supabase.js"), /detectSessionInUrl: true/);
assert.match(lire("js/radioapps.js"), /verifyOtp\(\{ token_hash: data\.token_hash, type: "magiclink" \}\)/);
console.log("OK connexion");
