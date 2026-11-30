// =====================================================================
// Le Gai Savoir - travaux proposes par un parent a un enfant
// - fenetre "Proposer un travail" (nouveau, ou a partir d'un travail existant)
// - bandeau "Prepare pour X : Envoyer / Retirer" sur le travail en attente
// - encart "Propose par X" sur l'accueil de l'enfant, et suivi des etats
// =====================================================================

import { echapper, icone } from "../outils.js";
import { etat, chargerMatieres, appelerFonction, garderEcranAllume, preparerFichier, boutonRenommer, renommerDocument, boutonVoir, voirDocument } from "../commun.js";
import { prendrePhotos } from "../camera.js";
import { jourLocal } from "./reviser.js";

const TYPES = { lecon: "leçon", fiche: "fiche de révision", controle: "contrôle" };
const NOMS = { lecon: "Leçon", fiche: "Fiche", controle: "Contrôle" };

async function membresEnfants() {
  const { data } = await etat.supabase.from("profils").select("id, prenom, niveau, est_apprenant, actif")
    .eq("famille_id", etat.profil.famille_id).eq("actif", true).order("date_creation");
  return (data ?? []).filter((m) => m.est_apprenant && m.id !== etat.profil.id);
}

function dateLisible(jour) {
  return new Date(jour + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

function dialogue() {
  let d = document.getElementById("dlgSuite");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "dlgSuite";
    d.className = "dialogue";
    document.body.appendChild(d);
  }
  return d;
}

// ---------------------------------------------------------------------
// Fenetre "Proposer un travail"
// options : { enfantId, type, matiereId, theme, source: { type, id, niveau } }
// ---------------------------------------------------------------------

export async function ouvrirProposer(options = {}) {
  const d = dialogue();
  d.innerHTML = '<p class="attente">Chargement…</p>';
  if (!d.open) d.showModal();
  const [enfants, matieres] = await Promise.all([membresEnfants(), chargerMatieres()]);
  if (enfants.length === 0) {
    d.innerHTML = "<p>Aucun autre membre apprenant dans la famille.</p>" +
      '<div class="barre-actions"><button class="bouton" data-fermer>Fermer</button></div>';
    d.querySelector("[data-fermer]").addEventListener("click", () => d.close());
    return;
  }
  const type = options.type || "lecon";
  d.innerHTML =
    '<h2 class="titre-main moyen">Proposer un travail</h2>' +
    '<form id="formProposer" class="formulaire-proposer">' +
    '<label class="question-petite" for="cmbEnfant">Pour</label>' +
    '<select id="cmbEnfant" class="saisie">' + enfants.map((e) => '<option value="' + e.id + '"' +
      (e.id === options.enfantId ? " selected" : "") + ">" + echapper(e.prenom) + " (" +
      (e.niveau === "adulte" ? "adulte" : e.niveau) + ")</option>").join("") + "</select>" +
    '<div class="question-petite">Type</div><div class="choix-type">' +
    Object.keys(TYPES).map((t) => '<label class="pastille-choix type-' + t + '"><input type="radio" name="type" value="' + t + '"' +
      (t === type ? " checked" : "") + (options.source ? " disabled" : "") + ">" + NOMS[t] + "</label>").join("") + "</div>" +
    '<label class="question-petite" for="cmbMatiereProp">Matière</label>' +
    '<select id="cmbMatiereProp" class="saisie"' + (options.source ? " disabled" : "") + ">" +
    matieres.map((m) => '<option value="' + m.id + '"' + (m.id === options.matiereId ? " selected" : "") + ">" + echapper(m.libelle) + "</option>").join("") +
    "</select>" +
    '<label class="question-petite" for="txtThemeProp">Thème</label>' +
    '<input id="txtThemeProp" class="saisie" maxlength="300" value="' + echapper(options.theme || "") + '"' +
    (options.source ? " readonly" : "") + ' placeholder="ex. les fractions, Saint Louis">' +
    '<section class="cours-joints cours-proposer">' +
    '<div class="question-petite">S\'appuyer sur son cours ou un document (facultatif)</div>' +
    '<div class="boutons-cours">' +
    '<button type="button" class="bouton ocre" id="btnPhotoProp">Photo</button>' +
    '<label class="bouton ocre">Fichier<input type="file" id="filFichierProp" accept="image/*,application/pdf" hidden></label>' +
    '<input type="file" id="filPhotoProp" accept="image/*" capture="environment" hidden>' +
    "</div>" +
    '<div class="aide">Photo de son cahier ou de son manuel, fiche du professeur, PDF… Les documents déjà joints par vous ou par l\'enfant sont listés ci-dessous.</div>' +
    '<div id="lstDocsProp" class="liste-docs-proposer"></div>' +
    '<fieldset id="grpModeProp" class="mode-sources" hidden><legend>Utiliser :</legend>' +
    '<label><input type="radio" name="modeProp" value="documents_seuls" checked>Seulement ces documents</label>' +
    '<label><input type="radio" name="modeProp" value="documents_et_recherche">Ces documents + les recherches de l\'application</label>' +
    "</fieldset></section>" +
    '<label class="question-petite" for="txtMot">Un mot pour lui (facultatif)</label>' +
    '<textarea id="txtMot" class="texte-invitation" rows="2" maxlength="500" placeholder="ex. Pour réviser ton contrôle de jeudi !"></textarea>' +
    '<label class="question-petite" for="datEcheance">À faire pour le (facultatif)</label>' +
    '<input id="datEcheance" class="saisie" type="date" min="' + jourLocal() + '">' +
    '<p class="aide" id="aideProposer"></p>' +
    '<div class="message erreur" id="msgProposer" hidden></div>' +
    '<div class="barre-actions"><button type="submit" class="bouton plein">Préparer</button>' +
    '<button type="button" class="bouton rouge" data-fermer>Annuler</button></div></form>';
  d.querySelector("[data-fermer]").addEventListener("click", () => d.close());

  // Explication : copie ou nouvelle redaction selon le niveau
  const aide = d.querySelector("#aideProposer");
  const majAide = () => {
    const enfant = enfants.find((e) => e.id === d.querySelector("#cmbEnfant").value);
    const t = d.querySelector('input[name="type"]:checked').value;
    if (coches.size > 0) {
      aide.textContent = "Le travail sera rédigé au niveau de " + enfant.prenom + " à partir des " + coches.size +
        " document(s) coché(s), puis vérifié. Vous pourrez le relire avant de l'envoyer.";
    } else if (options.source && t !== "controle" && options.source.niveau === enfant.niveau) {
      aide.textContent = "Ce travail est déjà au niveau de " + enfant.prenom + " : une copie sera placée dans son espace.";
    } else if (options.source && t === "controle") {
      aide.textContent = "Un contrôle neuf sur ce thème sera préparé au niveau de " + enfant.prenom + ".";
    } else {
      aide.textContent = "Le travail sera rédigé au niveau de " + enfant.prenom + " (" + enfant.niveau +
        "), puis vérifié. Vous pourrez le relire avant de l'envoyer.";
    }
  };
  // ----- Documents (cours de l'enfant, documents du parent) -----
  const coches = new Set();
  let docs = [];
  const enLecture = new Map(); // id provisoire -> nom
  const chargerDocs = async () => {
    const enfantId = d.querySelector("#cmbEnfant").value;
    const { data } = await etat.supabase.from("documents").select("id, nom, statut, profil_id, matiere_id, chemin_stockage, type_fichier, texte_extrait, date_creation")
      .in("profil_id", [etat.profil.id, enfantId]).order("date_creation", { ascending: false }).limit(40);
    docs = data ?? [];
    for (const id of [...coches]) if (!docs.some((x) => x.id === id)) coches.delete(id);
  };
  const dessinerDocs = () => {
    const enfant = enfants.find((e) => e.id === d.querySelector("#cmbEnfant").value);
    const lignes = [...enLecture.values()].map((nom) =>
      '<div class="document"><span class="nom">' + echapper(nom) + '</span><span class="etat">Lecture en cours…</span></div>');
    for (const x of docs) {
      const lu = x.statut === "lu";
      lignes.push('<div class="document"><input type="checkbox" id="dp_' + x.id + '" data-doc-prop="' + x.id + '"' +
        (coches.has(x.id) ? " checked" : "") + (lu ? "" : " disabled") + ">" +
        '<label for="dp_' + x.id + '"><span class="nom">' + echapper(x.nom) + "</span>" +
        '<span class="etat ' + (lu ? "ok" : "ko") + '">' + (x.profil_id === etat.profil.id ? "à vous" : "de " + echapper(enfant ? enfant.prenom : "l'enfant")) +
        (lu ? "" : " · non lu") + "</span></label>" + boutonVoir(x) + boutonRenommer(x) + "</div>");
    }
    d.querySelector("#lstDocsProp").innerHTML = lignes.join("") || '<p class="aide">Aucun document pour l\'instant.</p>';
    d.querySelector("#grpModeProp").hidden = coches.size === 0;
    d.querySelectorAll("[data-voir-doc]").forEach((b) => b.addEventListener("click", () => {
      const x = docs.find((y) => y.id === b.dataset.voirDoc);
      if (x) voirDocument(x);
    }));
    d.querySelectorAll("[data-renommer]").forEach((b) => b.addEventListener("click", async () => {
      const x = docs.find((y) => y.id === b.dataset.renommer);
      if (x && await renommerDocument(x)) dessinerDocs();
    }));
    d.querySelectorAll("[data-doc-prop]").forEach((c) => c.addEventListener("change", () => {
      if (c.checked) coches.add(c.dataset.docProp); else coches.delete(c.dataset.docProp);
      d.querySelector("#grpModeProp").hidden = coches.size === 0;
      majAide();
    }));
  };
  const ajouterDoc = async (fichier) => {
    if (!fichier) return;
    const provisoire = crypto.randomUUID();
    enLecture.set(provisoire, fichier.name || "photo");
    dessinerDocs();
    try {
      const prepare = await preparerFichier(fichier);
      const chemin = etat.profil.id + "/" + crypto.randomUUID() + "." + prepare.extension;
      const { error: eEnvoi } = await etat.supabase.storage.from("documents").upload(chemin, prepare.blob, { contentType: prepare.type });
      if (eEnvoi) throw eEnvoi;
      const { data: doc, error: eDoc } = await etat.supabase.from("documents").insert({
        profil_id: etat.profil.id, matiere_id: d.querySelector("#cmbMatiereProp").value || null,
        nom: prepare.nom, type_fichier: prepare.type, chemin_stockage: chemin, taille_octets: prepare.blob.size,
      }).select("id").single();
      if (eDoc) throw eDoc;
      await appelerFonction("lire-document", { document_id: doc.id });
      coches.add(doc.id);
    } catch (e) {
      const msg = d.querySelector("#msgProposer");
      msg.textContent = "Le document n'a pas pu être lu : " + e.message;
      msg.hidden = false;
    }
    enLecture.delete(provisoire);
    await chargerDocs();
    dessinerDocs();
    majAide();
  };
  d.querySelector("#btnPhotoProp").addEventListener("click", async () => {
    const photos = await prendrePhotos();
    if (photos === null) return d.querySelector("#filPhotoProp").click();
    for (const f of photos) await ajouterDoc(f);
  });
  d.querySelector("#filPhotoProp").addEventListener("change", (e) => ajouterDoc(e.target.files[0]));
  d.querySelector("#filFichierProp").addEventListener("change", (e) => ajouterDoc(e.target.files[0]));

  d.querySelector("#cmbEnfant").addEventListener("change", async () => { majAide(); await chargerDocs(); dessinerDocs(); });
  d.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener("change", majAide));
  majAide();
  await chargerDocs();
  dessinerDocs();

  d.querySelector("#formProposer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const enfant = enfants.find((x) => x.id === d.querySelector("#cmbEnfant").value);
    const t = d.querySelector('input[name="type"]:checked').value;
    const matiere = matieres.find((m) => m.id === d.querySelector("#cmbMatiereProp").value);
    const theme = d.querySelector("#txtThemeProp").value.trim();
    const mot = d.querySelector("#txtMot").value.trim();
    const echeance = d.querySelector("#datEcheance").value || null;
    const msg = d.querySelector("#msgProposer");
    if (enLecture.size) { msg.textContent = "Patientez : un document est en cours de lecture."; msg.hidden = false; return; }
    if (!theme && coches.size === 0) { msg.textContent = "Indiquez un thème ou cochez un document."; msg.hidden = false; return; }
    const modeEl = d.querySelector('input[name="modeProp"]:checked');
    preparer({
      enfant, type: t, matiere, theme, mot, echeance,
      source: coches.size ? null : options.source,
      documents: [...coches], mode: modeEl ? modeEl.value : "documents_seuls",
    });
  });
}

