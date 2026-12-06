// =====================================================================
// Le Gai Savoir - etat partage et mise en page commune aux ecrans
// =====================================================================

import { echapper, icone, nettoyerLatex } from "./outils.js";
import { marked } from "https://cdn.jsdelivr.net/npm/marked@15/+esm";
import DOMPurify from "https://cdn.jsdelivr.net/npm/dompurify@3/+esm";

// Etat de la session (rempli par app.js)
export const etat = {
  supabase: null,
  profil: null,
  matieres: null,
  preselection: null, // demande pre-remplie (ex. "S'entrainer" sur une notion)
  nonLus: {},         // messages non lus par conversation
  canalMessages: null,
  ecouteursMessages: new Set(), // ecrans a prevenir quand un message arrive
  brouillonLien: null, // travail joint au prochain message
};

export const racine = () => document.getElementById("app");

// ---------------------------------------------------------------------
// Menus : menu lateral (ordinateur) et onglets du bas (telephone)
// ---------------------------------------------------------------------

function menus() {
  const liens = [
    { route: "accueil", libelle: "Accueil", icone: "accueil" },
    { route: "apprendre", libelle: "Apprendre", icone: "apprendre" },
    { route: "parcours", libelle: "Parcours", icone: "parcours" },
    { route: "documents", libelle: "Mes cours", icone: "documents" },
    { route: "messages", libelle: "Messages", icone: "messages", compteur: true },
  ];
  if (etat.profil.est_parent) liens.push({ route: "parents", libelle: "Parents", icone: "parents" });
  return liens;
}

export function miseEnPage(routeActive, contenuHtml, options = {}) {
  const defilement = window.scrollY;
  for (const idDlg of ["dlgInvitation", "dlgSuite"]) {
    const dialogue = document.getElementById(idDlg);
    if (dialogue && dialogue.open) dialogue.close();
  }
  const p = etat.profil;
  const liens = menus();
  const initiale = echapper(p.prenom.charAt(0).toUpperCase());
  const total = totalNonLus();
  const lien = (l, taille) =>
    '<a href="#/' + l.route + '" class="' + (l.route === routeActive ? "actif" : "") + '">' +
    '<span class="icone-onglet">' + icone(l.icone, taille) +
    (l.compteur ? '<span class="compteur-messages"' + (total ? "" : " hidden") + ">" + total + "</span>" : "") +
    "</span><span>" + l.libelle + "</span></a>";

  racine().innerHTML =
    '<div class="mise-en-page">' +
    '<aside class="menu-lateral">' +
    '<div class="nom-app">Le Gai Savoir</div>' +
    "<nav>" + liens.map((l) => lien(l, 22)).join("") + "</nav>" +
    '<div class="profil"><div class="pastille">' + initiale + "</div>" +
    "<div><b>" + echapper(p.prenom) + "</b><br>" +
    '<button class="lien-bouton" data-action="deconnexion">Se déconnecter</button></div></div>' +
    "</aside>" +
    '<main class="contenu papier"><div class="contenu-interieur">' +
    '<header class="entete-mobile"><span class="nom-app">Le Gai Savoir</span>' +
    '<div class="pastille">' + initiale + "</div></header>" +
    contenuHtml +
    "</div></main>" +
    '<nav class="onglets">' + liens.map((l) => lien(l, 24)).join("") + "</nav>" +
    "</div>";

  racine().querySelectorAll('[data-action="deconnexion"]').forEach((b) =>
    b.addEventListener("click", () => etat.supabase.auth.signOut()));
  if (options.garderDefilement) window.scrollTo(0, defilement); else window.scrollTo(0, 0);
}

// En-tete d'un ecran interieur : fleche de retour + titre manuscrit
export function entete(titre, retour = "#/accueil") {
  return '<header class="entete-ecran ne-pas-imprimer">' +
    '<a href="' + retour + '" class="retour" aria-label="Retour">' +
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></a>' +
    '<h1 class="titre-main moyen">' + echapper(titre) + "</h1></header>";
}

