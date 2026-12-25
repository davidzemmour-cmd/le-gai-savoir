// =====================================================================
// Le Gai Savoir - ecran "Une dictee" : choix de la langue et du format,
// puis redaction par une IA gratuite et relecture par une seconde IA.
// La dictee est enregistree comme un controle (historique, notes, suivi).
// =====================================================================

import { echapper } from "../outils.js";
import { etat, miseEnPage, entete, chargerMatieres, appelerFonction, ecranErreur, garderEcranAllume, marquerTravail, finirTravail } from "../commun.js";
import { languesDuProfil, anneeLangue, libelleAnnee, CLASSES } from "../langues.js";

// Choix gardes pendant la session (et apres un rechargement de la page)
const CLE_CHOIX = "gai-savoir-dictee";
const choix = { langue: "francais", format: "courte" };
try { Object.assign(choix, JSON.parse(sessionStorage.getItem(CLE_CHOIX) || "{}")); } catch (e) { /* rien */ }
const memoriser = () => { try { sessionStorage.setItem(CLE_CHOIX, JSON.stringify(choix)); } catch (e) { /* rien */ } };

let enCours = false;

// Matiere de la base qui correspond a une langue de la dictee
function matiereDeLangue(matieres, code) {
  if (code === "francais") return matieres.find((m) => /fran[cç]ais/i.test(m.code + " " + m.libelle)) ?? null;
  return matieres.find((m) => m.code === code) ?? null;
}

// Quelques lignes en primaire, environ une page a partir du college
const primaire = (niveau) => CLASSES.indexOf(niveau) >= 0 && CLASSES.indexOf(niveau) <= CLASSES.indexOf("CM2");

export async function ecranDictee() {
  let matieres;
  try {
    matieres = await chargerMatieres();
  } catch (e) {
    return ecranErreur("accueil", "Impossible de charger la page", e.message);
  }
  dessiner(matieres);
}

function dessiner(matieres) {
  const p = etat.profil;
  const langues = languesDuProfil(p).filter((l) => matiereDeLangue(matieres, l.code));
  if (!langues.some((l) => l.code === choix.langue)) choix.langue = langues[0]?.code ?? "francais";
  if (!["courte", "complete"].includes(choix.format)) choix.format = "courte";
  memoriser();

  const annee = anneeLangue(p, choix.langue);
  const niveau = p.niveau === "adulte" ? "adulte" : "classe de " + p.niveau;
  const formats = [
    ["courte", "Courte", "2 à 4 phrases"],
    ["complete", "Complète", primaire(p.niveau) ? "quelques lignes" : "environ une page"],
  ];

  miseEnPage("accueil",
    entete("Une dictée") +
    '<form id="formDictee" class="demande" novalidate>' +
    '<section class="bloc"><div class="question">1. Dans quelle langue ?</div><div class="choix-type">' +
    langues.map((l) => '<button type="button" class="pastille-choix' + (choix.langue === l.code ? " choisi" : "") +
      '" data-langue="' + l.code + '" aria-pressed="' + (choix.langue === l.code) + '">' + echapper(l.libelle) + "</button>").join("") +
    "</div>" +
    '<div class="aide">Difficulté adaptée à votre niveau (' + echapper(niveau) + (annee && p.niveau !== "adulte" ? ", " + libelleAnnee(annee) + " d'" + echapper(langues.find((l) => l.code === choix.langue).libelle.toLowerCase()) : "") + ").</div>" +
    (langues.length < 4 && p.est_parent ? '<div class="aide">Les langues étudiées par chaque membre se règlent dans Parents, puis Réglages.</div>' : "") +
    "</section>" +
    '<section class="bloc"><div class="question">2. Quel format ?</div><div class="choix-type">' +
    formats.map(([v, t, d]) => '<button type="button" class="pastille-choix' + (choix.format === v ? " choisi" : "") +
      '" data-format="' + v + '" aria-pressed="' + (choix.format === v) + '">' + t + " <small>(" + d + ")</small></button>").join("") +
    "</div>" +
    '<div class="aide">Le sujet est choisi par l\'application, selon votre niveau.</div></section>' +
    '<div class="message erreur" id="msgDictee" hidden></div>' +
    '<button type="submit" class="bouton plein large grand-bouton" id="btnPreparerDictee">Préparer ma dictée</button>' +
    '<div class="aide centre">' + (choix.format === "complete"
      ? "Comptez deux à trois minutes : rédaction d'un texte complet, puis vérification par une seconde intelligence artificielle."
      : "Environ une minute : rédaction, puis vérification par une seconde intelligence artificielle.") + "</div>" +
    "</form>" +
    '<section id="secProgressionDictee" class="progression" hidden></section>');

  document.querySelectorAll("[data-langue]").forEach((b) => b.addEventListener("click", () => { choix.langue = b.dataset.langue; dessiner(matieres); }));
  document.querySelectorAll("[data-format]").forEach((b) => b.addEventListener("click", () => { choix.format = b.dataset.format; dessiner(matieres); }));
  document.getElementById("formDictee").addEventListener("submit", (e) => { e.preventDefault(); preparer(matieres); });
}

