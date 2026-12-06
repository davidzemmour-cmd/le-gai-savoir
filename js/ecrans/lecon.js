// =====================================================================
// Le Gai Savoir - ecrans "Lecon" et "Fiche de revision" (imprimables)
// =====================================================================

import { brancherEcoute } from "../oral.js";
import { echapper } from "../outils.js";
import {
  etat, miseEnPage, entete, markdown, figure, blocSources, libelleMatiere, libelleNiveau,
  dateCourte, ecranAttente, ecranErreur, boutonMessage, brancherBoutonMessage, appelerFonction, ouvrirEnrichir, lancerSuite, garderEcranAllume, mentionRelecture, estVerifie,
} from "../commun.js";
import { creerCartesEnFond } from "./reviser.js";
import { ouvrirProposer, gererTravailPropose } from "./proposer.js";

function avertissementVerification(id) {
  let verifie = "1", raison = "";
  try {
    verifie = sessionStorage.getItem("gai-savoir-verifie-" + id) ?? "1";
    raison = sessionStorage.getItem("gai-savoir-raison-" + id) ?? "";
  } catch (e) { /* rien */ }
  return verifie === "0"
    ? '<div class="message info ne-pas-imprimer">La vérification par une seconde IA n\'a pas pu être faite : ' +
      "ce contenu n'a pas été relu." + (raison ? '<br><small>Raison : ' + echapper(raison) + "</small>" : "") +
      "<br>Utilisez le bouton « Faire vérifier » en bas de la page pour réessayer.</div>"
    : "";
}

// Bandeau des versions : numero, lien vers la precedente ou vers la plus recente
function bandeauVersion(type, ligne) {
  if (!ligne.version || (ligne.version === 1 && !ligne.version_suivante)) return "";
  let html = '<div class="bandeau-version ne-pas-imprimer"><span class="puce-version">Version ' + ligne.version + "</span>";
  if (ligne.version_suivante) {
    html += '<span>Une version plus récente existe.</span><a href="#/' + type + "/" + ligne.version_suivante + '">Voir la plus récente</a>';
  } else if (ligne.version_precedente) {
    html += '<a href="#/' + type + "/" + ligne.version_precedente + '">Voir la version ' + (ligne.version - 1) + "</a>";
  }
  return html + "</div>";
}

function brancherProposer(type, ligne, theme) {
  document.querySelector('[data-action="proposer"]')?.addEventListener("click", () =>
    ouvrirProposer({ type, matiereId: ligne.matiere_id, theme, source: { type, id: ligne.id, niveau: ligne.niveau } }));
}

function brancherSuites(type, ligne, titre) {
  document.querySelector('[data-action="enrichir"]')?.addEventListener("click", () => ouvrirEnrichir(type, ligne.id));
  document.querySelector('[data-action="controle-theme"]')?.addEventListener("click", () =>
    lancerSuite("controle", { de_type: type, de_id: ligne.id, mode: "nouveau" }, "Contrôle sur « " + titre + " »"));
}

// Relance de la verification (relecture) d'une lecon ou d'une fiche
function brancherVerification(type, id, reafficher) {
  const bouton = document.querySelector('[data-action="verifier"]');
  if (!bouton) return;
  bouton.addEventListener("click", async () => {
    const zone = document.getElementById("msgVerification");
    bouton.disabled = true;
    const debut = Date.now();
    const minuteur = setInterval(() => {
      bouton.textContent = "Vérification… " + Math.round((Date.now() - debut) / 1000) + " s";
    }, 1000);
    bouton.textContent = "Vérification…";
    try {
      const libererEcran = await garderEcranAllume();
      let r;
      try { r = await appelerFonction("relire-contenu", { type, id }, { reessayer: true }); } finally { libererEcran(); }
      clearInterval(minuteur);
      const ok = !!(r.relecture && r.relecture.effectuee);
      try {
        sessionStorage.setItem("gai-savoir-verifie-" + id, ok ? "1" : "0");
        sessionStorage.setItem("gai-savoir-raison-" + id, ok ? "" : "relecture écartée" +
          (r.relecture && r.relecture.ecartee ? " (" + r.relecture.ecartee + ")" : ""));
      } catch (e) { /* rien */ }
      await reafficher();
      const z = document.getElementById("msgVerification");
      if (z && ok) {
        z.className = "message info";
        const nb = Array.isArray(r.relecture.corrections_apportees) ? r.relecture.corrections_apportees.length : 0;
        z.textContent = "Vérification terminée par " + (r.relecture.ia || "une seconde IA") +
          (nb ? " : " + nb + " correction" + (nb > 1 ? "s" : "") + " apportée" + (nb > 1 ? "s" : "") + "." : ", sans correction nécessaire.");
        z.hidden = false;
      }
    } catch (e) {
      clearInterval(minuteur);
      bouton.disabled = false;
      bouton.textContent = "Faire vérifier";
      zone.className = "message erreur";
      zone.textContent = "La vérification a échoué : " + e.message;
      zone.hidden = false;
    }
  });
}

