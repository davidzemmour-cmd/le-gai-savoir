// =====================================================================
// Le Gai Savoir - Espace parents : reglages
// (famille et changement de classe, interrupteur Claude, cles d'IA,
//  auteurs, exclusions, sources).
// =====================================================================

import { echapper } from "../outils.js";
import { etat, miseEnPage, entete, ecranAttente, ecranErreur, inviterMembre } from "../commun.js";
import { brancherCles, chargerCles, sectionCles, servicesAvecCle } from "./cles.js";
import { CLASSES, LANGUES_ETRANGERES, languesEtudiees, debutParDefaut, anneeLangue, libelleAnnee } from "../langues.js";

const NIVEAUX = ["CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "2nde", "1re", "Tle", "adulte"];

// Limites par famille, tenues aussi par la base (trigger limiter_membres_famille)
const MAX_PARENTS = 2;
const MAX_ENFANTS = 5;

let donnees = null;
let message = { texte: "", type: "info" };

async function charger() {
  const sb = etat.supabase;
  const famille = etat.profil.famille_id;
  const [rp, rf, ra, re, rs] = await Promise.all([
    sb.from("profils").select("*")
      .eq("famille_id", famille).order("date_creation"),
    sb.from("fournisseurs_ia").select("id, fournisseur, ordre_priorite, actif").eq("famille_id", famille).order("ordre_priorite"),
    sb.from("auteurs_reference").select("id, nom, actif").eq("famille_id", famille).order("nom"),
    sb.from("exclusions").select("id, type, valeur, actif").eq("famille_id", famille).order("valeur"),
    sb.from("sources_autorisees").select("id, domaine, actif").eq("famille_id", famille).order("domaine"),
  ]);
  for (const r of [rp, rf, ra, re, rs]) if (r.error) throw r.error;
  donnees = { profils: rp.data ?? [], ia: rf.data ?? [], auteurs: ra.data ?? [], exclusions: re.data ?? [], sources: rs.data ?? [] };
}

export async function ecranReglages() {
  if (!etat.profil.est_parent) return ecranErreur("accueil", "Accès réservé", "Les réglages sont réservés aux parents.");
  ecranAttente("parents");
  try {
    await Promise.all([charger(), chargerCles()]);
  } catch (e) {
    return ecranErreur("parents", "Réglages indisponibles", e.message);
  }
  dessiner();
}

// ---------------------------------------------------------------------
// Dessin
// ---------------------------------------------------------------------

function interrupteur(attributs, actif, libelle) {
  return '<label class="interrupteur"><input type="checkbox" ' + attributs + (actif ? " checked" : "") + ">" +
    '<span class="glissiere" aria-hidden="true"></span><span class="libelle-interrupteur">' + libelle + "</span></label>";
}

function dessiner(garderDefilement = false) {
  const d = donnees;
  const claude = d.ia.find((x) => x.fournisseur === "claude");

  const famille =
    '<section class="bloc-reglage"><h2>La famille</h2>' +
    '<p class="aide">Alertes email : chaque parent reçoit un email quand un enfant termine un contrôle (note et notions à revoir). Changez la classe d\'un enfant à la rentrée. S\'il redouble, ne changez rien : ses cours sont conservés.</p>' +
    '<p class="aide">Langues de la dictée : le français est toujours proposé. Cochez les langues étudiées et la classe où leur étude a commencé ; la difficulté de la dictée suit l\'année d\'étude, qui avance toute seule quand vous changez la classe.</p>' +
    d.profils.filter((p) => p.actif).map((p) =>
      '<div class="ligne-reglage membre">' +
      '<div class="texte"><b>' + echapper(p.prenom) + "</b>" +
      '<span class="details">' + (p.est_parent ? "Parent" : "Enfant") + (p.email ? " · " + echapper(p.email) : "") +
      (p.user_id ? "" : p.email ? ' · <span class="a-terminer">compte pas encore créé</span>' : " · sans compte") + "</span>" +
      // Toujours proposee (sauf pour soi) : un compte cree par une invitation n'est
      // pas forcement utilise ; le serveur refuse si le membre s'est deja connecte.
      (p.id === etat.profil.id || !p.email ? "" : '<button type="button" class="bouton petit ocre bouton-inviter" data-inviter="' + p.id + '">' +
        (p.user_id ? "Renvoyer une invitation à " : "Inviter ") + echapper(p.prenom) + "</button>") +
      (p.id !== etat.profil.id && !p.user_id
        ? '<button type="button" class="bouton petit rouge bouton-inviter" data-supprimer="' + p.id + '">Supprimer ' + echapper(p.prenom) + "</button>"
        : "") +
      "</div>" +
      '<div class="commandes">' +
      '<select class="saisie petit" data-niveau="' + p.id + '" aria-label="Classe de ' + echapper(p.prenom) + '">' +
      NIVEAUX.map((n) => '<option value="' + n + '"' + (p.niveau === n ? " selected" : "") + ">" + (n === "adulte" ? "Adulte" : n) + "</option>").join("") +
      "</select>" +
      interrupteur('data-controles="' + p.id + '"', p.controles_actifs, "Contrôles") +
      (p.est_parent ? interrupteur('data-alertes="' + p.id + '"', p.alertes_email !== false, "Alertes email") : "") +
      "</div>" +
      (p.est_apprenant
        ? '<div class="commandes revisions-membre">' +
          interrupteur('data-revisions="' + p.id + '"', p.revisions_actives !== false, "Révisions") +
          (p.revisions_actives !== false
            ? '<select class="saisie petit" data-cartes-jour="' + p.id + '" aria-label="Cartes par jour pour ' + echapper(p.prenom) + '">' +
              [5, 10, 15, 20, 30].map((n) => '<option value="' + n + '"' + (Number(p.cartes_par_jour ?? 10) === n ? " selected" : "") + ">" +
                n + " cartes / jour</option>").join("") + "</select>" +
              interrupteur('data-culture="' + p.id + '"', !!p.culture_generale, "Culture générale")
            : "") +
          "</div>"
        : "") +
      languesMembre(p) +
      "</div>").join("") +
    formulaireMembre() +
    "</section>";

  const ia =
    '<section class="bloc-reglage"><h2>Intelligence artificielle</h2>' +
    (claude
      ? '<div class="ligne-reglage"><div class="texte"><b>Claude (payant)</b>' +
        '<span class="details">Vérifie les leçons, fiches et contrôles et corrige les copies. Sans lui, ces tâches sont faites par les IA gratuites, ' +
        "avec une qualité moindre. Coût estimé : environ 3 $ par mois pour la famille.</span></div>" +
        '<div class="commandes">' + interrupteur('data-ia="' + claude.id + '"', claude.actif, claude.actif ? "Allumé" : "Éteint") + "</div></div>"
      : '<p class="aide">La ligne « claude » est absente des réglages.</p>') +
    '<p class="aide">Rédaction (gratuite) : ' + d.ia.filter((x) => x.fournisseur !== "claude" && x.actif &&
      (!servicesAvecCle().length || servicesAvecCle().includes(x.fournisseur)))
      .map((x) => echapper(x.fournisseur.charAt(0).toUpperCase() + x.fournisseur.slice(1))).join(", puis ") + ".</p>" +
    "</section>";

  const liste = (titre, aide, elements, attribut, libelle, ajoutHtml) =>
    '<section class="bloc-reglage"><h2>' + titre + "</h2>" +
    '<p class="aide">' + aide + "</p>" +
    '<div class="puces-reglage">' +
    (elements.length ? elements.map((x) =>
      '<label class="puce-reglage' + (x.actif ? "" : " inactive") + '"><input type="checkbox" ' + attribut + '="' + x.id + '"' +
      (x.actif ? " checked" : "") + "><span>" + echapper(libelle(x)) + "</span></label>").join("")
      : '<span class="aide">Aucun pour l\'instant.</span>') +
    "</div>" + ajoutHtml + "</section>";

  const auteurs = liste("Auteurs de référence",
    "Cités dans les leçons et fiches uniquement s'ils ont réellement écrit sur le sujet. Décochez pour ne plus les utiliser.",
    d.auteurs, "data-auteur", (x) => x.nom,
    '<form class="ajout-reglage" data-ajout="auteur"><input class="saisie petit" name="valeur" maxlength="100" placeholder="ex. Fernand Braudel" required>' +
    '<button class="bouton petit" type="submit">Ajouter</button></form>');

  const exclusions = liste("Exclusions",
    "Auteurs ou sites que l'application ne doit jamais citer ni utiliser.",
    d.exclusions, "data-exclusion", (x) => (x.type === "site" ? "Site : " : "") + x.valeur,
    '<form class="ajout-reglage" data-ajout="exclusion">' +
    '<select class="saisie petit" name="type"><option value="auteur">Auteur</option><option value="site">Site</option></select>' +
    '<input class="saisie petit" name="valeur" maxlength="100" placeholder="ex. un nom ou un site" required>' +
    '<button class="bouton petit" type="submit">Ajouter</button></form>');

  const sources = liste("Sites autorisés",
    "Sites sérieux sur lesquels les IA s'appuient. Si vous décochez fr.wikipedia.org, l'application n'utilise plus Wikipédia comme document de référence.",
    d.sources, "data-source", (x) => x.domaine,
    '<form class="ajout-reglage" data-ajout="source"><input class="saisie petit" name="valeur" maxlength="100" placeholder="ex. vie-publique.fr" required>' +
    '<button class="bouton petit" type="submit">Ajouter</button></form>');

  miseEnPage("parents",
    entete("Réglages", "#/parents") +
    (message.texte ? '<div class="message ' + message.type + '">' + echapper(message.texte) + "</div>" : "") +
    famille + ia + sectionCles(!!claude?.actif) + auteurs + exclusions + sources,
    { garderDefilement });
  message = { texte: "", type: "info" };
  brancher();
}

// Langues de la dictee d'un membre : case a cocher et classe de debut pour chaque langue etrangere
function languesMembre(p) {
  const etudiees = languesEtudiees(p);
  const rangNiveau = CLASSES.indexOf(p.niveau) < 0 ? CLASSES.length - 1 : CLASSES.indexOf(p.niveau);
  return '<div class="commandes langues-membre"><span class="libelle-langues">Langues de la dictée :</span>' +
    LANGUES_ETRANGERES.map((l) => {
      const debut = etudiees[l.code];
      return '<span class="langue-membre"><label class="puce-reglage' + (debut ? "" : " inactive") + '">' +
        '<input type="checkbox" data-langue-membre="' + p.id + '" data-langue="' + l.code + '"' + (debut ? " checked" : "") + ">" +
        "<span>" + l.libelle + "</span></label>" +
        (debut
          ? '<select class="saisie petit" data-langue-debut="' + p.id + '" data-langue="' + l.code + '" aria-label="' + l.libelle + " : classe de début pour " + echapper(p.prenom) + '">' +
            CLASSES.slice(0, rangNiveau + 1).map((c) => '<option value="' + c + '"' + (c === debut ? " selected" : "") + ">depuis " +
              (c === "adulte" ? "l'âge adulte" : /^C/.test(c) ? "le " + c : "la " + c) + "</option>").join("") + "</select>" +
            (p.niveau === "adulte" ? "" : '<small class="annee-langue">' + libelleAnnee(anneeLangue(p, l.code)) + "</small>")
          : "") + "</span>";
    }).join("") + "</div>";
}

// Suppression d'un membre sans compte ; la base refuse s'il a deja des travaux
async function supprimerMembre(id) {
  const p = donnees.profils.find((x) => x.id === id);
  if (!confirm("Supprimer " + p.prenom + " de la famille ? Cette action est définitive.")) return;
  const { data, error } = await etat.supabase.from("profils").delete().eq("id", id).select("id");
  if (error) {
    informer(error.code === "23503"
      ? p.prenom + " a déjà des travaux ou des messages : suppression impossible."
      : "Suppression impossible : " + error.message, "erreur");
  } else if (!data.length) {
    informer("Suppression refusée pour " + p.prenom + ".", "erreur");
  } else {
    informer(p.prenom + " a été supprimé.");
  }
  try { await charger(); } catch (e) { /* rien */ }
  dessiner(true);
}

// Ajout d'un membre : l'autre parent ou un enfant, dans sa propre famille
function formulaireMembre() {
  const parents = donnees.profils.filter((p) => p.est_parent).length;
  const enfants = donnees.profils.length - parents;
  const parentsComplet = parents >= MAX_PARENTS;
  const enfantsComplet = enfants >= MAX_ENFANTS;
  const limite = MAX_PARENTS + " parents et " + MAX_ENFANTS + " enfants au maximum";
  if (parentsComplet && enfantsComplet) return '<p class="aide">Votre famille est complète : ' + limite + ".</p>";
  const option = (valeur, libelle, complet) => '<option value="' + valeur + '"' + (complet ? " disabled" : "") + ">" +
    libelle + (complet ? " (maximum atteint)" : "") + "</option>";

  return '<p class="aide">' + limite + ".</p>" +
    '<details class="ajout-membre"><summary class="bouton plein">Ajouter un membre</summary>' +
    '<form id="formMembre">' +
    '<div class="champ"><label for="mbrPrenom">Prénom</label>' +
    '<input class="saisie" id="mbrPrenom" name="prenom" maxlength="50" autocomplete="off" required></div>' +
    '<div class="champ"><label for="mbrRole">Rôle</label>' +
    '<select class="saisie" id="mbrRole" name="role">' +
    option("enfant", "Enfant", enfantsComplet) + option("parent", "Parent", parentsComplet) + "</select></div>" +
    '<div class="champ" id="champClasse"><label for="mbrNiveau">Classe</label>' +
    '<select class="saisie" id="mbrNiveau" name="niveau" required><option value="">Choisir la classe</option>' +
    NIVEAUX.filter((n) => n !== "adulte").map((n) => '<option value="' + n + '">' + n + "</option>").join("") +
    "</select></div>" +
    '<div class="champ"><label for="mbrEmail">Adresse email</label>' +
    '<input class="saisie" id="mbrEmail" name="email" type="email" maxlength="200" autocomplete="off">' +
    '<p class="aide" id="aideEmail">Facultative pour un enfant. Sans adresse, il n\'a pas de connexion à lui.</p></div>' +
    '<button class="bouton plein" type="submit">Enregistrer</button>' +
    "</form></details>";
}

function brancherFormulaireMembre() {
  const f = document.getElementById("formMembre");
  if (!f) return;
  const adapter = () => {
    const parent = f.role.value === "parent";
    document.getElementById("champClasse").hidden = parent;
    f.niveau.required = !parent;
    f.email.required = parent;
    document.getElementById("aideEmail").textContent = parent
      ? "Obligatoire pour un parent : elle servira à l'inviter."
      : "Facultative pour un enfant. Sans adresse, il n'a pas de connexion à lui.";
  };
  f.role.addEventListener("change", adapter);
  adapter(); // le role propose d'office peut etre "Parent" si les enfants sont au complet
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const prenom = f.prenom.value.trim();
    const email = f.email.value.trim().toLowerCase() || null;
    const parent = f.role.value === "parent";
    if (!prenom) return;
    if (email && donnees.profils.some((p) => (p.email ?? "").toLowerCase() === email)) {
      return alert("Cette adresse est déjà utilisée par un membre de la famille.");
    }
    const bouton = f.querySelector('[type="submit"]');
    bouton.disabled = true;
    const { error } = await etat.supabase.from("profils").insert({
      famille_id: etat.profil.famille_id, prenom, email,
      est_parent: parent, niveau: parent ? "adulte" : f.niveau.value,
    });
    if (error) {
      bouton.disabled = false;
      return alert(error.code === "23505" ? "Cette adresse est déjà utilisée." : "Ajout impossible : " + error.message);
    }
    informer(prenom + " a été ajouté à la famille." + (email ? " Vous pouvez maintenant envoyer l'invitation." : ""));
    try { await charger(); } catch (e) { /* rien */ }
    dessiner(true);
  });
}