// ---------------------------------------------------------------------
// Donnees de reference
// ---------------------------------------------------------------------

export async function chargerMatieres() {
  if (etat.matieres) return etat.matieres;
  const { data, error } = await etat.supabase
    .from("matieres").select("id, code, libelle, ordre").eq("actif", true).order("ordre");
  if (error) throw error;
  etat.matieres = data ?? [];
  return etat.matieres;
}

export async function libelleMatiere(id) {
  const m = (await chargerMatieres()).find((x) => x.id === id);
  return m ? m.libelle : "";
}

export function libelleNiveau(niveau) {
  return niveau === "adulte" ? "Adulte" : niveau;
}

export function dateCourte(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

// ---------------------------------------------------------------------
// Appel d'une Edge Function, avec un message d'erreur lisible
// ---------------------------------------------------------------------

export async function appelerFonction(nom, corps, options = {}) {
  let { data, error } = await etat.supabase.functions.invoke(nom, { body: corps });
  // Connexion coupee avant la reponse (veille, reseau) : un second essai si l'appel peut etre refait sans risque
  const coupure = (e) => e && (e.name === "FunctionsFetchError" || /Failed to send a request/i.test(e.message));
  if (coupure(error) && options.reessayer) {
    await new Promise((ok) => setTimeout(ok, 3000));
    ({ data, error } = await etat.supabase.functions.invoke(nom, { body: corps }));
  }
  if (error) {
    if (coupure(error)) {
      throw new Error("La connexion avec le serveur a été interrompue avant la réponse (téléphone mis en veille, " +
        "réseau coupé, ou traitement trop long). Réessayez en gardant l'application ouverte.");
    }
    let detail = error.message;
    try {
      const json = await error.context.json();
      detail = json.erreur ?? JSON.stringify(json);
      // Detail technique (utile pour comprendre une panne)
      if (Array.isArray(json.details) && json.details.length) detail += " [" + json.details.join(" | ").slice(0, 400) + "]";
    } catch (e) { /* on garde le message d'origine */ }
    throw new Error(detail);
  }
  return data;
}

// Garde l'ecran allume pendant un long traitement (le telephone ne se met pas en veille,
// ce qui couperait la connexion). Renvoie une fonction qui libere l'ecran.
export async function garderEcranAllume() {
  try {
    if (!("wakeLock" in navigator)) return () => {};
    const verrou = await navigator.wakeLock.request("screen");
    return () => { try { verrou.release(); } catch (e) { /* rien */ } };
  } catch (e) {
    return () => {};
  }
}

// ---------------------------------------------------------------------
// Affichage des contenus produits par les IA
// ---------------------------------------------------------------------

// Markdown -> HTML nettoye (les IA ne peuvent pas injecter de script)
export function markdown(texte) {
  return DOMPurify.sanitize(marked.parse(nettoyerLatex(texte), { breaks: false, gfm: true }));
}

export function figure(ill) {
  if (!ill || !ill.url) return "";
  const credit = [ill.auteur, ill.licence].filter(Boolean).map(echapper).join(" · ");
  return '<figure class="illustration">' +
    '<img src="' + echapper(ill.url) + '" alt="' + echapper(ill.legende) + '" loading="lazy">' +
    "<figcaption>" + echapper(ill.legende) +
    '<small>' + credit +
    (ill.page_source ? ' · <a href="' + echapper(ill.page_source) + '" target="_blank" rel="noopener">Wikimedia Commons</a>' : "") +
    "</small></figcaption></figure>";
}

export function blocSources(sources) {
  const liste = (Array.isArray(sources) ? sources : []).filter((s) => s && (s.titre || s.url));
  if (liste.length === 0) return "";
  return '<section class="sources"><h2>Sources</h2><ul>' +
    liste.map((s) => "<li>" + (s.url
      ? '<a href="' + echapper(s.url) + '" target="_blank" rel="noopener">' + echapper(s.titre || s.url) + "</a>"
      : echapper(s.titre)) + "</li>").join("") +
    "</ul></section>";
}

export function ecranAttente(route, texte = "Chargement…") {
  miseEnPage(route, '<div class="attente">' + echapper(texte) + "</div>");
}

export function ecranErreur(route, titre, texte) {
  miseEnPage(route,
    '<section class="carte pointillee"><h1 class="titre-main moyen rouge">' + echapper(titre) + "</h1>" +
    "<p>" + echapper(texte) + '</p><a class="bouton" href="#/accueil">Revenir à l\'accueil</a></section>');
}

// ---------------------------------------------------------------------
// Preparation d'un cours avant envoi : les photos sont converties en JPEG
// (format lu par toutes les IA) et reduites a 2000 pixels au plus.
// ---------------------------------------------------------------------

const TYPES_PAR_EXTENSION = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heic", pdf: "application/pdf" };

export async function preparerFichier(fichier) {
  const extension = (String(fichier.name || "").split(".").pop() || "").toLowerCase();
  const type = fichier.type || TYPES_PAR_EXTENSION[extension] || "";
  const nomBase = String(fichier.name || "photo").replace(/\.[^.]+$/, "") || "photo";

  if (type === "application/pdf") return { blob: fichier, type, nom: fichier.name || "document.pdf", extension: "pdf" };
  if (!type.startsWith("image/") && type !== "") throw new Error("Format non pris en charge : choisissez une photo ou un PDF.");

  try {
    const image = await createImageBitmap(fichier);
    const echelle = Math.min(1, 2000 / Math.max(image.width, image.height));
    const toile = document.createElement("canvas");
    toile.width = Math.round(image.width * echelle);
    toile.height = Math.round(image.height * echelle);
    const ctx = toile.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, toile.width, toile.height);
    ctx.drawImage(image, 0, 0, toile.width, toile.height);
    const blob = await new Promise((ok) => toile.toBlob(ok, "image/jpeg", 0.88));
    if (blob) return { blob, type: "image/jpeg", nom: nomBase + ".jpg", extension: "jpg" };
  } catch (e) { /* image illisible par le navigateur (ex. HEIC) : on envoie l'original */ }

  if (!type) throw new Error("Format de fichier inconnu : choisissez une photo (JPEG, PNG) ou un PDF.");
  return { blob: fichier, type, nom: fichier.name || "photo." + extension, extension: extension || "jpg" };
}

