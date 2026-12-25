// Tests automatiques de « Se déconnecter » (fausse fonction, sans reseau).
// Lancer : node tests/deconnexion.test.mjs
import assert from "node:assert/strict";
import { seDeconnecter } from "../js/deconnexion.js";

const erreur = (name, status) => Object.assign(new Error(name), { name, status });

// Faux Supabase : "renouvellement" est le resultat de refreshSession
function faux({ session = { access_token: "ancien" }, erreurSession = null, renouvellement } = {}) {
  const journal = { renouvellements: 0, effacements: [] };
  return {
    journal,
    auth: {
      getSession: async () => ({ data: { session }, error: erreurSession }),
      refreshSession: async () => {
        journal.renouvellements++;
        const r = renouvellement ?? { session: { access_token: "nouveau" } };
        return { data: { session: r.session ?? null }, error: r.error ?? null };
      },
      signOut: async (options) => { journal.effacements.push(options); return { error: null }; },
    },
  };
}

// Fausse fonction : repond les codes donnes, dans l'ordre
function fonction(...codes) {
  const appels = [];
  const appeler = async (adresse, options) => {
    appels.push({ adresse, options });
    const code = codes[appels.length - 1];
    if (code instanceof Error) throw code;
    return { status: code };
  };
  return { appels, appeler };
}

const LOCAL = [{ scope: "local" }];

async function essai(nom, { supabase = faux(), codes, attendu, appels, renouvellements = 0 }) {
  const f = fonction(...codes);
  assert.equal(await seDeconnecter(supabase, { appeler: f.appeler }), attendu, nom);
  assert.equal(f.appels.length, appels, nom + " : nombre d'appels");
  assert.equal(supabase.journal.renouvellements, renouvellements, nom + " : renouvellements");
  assert.deepEqual(supabase.journal.effacements, attendu ? LOCAL : [], nom + " : effacement");
  console.log("ok -", nom);
  return f.appels;
}

// Reussite : POST avec la connexion en cours, sans aucune information
const [appel] = await essai("réussite", { codes: [200], attendu: true, appels: 1 });
assert.ok(appel.adresse.endsWith("/functions/v1/deconnexion-generale"));
assert.ok(!appel.adresse.includes("?"));
assert.equal(appel.options.method, "POST");
assert.equal(appel.options.body, undefined);
assert.deepEqual(Object.keys(appel.options.headers).sort(), ["Authorization", "apikey"]);
assert.equal(appel.options.headers.Authorization, "Bearer ancien");

const deux = await essai("401 puis renouvellement réussi", { codes: [401, 200], attendu: true, appels: 2, renouvellements: 1 });
assert.equal(deux[1].options.headers.Authorization, "Bearer nouveau");
await essai("401 deux fois : un seul renouvellement", { codes: [401, 401], attendu: false, appels: 2, renouvellements: 1 });

await essai("connexion déjà fermée (renouvellement refusé)", {
  supabase: faux({ renouvellement: { error: erreur("AuthApiError", 400) } }),
  codes: [401], attendu: true, appels: 1, renouvellements: 1,
});
await essai("connexion déjà absente de l'appareil", { supabase: faux({ session: null }), codes: [], attendu: true, appels: 0 });
await essai("renouvellement sans réseau", {
  supabase: faux({ renouvellement: { error: erreur("AuthRetryableFetchError", 0) } }),
  codes: [401], attendu: false, appels: 1, renouvellements: 1,
});
await essai("renouvellement : trop de demandes", {
  supabase: faux({ renouvellement: { error: erreur("AuthApiError", 429) } }),
  codes: [401], attendu: false, appels: 1, renouvellements: 1,
});
await essai("connexion expirée et réseau coupé", {
  supabase: faux({ session: null, erreurSession: erreur("AuthRetryableFetchError", 0) }),
  codes: [], attendu: false, appels: 0,
});
for (const code of [204, 403, 404, 500]) {
  await essai("erreur du serveur " + code, { codes: [code], attendu: false, appels: 1 });
}
await essai("absence de réseau", { codes: [new TypeError("Failed to fetch")], attendu: false, appels: 1 });

// Delai depasse : la fonction ne repond jamais ; l'appel est abandonne
{
  const supabase = faux();
  let signal;
  const appeler = (a, options) => { signal = options.signal; return new Promise(() => {}); };
  assert.equal(await seDeconnecter(supabase, { appeler, delai: 30 }), false);
  assert.ok(signal.aborted);
  assert.deepEqual(supabase.journal.effacements, []);
  console.log("ok - délai dépassé");
}

// Double clic : un seul appel
{
  const supabase = faux();
  const f = fonction(200);
  const a = seDeconnecter(supabase, { appeler: f.appeler });
  const b = seDeconnecter(supabase, { appeler: f.appeler });
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(f.appels.length, 1);
  assert.deepEqual(supabase.journal.effacements, LOCAL);
  console.log("ok - double clic");
}

// Apres un echec, on peut reessayer
await essai("échec", { codes: [500], attendu: false, appels: 1 });
await essai("nouvel essai après un échec", { codes: [200], attendu: true, appels: 1 });

console.log("Tous les tests de la déconnexion passent.");
