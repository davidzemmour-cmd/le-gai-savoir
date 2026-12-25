// =====================================================================
// Le Gai Savoir - « Se déconnecter » : toutes les applications RadioApps,
// sur tous les appareils (fonction Supabase "deconnexion-generale").
// La connexion de cet appareil n'est effacée que si la fonction a réussi,
// ou si la connexion n'existe déjà plus. Rien d'autre n'est effacé.
// =====================================================================

import { SUPABASE_URL, SUPABASE_CLE_PUBLIQUE } from "./config.js";

export const AVERTISSEMENT = "Vous serez déconnecté de toutes vos applications RadioApps, sur tous vos appareils.";
export const ECHEC = "La déconnexion n'a pas abouti. Vérifiez votre connexion internet et réessayez.";
const EN_COURS = "Déconnexion en cours…";
const DELAI = 20000;

// Vrai si l'erreur de Supabase signifie que la connexion n'existe plus
// (et non une panne de réseau ou de service)
function connexionDisparue(erreur) {
  return erreur.name === "AuthSessionMissingError" ||
    (erreur.name === "AuthApiError" && [400, 403, 404].includes(erreur.status));
}

// Renvoie true si la personne est déconnectée partout, false sinon
async function fermerPartout(supabase, appeler, signal) {
  let { data: { session }, error } = await supabase.auth.getSession();
  if (!session) return !error || connexionDisparue(error);

  // Aucun corps : ni adresse e-mail ni autre information
  const appel = (jeton) => {
    signal.throwIfAborted();
    return appeler(SUPABASE_URL + "/functions/v1/deconnexion-generale", {
      method: "POST",
      headers: { apikey: SUPABASE_CLE_PUBLIQUE, Authorization: "Bearer " + jeton },
      signal,
    });
  };

  let reponse = await appel(session.access_token);
  if (reponse.status === 401) {
    signal.throwIfAborted();
    ({ data: { session }, error } = await supabase.auth.refreshSession());
    if (error && connexionDisparue(error)) return true;
    if (error || !session) return false;
    reponse = await appel(session.access_token);
  }
  return reponse.status === 200;
}

let enCours = null;
export const deconnexionEnCours = () => !!enCours;

// Un seul appel à la fois, 20 secondes au plus
export function seDeconnecter(supabase, { appeler = (...a) => fetch(...a), delai = DELAI, avantEffacement } = {}) {
  if (enCours) return enCours;
  const abandon = new AbortController();
  let minuteur;
  const tropLong = new Promise((fini) => {
    minuteur = setTimeout(() => { abandon.abort(); fini(false); }, delai);
  });
  enCours = (async () => {
    try {
      const reussi = await Promise.race([fermerPartout(supabase, appeler, abandon.signal), tropLong]);
      clearTimeout(minuteur);
      if (!reussi) return false;
      avantEffacement?.();
      // "local" : la bibliothèque efface la connexion de cet appareil, même sans réseau
      await supabase.auth.signOut({ scope: "local" });
      return true;
    } catch {
      return false; // pas de réseau, appel abandonné...
    } finally {
      clearTimeout(minuteur);
      enCours = null;
    }
  })();
  return enCours;
}

// ---------------------------------------------------------------------
// Le bouton, identique partout : bouton, avertissement, message d'échec
// ---------------------------------------------------------------------

export function htmlDeconnexion(classes, contenu = "Se déconnecter") {
  return '<div class="deconnexion">' +
    '<button type="button" class="' + classes + '" data-action="deconnexion">' + contenu + "</button>" +
    '<p class="avertissement-deconnexion">' + AVERTISSEMENT + "</p>" +
    '<div class="message erreur" role="alert" hidden></div></div>';
}

export function brancherDeconnexion(lancer) {
  const boutons = () => document.querySelectorAll('[data-action="deconnexion"]');
  const attendre = (b) => {
    b.contenuInitial ??= b.innerHTML;
    b.disabled = true;
    b.textContent = EN_COURS;
  };
  boutons().forEach((bouton) => {
    // Écran redessiné pendant l'appel : le nouveau bouton attend lui aussi
    if (enCours) { attendre(bouton); enCours.then(terminer); }
    bouton.onclick = async () => {
      if (enCours) return;
      const resultat = lancer();
      boutons().forEach((b) => {
        attendre(b);
        b.parentElement.querySelector(".message").hidden = true;
      });
      const reussi = await resultat;
      terminer(reussi);
      // Le message d'échec doit être visible sans chercher
      if (!reussi) bouton.parentElement.scrollIntoView({ block: "nearest" });
    };
  });

  function terminer(reussi) {
    boutons().forEach((b) => {
      if (b.contenuInitial !== undefined) b.innerHTML = b.contenuInitial;
      b.disabled = false;
      const message = b.parentElement.querySelector(".message");
      message.textContent = reussi ? "" : ECHEC;
      message.hidden = reussi;
    });
  }
}