// Renommer un document joint (photo ou fichier) : renvoie le nouveau nom, ou null
export const ICONE_CRAYON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';

export function boutonRenommer(d) {
  return '<button type="button" class="renommer" data-renommer="' + d.id + '" aria-label="Renommer ' + echapper(d.nom) + '" title="Renommer">' +
    ICONE_CRAYON + "</button>";
}

export async function renommerDocument(doc) {
  const saisi = prompt("Nouveau nom du document :", doc.nom);
  if (saisi === null) return null;
  const nom = saisi.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!nom || nom === doc.nom) return null;
  const { data, error } = await etat.supabase.from("documents").update({ nom }).eq("id", doc.id).select("id");
  if (error || !data || !data.length) {
    alert("Le nom n'a pas pu être changé" + (error ? " : " + error.message : "."));
    return null;
  }
  doc.nom = nom;
  return nom;
}

// Visionneuse d'un document joint (photo ou PDF), dans l'application
export const ICONE_OEIL =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

export function boutonVoir(d) {
  return '<button type="button" class="renommer" data-voir-doc="' + d.id + '" aria-label="Voir ' + echapper(d.nom) + '" title="Voir">' +
    ICONE_OEIL + "</button>";
}

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
let adresseVisionneuse = null;

export async function voirDocument(doc) {
  let d = document.getElementById("dlgVisionneuse");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "dlgVisionneuse";
    d.className = "visionneuse";
    document.body.appendChild(d);
    d.addEventListener("close", () => {
      if (adresseVisionneuse) URL.revokeObjectURL(adresseVisionneuse);
      adresseVisionneuse = null;
      d.innerHTML = "";
    });
  }
  const aTexte = doc.statut === "lu" && doc.texte_extrait;
  d.innerHTML =
    '<header class="barre-visionneuse">' +
    '<span class="titre">' + echapper(doc.nom) + "</span>" +
    '<button type="button" class="bouton petit" id="btnVisZoom" hidden>Zoom +</button>' +
    (aTexte ? '<button type="button" class="bouton petit" id="btnVisTexte">Texte lu</button>' : "") +
    '<button type="button" class="bouton petit plein" id="btnVisFermer">Fermer</button></header>' +
    '<div class="corps-visionneuse" id="corpsVisionneuse"><p class="attente">Ouverture du document…</p></div>';
  if (!d.open) d.showModal();
  d.querySelector("#btnVisFermer").addEventListener("click", () => d.close());
  const corps = d.querySelector("#corpsVisionneuse");

  let original = "";
  d.querySelector("#btnVisTexte")?.addEventListener("click", (e) => {
    const bouton = e.currentTarget;
    if (bouton.dataset.texte === "1") {
      corps.innerHTML = original; bouton.dataset.texte = ""; bouton.textContent = "Texte lu";
      brancherZoom();
    } else {
      original = corps.innerHTML;
      corps.innerHTML = '<pre class="texte-visionneuse">' + echapper(doc.texte_extrait) + "</pre>";
      bouton.dataset.texte = "1"; bouton.textContent = "Document";
      d.querySelector("#btnVisZoom").hidden = true;
    }
  });

  const brancherZoom = () => {
    const zoom = d.querySelector("#btnVisZoom");
    const zoomable = corps.querySelector("img, canvas");
    zoom.hidden = !zoomable;
    if (!zoomable) return;
    zoom.textContent = corps.classList.contains("grand") ? "Zoom −" : "Zoom +";
    zoom.onclick = () => {
      const grand = corps.classList.toggle("grand");
      zoom.textContent = grand ? "Zoom −" : "Zoom +";
    };
  };

  try {
    const { data: blob, error } = await etat.supabase.storage.from("documents").download(doc.chemin_stockage);
    if (error || !blob) throw error || new Error("fichier introuvable");
    const type = blob.type || doc.type_fichier || "";
    if (/pdf/i.test(type) || /\.pdf$/i.test(doc.nom)) {
      const pdfjs = await import(PDFJS + "pdf.min.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
      corps.innerHTML = "";
      corps.classList.remove("grand");
      const largeur = Math.min(corps.clientWidth - 16, 900);
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        // Rendu deux fois plus fin que l'ecran, pour rester net en zoom
        const vue = page.getViewport({ scale: (largeur / base.width) * Math.min(3, 2 * (window.devicePixelRatio || 1)) });
        const toile = document.createElement("canvas");
        toile.width = vue.width; toile.height = vue.height;
        toile.className = "page-pdf";
        toile.style.width = largeur + "px";
        corps.appendChild(toile);
        if (n === 1) brancherZoom();
        await page.render({ canvasContext: toile.getContext("2d"), viewport: vue }).promise;
        if (!d.open) return;
      }
    } else {
      corps.classList.remove("grand");
      adresseVisionneuse = URL.createObjectURL(blob);
      corps.innerHTML = '<img src="' + adresseVisionneuse + '" alt="' + echapper(doc.nom) + '">';
      brancherZoom();
    }
  } catch (e) {
    corps.innerHTML = '<div class="message erreur">Le document n\'a pas pu être affiché : ' + echapper(e?.message ?? String(e)) + "</div>";
  }
}