async function preparer({ enfant, type, matiere, theme: themeDemande, mot, echeance, source, documents = [], mode = "documents_seuls" }) {
  const d = dialogue();
  let theme = themeDemande;
  const debut = Date.now();
  const etapes = { redaction: "en_cours", relecture: "a_venir" };
  const dessiner = () => {
    d.innerHTML = '<h2 class="titre-main moyen">' + NOMS[type] + " pour " + echapper(enfant.prenom) + "…</h2>" +
      '<ol class="etapes"><li class="' + etapes.redaction + '"><span class="puce"></span>Rédaction au niveau ' + echapper(enfant.niveau) + "</li>" +
      '<li class="' + etapes.relecture + '"><span class="puce"></span>Vérification par une seconde IA</li></ol>' +
      '<div class="chrono">' + Math.round((Date.now() - debut) / 1000) + " s</div>" +
      '<p class="aide">Ne fermez pas cette page.</p>';
  };
  dessiner();
  const minuteur = setInterval(dessiner, 1000);
  const libererEcran = await garderEcranAllume();
  try {
    let contenuId;
    let verifie = true, raison = "";
    if (source && type !== "controle" && source.niveau === enfant.niveau) {
      // Copie d'une lecon ou d'une fiche deja au bon niveau (deja verifiee)
      const { data, error } = await etat.supabase.rpc("copier_travail", { p_type: type, p_id: source.id, p_enfant: enfant.id });
      if (error) throw error;
      contenuId = data;
      etapes.redaction = "fait"; etapes.relecture = "fait";
    } else {
      const redige = await appelerFonction("generer-contenu", {
        type, matiere_code: matiere.code, theme, pour_profil_id: enfant.id,
        documents_ids: documents, mode_sources: documents.length ? mode : "recherche",
      });
      contenuId = redige.id;
      if (!theme) theme = redige.titre || (redige.fiche && redige.fiche.titre) || "Travail sur document";
      etapes.redaction = "fait"; etapes.relecture = "en_cours"; dessiner();
      try {
        const relu = await appelerFonction("relire-contenu", { type, id: contenuId }, { reessayer: true });
        verifie = !!(relu.relecture && relu.relecture.effectuee);
        if (!verifie) raison = "relecture écartée";
      } catch (e) { verifie = false; raison = e.message; }
    }
    const { error: eT } = await etat.supabase.from("travaux_proposes").insert({
      famille_id: etat.profil.famille_id, parent_id: etat.profil.id, enfant_id: enfant.id,
      type, contenu_id: contenuId, theme, matiere_id: matiere ? matiere.id : null,
      mot: mot || null, echeance,
    });
    if (eT) throw eT;
    clearInterval(minuteur);
    libererEcran();
    try {
      sessionStorage.setItem("gai-savoir-verifie-" + contenuId, verifie ? "1" : "0");
      sessionStorage.setItem("gai-savoir-raison-" + contenuId, raison);
    } catch (e) { /* rien */ }
    d.close();
    location.hash = "#/" + type + "/" + contenuId;
  } catch (e) {
    clearInterval(minuteur);
    libererEcran();
    d.innerHTML = '<h2 class="titre-main moyen rouge">Préparation impossible</h2><p>' + echapper(e.message) + "</p>" +
      '<div class="barre-actions"><button class="bouton" data-fermer>Fermer</button></div>';
    d.querySelector("[data-fermer]").addEventListener("click", () => d.close());
  }
}

