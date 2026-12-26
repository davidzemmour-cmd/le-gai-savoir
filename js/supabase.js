// =====================================================================
// Le Gai Savoir - connexion a Supabase
// =====================================================================

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_CLE_PUBLIQUE } from "./config.js";

// Vrai quand Supabase a repondu que la connexion gardee sur l'appareil est
// fermee ou expiree. Il faut le noter au passage : la bibliotheque efface
// parfois la connexion d'elle-meme, sans en donner la raison.
let fermee = false;
export const connexionFermee = () => fermee;
// Déconnexion demandée par la personne : pas de message « Vous avez été déconnecté »
export const oublierFermeture = () => { fermee = false; };
// Fermeture constatée par l'application (js/fermeture.js)
export const noterFermeture = () => { fermee = true; };

const CODES_FERMETURE = ["session_not_found", "session_expired", "user_not_found", "user_banned", "bad_jwt"];

// Renouvellement de l'accès : une panne, « trop de demandes » ou une réponse illisible
// ne disent rien de la connexion. On les présente à la bibliothèque comme une coupure
// de réseau, sinon elle effacerait la connexion.
const PAUSE = 50000; // après « trop de demandes », pas de nouvel essai avant la vérification suivante
let pauseJusqua = 0;

async function renouveler(adresse, options) {
  if (Date.now() < pauseJusqua) throw new TypeError("Renouvellement en pause");
  const reponse = await fetch(adresse, options);
  if (reponse.status === 429) pauseJusqua = Date.now() + PAUSE;
  const panne = reponse.status === 429 || reponse.status === 408 || reponse.status >= 500;
  const corps = panne ? null : await reponse.clone().json().catch(() => null);
  if (!corps) throw new TypeError("Service indisponible");
  return reponse;
}

async function surveillerConnexion(adresse, options) {
  const url = String(adresse);
  const reponse = await (url.includes("/auth/v1/token?grant_type=refresh_token") ? renouveler : fetch)(adresse, options);
  if (reponse.ok) {
    if (/\/auth\/v1\/(token|verify)/.test(url)) fermee = false; // nouvelle connexion ou renouvellement reussi
  } else if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
    fermee = true; // les pannes sont écartées par renouveler()
  } else if (url.endsWith("/auth/v1/user") && (options?.method ?? "GET") === "GET") {
    try {
      const corps = await reponse.clone().json();
      if (CODES_FERMETURE.includes(corps.error_code ?? corps.code)) fermee = true;
    } catch { /* reponse illisible : service indisponible */ }
  }
  return reponse;
}

// Emplacement de la connexion sur l'appareil : le nom habituel de la bibliothèque
// (le changer déconnecterait tout le monde)
const CLE_CONNEXION = "sb-" + new URL(SUPABASE_URL).hostname.split(".")[0] + "-auth-token";
export function lireConnexion() {
  try { return JSON.parse(localStorage.getItem(CLE_CONNEXION)); } catch { return null; }
}
export function retirerConnexion() {
  try { localStorage.removeItem(CLE_CONNEXION); } catch { /* rien de gardé */ }
}

// detectSessionInUrl: false : un ancien lien recu par e-mail n'ouvre plus de session,
// la seule connexion est celle de RadioApps (js/radioapps.js)
export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: { storageKey: CLE_CONNEXION, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  global: { fetch: surveillerConnexion },
});

// auth.getUser efface de lui-même la connexion gardée quand elle n'existe plus, ce qui
// couperait un contrôle en cours. La vérification passe donc par un second client, qui ne
// garde rien : il interroge le serveur et rend sa réponse, sans autre effet.
const verificateur = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: { storageKey: "gai-savoir-verification", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (adresse, options) => fetch(adresse, { ...options, cache: "no-store", signal: AbortSignal.timeout(10000) }) },
});
export const demanderServeur = (jeton) => verificateur.auth.getUser(jeton);

// Profil de la personne connectee (prenom, niveau, role...)
// Renvoie null seulement si le compte n'a reellement pas de profil ;
// toute autre difficulte est signalee par une erreur.
export async function chargerMonProfil() {
  const { data: { user }, error: erreurCompte } = await supabase.auth.getUser();
  if (erreurCompte) throw erreurCompte;
  const { data, error } = await supabase
    .from("profils")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
