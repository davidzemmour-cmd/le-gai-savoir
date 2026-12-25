// =====================================================================
// Le Gai Savoir - application principale (demarrage, session, aiguillage)
// =====================================================================

import { VERSION_AFFICHEE, surveillerVersion } from "./version.js";
import { SUPABASE_URL, SUPABASE_CLE_PUBLIQUE } from "./config.js";
import { echapper, icone, LOGO_LIVRE, messageErreur, nombreDuJour } from "./outils.js";
import { etat, racine, miseEnPage, demarrerMessagerie, arreterMessagerie, brancherBoutonsDeconnexion, travailEnCours } from "./commun.js";
import { htmlDeconnexion, deconnexionEnCours } from "./deconnexion.js";
import { creerSurveillance, programmer } from "./fermeture.js";
import { lireRetourRadioApps, partirVersRadioApps, terminerConnexionRadioApps } from "./radioapps.js";

// ---------------------------------------------------------------------
// Demarrage
// ---------------------------------------------------------------------

const DECONNECTE = "Vous avez été déconnecté. Reconnectez-vous pour continuer.";

// Pied de page RadioApps (valide le 18/12/2026).
const PIED_RADIOAPPS = '<p class="pied-radioapps ne-pas-imprimer"><strong>RadioApps</strong> — Des applications simples, pour la famille, les amis et les entreprises.<br>Une question ? Écrivez-nous : <a href="mailto:radioapps.contact@gmail.com">radioapps.contact@gmail.com</a></p>';