// ---------------------------------------------------------------------
// Messagerie : compteur de messages non lus et arrivee en direct
// ---------------------------------------------------------------------

export function cleConversation(a, b) {
  if (!b) return "famille";
  return a < b ? a + "_" + b : b + "_" + a;
}

export function totalNonLus() {
  return Object.values(etat.nonLus).reduce((s, n) => s + n, 0);
}

function afficherCompteur() {
  const total = totalNonLus();
  document.querySelectorAll(".compteur-messages").forEach((el) => {
    el.textContent = total > 99 ? "99+" : String(total);
    el.hidden = total === 0;
  });
}

export async function majNonLus() {
  const { data, error } = await etat.supabase.rpc("messages_non_lus");
  if (error) return; // script 10 pas encore execute : pas de compteur
  etat.nonLus = Object.fromEntries((data ?? []).map((x) => [x.conversation, x.nb]));
  afficherCompteur();
}

export async function marquerLu(conversation) {
  await etat.supabase.from("lectures_messages").upsert(
    { profil_id: etat.profil.id, conversation, lu_jusqu_a: new Date().toISOString() },
    { onConflict: "profil_id,conversation" });
  delete etat.nonLus[conversation];
  afficherCompteur();
}

export function demarrerMessagerie() {
  if (etat.canalMessages) return;
  majNonLus();
  etat.canalMessages = etat.supabase
    .channel("messages-famille")
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "messages_famille", filter: "famille_id=eq." + etat.profil.famille_id },
      (charge) => {
        const m = charge.new;
        let traite = false;
        for (const f of etat.ecouteursMessages) if (f(m)) traite = true;
        if (!traite && m.auteur_id !== etat.profil.id) {
          etat.nonLus[m.conversation] = (etat.nonLus[m.conversation] ?? 0) + 1;
          afficherCompteur();
        }
      })
    .on("postgres_changes",
      { event: "DELETE", schema: "public", table: "messages_famille" },
      (charge) => {
        const id = charge.old && charge.old.id;
        if (id) document.querySelectorAll('[data-message="' + id + '"]').forEach((el) => el.remove());
        majNonLus(); // un message supprime ne doit plus compter comme non lu
      })
    .subscribe();
}

