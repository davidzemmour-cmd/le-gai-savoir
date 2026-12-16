// =====================================================================
// Le Gai Savoir - assistant "Mes cles IA" (dans les Reglages des parents)
// Les cles partent au serveur (fonction "cles-ia") qui les essaie puis les
// chiffre. Elles ne sont jamais renvoyees ni gardees sur l'appareil.
// =====================================================================

import { echapper } from "../outils.js";
import { appelerFonction, dateCourte, etat } from "../commun.js";

const SERVICES = [
  {
    code: "groq", nom: "Groq", role: "Recommandé", exemple: "gsk_…",
    page: "https://console.groq.com/keys",
    etapes: [
      "Touchez <b>Ouvrir le site de Groq</b>, puis connectez-vous ou créez votre compte.",
      "Sur la page des clés, touchez <b>Create API Key</b>, donnez un nom (par exemple « Gai Savoir ») et validez.",
    ],
  },
  {
    code: "openrouter", nom: "OpenRouter", role: "Recommandé : prend le relais de Groq", exemple: "sk-or-…",
    page: "https://openrouter.ai/keys",
    etapes: [
      "Touchez <b>Ouvrir le site d'OpenRouter</b>, puis connectez-vous ou créez votre compte.",
      "Sur la page des clés, touchez <b>Create Key</b> (ou <b>Create</b>), donnez un nom (par exemple « Gai Savoir ») et validez.",
    ],
  },
  {
    code: "gemini", nom: "Gemini", role: "Facultatif (Google)", exemple: "votre clé Google",
    page: "https://aistudio.google.com/apikey",
    avertissement:
      "<p><b>À lire avant de créer cette clé.</b> Les conditions de Google disent :</p><ul>" +
      "<li>il faut avoir 18 ans ou plus ;</li>" +
      "<li>Gemini ne doit pas servir dans une application utilisée par des moins de 18 ans ;</li>" +
      "<li>pour des utilisateurs en Europe, seule l'offre payante est autorisée ;</li>" +
      "<li>le service est réservé à un usage professionnel.</li></ul>" +
      "<p>Le Gai Savoir est utilisé par des enfants, en Europe : il n'entre pas dans ces conditions. " +
      'C\'est à vous de décider. <a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener noreferrer">Lire les conditions de Google</a> (en anglais).</p>' +
      "<p>À savoir : sans Gemini, vos photos de cours sont lues quand même, mais pas les PDF.</p>",
    etapes: [
      "Touchez <b>Ouvrir le site de Gemini</b> et connectez-vous avec un compte Google.",
      "Touchez <b>Create API key</b> et suivez les indications.",
    ],
  },
];

let cles = null;      // [{ fournisseur, date_maj }] ; null = liste indisponible
let message = null;   // { texte, type } affiche apres un enregistrement ou un retrait

// Date a partir de laquelle la famille n'a plus les cles communes (null = pas de coupure)
let coupure = null;

async function chargerCoupure() {
  try {
    const { data } = await etat.supabase.from("coupure_cles").select("date_coupure").maybeSingle();
    coupure = data ? new Date(data.date_coupure) : null;
  } catch (e) {
    coupure = null;
  }
}

