// Tests automatiques de la fermeture des écrans restés ouverts (faux serveur, sans réseau).
// Lancer : node tests/fermeture.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { creerSurveillance, programmer } from "../js/fermeture.js";

const erreur = (name, status, code) => Object.assign(new Error(name), { name, status, code });
const DISPARUE = erreur("AuthSessionMissingError", 400);
const COUPURE = erreur("AuthRetryableFetchError", 0);
const connexion = (jeton, compte = "eleve") => ({ access_token: jeton, user: { id: compte } });

// Faux appareil et faux serveur. "reponses" : une réponse (ou fonction) par demande au serveur.
function monde({ reponses = [], session = connexion("a"), renouvellement, delai, getSession } = {}) {
  const m = {
    stock: session, travail: false, bouton: false, compte: "eleve",
    journal: { demandes: [], effacements: [], fermetures: 0, attentes: [], renouvellements: 0, autres: 0 },
  };
  const auth = {
    getSession: getSession ? () => getSession(m) : async () => ({ data: { session: m.stock }, error: null }),
    refreshSession: async () => { m.journal.renouvellements++; return renouvellement(m); },
    signOut: async (options) => {
      m.journal.effacements.push(options);
      m.stock = null;
      m.s.connexionRetiree(); // comme la bibliothèque : évènement SIGNED_OUT
      return { error: null };
    },
  };
  m.s = creerSurveillance({
    supabase: { auth },
    demanderServeur: async (jeton) => {
      m.journal.demandes.push(jeton);
      const r = reponses[Math.min(m.journal.demandes.length, reponses.length) - 1];
      const e = typeof r === "function" ? await r(m) : r;
      return { data: { user: e ? null : {} }, error: e ?? null };
    },
    lireConnexion: () => m.stock,
    retirerConnexion: () => { m.stock = null; },
    compteAffiche: () => m.compte,
    travailEnCours: () => m.travail,
    deconnexionEnCours: () => m.bouton,
    surFermeture: () => { m.journal.fermetures++; },
    surAttente: (x) => m.journal.attentes.push(x),
    surAutreCompte: () => { m.journal.autres++; },
    delai,
  });
  return m;
}
const intact = (m, nom) => {
  assert.equal(m.journal.fermetures, 0, nom + " : écran resté ouvert");
  assert.deepEqual(m.journal.effacements, [], nom + " : connexion gardée");
  assert.ok(m.stock, nom);
};
const ferme = (m, nom) => {
  assert.equal(m.journal.fermetures, 1, nom + " : écran fermé une fois");
  assert.deepEqual(m.journal.effacements, [{ scope: "local" }], nom + " : cet appareil seulement");
  assert.equal(m.stock, null, nom);
};
const ok = (nom) => console.log("ok -", nom);

// Connexion supprimée
for (const e of [DISPARUE, erreur("AuthApiError", 403, "user_not_found"), erreur("AuthApiError", 403, "session_expired")]) {
  const m = monde({ reponses: [e] });
  assert.equal(await m.s.verifier(), "fermee");
  ferme(m, "connexion supprimée");
}
ok("connexion supprimée : écran fermé");

// Valide, panne, absence de réseau, trop de demandes
for (const [nom, e, attendu] of [
  ["connexion valide", null, "valide"],
  ["panne du serveur", erreur("AuthRetryableFetchError", 503), "inconnue"],
  ["absence de réseau", COUPURE, "inconnue"],
  ["trop de demandes", erreur("AuthApiError", 429, "over_request_rate_limit"), "inconnue"],
  ["réponse illisible", erreur("AuthUnknownError"), "inconnue"],
  ["refus sans rapport", erreur("AuthApiError", 403, "autre"), "inconnue"],
  ["exception", () => { throw new TypeError("Failed to fetch"); }, "inconnue"],
]) {
  const m = monde({ reponses: [e] });
  assert.equal(await m.s.verifier(), attendu, nom);
  intact(m, nom);
  ok(nom + " : rien ne se ferme");
}

// Une panne, puis la réponse claire à la vérification suivante
{
  const m = monde({ reponses: [COUPURE, DISPARUE] });
  await m.s.verifier(); intact(m, "panne");
  await m.s.verifier(); ferme(m, "après la panne");
  ok("nouvel essai à la vérification suivante");
}

// Délai dépassé ; une réponse arrivée trop tard est ignorée
{
  let repondre;
  const m = monde({ reponses: [() => new Promise((r) => { repondre = r; })], delai: 20 });
  assert.equal(await m.s.verifier(), "inconnue");
  repondre(DISPARUE);
  await new Promise((r) => setTimeout(r, 10));
  intact(m, "délai dépassé");
  ok("délai dépassé : rien ne se ferme");
}

// Jeton expiré
{
  const m = monde({ reponses: [null], getSession: async (x) => { x.stock = connexion("b"); return { data: { session: x.stock }, error: null }; } });
  assert.equal(await m.s.verifier(), "valide");
  assert.deepEqual(m.journal.demandes, ["b"]);
  intact(m, "jeton renouvelé");

  const n = monde({ reponses: [erreur("AuthApiError", 403, "bad_jwt"), null],
    renouvellement: (x) => { x.stock = connexion("b"); return { data: { session: x.stock }, error: null }; } });
  assert.equal(await n.s.verifier(), "valide");
  assert.deepEqual(n.journal.demandes, ["a", "b"]);
  intact(n, "jeton refusé puis renouvelé");

  const p = monde({ reponses: [erreur("AuthApiError", 403, "bad_jwt")], renouvellement: () => ({ data: { session: null }, error: COUPURE }) });
  assert.equal(await p.s.verifier(), "inconnue");
  intact(p, "renouvellement sans réseau");

  const q = monde({ getSession: async () => ({ data: { session: null }, error: COUPURE }) });
  assert.equal(await q.s.verifier(), "inconnue");
  assert.equal(q.journal.demandes.length, 0);
  intact(q, "jeton expiré sans réseau");
  ok("jeton expiré : renouvelé d'abord, rien ne se ferme");

  const r = monde({ reponses: [erreur("AuthApiError", 403, "bad_jwt")], renouvellement: () => ({ data: { session: null }, error: erreur("AuthApiError", 400, "refresh_token_not_found") }) });
  assert.equal(await r.s.verifier(), "fermee");
  ferme(r, "renouvellement refusé");
  ok("renouvellement refusé : écran fermé");
}

