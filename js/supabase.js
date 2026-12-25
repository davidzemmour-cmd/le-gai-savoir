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

const CODES_FERMETURE = ["session_not_found", "session_expired", "user_not_found", "user_banned", "bad_jwt"];

async function surveillerConnexion(adresse, options) {
  const reponse = await fetch(adresse, options);
  const url = String(adresse);
  if (reponse.ok) {
    if (/\/auth\/v1\/(token|verify)/.test(url)) fermee = false; // nouvelle connexion ou renouvellement reussi
  } else if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
    // 429 (trop de demandes) et 500 et plus : service indisponible, pas une fermeture
    if (reponse.status < 500 && reponse.status !== 429) fermee = true;
  } else if (url.endsWith("/auth/v1/user") && (options?.method ?? "GET") === "GET") {
    try {
      const corps = await reponse.clone().json();
      if (CODES_FERMETURE.includes(corps.error_code ?? corps.code)) fermee = true;
    } catch { /* reponse illisible : service indisponible */ }
  }
  return reponse;
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: surveillerConnexion },
});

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