const jourCoupure = () => coupure.toLocaleDateString("fr-FR",
  { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

// Encart de l'accueil des parents : seulement si une coupure concerne la famille et qu'aucune cle n'est enregistree
export async function annonceCoupure() {
  await chargerCoupure();
  if (!coupure) return "";
  await chargerCles();
  if (!cles || cles.length) return "";
  const texte = Date.now() < coupure.getTime()
    ? "À partir du " + jourCoupure() + ", votre famille devra utiliser ses propres clés d'IA."
    : "Votre famille n'a pas de clé d'IA : les leçons, les contrôles et les corrections ne sont plus possibles.";
  return '<div class="message info">' + texte + ' <a href="#/reglages">Ajoutez-les dans Réglages, « Mes clés IA »</a>.</div>';
}

export async function chargerCles() {
  message = null;
  await chargerCoupure();
  try {
    cles = (await appelerFonction("cles-ia", { action: "etat" }, { reessayer: true })).cles;
  } catch (e) {
    cles = null;
  }
}

// Services dont la famille a une cle (liste vide : cles communes)
export function servicesAvecCle() {
  return (cles ?? []).map((c) => c.fournisseur);
}

function situation(claudeActif) {
  const a = servicesAvecCle();
  if (!a.length && coupure) {
    return (Date.now() < coupure.getTime()
      ? "Aucune clé enregistrée. À partir du " + jourCoupure() + ", votre famille devra utiliser les siennes."
      : "Aucune clé enregistrée : les leçons, les contrôles et les corrections ne sont plus possibles.") +
      " Ajoutez Groq et OpenRouter.";
  }
  if (!a.length) {
    return "Aucune clé enregistrée : votre famille utilise pour le moment les clés communes de l'application. " +
      "Dès la première clé enregistrée, elle n'utilisera plus que les vôtres : ajoutez Groq et OpenRouter.";
  }
  const manquants = SERVICES.filter((s) => s.code !== "gemini" && !a.includes(s.code)).map((s) => s.nom);
  return "Votre famille utilise uniquement ses propres clés." +
    (manquants.length ? " Ajoutez aussi " + manquants.join(" et ") + " : une IA prendra le relais quand l'autre est saturée." : "") +
    (!a.includes("gemini") && !claudeActif ? " Sans Gemini, les cours en PDF ne peuvent pas être lus : prenez les pages en photo." : "");
}

function bloc(s) {
  const c = cles.find((x) => x.fournisseur === s.code);
  return '<div class="service-cle" data-service="' + s.code + '">' +
    '<div class="ligne-reglage"><div class="texte"><b>' + s.nom + "</b>" +
    '<span class="details">' + s.role + " · " +
    (c ? "Clé enregistrée le " + echapper(dateCourte(c.date_maj)) : "Aucune clé") + "</span></div>" +
    (c ? '<div class="commandes"><button type="button" class="bouton petit rouge" data-retirer-cle="' + s.code + '">Retirer</button></div>' : "") +
    "</div>" +
    '<details class="assistant-cle"><summary class="bouton petit">' + (c ? "Remplacer ma clé " : "Ajouter ma clé ") + s.nom + "</summary>" +
    (s.avertissement ? '<div class="avertissement-cle">' + s.avertissement + "</div>" : "") +
    "<ol>" + s.etapes.map((e) => "<li>" + e + "</li>").join("") +
    "<li>Copiez la clé aussitôt, puis revenez ici et touchez <b>Coller ma clé</b>.</li></ol>" +
    '<div class="boutons-cle">' +
    '<a class="bouton petit" href="' + s.page + '" target="_blank" rel="noopener noreferrer">Ouvrir le site ' +
    (s.code === "openrouter" ? "d'" : "de ") + s.nom + "</a>" +
    '<button type="button" class="bouton petit plein" data-coller-cle="' + s.code + '">Coller ma clé</button></div>' +
    '<form class="ajout-reglage" data-form-cle="' + s.code + '">' +
    '<input class="saisie petit" type="password" name="cle" maxlength="500" autocomplete="off" autocapitalize="off" ' +
    'spellcheck="false" placeholder="' + s.exemple + '" aria-label="Clé ' + s.nom + '" required>' +
    '<button class="bouton petit" type="submit">Tester et enregistrer</button></form>' +
    '<div class="message" role="status" hidden></div>' +
    "</details></div>";
}

export function sectionCles(claudeActif) {
  const debut = '<section class="bloc-reglage" id="mesCles"><h2>Mes clés IA</h2>';
  if (!cles) return debut + '<p class="aide">Les clés sont indisponibles pour le moment. Revenez dans un instant.</p></section>';
  return debut +
    '<p class="aide">Les leçons, les contrôles et les corrections sont préparés par des services d\'intelligence artificielle. ' +
    "Avec vos propres clés, votre famille a ses propres quotas. Une seule série de clés sert à toute la famille. " +
    "Il faut avoir 18 ans ou plus pour les créer.</p>" +
    '<div class="message info">' + situation(claudeActif) + "</div>" +
    (message ? '<div class="message ' + message.type + '" role="status">' + echapper(message.texte) + "</div>" : "") +
    SERVICES.map(bloc).join("") +
    '<p class="aide">Vos clés sont chiffrées sur le serveur et ne sont plus jamais affichées. ' +
    "Les demandes de votre famille partent chez ces services : n'y mettez rien de sensible.</p></section>";
}

export function brancherCles(redessiner) {
  // La reponse peut arriver apres un changement d'ecran : on ne redessine que les Reglages
  const rafraichir = () => { if (location.hash.includes("reglages")) redessiner(); };

  document.querySelectorAll("[data-service]").forEach((blocService) => {
    const s = SERVICES.find((x) => x.code === blocService.dataset.service);
    const zone = blocService.querySelector("details .message");
    const form = blocService.querySelector("form");
    const boutons = blocService.querySelectorAll("button");
    const dire = (texte, type = "info") => {
      zone.hidden = false;
      zone.className = "message " + type;
      zone.textContent = texte;
    };
    let enCours = false;

    async function enregistrer(cle) {
      cle = (cle || "").trim();
      if (!cle) return dire("Aucune clé à enregistrer : copiez-la d'abord chez " + s.nom + ".", "erreur");
      if (enCours) return;
      enCours = true;
      boutons.forEach((b) => { b.disabled = true; });
      dire("Essai de la clé…");
      try {
        cles = (await appelerFonction("cles-ia", { action: "enregistrer", fournisseur: s.code, cle })).cles;
        message = { texte: "C'est prêt : la clé " + s.nom + " est reconnue et enregistrée pour votre famille.", type: "info" };
        rafraichir();
      } catch (e) {
        dire(e.message, "erreur");
        boutons.forEach((b) => { b.disabled = false; });
      }
      enCours = false;
    }

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      enregistrer(form.cle.value);
    });

    blocService.querySelector("[data-coller-cle]").addEventListener("click", async () => {
      let texte;
      try {
        texte = await navigator.clipboard.readText();
      } catch (e) {
        form.cle.focus();
        return dire("Collage automatique refusé : collez votre clé dans la case, puis touchez « Tester et enregistrer ».", "erreur");
      }
      enregistrer(texte);
    });

    const retirer = blocService.querySelector("[data-retirer-cle]");
    if (retirer) retirer.addEventListener("click", async () => {
      if (!confirm("Retirer la clé " + s.nom + " de votre famille ?")) return;
      retirer.disabled = true;
      try {
        cles = (await appelerFonction("cles-ia", { action: "retirer", fournisseur: s.code })).cles;
        message = { texte: "La clé " + s.nom + " a été retirée.", type: "info" };
      } catch (e) {
        message = { texte: e.message, type: "erreur" };
      }
      rafraichir();
    });
  });
}