// Une seule vérification à la fois ; personne de connecté ; bouton « Se déconnecter » en cours
{
  const m = monde({ reponses: [null] });
  await Promise.all([m.s.verifier(), m.s.verifier(), m.s.verifier()]);
  assert.equal(m.journal.demandes.length, 1);
  const n = monde({ session: null });
  assert.equal(await n.s.verifier(), "absente");
  const p = monde({ reponses: [DISPARUE] }); p.bouton = true;
  assert.equal(await p.s.verifier(), "absente");
  assert.equal(n.journal.demandes.length + p.journal.demandes.length, 0);
  ok("jamais deux à la fois, ni sans connexion, ni pendant « Se déconnecter »");
}

// Contrôle ou dictée en cours
{
  const m = monde({ reponses: [DISPARUE] });
  m.travail = true;
  assert.equal(await m.s.verifier(), "fermee");
  await m.s.verifier();
  intact(m, "contrôle en cours");
  assert.ok(m.s.enAttente());
  assert.equal(m.journal.attentes[0], true, "la personne est prévenue");
  m.travail = false;
  await m.s.travailTermine();
  ferme(m, "contrôle terminé");
  ok("contrôle ou dictée : pas d'interruption, fermeture après la fin");

  // La bibliothèque a retiré la connexion elle-même (renouvellement refusé)
  const n = monde(); n.travail = true; n.stock = null;
  n.s.connexionRetiree();
  assert.equal(n.journal.fermetures, 0);
  assert.equal(await n.s.verifier(), "fermee");
  assert.equal(n.journal.fermetures, 0);
  assert.equal(n.journal.demandes.length, 0);
  n.travail = false;
  await n.s.travailTermine();
  assert.equal(n.journal.fermetures, 1);
  ok("renouvellement refusé pendant un contrôle : même attente");

  // Fin du travail sans fermeture en attente : aucune demande
  const p = monde({ reponses: [null] });
  await p.s.travailTermine();
  assert.equal(p.journal.demandes.length, 0);

  // Copie refusée, puis « Se reconnecter »
  const q = monde({ reponses: [DISPARUE] }); q.travail = true;
  await q.s.verifier();
  assert.equal(await q.s.fermerMaintenant(), "fermee");
  ferme(q, "« Se reconnecter »");
  assert.equal(q.s.enAttente(), false);
  ok("copie refusée : fermeture au choix de la personne");
}

// Reconnexion dans un autre onglet
{
  const m = monde({ reponses: [(x) => { x.stock = connexion("nouvelle"); return DISPARUE; }] });
  assert.equal(await m.s.verifier(), "valide");
  intact(m, "reconnexion pendant la vérification");
  assert.equal(m.stock.access_token, "nouvelle");

  const n = monde({ reponses: [DISPARUE, null] }); n.travail = true;
  await n.s.verifier();
  n.stock = connexion("nouvelle"); n.travail = false;
  await n.s.travailTermine();
  intact(n, "reconnexion pendant un contrôle");
  assert.equal(n.s.enAttente(), false);
  assert.equal(n.journal.attentes.at(-1), false, "l'avis est retiré");

  const p = monde({ reponses: [DISPARUE] }); p.travail = true;
  await p.s.verifier();
  p.stock = connexion("nouvelle");
  assert.equal(await p.s.fermerMaintenant(), "valide");
  intact(p, "reconnexion avant « Se reconnecter »");

  const q = monde(); q.stock = connexion("autre", "parent");
  await q.s.verifier();
  assert.equal(q.journal.autres, 1, "autre personne : l'écran de la première est quitté");
  intact(q, "autre personne");
  ok("reconnexion dans un autre onglet : la nouvelle connexion reste ouverte");
}

// Moments de vérification
{
  const page = new EventTarget(); page.hidden = false;
  const fenetre = new EventTarget();
  let nombre = 0, tic, rythme;
  programmer(() => nombre++, { page, fenetre, repeter: (f, ms) => { tic = f; rythme = ms; } });
  assert.equal(rythme, 60000);
  tic(); assert.equal(nombre, 1, "chaque minute");
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange")); tic(); fenetre.dispatchEvent(new Event("online"));
  assert.equal(nombre, 1, "écran caché : aucune vérification");
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange")); assert.equal(nombre, 2, "retour sur l'application");
  fenetre.dispatchEvent(new Event("online")); assert.equal(nombre, 3, "retour du réseau");
  ok("retour, réseau, chaque minute ; jamais écran caché");
}

// La déconnexion générale n'est jamais appelée par la vérification
assert.doesNotMatch(readFileSync(new URL("../js/fermeture.js", import.meta.url), "utf8"), /deconnexion-generale|seDeconnecter|fetch\(/);
ok("déconnexion générale jamais appelée");

console.log("Tous les tests de la fermeture passent.");