// ---------------------------------------------------------------------
// Sur un travail : bandeau d'envoi (parent) et suivi des etats (enfant)
// A appeler apres l'affichage d'une lecon, d'une fiche ou d'un controle.
// ---------------------------------------------------------------------

export async function gererTravailPropose(type, contenu, ouvert = true) {
  const sb = etat.supabase;
  const { data: travaux } = await sb.from("travaux_proposes").select("*").eq("contenu_id", contenu.id).limit(1);
  const t = travaux && travaux[0];
  if (!t) return;

  // Cote enfant : ouvert, puis fait (lecon et fiche : fait des l'ouverture)
  if (t.enfant_id === etat.profil.id) {
    const maintenant = new Date().toISOString();
    if (type === "controle") {
      if (contenu.statut === "termine" && t.statut !== "fait") {
        await sb.from("travaux_proposes").update({ statut: "fait", date_fait: maintenant, date_ouvert: t.date_ouvert ?? maintenant }).eq("id", t.id);
      } else if (t.statut === "envoye" && ouvert) {
        await sb.from("travaux_proposes").update({ statut: "ouvert", date_ouvert: maintenant }).eq("id", t.id);
      }
    } else if (t.statut !== "fait") {
      await sb.from("travaux_proposes").update({ statut: "fait", date_ouvert: t.date_ouvert ?? maintenant, date_fait: maintenant }).eq("id", t.id);
    }
    return;
  }

  // Cote parent : bandeau tant que le travail n'est pas envoye
  if (!etat.profil.est_parent || t.statut !== "attente") return;
  const { data: enfant } = await sb.from("profils").select("prenom").eq("id", t.enfant_id).maybeSingle();
  const prenom = enfant ? enfant.prenom : "l'enfant";
  const zone = document.querySelector(".contenu-interieur .entete-ecran") || document.querySelector(".contenu-interieur");
  if (!zone) return;
  zone.insertAdjacentHTML(zone.classList.contains("entete-ecran") ? "afterend" : "afterbegin",
    '<section class="bandeau-proposition ne-pas-imprimer" id="bandeauProposition">' +
    "<div><b>Préparé pour " + echapper(prenom) + "</b> · pas encore envoyé" +
    (t.echeance ? " · à faire pour le " + dateLisible(t.echeance) : "") +
    "<br><small>Relisez-le, puis envoyez-le. " + echapper(prenom) + " ne le voit pas encore.</small></div>" +
    '<div class="barre-actions"><button class="bouton plein" id="btnEnvoyerTravail">Envoyer à ' + echapper(prenom) + "</button>" +
    '<button class="bouton rouge" id="btnRetirerTravail">Retirer</button></div></section>');

  document.getElementById("btnEnvoyerTravail").addEventListener("click", async () => {
    const { error } = await sb.rpc("envoyer_travail", { p_travail: t.id });
    if (error) return alert("Envoi impossible : " + error.message);
    // Message automatique dans la conversation avec l'enfant
    const texte = "Je te propose " + (type === "fiche" ? "une " : type === "lecon" ? "une " : "un ") + TYPES[type] +
      " : « " + t.theme + " »" + (t.echeance ? ", à faire pour le " + dateLisible(t.echeance) : "") + "." +
      (t.mot ? "\n" + t.mot : "");
    await sb.from("messages_famille").insert({
      famille_id: etat.profil.famille_id, auteur_id: etat.profil.id, destinataire_id: t.enfant_id,
      texte, lien_type: type, lien_id: t.contenu_id, lien_titre: t.theme.slice(0, 200),
    });
    const b = document.getElementById("bandeauProposition");
    b.innerHTML = "<div><b>Envoyé à " + echapper(prenom) + "</b> · il le trouvera sur son accueil, avec un message dans votre conversation.</div>" +
      '<div class="barre-actions"><a class="bouton" href="#/parents">Retour à l\'Espace parents</a></div>';
  });
  document.getElementById("btnRetirerTravail").addEventListener("click", async () => {
    if (!confirm("Retirer ce travail ? Il ne sera pas envoyé à " + prenom + ".")) return;
    const { error } = await sb.rpc("retirer_travail", { p_travail: t.id });
    if (error) return alert("Impossible de retirer : " + error.message);
    location.hash = "#/parents";
  });
}

