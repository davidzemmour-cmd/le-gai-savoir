// =====================================================================
// Le Gai Savoir - connexion par le compte unique RadioApps
// 1. Le bouton envoie vers RadioApps avec un "etat" tire au hasard,
//    garde sur l'appareil (15 minutes).
// 2. RadioApps revient sur l'accueil avec ?code=...&etat=...
// 3. La fonction Supabase "connexion-radioapps" echange le code et renvoie
//    un jeton a usage unique, qui ouvre la session Supabase habituelle.
// =====================================================================

const ADRESSE_COMPTES = "https://comptes-radioapps.david-zemmour.workers.dev";
const CLE_ETAT = "gaiSavoirEtatRadioApps";
const VALIDITE_ETAT = 15 * 60 * 1000;

const EXPIRE = "La connexion a expiré. Recommencez depuis le bouton « Se connecter avec RadioApps ».";

export function partirVersRadioApps() {
  const etat = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((o) => o.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(CLE_ETAT, JSON.stringify({ etat, quand: Date.now() }));
  } catch { /* stockage refuse : le retour sera refuse, avec un message */ }
  location.href = ADRESSE_COMPTES + "/passage?app=gaisavoir&etat=" + etat;
}

// Retour de RadioApps : lit le code et l'etat, puis les retire de l'adresse.
// Renvoie null si l'adresse ne vient pas de RadioApps.
export function lireRetourRadioApps() {
  const parametres = new URLSearchParams(location.search);
  if (!parametres.has("code") && !parametres.has("etat")) return null;
  const retour = { code: parametres.get("code") || "", etat: parametres.get("etat") || "" };
  history.replaceState(null, "", location.pathname + "#/accueil");
  return retour;
}

// Ouvre la session. Renvoie null si tout va bien, sinon le message a afficher.
export async function terminerConnexionRadioApps(supabase, retour) {
  let attendu = null;
  try {
    const garde = JSON.parse(localStorage.getItem(CLE_ETAT) || "null");
    localStorage.removeItem(CLE_ETAT);
    if (garde && Date.now() - garde.quand < VALIDITE_ETAT) attendu = garde.etat;
  } catch { /* rien de garde */ }
  if (!attendu || attendu !== retour.etat) {
    return "La connexion n'a pas abouti. Ouvrez Le Gai Savoir dans le navigateur où vous avez cliqué sur " +
      "« Se connecter avec RadioApps », puis recommencez.";
  }

  const { data, error } = await supabase.functions.invoke("connexion-radioapps", { body: { code: retour.code } });
  if (error) {
    try {
      const corps = await error.context.json();
      if (corps && corps.erreur) return corps.erreur;
    } catch { /* reponse illisible */ }
    return "Connexion impossible pour le moment. Réessayez dans un instant.";
  }
  if (!data || !data.token_hash) return EXPIRE;

  const { error: eSession } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" });
  return eSession ? EXPIRE : null;
}