// ---------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------

function informer(texte, type = "info") {
  message = { texte, type };
}

async function maj(table, id, valeurs) {
  const { error } = await etat.supabase.from(table).update(valeurs).eq("id", id);
  if (error) informer("Modification impossible : " + error.message, "erreur");
  return !error;
}

function brancher() {
  const tous = (sel, fn) => document.querySelectorAll(sel).forEach(fn);

  brancherFormulaireMembre();
  brancherCles(() => dessiner(true));
  tous("[data-supprimer]", (b) => b.addEventListener("click", () => supprimerMembre(b.dataset.supprimer)));
  tous("[data-inviter]", (b) => b.addEventListener("click", () => inviterMembre(b.dataset.inviter)));
  tous("[data-niveau]", (s) => s.addEventListener("change", () => changerNiveau(s.dataset.niveau, s.value)));

  tous("[data-controles]", (c) => c.addEventListener("change", async () => {
    const p = donnees.profils.find((x) => x.id === c.dataset.controles);
    if (await maj("profils", p.id, { controles_actifs: c.checked })) {
      p.controles_actifs = c.checked;
      if (p.id === etat.profil.id) etat.profil.controles_actifs = c.checked;
      informer("Contrôles " + (c.checked ? "activés" : "désactivés") + " pour " + p.prenom + ".");
    }
    dessiner(true);
  }));

  // Programme de revision, par membre
  const majMembre = async (id, valeurs, message) => {
    const p = donnees.profils.find((x) => x.id === id);
    if (await maj("profils", id, valeurs)) {
      Object.assign(p, valeurs);
      if (id === etat.profil.id) Object.assign(etat.profil, valeurs);
      informer(message(p));
    }
    dessiner(true);
  };
  tous("[data-revisions]", (c) => c.addEventListener("change", () =>
    majMembre(c.dataset.revisions, { revisions_actives: c.checked }, (p) => "Révisions " + (c.checked ? "activées" : "désactivées") + " pour " + p.prenom + ".")));
  tous("[data-cartes-jour]", (sel) => sel.addEventListener("change", () =>
    majMembre(sel.dataset.cartesJour, { cartes_par_jour: Number(sel.value) }, (p) => p.prenom + " : " + sel.value + " cartes par jour.")));
  tous("[data-alertes]", (c) => c.addEventListener("change", () =>
    majMembre(c.dataset.alertes, { alertes_email: c.checked }, (p) => "Alertes email " + (c.checked ? "activées" : "désactivées") + " pour " + p.prenom + ".")));
  tous("[data-culture]", (c) => c.addEventListener("change", () =>
    majMembre(c.dataset.culture, { culture_generale: c.checked }, (p) => "Culture générale " + (c.checked ? "activée" : "désactivée") + " pour " + p.prenom + ".")));

  // Langues de la dictee (script SQL « dictée 1 ») : { langue: classe de debut }
  const majLangues = async (id, modifier) => {
    const p = donnees.profils.find((x) => x.id === id);
    const langues = { ...languesEtudiees(p) };
    modifier(langues, p);
    const { error } = await etat.supabase.from("profils").update({ langues }).eq("id", id);
    if (error) {
      informer(/langues/i.test(error.message)
        ? "Le réglage des langues n'est pas encore installé : exécutez le script SQL « dictée 1 » dans Supabase."
        : "Modification impossible : " + error.message, "erreur");
    } else {
      p.langues = langues;
      if (id === etat.profil.id) etat.profil.langues = langues;
      informer("Langues de la dictée de " + p.prenom + " enregistrées.");
    }
    dessiner(true);
  };
  tous("[data-langue-membre]", (c) => c.addEventListener("change", () =>
    majLangues(c.dataset.langueMembre, (langues, p) => {
      if (c.checked) langues[c.dataset.langue] = debutParDefaut(c.dataset.langue, p.niveau);
      else delete langues[c.dataset.langue];
    })));
  tous("[data-langue-debut]", (sel) => sel.addEventListener("change", () =>
    majLangues(sel.dataset.langueDebut, (langues) => { langues[sel.dataset.langue] = sel.value; })));

  tous("[data-ia]", (c) => c.addEventListener("change", async () => {
    const x = donnees.ia.find((i) => i.id === c.dataset.ia);
    if (c.checked && !confirm("Rallumer Claude ? Chaque vérification et chaque correction consommera un peu de votre crédit Anthropic.")) {
      c.checked = false; return;
    }
    if (await maj("fournisseurs_ia", x.id, { actif: c.checked })) {
      x.actif = c.checked;
      informer(c.checked ? "Claude est allumé : il vérifie et corrige." : "Claude est éteint : les IA gratuites prennent le relais.");
    }
    dessiner(true);
  }));

  const bascule = (attribut, table, cle) => tous("[" + attribut + "]", (c) => c.addEventListener("change", async () => {
    const x = donnees[cle].find((i) => i.id === c.getAttribute(attribut));
    if (await maj(table, x.id, { actif: c.checked })) x.actif = c.checked;
    dessiner(true);
  }));
  bascule("data-auteur", "auteurs_reference", "auteurs");
  bascule("data-exclusion", "exclusions", "exclusions");
  bascule("data-source", "sources_autorisees", "sources");

  tous("[data-ajout]", (f) => f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valeur = f.valeur.value.trim();
    if (!valeur) return;
    const famille_id = etat.profil.famille_id;
    let r;
    if (f.dataset.ajout === "auteur") {
      r = await etat.supabase.from("auteurs_reference").insert({ famille_id, nom: valeur });
    } else if (f.dataset.ajout === "exclusion") {
      r = await etat.supabase.from("exclusions").insert({ famille_id, type: f.type.value, valeur });
    } else {
      const domaine = valeur.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "").toLowerCase();
      r = await etat.supabase.from("sources_autorisees").insert({ famille_id, domaine });
    }
    if (r.error) informer("Ajout impossible : " + r.error.message, "erreur");
    else informer("« " + valeur + " » ajouté.");
    try { await charger(); } catch (e) { /* rien */ }
    dessiner(true);
  }));
}