async function demarrer() {
  if (SUPABASE_URL.startsWith("A_REMPLACER") || SUPABASE_CLE_PUBLIQUE.startsWith("A_REMPLACER")) {
    racine().innerHTML =
      '<div class="ecran-connexion papier"><div class="boite carte">' +
      '<h1 class="titre-main moyen">Configuration à compléter</h1>' +
      "<p>L'adresse du projet Supabase et la clé publique ne sont pas encore renseignées dans <b>js/config.js</b>.</p>" +
      "</div></div>";
    return;
  }

  // Lien recu par email (invitation ou mot de passe oublie) : on le repere
  // avant que Supabase ne lise puis efface l'adresse
  const typeLien = new URLSearchParams(location.hash.replace(/^#/, "")).get("type");
  const erreurLien = new URLSearchParams(location.hash.replace(/^#/, "")).get("error_description");

  // Retour de RadioApps (?code=...&etat=...) : retire de l'adresse tout de suite
  const retourRadioApps = lireRetourRadioApps();

  const module = await import("./supabase.js");
  etat.supabase = module.supabase;
  await etat.supabase.auth.getSession();

  if (retourRadioApps) {
    const probleme = await terminerConnexionRadioApps(etat.supabase, retourRadioApps);
    if (probleme) etat.messageConnexion = probleme;
  }

  if (typeLien === "invite" || typeLien === "recovery") {
    etat.bienvenue = typeLien === "invite";
    history.replaceState(null, "", location.pathname + "#/nouveau-mot-de-passe");
  } else if (erreurLien) {
    history.replaceState(null, "", location.pathname + "#/accueil");
    etat.messageConnexion = "Ce lien n'est plus valable (" + erreurLien.replace(/\+/g, " ") +
      "). Utilisez « Mot de passe oublié ? » pour en recevoir un nouveau.";
  } else if (location.hash.includes("access_token")) {
    history.replaceState(null, "", location.pathname + "#/accueil");
  }

  etat.surveillance = creerSurveillance({
    supabase: etat.supabase,
    demanderServeur: module.demanderServeur,
    lireConnexion: module.lireConnexion,
    retirerConnexion: module.retirerConnexion,
    compteAffiche: () => etat.profil?.user_id ?? null,
    travailEnCours,
    deconnexionEnCours,
    surFermeture: () => {
      if (etat.profil) module.noterFermeture(); // message « Vous avez été déconnecté »
      quitterEcran();
    },
    surAttente: annoncerDeconnexion,
    surAutreCompte: quitterEcran,
  });
  etat.annoncerDeconnexion = annoncerDeconnexion;

  etat.supabase.auth.onAuthStateChange((evenement, session) => {
    if (evenement === "PASSWORD_RECOVERY") {
      location.hash = "#/nouveau-mot-de-passe";
    } else if (evenement === "SIGNED_OUT") {
      const voulue = etat.deconnexionVoulue;
      etat.deconnexionVoulue = false;
      etat.surveillance.connexionRetiree(voulue);
      if (voulue) quitterEcran();
    } else if (evenement === "SIGNED_IN" && etat.profil && session?.user) {
      // Connexion faite dans un autre onglet : une autre personne, ou la meme qui revient
      if (session.user.id !== etat.profil.user_id) quitterEcran();
      else if (etat.surveillance.enAttente()) etat.surveillance.verifier();
    }
  });

  window.addEventListener("hashchange", afficher);
  programmer(etat.surveillance.verifier);
  await afficher();
}

// Oublie la personne affichee et revient a l'accueil (ecran de connexion si personne
// n'est connecte). Les reponses d'un controle restent dans son brouillon.
function quitterEcran() {
  etat.profil = null;
  etat.matieres = null;
  etat.preselection = null;
  etat.brouillonLien = null;
  arreterMessagerie();
  document.querySelectorAll("dialog[open]").forEach((d) => {
    const annuler = d.querySelector(".camera-bouton.annuler"); // coupe aussi l'appareil photo
    if (annuler) annuler.click(); else d.close();
  });
  document.body.classList.remove("mode-papier");
  racine().innerHTML = "";
  history.replaceState(null, "", location.pathname + "#/accueil");
  afficher();
}

// Copie en cours alors que la connexion a ete supprimee ailleurs
function annoncerDeconnexion(visible) {
  const avis = document.getElementById("avisDeconnexion");
  if (!avis) return;
  avis.textContent = visible
    ? "Vous avez été déconnecté. Vos réponses sont gardées sur cet appareil : vous pouvez terminer. " +
      "Cet écran se fermera quand votre copie sera rendue ; vous la retrouverez dans «\u00a0Parcours\u00a0» après vous être reconnecté."
    : "";
  avis.hidden = !visible;
}

// ---------------------------------------------------------------------
// Aiguillage des ecrans : #/ecran/parametre
// ---------------------------------------------------------------------

async function afficher() {
  // Travail quitte ou termine alors que la connexion n'existe plus : on ferme avant d'afficher autre chose
  if (etat.surveillance.enAttente() && !travailEnCours() && await etat.surveillance.verifier() === "fermee") return;
  const morceaux = (location.hash || "#/accueil").slice(2).split("/");
  const route = morceaux[0] || "accueil";
  const parametre = morceaux[1] || "";
  const { data: { session }, error: erreurSession } = await etat.supabase.auth.getSession();
  const module = await import("./supabase.js");

  if (route === "nouveau-mot-de-passe") return ecranNouveauMotDePasse();
  if (!session) {
    // Connexion toujours gardee sur l'appareil, mais impossible a renouveler
    if (erreurSession && !module.connexionFermee()) return ecranIndisponible();
    const info = etat.messageConnexion || (module.connexionFermee() ? DECONNECTE : "");
    etat.messageConnexion = "";
    return ecranConnexion(info);
  }

  if (!etat.profil) {
    try {
      etat.profil = await module.chargerMonProfil();
    } catch (e) {
      if (module.connexionFermee()) {
        // Cet appareil seulement : les autres appareils restent connectes
        await etat.supabase.auth.signOut({ scope: "local" });
        return afficher();
      }
      // Connexion retiree entre-temps : retour a l'ecran de connexion
      const { data, error } = await etat.supabase.auth.getSession();
      if (!data.session && !error) return afficher();
      return ecranIndisponible();
    }
    if (!etat.profil) {
      // Connexion retiree pendant la lecture : ce n'est pas un compte sans profil
      const { data } = await etat.supabase.auth.getSession();
      if (!data.session) return afficher();
      return ecranMessage("Profil introuvable",
        "Votre compte existe, mais il n'est rattaché à aucun profil de la famille. Demandez à un parent de vous ajouter.");
    }
  }

  demarrerMessagerie();

  try {
    switch (route) {
      case "reviser":
        return (await import("./ecrans/reviser.js")).ecranReviser();
      case "messages":
        return (await import("./ecrans/messages.js")).ecranMessages(parametre);
      case "apprendre":
        return (await import("./ecrans/apprendre.js")).ecranApprendre(parametre);
      case "lecon":
        return (await import("./ecrans/lecon.js")).ecranLecon(parametre);
      case "fiche":
        return (await import("./ecrans/lecon.js")).ecranFiche(parametre);
      case "controle":
        return (await import("./ecrans/controle.js")).ecranControle(parametre);
      case "dictee":
        return (await import("./ecrans/dictee.js")).ecranDictee();
      case "parcours":
        return (await import("./ecrans/parcours.js")).ecranParcours();
      case "documents":
        return (await import("./ecrans/documents.js")).ecranDocuments();
      case "parents":
        if (parametre === "reglages") return (await import("./ecrans/reglages.js")).ecranReglages();
        return (await import("./ecrans/parents.js")).ecranParents();
      case "accueil":
      default:
        return ecranAccueil();
    }
  } catch (e) {
    return ecranMessage("Erreur", "Cet écran n'a pas pu s'afficher : " + (e.message ?? e));
  }
}

// ---------------------------------------------------------------------
// Ecran : connexion
// ---------------------------------------------------------------------

function ecranConnexion(info = "") {
  racine().innerHTML =
    '<main class="ecran-connexion papier">' +
    '<form class="boite" id="formConnexion" novalidate>' +
    "<div>" + LOGO_LIVRE +
    '<h1 class="titre-main grand">Le Gai Savoir</h1>' +
    '<p class="sous-titre">Leçons, fiches de révision et contrôles pour toute la famille.</p></div>' +
    (info ? '<div class="message info">' + echapper(info) + "</div>" : "") +
    '<button class="bouton plein large" id="btnRadioApps" type="button">Se connecter avec RadioApps</button>' +
    '<p class="separateur-connexion">ou avec votre ancien mot de passe</p>' +
    '<div class="message erreur" id="msgConnexion" hidden></div>' +
    '<div class="champ"><label for="txtEmail">Adresse email</label>' +
    '<input id="txtEmail" type="email" autocomplete="email" required></div>' +
    '<div class="champ"><label for="txtMotDePasse">Mot de passe</label>' +
    '<input id="txtMotDePasse" type="password" autocomplete="current-password" required></div>' +
    '<button class="bouton large" id="btnConnexion" type="submit">Se connecter</button>' +
    '<button class="lien-bouton" id="btnOubli" type="button">Mot de passe oublié ?</button>' +
    "</form>" + PIED_RADIOAPPS + "</main>";

  const msg = document.getElementById("msgConnexion");
  const montrer = (texte) => { msg.textContent = texte; msg.hidden = !texte; };

  document.getElementById("btnRadioApps").addEventListener("click", partirVersRadioApps);

  document.getElementById("formConnexion").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const email = document.getElementById("txtEmail").value.trim();
    const motDePasse = document.getElementById("txtMotDePasse").value;
    if (!email || !motDePasse) return montrer("Saisissez votre email et votre mot de passe.");
    const bouton = document.getElementById("btnConnexion");
    bouton.disabled = true;
    bouton.textContent = "Connexion…";
    const { error } = await etat.supabase.auth.signInWithPassword({ email, password: motDePasse });
    if (error) {
      bouton.disabled = false;
      bouton.textContent = "Se connecter";
      return montrer(messageErreur(error));
    }
    location.hash = "#/accueil";
    afficher();
  });

  document.getElementById("btnOubli").addEventListener("click", async () => {
    const email = document.getElementById("txtEmail").value.trim();
    if (!email) return montrer("Saisissez d'abord votre adresse email, puis cliquez de nouveau sur « Mot de passe oublié ? ».");
    const adresseRetour = location.origin + location.pathname;
    const { error } = await etat.supabase.auth.resetPasswordForEmail(email, { redirectTo: adresseRetour });
    if (error) return montrer(messageErreur(error));
    ecranConnexion("Un email vient de vous être envoyé. Cliquez sur le lien qu'il contient pour choisir un nouveau mot de passe.");
  });
}

// ---------------------------------------------------------------------
// Ecran : nouveau mot de passe (apres le lien recu par email)
// ---------------------------------------------------------------------

function ecranNouveauMotDePasse() {
  racine().innerHTML =
    '<main class="ecran-connexion papier">' +
    '<form class="boite" id="formNouveau" novalidate>' +
    (etat.bienvenue
      ? '<div>' + LOGO_LIVRE + '<h1 class="titre-main grand">Bienvenue !</h1>' +
        '<p class="sous-titre">Choisissez votre mot de passe pour entrer dans Le Gai Savoir.</p></div>'
      : '<h1 class="titre-main moyen">Nouveau mot de passe</h1>' + '<a class="lien-bouton" href="#/accueil">Annuler</a>') +
    '<div class="message erreur" id="msgNouveau" hidden></div>' +
    '<div class="champ"><label for="txtNouveau">Choisissez un mot de passe (6 caractères au moins)</label>' +
    '<input id="txtNouveau" type="password" autocomplete="new-password" required></div>' +
    '<div class="champ"><label for="txtConfirmation">Retapez-le</label>' +
    '<input id="txtConfirmation" type="password" autocomplete="new-password" required></div>' +
    '<button class="bouton plein large" type="submit">Enregistrer</button>' +
    "</form></main>";

  document.getElementById("formNouveau").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const msg = document.getElementById("msgNouveau");
    const motDePasse = document.getElementById("txtNouveau").value;
    const montrer = (t) => { msg.textContent = t; msg.hidden = false; };
    if (motDePasse.length < 6) return montrer("Le mot de passe doit contenir au moins 6 caractères.");
    if (motDePasse !== document.getElementById("txtConfirmation").value) return montrer("Les deux mots de passe ne sont pas identiques.");
    const { data: { session } } = await etat.supabase.auth.getSession();
    if (!session) return montrer("Le lien reçu par email n'est plus valable. Demandez-en un nouveau avec « Mot de passe oublié ? ».");
    const { error } = await etat.supabase.auth.updateUser({ password: motDePasse });
    if (error) return montrer(messageErreur(error));
    etat.bienvenue = false;
    location.hash = "#/accueil";
  });
}