function montrerErreur(texte) {
  const msg = document.getElementById("msgDictee");
  if (!msg) return;
  msg.textContent = texte;
  msg.hidden = !texte;
  if (texte) msg.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function preparer(matieres) {
  if (enCours) return;
  const matiere = matiereDeLangue(matieres, choix.langue);
  if (!matiere) return montrerErreur("Cette langue n'est pas disponible pour l'instant.");
  montrerErreur("");

  enCours = true;
  const form = document.getElementById("formDictee");
  const prog = document.getElementById("secProgressionDictee");
  form.hidden = true;
  prog.hidden = false;
  marquerTravail(prog);
  window.scrollTo(0, 0);

  const etapes = { redaction: "en_cours", relecture: "a_venir" };
  const debut = Date.now();
  const dessinerProgression = () => {
    const secondes = Math.round((Date.now() - debut) / 1000);
    prog.innerHTML =
      '<h2 class="titre-main moyen">Préparation de votre dictée…</h2>' +
      '<ol class="etapes">' +
      '<li class="' + etapes.redaction + '"><span class="puce"></span>Rédaction du texte</li>' +
      '<li class="' + etapes.relecture + '"><span class="puce"></span>Vérification par une seconde IA</li></ol>' +
      '<div class="chrono">' + secondes + " s</div>" +
      '<p class="aide">' + (choix.format === "complete" ? "Un texte complet demande deux à trois minutes. " : "") +
      "Gardez l'application ouverte et ne fermez pas cette page.</p>";
  };
  dessinerProgression();
  const minuteur = setInterval(dessinerProgression, 1000);
  const libererEcran = await garderEcranAllume();

  try {
    const redige = await appelerFonction("generer-contenu", {
      type: "controle",
      matiere_code: matiere.code,
      theme: "",
      documents_ids: [],
      mode_sources: "recherche",
      dictee: {
        format: choix.format,
        langue: choix.langue,
        annee_langue: anneeLangue(etat.profil, choix.langue),
      },
    });
    etapes.redaction = "fait";
    etapes.relecture = "en_cours";
    dessinerProgression();

    let verifie = true;
    let raison = "";
    try {
      const relu = await appelerFonction("relire-contenu", { type: redige.type, id: redige.id }, { reessayer: true });
      verifie = !!(relu.relecture && relu.relecture.effectuee);
      if (!verifie) raison = "relecture écartée" + (relu.relecture && relu.relecture.ecartee ? " (" + relu.relecture.ecartee + ")" : "");
    } catch (e) {
      verifie = false;
      raison = e.message;
    }
    try {
      sessionStorage.setItem("gai-savoir-verifie-" + redige.id, verifie ? "1" : "0");
      sessionStorage.setItem("gai-savoir-raison-" + redige.id, raison);
    } catch (x) { /* rien */ }
    clearInterval(minuteur);
    libererEcran();
    enCours = false;
    location.hash = "#/controle/" + redige.id;
  } catch (e) {
    clearInterval(minuteur);
    libererEcran();
    enCours = false;
    form.hidden = false;
    prog.hidden = true;
    finirTravail(prog);
    montrerErreur("La préparation a échoué : " + e.message + " Réessayez dans un instant.");
  }
}