function barreActions(proprietaire, ligne) {
  const moi = proprietaire === etat.profil.id;
  const derniere = !ligne || !ligne.version_suivante;
  return '<div class="message info" id="msgVerification" hidden></div>' +
    (moi && derniere
      ? '<div class="barre-actions ne-pas-imprimer suites">' +
        '<button class="bouton plein" data-action="enrichir">Enrichir</button>' +
        (etat.profil.controles_actifs ? '<button class="bouton rouge" data-action="controle-theme">Un contrôle sur ce thème</button>' : "") +
        "</div>"
      : "") +
    '<div class="barre-actions ne-pas-imprimer">' +
    // Un parent peut aussi faire verifier le travail d'un enfant (ex. travail prepare pour lui)
    // Une seule verification par contenu : le bouton disparait une fois le contenu verifie
    ((moi || etat.profil.est_parent) && !(ligne && estVerifie(ligne))
      ? '<button class="bouton" data-action="verifier">Faire vérifier</button>' : "") +
    (moi && etat.profil.est_parent ? '<button class="bouton ocre" data-action="proposer">Proposer à un enfant</button>' : "") +
    '<button class="bouton" data-action="imprimer">' +
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/></svg>Imprimer</button>' +
    boutonMessage() +
    '<a class="bouton" href="#/apprendre">Nouvelle demande</a></div>';
}

function brancherImpression() {
  document.querySelectorAll('[data-action="imprimer"]').forEach((b) => b.addEventListener("click", () => window.print()));
}

// ---------------------------------------------------------------------
// Lecon
// ---------------------------------------------------------------------