export function arreterMessagerie() {
  if (etat.canalMessages) etat.supabase.removeChannel(etat.canalMessages);
  etat.canalMessages = null;
  etat.nonLus = {};
  etat.ecouteursMessages.clear();
}

// Bouton "Envoyer un message" sur une lecon, une fiche ou un controle
export function boutonMessage() {
  return '<button type="button" class="bouton" data-action="message">' +
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/></svg>Envoyer un message</button>';
}

export function brancherBoutonMessage(lien, proprietaireId) {
  document.querySelectorAll('[data-action="message"]').forEach((b) => b.addEventListener("click", () => {
    etat.brouillonLien = lien;
    // Le travail d'un autre membre : on lui ecrit directement ; sinon on choisit le destinataire
    location.hash = proprietaireId && proprietaireId !== etat.profil.id
      ? "#/messages/" + cleConversation(etat.profil.id, proprietaireId)
      : "#/messages";
  }));
}

// ---------------------------------------------------------------------
// Invitation d'un membre sans compte : le serveur prepare un lien,
// le parent l'envoie lui-meme (partage du telephone, SMS, email, copie).
// ---------------------------------------------------------------------

export async function inviterMembre(profilId) {
  let dialogue = document.getElementById("dlgInvitation");
  if (!dialogue) {
    dialogue = document.createElement("dialog");
    dialogue.id = "dlgInvitation";
    dialogue.className = "dialogue";
    document.body.appendChild(dialogue);
  }
  dialogue.innerHTML = '<p class="attente">Préparation de l\'invitation…</p>';
  dialogue.showModal();

  let r;
  try {
    r = await appelerFonction("inviter-membre", { profil_id: profilId });
  } catch (e) {
    const dejaConnecte = /deja connecte/i.test(e.message);
    dialogue.innerHTML = '<h2 class="titre-main moyen' + (dejaConnecte ? "" : " rouge") + '">' +
      (dejaConnecte ? "Pas besoin d'invitation" : "Invitation impossible") + "</h2>" +
      "<p>" + echapper(dejaConnecte
        ? e.message.replace(/ \[.*$/, "").replace("deja", "déjà").replace("s'est deja", "s'est déjà") +
          ". S'il a oublié son mot de passe, utilisez le script 09 dans Supabase pour lui en donner un provisoire."
        : e.message) + "</p>" +
      '<div class="barre-actions"><button class="bouton" data-fermer>Fermer</button></div>';
    dialogue.querySelector("[data-fermer]").addEventListener("click", () => dialogue.close());
    return;
  }

  const sujet = "Invitation au Gai Savoir";
  const texte = "Bonjour " + r.prenom + " !\n\n" +
    etat.profil.prenom + " t'invite à rejoindre Le Gai Savoir, l'application d'apprentissage de la famille.\n\n" +
    "1. Ouvre ce lien (valable " + r.valable_heures + " heures) et choisis ton mot de passe :\n" + r.lien + "\n\n" +
    "2. Ensuite, connecte-toi avec ton adresse " + r.email + " sur :\n" + location.origin + location.pathname + "\n\n" +
    "Sur téléphone, ajoute l'application à ton écran d'accueil depuis le menu du navigateur.";

  // SMS : seulement sur telephone (un ordinateur n'a pas d'application SMS) ;
  // l'iPhone et Android n'ecrivent pas le lien de la meme facon
  const ua = navigator.userAgent;
  const lienSms = /iPhone|iPad|iPod/i.test(ua) ? "sms:&body=" + encodeURIComponent(texte)
    : /Android/i.test(ua) ? "sms:?body=" + encodeURIComponent(texte) : "";

  dialogue.innerHTML =
    '<h2 class="titre-main moyen">Invitation pour ' + echapper(r.prenom) + "</h2>" +
    "<p>Le lien est prêt. Envoyez-le à " + echapper(r.prenom) + " par le moyen de votre choix. " +
    "Il est valable " + r.valable_heures + " heures et ne sert qu'une fois.</p>" +
    '<textarea class="texte-invitation" readonly rows="8">' + echapper(texte) + "</textarea>" +
    '<div class="barre-actions">' +
    (navigator.share ? '<button class="bouton plein" data-partager>Partager…</button>' : "") +
    '<a class="bouton" href="mailto:' + encodeURIComponent(r.email) + "?subject=" + encodeURIComponent(sujet) +
      "&body=" + encodeURIComponent(texte) + '">Email</a>' +
    (lienSms ? '<a class="bouton" href="' + lienSms + '">SMS</a>' : "") +
    '<button class="bouton" data-copier>Copier</button>' +
    '<button class="bouton rouge" data-fermer>Fermer</button>' +
    "</div>" +
    '<p class="aide" id="infoInvitation"></p>';

  const info = dialogue.querySelector("#infoInvitation");
  dialogue.querySelector("[data-fermer]").addEventListener("click", () => dialogue.close());
  dialogue.querySelector("[data-partager]")?.addEventListener("click", async () => {
    try { await navigator.share({ title: sujet, text: texte }); info.textContent = "Invitation partagée."; } catch (e) { /* annule */ }
  });
  dialogue.querySelector("[data-copier]").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(texte);
      info.textContent = "Texte copié : collez-le dans un message.";
    } catch (e) {
      const zone = dialogue.querySelector(".texte-invitation");
      zone.select();
      info.textContent = "Sélectionnez le texte puis copiez-le.";
    }
  });
}