// ---------------------------------------------------------------------
// Changement de classe, avec menage des cours joints
// ---------------------------------------------------------------------

async function changerNiveau(profilId, nouveau) {
  const p = donnees.profils.find((x) => x.id === profilId);
  const ancien = p.niveau;
  if (nouveau === ancien) return;
  const libelle = (n) => (n === "adulte" ? "Adulte" : n);

  if (!confirm(p.prenom + " passe de " + libelle(ancien) + " à " + libelle(nouveau) + ". Confirmer ?")) {
    return dessiner(true);
  }
  if (!(await maj("profils", p.id, { niveau: nouveau }))) return dessiner(true);
  p.niveau = nouveau;
  if (p.id === etat.profil.id) etat.profil.niveau = nouveau;
  informer("Classe de " + p.prenom + " : " + libelle(nouveau) + ".");

  // Menage : uniquement pour un enfant, et seulement si un parent le confirme
  if (!p.est_parent) {
    const { data: docs } = await etat.supabase.from("documents").select("id, chemin_stockage").eq("profil_id", p.id);
    const n = (docs ?? []).length;
    if (n > 0 && confirm("Nouvelle année : supprimer les " + n + " cours joints de " + p.prenom +
      " (photos et PDF de l'an dernier) ? Ses leçons, fiches et contrôles sont conservés.\n\nOK = supprimer · Annuler = garder")) {
      const { error: eF } = await etat.supabase.storage.from("documents").remove(docs.map((d) => d.chemin_stockage));
      const { error: eL } = await etat.supabase.from("documents").delete().in("id", docs.map((d) => d.id));
      if (eF || eL) informer("Classe changée, mais le ménage des cours a échoué : " + (eF || eL).message, "erreur");
      else informer("Classe de " + p.prenom + " : " + libelle(nouveau) + ". " + n + " cours joint" + (n > 1 ? "s" : "") + " supprimé" + (n > 1 ? "s" : "") + ".");
    }
  }
  dessiner(true);
}