// ---------------------------------------------------------------------
// Accueil de l'enfant : "Propose par X"
// ---------------------------------------------------------------------

export async function encartPropositions() {
  const { data, error } = await etat.supabase.from("travaux_proposes").select("*")
    .eq("enfant_id", etat.profil.id).in("statut", ["envoye", "ouvert"]).order("date_envoi", { ascending: false }).limit(10);
  if (error || !data || data.length === 0) return "";
  const parents = {};
  const { data: ps } = await etat.supabase.from("profils").select("id, prenom").in("id", [...new Set(data.map((t) => t.parent_id))]);
  for (const p of ps ?? []) parents[p.id] = p.prenom;
  const aujourdHui = jourLocal();
  return '<section class="bloc-parcours"><h2>Proposé pour vous</h2><div class="liste-elements">' +
    data.map((t) => {
      const retard = t.echeance && t.echeance < aujourdHui;
      return '<a class="element ' + t.type + ' propose" href="#/' + t.type + "/" + t.contenu_id + '">' +
        '<span class="pictogramme">' + icone(t.type, 22) + "</span>" +
        '<span class="texte"><span class="titre">' + echapper(t.theme) + "</span>" +
        '<span class="details">' + NOMS[t.type] + " proposé" + (t.type === "fiche" || t.type === "lecon" ? "e" : "") + " par " + echapper(parents[t.parent_id] || "un parent") +
        (t.echeance ? ' · <span class="' + (retard ? "en-retard" : "") + '">' + (retard ? "en retard, " : "") + "pour le " + dateLisible(t.echeance) + "</span>" : "") +
        "</span>" + (t.mot ? '<span class="mot-parent">« ' + echapper(t.mot) + " »</span>" : "") + "</span>" +
        (t.statut === "envoye" ? '<span class="a-terminer">nouveau</span>' : "") + "</a>";
    }).join("") + "</div></section>";
}