// ---------------------------------------------------------------------
// Suite d'un travail : enrichir une lecon / fiche, autre controle,
// controle sur les erreurs. Redaction puis verification, avec suivi.
// ---------------------------------------------------------------------

function dialogueSuite() {
  let d = document.getElementById("dlgSuite");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "dlgSuite";
    d.className = "dialogue";
    document.body.appendChild(d);
  }
  return d;
}

export async function lancerSuite(type, suite, libelle) {
  const d = dialogueSuite();
  if (!d.open) d.showModal();
  const debut = Date.now();
  const etapes = { redaction: "en_cours", relecture: "a_venir" };
  const dessiner = () => {
    d.innerHTML = '<h2 class="titre-main moyen">' + echapper(libelle) + "…</h2>" +
      '<ol class="etapes">' +
      '<li class="' + etapes.redaction + '"><span class="puce"></span>Rédaction</li>' +
      '<li class="' + etapes.relecture + '"><span class="puce"></span>Vérification par une seconde IA</li></ol>' +
      '<div class="chrono">' + Math.round((Date.now() - debut) / 1000) + " s</div>" +
      '<p class="aide">Une à deux minutes. Ne fermez pas cette page.</p>';
  };
  dessiner();
  const minuteur = setInterval(dessiner, 1000);
  d.addEventListener("cancel", (e) => e.preventDefault(), { once: true }); // pas de fermeture par Echap
  const libererEcran = await garderEcranAllume();

  try {
    const redige = await appelerFonction("generer-contenu", { type, suite });
    etapes.redaction = "fait"; etapes.relecture = "en_cours"; dessiner();
    let verifie = true, raison = "";
    try {
      const relu = await appelerFonction("relire-contenu", { type: redige.type, id: redige.id }, { reessayer: true });
      verifie = !!(relu.relecture && relu.relecture.effectuee);
      if (!verifie) raison = "relecture écartée" + (relu.relecture && relu.relecture.ecartee ? " (" + relu.relecture.ecartee + ")" : "");
    } catch (e) { verifie = false; raison = e.message; }
    clearInterval(minuteur);
    libererEcran();
    try {
      sessionStorage.setItem("gai-savoir-verifie-" + redige.id, verifie ? "1" : "0");
      sessionStorage.setItem("gai-savoir-raison-" + redige.id, raison);
    } catch (e) { /* rien */ }
    d.close();
    location.hash = "#/" + redige.type + "/" + redige.id;
  } catch (e) {
    clearInterval(minuteur);
    libererEcran();
    d.innerHTML = '<h2 class="titre-main moyen rouge">Préparation impossible</h2><p>' + echapper(e.message) + "</p>" +
      '<div class="barre-actions"><button class="bouton" data-fermer>Fermer</button></div>';
    d.querySelector("[data-fermer]").addEventListener("click", () => d.close());
  }
}

