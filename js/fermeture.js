// =====================================================================
// Le Gai Savoir - fermeture des écrans restés ouverts (1.13.0)
// Une déconnexion faite ailleurs supprime la connexion sur le serveur,
// mais l'accès déjà donné à cet écran reste valable jusqu'à une heure :
// on demande donc régulièrement au serveur si la connexion existe encore.
// - Seule une réponse claire du serveur ferme l'écran ; toute panne est ignorée.
// - Un contrôle ou une dictée en cours n'est jamais interrompu.
// - Seule la connexion de cet appareil est effacée, jamais les autres
//   (la fonction de déconnexion générale n'est pas appelée ici).
// =====================================================================

const CODES_DISPARUE = ["session_not_found", "session_expired", "user_not_found", "user_banned"];
const DELAI = 15000;
const MINUTE = 60000;

// Le serveur a répondu que la connexion n'existe plus
const disparue = (e) => !!e && (e.name === "AuthSessionMissingError" || CODES_DISPARUE.includes(e.code));
// Le serveur a refusé de renouveler l'accès (et non une panne ou trop de demandes)
const renouvellementRefuse = (e) => disparue(e) ||
  (e?.name === "AuthApiError" && [400, 401, 403, 404].includes(e.status) && e.code !== "refresh_token_already_used");

// Résultats d'une vérification :
// "valide"   la connexion existe (ou la personne s'est reconnectée) ;
// "fermee"   la connexion n'existe plus : écran fermé, ou en attente si un travail est en cours ;
// "inconnue" pas de réponse claire : on réessaiera ;
// "absente"  personne n'est connecté, ou une déconnexion est en cours : rien à vérifier.
export function creerSurveillance({
  supabase,          // connexion principale de l'application
  demanderServeur,   // (jeton) => auth.getUser(jeton), sans effet sur la connexion gardée
  lireConnexion,     // connexion gardée sur l'appareil, ou null (lecture immédiate)
  retirerConnexion,  // l'efface de l'appareil (immédiat)
  compteAffiche,     // identifiant du compte dont l'écran est affiché, ou null
  travailEnCours,    // vrai pendant un contrôle ou une dictée
  deconnexionEnCours = () => false, // bouton « Se déconnecter » déjà touché
  surFermeture,      // affiche l'écran de connexion
  surAttente = () => {}, // (vrai / faux) : écran à fermer dès la fin du travail
  surAutreCompte = () => {},
  delai = DELAI,
}) {
  let enCours = null;     // une seule vérification à la fois
  let attente = null;     // { jeton } : connexion disparue, travail à terminer d'abord
  let fermeEcran = false;

  const mettreEnAttente = (jeton) => { attente = { jeton }; surAttente(true); };
  const annulerAttente = () => { if (attente) { attente = null; surAttente(false); } };
  const autreConnexion = (jeton) => {
    const gardee = lireConnexion();
    return !!gardee && gardee.access_token !== jeton;
  };

  function fermerEcran() {
    attente = null;
    fermeEcran = true;
    surFermeture();
  }

  // Efface la connexion disparue, sauf si une autre l'a remplacée entre-temps.
  // Comparer puis retirer se fait d'un seul trait : une reconnexion ne peut pas s'y glisser.
  async function effacer(jeton) {
    if (autreConnexion(jeton)) { annulerAttente(); return "valide"; }
    retirerConnexion();
    fermeEcran = false;
    // "local" : plus rien n'est gardé, la bibliothèque ne fait que prévenir l'application
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* déjà effacée */ }
    if (!fermeEcran) fermerEcran();
    return "fermee";
  }

  async function interroger(abandon) {
    if (!lireConnexion() && !attente) return { resultat: "absente" };
    // Renouvelle d'abord l'accès s'il a expiré
    let { data: { session } } = await supabase.auth.getSession();
    if (abandon.oui) return { resultat: "inconnue" };
    if (!session) {
      // Connexion toujours gardée : renouvellement impossible à cause d'une panne
      if (lireConnexion()) return { resultat: "inconnue" };
      return { resultat: attente ? "fermee" : "absente", jeton: attente?.jeton };
    }
    const compte = compteAffiche();
    if (compte && session.user?.id && session.user.id !== compte) return { resultat: "autre" };

    let { error } = await demanderServeur(session.access_token);
    if (error?.code === "bad_jwt" && !abandon.oui && !autreConnexion(session.access_token)) {
      // Accès refusé par le serveur (expiré, horloge décalée) : un renouvellement, puis une seconde demande
      const jeton = session.access_token;
      const r = await supabase.auth.refreshSession();
      if (renouvellementRefuse(r.error)) return { resultat: "fermee", jeton };
      if (r.error || !r.data?.session || abandon.oui) return { resultat: "inconnue" };
      session = r.data.session;
      ({ error } = await demanderServeur(session.access_token));
    }
    if (!error) return { resultat: "valide" };
    return { resultat: disparue(error) ? "fermee" : "inconnue", jeton: session.access_token };
  }

  function verifier() {
    if (enCours) return enCours;
    if (deconnexionEnCours()) return Promise.resolve("absente");
    const abandon = { oui: false };
    let minuteur;
    const tropLong = new Promise((fini) => {
      minuteur = setTimeout(() => { abandon.oui = true; fini({ resultat: "inconnue" }); }, delai);
    });
    enCours = (async () => {
      try {
        const { resultat, jeton } = await Promise.race([interroger(abandon), tropLong]);
        if (deconnexionEnCours()) return "absente";
        if (resultat === "autre") { attente = null; surAutreCompte(); return "valide"; }
        if (resultat === "valide") annulerAttente();
        if (resultat !== "fermee") return resultat;
        if (autreConnexion(jeton)) { annulerAttente(); return "valide"; }
        if (travailEnCours()) { mettreEnAttente(jeton); return "fermee"; }
        return await effacer(jeton);
      } catch {
        return "inconnue";
      } finally {
        clearTimeout(minuteur);
        enCours = null;
      }
    })();
    return enCours;
  }

  return {
    verifier,
    enAttente: () => !!attente,

    // La bibliothèque a retiré la connexion (renouvellement refusé, autre onglet).
    // volontaire : la personne a touché « Se déconnecter » sur cet écran.
    connexionRetiree(volontaire = false) {
      if (volontaire) { attente = null; return; }
      if (lireConnexion()) return void verifier(); // déjà reconnectée ailleurs
      if (travailEnCours()) return mettreEnAttente(attente?.jeton);
      fermerEcran();
    },

    // Le contrôle ou la dictée est terminé et enregistré
    async travailTermine() {
      if (!attente) return;
      if (enCours) await enCours;
      if (attente) await verifier();
    },

    // La personne choisit de se reconnecter après un refus du serveur
    fermerMaintenant: async () => (attente ? effacer(attente.jeton) : verifier()),
  };
}

// Au retour sur l'application, au retour du réseau, puis chaque minute ; jamais écran caché
export function programmer(verifier, { page = document, fenetre = window, repeter = setInterval, minute = MINUTE } = {}) {
  const siVisible = () => { if (!page.hidden) verifier(); };
  page.addEventListener("visibilitychange", siVisible);
  fenetre.addEventListener("pageshow", (e) => { if (e.persisted) siVisible(); });
  fenetre.addEventListener("online", siVisible);
  repeter(siVisible, minute);
}