export async function ecranLecon(id) {
  ecranAttente("apprendre");
  const { data: l, error } = await etat.supabase
    .from("lecons").select("*")
    .eq("id", id).maybeSingle();
  if (error || !l) return ecranErreur("apprendre", "Leçon introuvable", error ? error.message : "Cette leçon n'existe pas ou ne vous est pas accessible.");

  const matiere = await libelleMatiere(l.matiere_id);
  // Le titre est la premiere ligne "# ..." du contenu
  let contenu = String(l.contenu ?? "");
  let titre = l.theme;
  const m = contenu.match(/^#\s+(.+)\n/);
  if (m) { titre = m[1].trim(); contenu = contenu.slice(m[0].length); }

  const illustrations = Array.isArray(l.illustrations) ? l.illustrations : [];

  miseEnPage("apprendre",
    entete("Leçon", "#/apprendre") +
    '<article class="document-imprimable lecon">' +
    '<div class="meta">' + echapper(matiere) + " · " + echapper(libelleNiveau(l.niveau)) + " · " + dateCourte(l.date_creation) + "</div>" +
    '<h1 class="titre-main grand">' + echapper(titre) + "</h1>" +
    bandeauVersion("lecon", l) +
    mentionRelecture(l) +
    (illustrations.length ? '<div class="illustrations">' + illustrations.map(figure).join("") + "</div>" : "") +
    '<div class="texte-cours">' + markdown(contenu) + "</div>" +
    blocSources(l.sources) +
    "</article>" +
    barreActions(l.profil_id, l));
  brancherImpression();
  brancherEcoute(document.querySelector(".texte-cours"), matiere);
  brancherBoutonMessage({ type: "lecon", id: l.id, titre }, l.profil_id);
  brancherVerification("lecon", l.id, () => ecranLecon(l.id));
  brancherSuites("lecon", l, titre);
  brancherProposer("lecon", l, titre);
  gererTravailPropose("lecon", l);
  if (l.profil_id === etat.profil.id && !l.version_suivante) creerCartesEnFond("lecon", l.id);
}

// ---------------------------------------------------------------------
// Fiche de revision
// ---------------------------------------------------------------------

const liste = (x) => (Array.isArray(x) ? x.filter((e) => e !== null && e !== undefined && e !== "") : []);

export async function ecranFiche(id) {
  ecranAttente("apprendre");
  const { data: f, error } = await etat.supabase
    .from("fiches").select("*")
    .eq("id", id).maybeSingle();
  if (error || !f) return ecranErreur("apprendre", "Fiche introuvable", error ? error.message : "Cette fiche n'existe pas ou ne vous est pas accessible.");

  const matiere = await libelleMatiere(f.matiere_id);
  const c = f.contenu ?? {};
  const illustrations = liste(f.illustrations).length ? liste(f.illustrations) : liste(c.illustrations);
  const sources = liste(f.sources).length ? f.sources : c.sources;

  let corps = "";

  if (liste(c.notions_cles).length) {
    corps += '<section class="rubrique"><h2>Notions clés</h2><ul class="notions">' +
      liste(c.notions_cles).map((n) => "<li>" + echapper(n) + "</li>").join("") + "</ul></section>";
  }

  if (liste(c.reperes).length) {
    corps += '<section class="rubrique"><h2>Repères</h2><dl class="reperes">' +
      liste(c.reperes).map((r) => "<dt>" + echapper(r.repere) + "</dt><dd>" + echapper(r.explication) + "</dd>").join("") +
      "</dl></section>";
  }

  for (const t of liste(c.tableaux)) {
    const colonnes = liste(t.colonnes);
    corps += '<section class="rubrique"><h2>' + echapper(t.titre || "Tableau") + '</h2><div class="tableau-defile"><table>' +
      (colonnes.length ? "<thead><tr>" + colonnes.map((x) => "<th>" + echapper(x) + "</th>").join("") + "</tr></thead>" : "") +
      "<tbody>" + liste(t.lignes).map((ligne) =>
        "<tr>" + (Array.isArray(ligne) ? ligne : [ligne]).map((x) => "<td>" + echapper(x) + "</td>").join("") + "</tr>").join("") +
      "</tbody></table></div></section>";
  }

  if (liste(c.exemples).length) {
    corps += '<section class="rubrique"><h2>Exemples</h2><ul class="exemples">' +
      liste(c.exemples).map((e) => '<li><b class="phrase-etrangere">' + echapper(e.exemple) + "</b>" +
        (e.explication ? "<br><span>" + echapper(e.explication) + "</span>" : "") + "</li>").join("") + "</ul></section>";
  }

  if (liste(c.auteurs).length) {
    corps += '<section class="rubrique"><h2>Auteurs et œuvres</h2><ul class="exemples">' +
      liste(c.auteurs).map((a) => "<li><b>" + echapper(a.nom) + "</b>" + (a.oeuvre ? ", <i>" + echapper(a.oeuvre) + "</i>" : "") +
        (a.apport ? "<br><span>" + echapper(a.apport) + "</span>" : "") + "</li>").join("") + "</ul></section>";
  }

  if (c.schema && String(c.schema).trim()) {
    corps += '<section class="rubrique"><h2>Schéma</h2><pre class="schema">' + echapper(c.schema) + "</pre></section>";
  }

  if (c.a_retenir && String(c.a_retenir).trim()) {
    corps += '<section class="post-it"><h2>À retenir</h2><p>' + echapper(c.a_retenir) + "</p></section>";
  }

  if (liste(c.questions_autocontrole).length) {
    corps += '<section class="rubrique"><h2>Pour vérifier que vous savez</h2><ol class="autocontrole">' +
      liste(c.questions_autocontrole).map((q) => "<li>" + echapper(q) + "</li>").join("") + "</ol></section>";
  }

  miseEnPage("apprendre",
    entete("Fiche de révision", "#/apprendre") +
    '<article class="document-imprimable fiche">' +
    '<div class="meta">' + echapper(matiere) + " · " + echapper(libelleNiveau(f.niveau)) + " · " + dateCourte(f.date_creation) + "</div>" +
    '<h1 class="titre-main grand">' + echapper(c.titre || f.theme) + "</h1>" +
    bandeauVersion("fiche", f) +
    mentionRelecture(f) +
    (illustrations.length ? '<div class="illustrations">' + illustrations.map(figure).join("") + "</div>" : "") +
    corps +
    blocSources(sources) +
    "</article>" +
    barreActions(f.profil_id, f));
  brancherImpression();
  brancherEcoute(document.querySelector(".document-imprimable.fiche"), matiere);
  brancherBoutonMessage({ type: "fiche", id: f.id, titre: c.titre || f.theme }, f.profil_id);
  brancherVerification("fiche", f.id, () => ecranFiche(f.id));
  brancherSuites("fiche", f, c.titre || f.theme);
  brancherProposer("fiche", f, f.theme);
  gererTravailPropose("fiche", f);
  if (f.profil_id === etat.profil.id && !f.version_suivante) creerCartesEnFond("fiche", f.id);
}