// ---------------------------------------------------------------------
// Ecran : accueil (version minimale, enrichie aux etapes suivantes)
// ---------------------------------------------------------------------

async function ecranAccueil() {
  const p = etat.profil;
  const niveau = p.niveau === "adulte" ? "Adulte" : "Classe de " + p.niveau;
  miseEnPage("accueil",
    "<section>" +
    '<h1 class="titre-main grand">Bonjour ' + echapper(p.prenom) + " !</h1>" +
    '<p class="sous-titre">' + echapper(niveau) + " · Que souhaitez-vous faire aujourd'hui ?</p>" +
    "</section>" +
    '<section class="actions' + (p.controles_actifs ? " quatre" : "") + '">' +
    '<a class="action lecon" href="#/apprendre/lecon">' + icone("lecon", 28) + "Une leçon</a>" +
    '<a class="action fiche" href="#/apprendre/fiche">' + icone("fiche", 28) + "Une fiche</a>" +
    (p.controles_actifs
      ? '<a class="action controle" href="#/apprendre/controle">' + icone("controle", 28) + "Un contrôle</a>"
      : "") +
    '<a class="action dictee" href="#/dictee">' + icone("dictee", 28) + "Une dictée</a>" +
    "</section>" +
    '<div id="zoneAccueil" class="accueil-suite"></div>' +
    '<div class="barre-actions ne-pas-imprimer">' +
    '<a class="bouton" href="#/nouveau-mot-de-passe">Changer mon mot de passe</a>' +
    '<button class="bouton" id="btnRevisionsOnOff">' +
    (p.revisions_actives === false ? "Activer les révisions" : "Désactiver les révisions") + "</button>" +
    "</div>" +
    '<div class="ne-pas-imprimer">' + htmlDeconnexion("bouton rouge", icone("sortie", 20) + "Se déconnecter") + "</div>" +
    PIED_RADIOAPPS +
    '<p class="numero-version ne-pas-imprimer">Version ' + VERSION_AFFICHEE + "</p>");

  document.getElementById("btnRevisionsOnOff").addEventListener("click", async () => {
    const activer = etat.profil.revisions_actives === false;
    if (!activer && !confirm("Désactiver les révisions ? Plus aucune carte ne sera créée ni proposée. " +
      "Vos cartes sont conservées : vous pourrez réactiver les révisions à tout moment.")) return;
    const { error } = await etat.supabase.rpc("definir_revisions", { p_actives: activer });
    if (error) {
      alert(/function|does not exist|schema cache/i.test(error.message)
        ? "Cette option n'est pas encore installée : exécutez le script 14 dans Supabase." : error.message);
      return;
    }
    etat.profil.revisions_actives = activer;
    ecranAccueil();
  });

  const zone = document.getElementById("zoneAccueil");
  try {
    const parcours = await import("./ecrans/parcours.js");
    const reviser = await import("./ecrans/reviser.js");
    const proposer = await import("./ecrans/proposer.js");
    const [d, rev, propositions] = await Promise.all([
      parcours.chargerParcours(),
      reviser.etatRevisions().catch(() => null),
      proposer.encartPropositions().catch(() => ""),
    ]);
    if (!document.body.contains(zone)) return; // l'utilisateur a change d'ecran entre-temps

    const enCours = d.elements.filter((e) => e.type === "controle" && e.statut !== "termine").slice(0, 2);
    const recents = d.elements.filter((e) => !enCours.includes(e)).slice(0, 4);
    let html = propositions;
    if (etat.profil.est_parent) {
      const cles = await import("./ecrans/cles.js");
      html = (await cles.annonceCoupure().catch(() => "")) + html;
      if (!document.body.contains(zone)) return;
    }
    // Revisions du jour (programme de revision), sauf si le membre les a desactivees
    if (rev && etat.profil.revisions_actives !== false) {
      const aFaire = nombreDuJour(rev.dues, rev.dictee ?? 0, etat.profil.cartes_par_jour ?? 10);
      html += '<section class="encart-revision' + (aFaire ? "" : " calme") + '">' +
        '<div class="texte"><span class="titre">' +
        (aFaire ? "Révisions du jour : " + aFaire + " carte" + (aFaire > 1 ? "s" : "")
          : rev.faiteAujourdHui ? "Révisions du jour : terminées" : "Pas de révision due aujourd'hui") + "</span>" +
        '<span class="details">' + (rev.serie ? "Série : " + rev.serie + " jour" + (rev.serie > 1 ? "s" : "") + " de suite" : "Environ 5 minutes par jour") + "</span></div>" +
        (aFaire || etat.profil.culture_generale ? '<a class="bouton ' + (aFaire ? "plein" : "") + '" href="#/reviser">Réviser</a>' : "") +
        "</section>";
    }
    if (enCours.length) {
      html += '<section class="bloc-parcours"><h2>À terminer</h2><div class="liste-elements">' +
        enCours.map(parcours.ligneElement).join("") + "</div></section>";
    }
    if (d.aRevoir.length) {
      html += '<section class="bloc-parcours"><h2>Notions à revoir</h2><div class="liste-notions">' +
        d.aRevoir.slice(0, 3).map((n) => parcours.ligneNotion(n)).join("") + "</div></section>";
    }
    if (recents.length) {
      html += '<section class="bloc-parcours"><h2>Récemment</h2><div class="liste-elements">' +
        recents.map(parcours.ligneElement).join("") + "</div>" +
        '<a class="lien-suite" href="#/parcours">Voir tout mon parcours</a></section>';
    }
    if (!d.elements.length) {
      html += '<section class="carte pointillee"><b>Bienvenue !</b><br>' +
        "Choisissez ci-dessus une leçon, une fiche, " + (etat.profil.controles_actifs ? "un contrôle " : "") + "ou une dictée. Vos travaux apparaîtront ensuite ici.</section>";
    }
    zone.innerHTML = html;
    parcours.brancherReviser();
  } catch (e) {
    zone.innerHTML = "";
  }
}

