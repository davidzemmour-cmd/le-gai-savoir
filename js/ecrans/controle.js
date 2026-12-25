// =====================================================================
// Le Gai Savoir - ecran "Controle" : copie, correction, corrige
// =====================================================================

import { echapper, nombre } from "../outils.js";
import {
  etat, miseEnPage, entete, figure, libelleMatiere, libelleNiveau, dateCourte,
  appelerFonction, ecranAttente, ecranErreur, boutonMessage, brancherBoutonMessage, lancerSuite, garderEcranAllume, mentionRelecture,
  marquerTravail, finirTravail,
} from "../commun.js";
import { ouvrirProposer, gererTravailPropose } from "./proposer.js";
import { estStructure, htmlSaisie, lireSaisie, brancherExercices, htmlPapier, htmlReponseEleve, htmlCorrige, libelleType, definirOrthographe, cartesDeDictee } from "../exercices.js";

// Corriges recus pendant la session (la bonne reponse n'est pas lisible ensuite)
const corrigesRecus = {};


function cleBrouillon(id) { return "gai-savoir-brouillon-" + id; }
function lireBrouillon(id) {
  try { return JSON.parse(localStorage.getItem(cleBrouillon(id)) || "{}"); } catch (e) { return {}; }
}
// Renvoie true si les reponses sont bien gardees sur l'appareil
function ecrireBrouillon(id, valeurs) {
  try { localStorage.setItem(cleBrouillon(id), JSON.stringify(valeurs)); return true; } catch (e) { return false; }
}
function effacerBrouillon(id) {
  try { localStorage.removeItem(cleBrouillon(id)); } catch (e) { /* rien */ }
}

const ICONE_IMPRIMER =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/></svg>';

// Prenom de l'eleve quand un parent consulte la copie d'un enfant (sinon vide)
let autreEleve = "";
// Dictee seule (bouton « Une dictée » de l'accueil, ou ancienne « Dictée » de Nouvelle demande)
let dicteeSeule = false;
const nomTravail = () => (dicteeSeule ? "Dictée" : "Contrôle");
function motReponse() { return autreEleve ? "Réponse de " + echapper(autreEleve) : "Votre réponse"; }

export async function ecranControle(id) {
  ecranAttente("apprendre");
  const sb = etat.supabase;
  const { data: c, error } = await sb
    .from("controles").select("*")
    .eq("id", id).maybeSingle();
  if (error || !c) return ecranErreur("apprendre", "Contrôle introuvable", error ? error.message : "Ce contrôle n'existe pas ou ne vous est pas accessible.");

  const { data: questions, error: eq } = await sb
    .from("questions").select("id, ordre, type, enonce, choix, donnees, points, illustration")
    .eq("controle_id", id).order("ordre");
  if (eq) return ecranErreur("apprendre", "Questions introuvables", eq.message);

  autreEleve = "";
  dicteeSeule = c.nature === "dictee" || ((questions ?? []).length === 1 && questions[0].type === "dictee");
  if (c.profil_id !== etat.profil.id) {
    const { data: el } = await sb.from("profils").select("prenom").eq("id", c.profil_id).maybeSingle();
    autreEleve = el ? el.prenom : "l'élève";
  }
  const matiere = await libelleMatiere(c.matiere_id);
  definirOrthographe(matiere);
  const enTete =
    '<div class="meta">' + echapper(matiere) + " · " + echapper(libelleNiveau(c.niveau)) + " · " + dateCourte(c.date_debut) + "</div>" +
    '<h1 class="titre-main grand">' + echapper(c.theme) + "</h1>" +
    mentionRelecture(c, false);

  if (c.statut === "termine") {
    if (corrigesRecus[id]) return afficherCorrection(c, enTete, corrigesRecus[id]);
    // Corrige complet lu sur le serveur (fonction corrige_controle, script 08)
    const { data: corrections, error: ecor } = await sb.rpc("corrige_controle", { p_controle: id });
    if (!ecor && Array.isArray(corrections)) {
      return afficherCorrection(c, enTete, {
        note_sur_20: c.note_sur_20,
        corrections,
        bilan_par_notion: calculerBilan(corrections),
      }, autreEleve ? "#/parents" : "#/parcours");
    }
    return afficherCopieCorrigeeEnregistree(c, enTete, questions ?? []);
  }
  return afficherCopie(c, enTete, questions ?? [], c.profil_id !== etat.profil.id);
}

// ---------------------------------------------------------------------
// La copie a remplir
// ---------------------------------------------------------------------

function verificationNonFaite(id) {
  let v = "1";
  try { v = sessionStorage.getItem("gai-savoir-verifie-" + id) ?? "1"; } catch (e) { /* rien */ }
  return v === "0";
}