// ---------------------------------------------------------------------
// Espace parents : suivi des travaux proposes a un membre
// ---------------------------------------------------------------------

export async function blocTravauxProposes(membre) {
  const { data, error } = await etat.supabase.from("travaux_proposes").select("*")
    .eq("enfant_id", membre.id).order("date_creation", { ascending: false }).limit(15);
  if (error) return "";
  const idsControles = (data ?? []).filter((t) => t.type === "controle").map((t) => t.contenu_id);
  const notes = {};
  if (idsControles.length) {
    const { data: cs } = await etat.supabase.from("controles").select("id, note_sur_20, statut").in("id", idsControles);
    for (const c of cs ?? []) notes[c.id] = c;
  }
  const aujourdHui = jourLocal();
  const libelleEtat = (t) => {
    if (t.statut === "attente") return '<span class="etat-travail attente">à envoyer</span>';
    if (t.statut === "fait") {
      const c = notes[t.contenu_id];
      return c && c.note_sur_20 !== null ? '<span class="note-entouree">' + String(c.note_sur_20).replace(".", ",") + "</span>"
        : '<span class="etat-travail fait">fait</span>';
    }
    if (t.echeance && t.echeance < aujourdHui) return '<span class="etat-travail retard">en retard</span>';
    return '<span class="etat-travail">' + (t.statut === "ouvert" ? "ouvert" : "envoyé") + "</span>";
  };
  return '<section class="bloc-parcours"><div class="titre-avec-action"><h2>Travaux proposés</h2>' +
    '<button class="bouton petit plein" data-proposer="' + membre.id + '">Proposer un travail</button></div>' +
    ((data ?? []).length
      ? '<div class="liste-elements">' + data.map((t) =>
          '<a class="element ' + t.type + '" href="#/' + t.type + "/" + t.contenu_id + '">' +
          '<span class="pictogramme">' + icone(t.type, 22) + "</span>" +
          '<span class="texte"><span class="titre">' + echapper(t.theme) + "</span>" +
          '<span class="details">' + NOMS[t.type] + (t.echeance ? " · pour le " + dateLisible(t.echeance) : "") + "</span></span>" +
          libelleEtat(t) + "</a>").join("") + "</div>"
      : '<p class="aide">Aucun travail proposé pour l\'instant.</p>') +
    "</section>";
}