// ---------------------------------------------------------------------
// Ecran : message simple
// ---------------------------------------------------------------------

function ecranMessage(titre, texte) {
  racine().innerHTML =
    '<main class="ecran-connexion papier"><div class="boite carte">' +
    '<h1 class="titre-main moyen">' + echapper(titre) + "</h1>" +
    "<p>" + echapper(texte) + "</p>" +
    '<a class="bouton" href="#/accueil">Revenir à l\'accueil</a>' +
    htmlDeconnexion("bouton large") +
    "</div></main>";
  brancherBoutonsDeconnexion();
}

// ---------------------------------------------------------------------
// Ecran : pas de reseau ou service indisponible (la connexion est gardee)
// ---------------------------------------------------------------------

function ecranIndisponible() {
  racine().innerHTML =
    '<main class="ecran-connexion papier"><div class="boite carte">' +
    '<h1 class="titre-main moyen">Le Gai Savoir</h1>' +
    "<p>Le Gai Savoir ne répond pas. Vérifiez votre connexion internet, puis réessayez.</p>" +
    '<button class="bouton plein" id="btnReessayer" type="button">Réessayer</button>' +
    "</div></main>";
  const bouton = document.getElementById("btnReessayer");
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    bouton.textContent = "Nouvel essai…";
    // La page n'est rechargee que si le service repond : la recharger sans
    // reseau risquerait d'afficher une page vide
    try {
      const r = await fetch(SUPABASE_URL + "/auth/v1/health",
        { headers: { apikey: SUPABASE_CLE_PUBLIQUE }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (r.status < 500) return location.reload();
    } catch { /* toujours pas de reponse */ }
    bouton.disabled = false;
    bouton.textContent = "Réessayer";
  });
}

// ---------------------------------------------------------------------
// Service worker (installation sur telephone et ordinateur)
// ---------------------------------------------------------------------

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

demarrer();
surveillerVersion();