function afficherCopie(c, enTete, questions, lectureSeule = false) {
  const brouillon = lectureSeule ? {} : lireBrouillon(c.id);

  const html =
    entete(nomTravail(), dicteeSeule ? (lectureSeule ? "#/parents" : "#/dictee") : "#/apprendre") +
    '<article class="document-imprimable controle">' +
    enTete +
    '<div class="bandeau-note">' + (dicteeSeule ? "Dictée notée sur 20" : "Noté sur 20 · " + questions.length + " questions") + "</div>" +

    '<form id="formCopie" novalidate>' +
    questions.map((q) => {
      let zone = "";
      if (q.type === "qcm") {
        zone = '<div class="choix-qcm">' + (q.choix ?? []).map((ch, i) =>
          '<label class="choix"><input type="radio" name="q_' + q.id + '" value="' + echapper(ch) + '"' +
          (brouillon[q.id] === ch ? " checked" : "") + '><span>' + echapper(ch) + "</span></label>").join("") + "</div>";
      } else if (estStructure(q)) {
        zone = htmlSaisie(q, brouillon[q.id]);
      } else {
        zone = '<textarea class="reponse-redigee" id="q_' + q.id + '" rows="6" placeholder="Votre réponse…">' +
          echapper(brouillon[q.id] ?? "") + "</textarea>";
      }
      return '<section class="question-controle">' +
        '<div class="entete-question"><span class="numero">' + q.ordre + ".</span>" +
        (estStructure(q) ? '<span class="type-exo">' + libelleType(q.type) + "</span>" : "") +
        '<span class="points">' + nombre(q.points) + " pt" + (Number(q.points) > 1 ? "s" : "") + "</span></div>" +
        '<p class="enonce">' + echapper(q.enonce) + "</p>" +
        figure(q.illustration) + zone + "</section>";
    }).join("") +
    '<div class="message info ne-pas-imprimer" id="avisDeconnexion" role="status" hidden></div>' +
    '<div class="message erreur" id="msgCopie" hidden></div>' +
    '<div class="barre-actions ne-pas-imprimer">' +
    (lectureSeule
      ? '<div class="message info">Ce contrôle n\'a pas encore été rendu : vous voyez le sujet, sans les réponses.</div>'
      : '<button type="submit" class="bouton plein grand-bouton rouge-plein" id="btnRendre">Rendre ma copie</button>') +
    '<button type="button" class="bouton" data-action="imprimer">' + ICONE_IMPRIMER + "Copie papier à imprimer</button>" +
    (etat.profil.est_parent ? '<button type="button" class="bouton rouge" data-action="corrige-parent">' + ICONE_IMPRIMER + "Corrigé (parents)</button>" : "") +
    (etat.profil.est_parent ? '<button type="button" class="bouton ocre" data-action="note-papier">Saisir la note (copie papier)</button>' : "") +
    boutonMessage() +
    "</div>" +
    "</form></article>" +
    '<section id="secCorrection" class="progression" hidden></section>';

  miseEnPage("apprendre", html);

  document.querySelector('[data-action="imprimer"]').addEventListener("click", () => afficherCopiePapier(c, questions));
  document.querySelector('[data-action="corrige-parent"]')?.addEventListener("click", () => afficherCorrigeParent(c));
  document.querySelector('[data-action="note-papier"]')?.addEventListener("click", () => afficherSaisiePapier(c, enTete));
  brancherBoutonMessage({ type: "controle", id: c.id, titre: c.theme }, c.profil_id);
  gererTravailPropose("controle", c);
  brancherExercices(document.getElementById("formCopie"), lectureSeule);
  if (lectureSeule) {
    document.querySelectorAll("#formCopie input, #formCopie textarea, #formCopie select").forEach((el) => { el.disabled = true; });
    return;
  }

  // Copie en cours : l'ecran n'est pas ferme, meme si la connexion a ete supprimee ailleurs
  marquerTravail(document.getElementById("formCopie"));
  if (etat.surveillance?.enAttente()) etat.annoncerDeconnexion?.(true);

  // Brouillon : les reponses sont gardees si l'on quitte la page
  const sauver = () => ecrireBrouillon(c.id, lireReponses(questions));
  document.getElementById("formCopie").addEventListener("input", sauver);
  document.getElementById("formCopie").addEventListener("change", sauver);
  document.getElementById("formCopie").addEventListener("submit", (e) => { e.preventDefault(); rendre(c, enTete, questions); });
}

function lireReponses(questions) {
  const valeurs = {};
  for (const q of questions) {
    if (q.type === "qcm") {
      const coche = document.querySelector('input[name="q_' + q.id + '"]:checked');
      valeurs[q.id] = coche ? coche.value : "";
    } else if (estStructure(q)) {
      valeurs[q.id] = lireSaisie(q);
    } else {
      const zone = document.getElementById("q_" + q.id);
      valeurs[q.id] = zone ? zone.value : "";
    }
  }
  return valeurs;
}