// Fenetre "Enrichir" : choix rapides + demande libre
export function ouvrirEnrichir(type, id) {
  const d = dialogueSuite();
  const choix = [
    ["plus_detaille", "Plus détaillé"],
    ["exemples", type === "lecon" ? "Plus d'exemples et d'exercices corrigés" : "Plus d'exemples"],
    ["approfondir", "Aller plus loin"],
    ["auteurs", "Ajouter des références d'auteurs et de textes"],
    ["simplifier", "Simplifier (phrases plus courtes, mots expliqués)"],
  ];
  d.innerHTML =
    '<h2 class="titre-main moyen">Enrichir ' + (type === "lecon" ? "la leçon" : "la fiche") + "</h2>" +
    '<p class="aide">Une nouvelle version sera créée ; la version actuelle reste consultable.</p>' +
    '<form id="formEnrichir" class="choix-enrichir">' +
    choix.map(([v, l]) => '<label><input type="checkbox" name="option" value="' + v + '"><span>' + l + "</span></label>").join("") +
    '<label class="question-petite" for="txtEnrichir">Autre demande (facultatif)</label>' +
    '<textarea id="txtEnrichir" class="texte-invitation" rows="3" maxlength="500" ' +
    'placeholder="ex. ajouter le rôle de Marie-Antoinette, une frise plus précise…"></textarea>' +
    '<div class="message erreur" id="msgEnrichir" hidden></div>' +
    '<div class="barre-actions"><button type="submit" class="bouton plein">Créer la nouvelle version</button>' +
    '<button type="button" class="bouton rouge" data-fermer>Annuler</button></div></form>';
  if (!d.open) d.showModal();
  d.querySelector("[data-fermer]").addEventListener("click", () => d.close());
  d.querySelector("#formEnrichir").addEventListener("submit", (e) => {
    e.preventDefault();
    const options = [...d.querySelectorAll('input[name="option"]:checked')].map((c) => c.value);
    const texte = d.querySelector("#txtEnrichir").value.trim();
    if (!options.length && !texte) {
      const m = d.querySelector("#msgEnrichir");
      m.textContent = "Cochez au moins un choix ou écrivez votre demande.";
      m.hidden = false;
      return;
    }
    lancerSuite(type, { de_type: type, de_id: id, mode: "enrichir", options, texte },
      "Nouvelle version " + (type === "lecon" ? "de la leçon" : "de la fiche"));
  });
}