async function rendre(c, enTete, questions) {
  const valeurs = lireReponses(questions);
  const vides = questions.filter((q) => !String(valeurs[q.id] ?? "").trim()).length;
  if (vides > 0 && !confirm(vides === 1
    ? "Une question est sans réponse. Rendre quand même votre copie ?"
    : vides + " questions sont sans réponse. Rendre quand même votre copie ?")) return;

  const gardees = ecrireBrouillon(c.id, valeurs);
  const eleve = etat.profil;
  document.getElementById("msgCopie").hidden = true;
  const form = document.getElementById("formCopie");
  const sec = document.getElementById("secCorrection");
  form.closest("article").hidden = true;
  sec.hidden = false;
  window.scrollTo(0, 0);
  const debut = Date.now();
  const dessiner = () => {
    sec.innerHTML = '<h2 class="titre-main moyen">Correction en cours…</h2>' +
      '<div class="chrono">' + Math.round((Date.now() - debut) / 1000) + " s</div>" +
      '<p class="aide">Le professeur relit votre copie. Ne fermez pas cette page.</p>';
  };
  dessiner();
  const minuteur = setInterval(dessiner, 1000);
  const libererEcran = await garderEcranAllume();

  try {
    const resultat = await appelerFonction("corriger-controle", {
      controle_id: c.id,
      reponses: questions.map((q) => ({ question_id: q.id, reponse: valeurs[q.id] ?? "" })),
    });
    clearInterval(minuteur);
    libererEcran();
    effacerBrouillon(c.id);
    corrigesRecus[c.id] = resultat;
    if (etat.profil !== eleve) return; // ecran ferme, ou autre personne connectee entre-temps
    const suites = afficherCorrection({ ...c, statut: "termine", note_sur_20: resultat.note_sur_20 }, enTete, resultat);
    // Le travail est fini quand les cartes de revision sont enregistrees aussi (10 secondes au plus)
    const copie = document.querySelector(".copie-corrigee");
    marquerTravail(copie);
    await Promise.race([suites, new Promise((ok) => setTimeout(ok, 10000))]);
    finirTravail(copie);
    etat.surveillance?.travailTermine();
  } catch (e) {
    clearInterval(minuteur);
    libererEcran();
    // La correction a pu aboutir côté serveur alors que la réponse s'est perdue
    // (connexion coupée, téléphone en veille, double envoi) : on vérifie avant d'afficher l'erreur.
    const { data: etatCtrl } = await etat.supabase.from("controles").select("statut").eq("id", c.id).maybeSingle();
    if (etatCtrl && etatCtrl.statut === "termine") {
      effacerBrouillon(c.id);
      if (etat.profil !== eleve) return;
      await ecranControle(c.id);
      etat.surveillance?.travailTermine();
      return;
    }
    const connexion = await etat.surveillance?.verifier();
    if (!form.isConnected) return;
    sec.hidden = true;
    form.closest("article").hidden = false;
    const msg = document.getElementById("msgCopie");
    if (connexion === "fermee") return proposerReconnexion(form, msg, gardees);
    msg.textContent = "La correction a échoué : " + e.message + " Vos réponses sont conservées, réessayez dans un instant.";
    msg.hidden = false;
    msg.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

// Copie refusee parce que la connexion a ete supprimee : les reponses restent sur l'appareil
function proposerReconnexion(form, msg, gardees) {
  document.getElementById("avisDeconnexion").hidden = true;
  msg.textContent = "Votre copie n'a pas pu être rendue, car vous avez été déconnecté. " + (gardees
    ? "Vos réponses sont gardées sur cet appareil. Reconnectez-vous avec le même compte, puis rouvrez cette copie depuis l'accueil ou «\u00a0Parcours\u00a0»."
    : "Cet appareil n'a pas pu garder vos réponses : laissez cette page ouverte, reconnectez-vous avec le même compte dans un autre onglet, puis revenez ici rendre votre copie.");
  if (gardees) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "bouton plein";
    bouton.id = "btnSeReconnecter";
    bouton.textContent = "Se reconnecter";
    bouton.addEventListener("click", async () => {
      bouton.disabled = true;
      const resultat = await etat.surveillance.fermerMaintenant();
      if (resultat === "fermee") return;
      // Deja reconnecte (autre onglet) : la copie peut etre rendue
      bouton.disabled = false;
      if (resultat === "valide") msg.hidden = true;
    });
    const ligne = document.createElement("div");
    ligne.className = "barre-actions";
    ligne.style.marginTop = "10px";
    ligne.appendChild(bouton);
    msg.appendChild(ligne);
  }
  msg.hidden = false;
  msg.scrollIntoView({ behavior: "smooth", block: "center" });
}

// ---------------------------------------------------------------------
// La copie corrigee (juste apres la correction : avec le corrige complet)
// ---------------------------------------------------------------------

function classeNote(obtenus, max) {
  if (max <= 0) return "";
  const taux = obtenus / max;
  return taux >= 0.75 ? "bien" : taux >= 0.4 ? "moyen" : "faible";
}

// Le corrige "ESSENTIEL / BONUS" est un texte : on le met en forme simplement
function corrigeHtml(texte) {
  const lignes = String(texte ?? "").split("\n")
    .filter((l) => !/^Question not[eé]e sur/i.test(l.trim()))
    .map((l) => l.trim()).filter(Boolean);
  return lignes.map((l) => {
    if (/^(ESSENTIEL|BONUS|BAR[EÈ]ME)\b/i.test(l)) return '<div class="corrige-titre">' + echapper(l.replace(/[*#]/g, "")) + "</div>";
    if (/^[-•*]\s*/.test(l)) return '<div class="corrige-ligne">• ' + echapper(l.replace(/^[-•*]\s*/, "")) + "</div>";
    return '<div class="corrige-ligne">' + echapper(l) + "</div>";
  }).join("");
}

function bilanHtml(bilan) {
  const lignes = (Array.isArray(bilan) ? bilan : []).filter((b) => b.points_max > 0);
  if (!lignes.length) return "";
  return '<section class="rubrique bilan"><h2>Bilan par notion</h2>' +
    lignes.map((b) => '<div class="ligne-bilan ' + classeNote(b.points_obtenus, b.points_max) + '">' +
      '<span class="notion">' + echapper(b.notion) + "</span>" +
      '<span class="barre"><span style="width:' + Math.max(0, Math.min(100, b.taux_reussite)) + '%"></span></span>' +
      '<span class="score">' + nombre(b.points_obtenus) + " / " + nombre(b.points_max) + "</span></div>").join("") +
    "</section>";
}

function calculerBilan(corrections) {
  const bilan = {};
  for (const q of corrections) {
    const n = q.notion || "Sans notion";
    const b = bilan[n] ?? (bilan[n] = { notion: n, points_obtenus: 0, points_max: 0 });
    b.points_obtenus += Number(q.points_obtenus ?? 0);
    b.points_max += Number(q.points ?? 0);
  }
  return Object.values(bilan).map((b) => ({ ...b, taux_reussite: b.points_max ? Math.round((b.points_obtenus / b.points_max) * 100) : 0 }));
}

function boutonsSuite(c) {
  if (c.profil_id !== etat.profil.id) return "";
  if (dicteeSeule) return '<div class="barre-actions ne-pas-imprimer suites"><a class="bouton plein" href="#/dictee">Une autre dictée</a></div>';
  if (!etat.profil.controles_actifs) return "";
  return '<div class="barre-actions ne-pas-imprimer suites">' +
    '<button class="bouton rouge-plein" data-suite="nouveau">Un autre contrôle sur ce thème</button>' +
    (Number(c.note_sur_20) < 20 ? '<button class="bouton rouge" data-suite="erreurs">Un contrôle sur mes erreurs</button>' : "") +
    (etat.profil.est_parent ? '<button class="bouton ocre" data-action="proposer">Proposer à un enfant</button>' : "") +
    "</div>";
}

// Les questions ratees deviennent des cartes de revision (script 13), une seule fois
function cartesDuControle(c, corrections) {
  if (c.profil_id !== etat.profil.id || etat.profil.revisions_actives === false) return null;
  if (dicteeSeule) return cartesDeLaDictee(c, corrections);
  return etat.supabase.rpc("cartes_depuis_controle", { p_controle: c.id }).then(() => {}, () => {});
}

// Dictee : les mots rates (10 au maximum, les plus fautifs d'abord) deviennent des cartes, une seule fois (script dictée 3)
async function cartesDeLaDictee(c, corrections) {
  try {
    const q = (corrections ?? []).find((x) => x.type === "dictee");
    if (!q) return;
    const cartes = cartesDeDictee(q, await libelleMatiere(c.matiere_id));
    if (!cartes.length) return;
    await etat.supabase.rpc("cartes_depuis_dictee", { p_controle: c.id, p_cartes: cartes });
  } catch (e) { /* jamais bloquant */ }
}

// Renvoie une promesse : cartes et travail propose enregistres
function brancherSuitesControle(c, corrections) {
  const suites = Promise.allSettled([
    cartesDuControle(c, corrections),
    gererTravailPropose("controle", { ...c, statut: "termine" }),
  ]);
  document.querySelector('[data-action="proposer"]')?.addEventListener("click", () =>
    ouvrirProposer({ type: "controle", matiereId: c.matiere_id, theme: c.theme, source: { type: "controle", id: c.id, niveau: c.niveau } }));
  document.querySelectorAll("[data-suite]").forEach((b) => b.addEventListener("click", () =>
    lancerSuite("controle", { de_type: "controle", de_id: c.id, mode: b.dataset.suite },
      b.dataset.suite === "erreurs" ? "Contrôle sur vos erreurs" : "Nouveau contrôle sur « " + c.theme + " »")));
  return suites;
}

// Dictee : la remarque du serveur recopie tout le texte attendu, deja affiche phrase par phrase
const sansReponseAttendue = (t) => String(t).replace(/\s*Réponse attendue :[\s\S]*$/, "");

function afficherCorrection(c, enTete, r, retour = "#/apprendre") {
  const corrections = Array.isArray(r.corrections) ? r.corrections : [];
  miseEnPage("apprendre",
    entete(nomTravail() + " corrigé" + (dicteeSeule ? "e" : ""), retour) +
    '<article class="document-imprimable controle copie-corrigee">' +
    enTete +
    '<div class="note-finale">' + nombre(r.note_sur_20) + "<span> / 20</span></div>" +
    (c.sur_papier ? '<p class="mention-papier">Contrôle fait sur papier, note saisie par un parent.</p>' : "") +
    bilanHtml(r.bilan_par_notion) +
    corrections.map((q) => {
      const ok = classeNote(q.points_obtenus, q.points);
      return '<section class="question-controle corrigee ' + ok + '">' +
        '<div class="entete-question' + (q.type === "dictee" ? " sans-numero" : "") + '">' + (q.type === "dictee" ? "" : '<span class="numero">' + q.ordre + ".</span>") +
        '<span class="points obtenus">' + nombre(q.points_obtenus) + " / " + nombre(q.points) + "</span></div>" +
        '<p class="enonce">' + echapper(q.enonce) + "</p>" +
        figure(q.illustration) +
        '<div class="votre-reponse"><b>' + motReponse() + " :</b> " +
        (estStructure(q) ? htmlReponseEleve(q)
          : String(q.reponse_donnee ?? "").trim() ? echapper(q.reponse_donnee) : "<i>pas de réponse</i>") + "</div>" +
        (q.justification ? '<div class="remarque-prof">' + echapper(q.type === "dictee" ? sansReponseAttendue(q.justification) : q.justification) + "</div>" : "") +
        (q.type === "dictee" ? "" // le corrige est deja sous chaque phrase
          : estStructure(q)
          ? '<div class="corrige">' + htmlCorrige(q) + "</div>"
          : '<div class="corrige"><div class="corrige-entete">' + (q.type === "qcm" ? "Bonne réponse" : "Corrigé") + "</div>" +
            (q.type === "qcm" ? '<div class="corrige-ligne">' + echapper(q.bonne_reponse) + "</div>" : corrigeHtml(q.bonne_reponse)) +
            "</div>") +
        "</section>";
    }).join("") +
    "</article>" +
    boutonsSuite(c) +
    '<div class="barre-actions ne-pas-imprimer">' +
    '<button class="bouton" data-action="imprimer">' + ICONE_IMPRIMER + "Imprimer la copie corrigée</button>" +
    boutonMessage() +
    (dicteeSeule ? "" : '<a class="bouton" href="#/apprendre/controle">Nouveau contrôle</a>') + "</div>");
  const suites = brancherSuitesControle(c, corrections);
  document.querySelector('[data-action="imprimer"]').addEventListener("click", () => window.print());
  brancherBoutonMessage({ type: "controle", id: c.id, titre: c.theme }, c.profil_id);
  return suites;
}

// ---------------------------------------------------------------------
// Un controle deja corrige, rouvert plus tard (sans le corrige complet)
// ---------------------------------------------------------------------

async function afficherCopieCorrigeeEnregistree(c, enTete, questions) {
  const { data: reponses } = await etat.supabase
    .from("reponses").select("question_id, reponse_donnee, points_obtenus, justification_correction")
    .in("question_id", questions.map((q) => q.id));
  const parQuestion = {};
  for (const r of reponses ?? []) parQuestion[r.question_id] = r;

  miseEnPage("apprendre",
    entete(nomTravail() + " corrigé" + (dicteeSeule ? "e" : ""), autreEleve ? "#/parents" : "#/parcours") +
    '<article class="document-imprimable controle copie-corrigee">' +
    enTete +
    '<div class="note-finale">' + nombre(c.note_sur_20) + "<span> / 20</span></div>" +
    questions.map((q) => {
      const r = parQuestion[q.id] ?? {};
      return '<section class="question-controle corrigee ' + classeNote(Number(r.points_obtenus ?? 0), Number(q.points)) + '">' +
        '<div class="entete-question' + (q.type === "dictee" ? " sans-numero" : "") + '">' + (q.type === "dictee" ? "" : '<span class="numero">' + q.ordre + ".</span>") +
        '<span class="points obtenus">' + nombre(r.points_obtenus ?? 0) + " / " + nombre(q.points) + "</span></div>" +
        '<p class="enonce">' + echapper(q.enonce) + "</p>" +
        '<div class="votre-reponse"><b>' + motReponse() + " :</b> " +
        (estStructure(q) ? htmlReponseEleve({ ...q, reponse_donnee: r.reponse_donnee })
          : String(r.reponse_donnee ?? "").trim() ? echapper(r.reponse_donnee) : "<i>pas de réponse</i>") + "</div>" +
        (r.justification_correction ? '<div class="remarque-prof">' + echapper(q.type === "dictee" ? sansReponseAttendue(r.justification_correction) : r.justification_correction) + "</div>" : "") +
        "</section>";
    }).join("") +
    "</article>" +
    boutonsSuite(c) +
    '<div class="barre-actions ne-pas-imprimer">' +
    '<button class="bouton" data-action="imprimer">' + ICONE_IMPRIMER + "Imprimer la copie corrigée</button>" +
    boutonMessage() + "</div>");
  brancherSuitesControle(c);
  document.querySelector('[data-action="imprimer"]').addEventListener("click", () => window.print());
  brancherBoutonMessage({ type: "controle", id: c.id, titre: c.theme }, c.profil_id);
}

// ---------------------------------------------------------------------
// Copie papier vierge (format A4 de la maquette) : en-tete, bareme,
// QCM a cocher, lignes d'ecriture proportionnelles aux points
// ---------------------------------------------------------------------

async function afficherCopiePapier(c, questions) {
  const matiere = await libelleMatiere(c.matiere_id);
  definirOrthographe(matiere);
  const { data: eleve } = await etat.supabase.from("profils").select("prenom").eq("id", c.profil_id).maybeSingle();
  const qcm = questions.filter((q) => q.type === "qcm");
  const redigees = questions.filter((q) => q.type === "redaction");
  const exos = questions.filter((q) => estStructure(q));
  const somme = (liste) => liste.reduce((t, q) => t + Number(q.points), 0);
  const pts = (n) => nombre(n) + " point" + (Number(n) > 1 ? "s" : "");
  const ptsQcm = qcm.length ? Number(qcm[0].points) : 0;
  const memePoints = qcm.every((q) => Number(q.points) === ptsQcm);

  const bareme = [
    qcm.length ? "QCM " + (memePoints ? qcm.length + " × " + pts(ptsQcm) : pts(somme(qcm))) : "",
    exos.length ? "exercices " + exos.map((q) => nombre(q.points)).join(" + ") + " points" : "",
    redigees.length ? "questions rédigées " + redigees.map((q) => nombre(q.points)).join(" + ") + " points" : "",
  ].filter(Boolean).join(" · ");
  const duree = Math.max(15, Math.round((questions.length * 3 + somme(redigees) * 2 + somme(exos)) / 5) * 5);

  const html =
    '<div class="barre-actions ne-pas-imprimer">' +
    '<button class="bouton plein" id="btnImprimerPapier">' + ICONE_IMPRIMER + "Imprimer</button>" +
    '<button class="bouton" id="btnRetourCopie">Retour ' + (dicteeSeule ? "à la dictée" : "au contrôle") + "</button></div>" +
    '<p class="aide ne-pas-imprimer">Aperçu de la copie papier. Dans la fenêtre d\'impression, choisissez le format A4 ; ' +
    "décochez « En-têtes et pieds de page » pour une page plus propre.</p>" +
    '<article class="copie-papier">' +
    '<header class="entete-papier"><div>' +
    '<div class="marque-papier">Le Gai Savoir</div>' +
    '<h1 class="titre-papier">' + nomTravail() + " de " + echapper(matiere.toLowerCase()) + "</h1>" +
    '<div class="sous-titre-papier">' + echapper(c.theme) + " · " + echapper(libelleNiveau(c.niveau)) + "</div></div>" +
    '<div class="cases-papier"><div class="case-appreciation"><span>Appréciation</span></div>' +
    '<div class="case-note"><span></span>/ 20</div></div></header>' +
    '<div class="identite-papier"><span>Nom : <i></i></span><span>Prénom : <i>' + echapper(eleve ? eleve.prenom : "") + "</i></span>" +
    "<span>Date : <i></i></span></div>" +
    '<p class="consignes-papier">Durée conseillée : ' + duree + " minutes · Barème : " + bareme + "." +
    (qcm.length ? " Cochez une seule case par QCM." : "") + "</p>" +
    (qcm.length
      ? '<section class="partie-papier"><h2>Partie 1 — Questions à choix multiples (' + pts(somme(qcm)) + ")</h2>" +
        qcm.map((q) => '<div class="question-papier"><p><b>' + q.ordre + ".</b> " + echapper(q.enonce) +
          (memePoints ? "" : " <small>(" + pts(q.points) + ")</small>") + "</p>" +
          figure(q.illustration) +
          '<div class="choix-papier">' + (q.choix ?? []).map((ch) => "<span>☐ " + echapper(ch) + "</span>").join("") + "</div></div>").join("") +
        "</section>"
      : "") +
    (exos.length
      ? '<section class="partie-papier"><h2>Partie ' + (qcm.length ? "2" : "1") + " — Exercices (" + pts(somme(exos)) + ")</h2>" +
        exos.map((q) => '<div class="question-papier exo-papier"><p><b>' + q.ordre + ".</b> " + echapper(q.enonce) +
          " <small>(" + pts(q.points) + ")</small></p>" + figure(q.illustration) + htmlPapier(q) + "</div>").join("") +
        "</section>"
      : "") +
    (redigees.length
      ? '<section class="partie-papier"><h2>Partie ' + String((qcm.length ? 2 : 1) + (exos.length ? 1 : 0)) + " — Questions rédigées (" + pts(somme(redigees)) + ")</h2>" +
        redigees.map((q) => {
          const lignes = Math.min(18, 3 + Math.round(Number(q.points) * 2));
          return '<div class="question-papier redigee-papier"><p><b>' + q.ordre + ".</b> " + echapper(q.enonce) +
            " <small>(" + pts(q.points) + ")</small></p>" + figure(q.illustration) +
            '<div class="lignes-papier" style="height:' + (lignes * 32) + 'px"></div></div>';
        }).join("") +
        "</section>"
      : "") +
    '<footer class="pied-papier">Le Gai Savoir · contrôle préparé le ' + dateCourte(c.date_debut) + "</footer>" +
    "</article>";

  miseEnPage("apprendre", html);
  document.body.classList.add("mode-papier");
  document.getElementById("btnImprimerPapier").addEventListener("click", () => window.print());
  document.getElementById("btnRetourCopie").addEventListener("click", () => {
    document.body.classList.remove("mode-papier");
    ecranControle(c.id);
  });
  window.addEventListener("hashchange", () => document.body.classList.remove("mode-papier"), { once: true });
}

// ---------------------------------------------------------------------
// Corrige reserve aux parents (script 18), imprimable avant la copie
// ---------------------------------------------------------------------

async function afficherCorrigeParent(c) {
  const { data: qs, error } = await etat.supabase.rpc("corrige_parent", { p_controle: c.id });
  if (error) {
    return alert(/function|does not exist|schema cache/i.test(error.message)
      ? "Le corrigé parents n'est pas encore installé : exécutez le script 18 dans Supabase." : error.message);
  }
  const questions = Array.isArray(qs) ? qs : [];
  const matiere = await libelleMatiere(c.matiere_id);
  definirOrthographe(matiere);
  const { data: eleve } = await etat.supabase.from("profils").select("prenom").eq("id", c.profil_id).maybeSingle();
  const qcm = questions.filter((q) => q.type === "qcm");
  const redigees = questions.filter((q) => q.type === "redaction");
  const exos = questions.filter((q) => estStructure(q));
  const pts = (n) => nombre(n) + " pt" + (Number(n) > 1 ? "s" : "");
  const lettre = (q) => {
    const i = (q.choix ?? []).indexOf(q.bonne_reponse);
    return i >= 0 ? String.fromCharCode(65 + i) + " · " : "";
  };

  const html =
    '<div class="barre-actions ne-pas-imprimer">' +
    '<button class="bouton plein" id="btnImprimerCorrige">' + ICONE_IMPRIMER + "Imprimer</button>" +
    '<button class="bouton" id="btnRetourCorrige">Retour ' + (dicteeSeule ? "à la dictée" : "au contrôle") + "</button></div>" +
    '<p class="aide ne-pas-imprimer">Corrigé réservé aux parents : ne le laissez pas à portée de l\'enfant avant qu\'il ait fait le contrôle.</p>' +
    '<article class="copie-papier corrige-parent">' +
    '<div class="tampon-parents">Réservé aux parents</div>' +
    '<header class="entete-papier"><div>' +
    '<div class="marque-papier">Le Gai Savoir · corrigé</div>' +
    '<h1 class="titre-papier">' + nomTravail() + " de " + echapper(matiere.toLowerCase()) + "</h1>" +
    '<div class="sous-titre-papier">' + echapper(c.theme) + " · " + echapper(libelleNiveau(c.niveau)) +
    (eleve ? " · pour " + echapper(eleve.prenom) : "") + "</div></div></header>" +
    (qcm.length
      ? '<section class="partie-papier"><h2>QCM — bonnes réponses</h2><table class="tableau-qcm">' +
        "<thead><tr><th>N°</th><th>Bonne réponse</th><th>Notion</th><th>Points</th></tr></thead><tbody>" +
        qcm.map((q) => "<tr><td>" + q.ordre + "</td><td><b>" + lettre(q) + echapper(q.bonne_reponse) + "</b></td><td>" +
          echapper(q.notion || "") + "</td><td>" + pts(q.points) + "</td></tr>").join("") +
        "</tbody></table><p class=\"aide\">Les lettres A, B, C, D suivent l'ordre des choix sur la copie.</p></section>"
      : "") +
    (exos.length
      ? '<section class="partie-papier"><h2>Exercices — corrigé</h2>' +
        exos.map((q) => '<div class="question-papier"><p><b>' + q.ordre + ".</b> " + echapper(q.enonce) +
          " <small>(" + pts(q.points) + (q.notion ? " · " + echapper(q.notion) : "") + ")</small></p>" +
          '<div class="corrige">' + htmlCorrige(q) + "</div></div>").join("") +
        "<p class=\"aide\">Notation : les points se répartissent à parts égales entre les cases, trous, paires ou éléments à placer.</p></section>"
      : "") +
    (redigees.length
      ? '<section class="partie-papier"><h2>Questions rédigées — corrigé et barème</h2>' +
        redigees.map((q) => '<div class="question-papier"><p><b>' + q.ordre + ".</b> " + echapper(q.enonce) +
          " <small>(" + pts(q.points) + (q.notion ? " · " + echapper(q.notion) : "") + ")</small></p>" +
          '<div class="corrige">' + corrigeHtml(q.bonne_reponse) + "</div></div>").join("") +
        "</section>"
      : "") +
    '<section class="conseils-correction"><h2>Conseils de correction</h2><ul>' +
    "<li><b>ESSENTIEL</b> : environ un élément attendu par point. Accordez le point si l'idée est juste, même formulée avec ses mots.</li>" +
    "<li><b>BONUS</b> : jamais exigé ; il peut compenser un oubli, sans dépasser le total de la question.</li>" +
    "<li>Tenez compte du niveau (" + echapper(libelleNiveau(c.niveau)) + ") : on attend des phrases simples et justes, pas une dissertation.</li>" +
    "<li>Une fois la copie corrigée, revenez sur le contrôle et touchez « Saisir la note (copie papier) » pour qu'elle compte dans le suivi.</li>" +
    "</ul></section></article>";

  miseEnPage("apprendre", html);
  document.body.classList.add("mode-papier");
  document.getElementById("btnImprimerCorrige").addEventListener("click", () => window.print());
  document.getElementById("btnRetourCorrige").addEventListener("click", () => {
    document.body.classList.remove("mode-papier");
    ecranControle(c.id);
  });
  window.addEventListener("hashchange", () => document.body.classList.remove("mode-papier"), { once: true });
}

// ---------------------------------------------------------------------
// Saisie de la note d'une copie papier par un parent (script 19)
// ---------------------------------------------------------------------

async function afficherSaisiePapier(c, enTete) {
  const { data: qs, error } = await etat.supabase.rpc("corrige_parent", { p_controle: c.id });
  if (error) {
    return alert(/function|does not exist|schema cache/i.test(error.message)
      ? "Le corrigé parents n'est pas encore installé : exécutez le script 18 dans Supabase." : error.message);
  }
  const questions = Array.isArray(qs) ? qs : [];
  const total = questions.reduce((s, q) => s + Number(q.points), 0);
  const { data: eleve } = await etat.supabase.from("profils").select("prenom").eq("id", c.profil_id).maybeSingle();
  const prenom = eleve ? eleve.prenom : "l'élève";

  const html =
    entete("Note de la copie papier", "#/controle/" + c.id) +
    '<article class="document-imprimable controle saisie-papier">' + enTete +
    '<p class="aide">Reportez les points obtenus par <b>' + echapper(prenom) + "</b> sur sa copie papier. " +
    "La note comptera dans son suivi comme un contrôle fait à l'écran.</p>" +
    '<form id="formNotePapier" novalidate>' +
    questions.map((q) => {
      const max = Number(q.points);
      const zone = q.type === "qcm"
        ? '<div class="corrige-ligne"><b>Bonne réponse :</b> ' + echapper(q.bonne_reponse) + "</div>" +
          '<div class="choix-juste-faux">' +
          '<label class="choix"><input type="radio" name="p_' + q.id + '" value="' + max + '"><span>Juste</span></label>' +
          '<label class="choix"><input type="radio" name="p_' + q.id + '" value="0"><span>Faux</span></label></div>'
        : '<details class="corrige-replie"><summary>Voir le corrigé</summary><div class="corrige">' +
          (estStructure(q) ? htmlCorrige(q) : corrigeHtml(q.bonne_reponse)) + "</div></details>" +
          '<label class="saisie-points">Points obtenus <input type="text" inputmode="decimal" autocomplete="off" data-max="' + max +
          '" name="p_' + q.id + '" placeholder="0"> / ' + nombre(max) + "</label>";
      return '<section class="question-controle">' +
        '<div class="entete-question"><span class="numero">' + q.ordre + ".</span>" +
        '<span class="points">' + nombre(max) + " pt" + (max > 1 ? "s" : "") + "</span></div>" +
        '<p class="enonce">' + echapper(q.enonce) + "</p>" + zone + "</section>";
    }).join("") +
    '<div class="note-finale" id="totalPapier">0<span> / ' + nombre(total) + "</span></div>" +
    '<div class="message erreur" id="msgNotePapier" hidden></div>' +
    '<div class="barre-actions">' +
    '<button type="submit" class="bouton plein grand-bouton" id="btnEnregistrerNote">Enregistrer la note</button>' +
    '<button type="button" class="bouton" id="btnAnnulerNote">Annuler</button></div>' +
    "</form></article>";

  miseEnPage("apprendre", html);
  const form = document.getElementById("formNotePapier");
  marquerTravail(form); // la saisie des points n'est pas interrompue non plus
  const msg = document.getElementById("msgNotePapier");
  document.querySelector(".entete-ecran .retour")?.addEventListener("click", (e) => { e.preventDefault(); ecranControle(c.id); });

  const lire = () => {
    const points = {};
    const manquantes = [];
    for (const q of questions) {
      const max = Number(q.points);
      let v = null;
      if (q.type === "qcm") {
        const coche = form.querySelector('input[name="p_' + q.id + '"]:checked');
        if (coche) v = Number(coche.value);
      } else {
        const champ = form.querySelector('input[name="p_' + q.id + '"]');
        const brut = champ.value.trim().replace(",", ".");
        if (brut !== "") v = Math.max(0, Math.min(max, Number(brut) || 0));
      }
      if (v === null) manquantes.push(q.ordre);
      points[q.id] = v ?? 0;
    }
    return { points, manquantes };
  };

  const majTotal = () => {
    msg.hidden = true;
    const { points } = lire();
    const somme = Object.values(points).reduce((s, x) => s + x, 0);
    document.getElementById("totalPapier").innerHTML = nombre(somme) + "<span> / " + nombre(total) + "</span>";
  };
  form.addEventListener("input", majTotal);
  form.addEventListener("change", majTotal);
  document.getElementById("btnAnnulerNote").addEventListener("click", () => ecranControle(c.id));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.hidden = true;
    const { points, manquantes } = lire();
    if (manquantes.length) {
      msg.textContent = "Il manque les points " + (manquantes.length > 1 ? "des questions " : "de la question ") + manquantes.join(", ") +
        ". Pour une question sans point, cochez « Faux » ou saisissez 0.";
      msg.hidden = false;
      return;
    }
    const somme = Object.values(points).reduce((s, x) => s + x, 0);
    if (!confirm("Enregistrer la note de " + prenom + " : " + nombre(somme) + " / " + nombre(total) + " ?\nLe contrôle sera marqué comme terminé.")) return;
    const bouton = document.getElementById("btnEnregistrerNote");
    bouton.disabled = true;
    bouton.textContent = "Enregistrement…";
    const { error: es } = await etat.supabase.rpc("saisir_note_papier", { p_controle: c.id, p_points: points });
    if (es) {
      bouton.disabled = false;
      bouton.textContent = "Enregistrer la note";
      msg.textContent = /function|does not exist|schema cache/i.test(es.message)
        ? "La saisie de note n'est pas encore installée : exécutez le script 19 dans Supabase." : "Enregistrement impossible : " + es.message;
      msg.hidden = false;
      return;
    }
    effacerBrouillon(c.id);
    ecranControle(c.id);
  });
}