// ---------------------------------------------------------------------
// Mention de la verification (relecture par une seconde IA), script 16
// ---------------------------------------------------------------------

function nomIA(texte) {
  const nom = String(texte ?? "").split(" ")[0].toLowerCase();
  return { claude: "Claude", gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" }[nom] || nom || "une seconde IA";
}

// Vrai si le contenu a deja ete verifie (une seule verification par contenu)
export function estVerifie(ligne) {
  if (ligne.relu === true) return true;
  if (ligne.relu === false) return false;
  try { return sessionStorage.getItem("gai-savoir-verifie-" + ligne.id) === "1"; } catch (e) { return false; }
}

export function mentionRelecture(ligne, avecConseil = true) {
  let relu = ligne.relu;
  let raison = ligne.relecture_raison || "";
  // Contenu cree juste avant (ou script 16 pas encore execute) : on regarde la session
  if (relu === undefined || relu === null) {
    try {
      const v = sessionStorage.getItem("gai-savoir-verifie-" + ligne.id);
      if (v === "0") { relu = false; raison = sessionStorage.getItem("gai-savoir-raison-" + ligne.id) || ""; }
      else if (v === "1") relu = true;
    } catch (e) { /* rien */ }
  }
  if (relu === true) {
    const quand = ligne.date_relecture ? " le " + new Date(ligne.date_relecture).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
    const nb = Number(ligne.nb_corrections);
    return '<div class="mention-relecture verifie">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>' +
      "<span>Énoncé vérifié par une seconde IA" + (ligne.relu_par ? " (" + echapper(nomIA(ligne.relu_par)) + ")" : "") + quand +
      (ligne.nb_corrections !== undefined && ligne.nb_corrections !== null
        ? nb ? " · " + nb + " correction" + (nb > 1 ? "s" : "") + " apportée" + (nb > 1 ? "s" : "") : " · aucune erreur trouvée" : "") +
      "</span></div>";
  }
  if (relu === false) {
    return '<div class="mention-relecture non-verifie">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v5M12 17h.01"/><circle cx="12" cy="12" r="9"/></svg>' +
      "<span><span><b>Énoncé non vérifié</b> par une seconde IA : il peut contenir des erreurs.</span>" +
      (raison ? '<small class="ne-pas-imprimer">Raison : ' + echapper(raison.slice(0, 300)) + "</small>" : "") +
      (avecConseil ? '<small class="ne-pas-imprimer">Utilisez « Faire vérifier » en bas de la page.</small>' : "") +
      "</span></div>";
  }
  return "";
}
