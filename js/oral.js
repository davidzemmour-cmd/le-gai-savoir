// =====================================================================
// Le Gai Savoir - oral : lecture a voix haute dans la langue etudiee
// Synthese vocale du navigateur (gratuite, sur l'appareil). On indique seulement la langue :
// le navigateur choisit lui-meme la voix (certains telephones ne listent pas leurs voix).
// =====================================================================

// Langue de lecture selon le libelle de la matiere ; null si la matiere n'est pas une langue
export function langueDeMatiere(libelle) {
  const m = String(libelle ?? "").toLowerCase();
  if (/anglais/.test(m)) return "en-GB";
  if (/espagnol/.test(m)) return "es-ES";
  if (/allemand/.test(m)) return "de-DE";
  if (/italien/.test(m)) return "it-IT";
  if (/latin/.test(m)) return "it-IT"; // voix italienne : prononciation d'eglise, approchee
  if (/grec/.test(m)) return "el-GR";  // voix du grec moderne : prononciation approchee
  return null;
}

// Langue d'une dictee : les langues ci-dessus, et le francais (dictee classique)
export function langueDictee(libelle) {
  if (/fran[cç]ais/i.test(String(libelle ?? ""))) return "fr-FR";
  return langueDeMatiere(libelle);
}

export const oralDisponible = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

// ---- Choix de la voix (liste des voix du navigateur) ------------------------------------------
// Le navigateur ne donne pas le genre d'une voix : on le devine d'apres son nom.
const PRENOMS_F = /\b(samantha|kate|serena|martha|karen|moira|tessa|fiona|victoria|allison|ava|susan|zoe|zo[eë]|amelie|am[eé]lie|audrey|aurelie|aur[eé]lie|marie|monica|m[oó]nica|paulina|marisol|helena|anna|alice|federica|elsa|melina|nora|laura|sara|joana|milena|ioana|female|femme|femenin|weiblich|petra|marlene|vicki|ellen|claire|lekha|lucia|luciana|google fran[cç]ais|google uk english female|google espa[nñ]ol)\b/i;
const PRENOMS_M = /\b(daniel|oliver|alex|fred|arthur|aaron|gordon|rishi|thomas|nicolas|jorge|diego|juan|carlos|luca|cosimo|xander|markus|stefanos|nikos|reed|eddy|male|homme|masculino|m[aä]nnlich|yannick|jacques|henri|paul|felix)\b/i;
// Voix "fantaisie" de l'iPhone (a ne jamais choisir)
const VOIX_FANTAISIE = /\b(albert|bahh|bad news|good news|bells|boing|bubbles|cellos|wobble|fred|junior|kathy|organ|superstar|ralph|trinoides|whisper|zarvox|mauvaises nouvelles|bonnes nouvelles|cloches|bulles|violoncelles|bouffon|orgue|trino[iï]des|murmure|jester|deranged|hysterical|princess|agnes|bruce|vicki)\b/i;
const CLE_VOIX = "gaiSavoirVoix";

export function genreVoix(voix) {
  const n = String(voix?.name ?? "");
  if (/\bmale\b/i.test(n) && !/female/i.test(n)) return "homme";
  if (PRENOMS_F.test(n)) return "femme";
  if (PRENOMS_M.test(n)) return "homme";
  return null;
}

function toutesLesVoix() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return (window.speechSynthesis.getVoices?.() ?? []).filter((v) => !VOIX_FANTAISIE.test(String(v.name)));
}
const normLang = (l) => String(l).toLowerCase().replace("_", "-");

// Accents voisins quand la langue demandee n'a pas de voix du genre voulu (ex. anglais britannique)
const VOISINS = { "en-gb": ["en-us", "en-ie", "en-au", "en-za", "en-in"] };

// Voix du genre voulu : meme langue d'abord, puis accent voisin de la meme langue
function chercherVoix(langue, genre) {
  const toutes = toutesLesVoix();
  const l = normLang(langue);
  const base = l.split("-")[0];
  const ok = (v) => genreVoix(v) === genre;
  const exacte = toutes.find((v) => normLang(v.lang) === l && ok(v));
  if (exacte) return { voix: exacte, autreAccent: false };
  const ordre = VOISINS[l] ?? [];
  for (const r of ordre) {
    const v = toutes.find((x) => normLang(x.lang) === r && ok(x));
    if (v) return { voix: v, autreAccent: true };
  }
  const v = toutes.find((x) => normLang(x.lang).split("-")[0] === base && ok(x));
  return v ? { voix: v, autreAccent: normLang(v.lang) !== l } : null;
}

// Genre prefere tant qu'aucune voix n'a ete choisie (ancien reglage Femme / Homme)
function genrePrefere() {
  try { return localStorage.getItem(CLE_VOIX) === "homme" ? "homme" : "femme"; } catch { return "femme"; }
}
// Voix retenue, une par langue et par appareil
const cleLangue = (langue) => CLE_VOIX + ":" + normLang(langue).split("-")[0];
function voixRetenue(langue) {
  let uri = null;
  try { uri = localStorage.getItem(cleLangue(langue)); } catch { return null; }
  return uri ? voixDeLaLangue(langue).find((v) => v.voiceURI === uri) ?? null : null;
}
function retenirVoix(langue, uri) {
  try { localStorage.setItem(cleLangue(langue), uri); } catch { /* sans importance */ }
}

// Toutes les voix de l'appareil pour cette langue (tous les accents), l'accent demande d'abord
function voixDeLaLangue(langue) {
  const l = normLang(langue), base = l.split("-")[0];
  const rang = (v) => (normLang(v.lang) === l ? 0 : 1);
  return toutesLesVoix().filter((v) => normLang(v.lang).split("-")[0] === base)
    .sort((a, b) => rang(a) - rang(b) || String(a.name).localeCompare(String(b.name)));
}

// Voix a utiliser ; null = laisser l'appareil choisir
function trouverVoix(langue) {
  const retenue = voixRetenue(langue);
  if (retenue) return retenue;
  const choix = genrePrefere();
  const autre = choix === "femme" ? "homme" : "femme";
  return (chercherVoix(langue, choix) ?? chercherVoix(langue, autre))?.voix ?? null;
}

const PAYS = { "en-gb": "Royaume-Uni", "en-us": "États-Unis", "en-ie": "Irlande", "en-au": "Australie", "en-za": "Afrique du Sud", "en-in": "Inde", "en-ng": "Nigeria",
  "fr-fr": "France", "fr-ca": "Canada", "fr-be": "Belgique", "fr-ch": "Suisse", "es-es": "Espagne", "es-mx": "Mexique", "es-us": "États-Unis",
  "de-de": "Allemagne", "de-at": "Autriche", "de-ch": "Suisse", "it-it": "Italie", "el-gr": "Grèce" };

// Liste deroulante des voix proposees par le navigateur ; la voix choisie est retenue
export function creerChoixVoix(langue) {
  if (!oralDisponible() || !langue) return null;
  const boite = document.createElement("label");
  boite.className = "choix-voix ne-pas-imprimer";
  boite.innerHTML = "<span>Voix :</span>";
  const liste = document.createElement("select");
  boite.appendChild(liste);
  const dessiner = () => {
    const voix = voixDeLaLangue(langue);
    boite.hidden = voix.length < 2; // rien a choisir
    const actuelle = trouverVoix(langue)?.voiceURI;
    const vus = {};
    liste.replaceChildren(...voix.map((v) => {
      const pays = PAYS[normLang(v.lang)] ?? v.lang;
      let texte = String(v.name).includes(pays) ? v.name : v.name + " · " + pays; // Android met deja le pays dans le nom
      vus[texte] = (vus[texte] ?? 0) + 1;
      if (vus[texte] > 1) texte += " (" + vus[texte] + ")";
      return new Option(texte, v.voiceURI, false, v.voiceURI === actuelle);
    }));
  };
  liste.addEventListener("change", () => {
    retenirVoix(langue, liste.value);
    document.querySelectorAll(".choix-voix").forEach((x) => x.dispatchEvent(new Event("redessiner")));
  });
  boite.addEventListener("redessiner", dessiner);
  dessiner();
  // Certains navigateurs chargent leurs voix un peu plus tard
  window.speechSynthesis.addEventListener?.("voiceschanged", dessiner);
  return boite;
}

// ---- Ponctuation annoncee a voix haute (dictees) ---------------------------------------------
// Pour chaque langue : le mot dit pour chaque signe. Le signe d'ouverture et de fermeture
// (guillemets, parentheses) ont chacun leur mot. Une langue absente de la liste n'est pas annoncee.
const PONCTUATION_DITE = {
  fr: { ",": "virgule", ".": "point", ";": "point-virgule", ":": "deux-points", "!": "point d'exclamation", "?": "point d'interrogation", "…": "points de suspension",
    ouvrir: "ouvrez les guillemets", fermer: "fermez les guillemets", "(": "ouvrez la parenthèse", ")": "fermez la parenthèse", "-": "tiret", alinea: "à la ligne" },
  en: { ",": "comma", ".": "full stop", ";": "semicolon", ":": "colon", "!": "exclamation mark", "?": "question mark", "…": "ellipsis",
    ouvrir: "open quotes", fermer: "close quotes", "(": "open bracket", ")": "close bracket", "-": "dash", alinea: "new line" },
  es: { ",": "coma", ".": "punto", ";": "punto y coma", ":": "dos puntos", "!": "cierra exclamación", "?": "cierra interrogación", "¡": "abre exclamación", "¿": "abre interrogación", "…": "puntos suspensivos",
    ouvrir: "abre comillas", fermer: "cierra comillas", "(": "abre paréntesis", ")": "cierra paréntesis", "-": "guion", alinea: "punto y aparte" },
  de: { ",": "Komma", ".": "Punkt", ";": "Semikolon", ":": "Doppelpunkt", "!": "Ausrufezeichen", "?": "Fragezeichen", "…": "drei Punkte",
    ouvrir: "Anführungszeichen auf", fermer: "Anführungszeichen zu", "(": "Klammer auf", ")": "Klammer zu", "-": "Gedankenstrich", alinea: "neue Zeile" },
  it: { ",": "virgola", ".": "punto", ";": "punto e virgola", ":": "due punti", "!": "punto esclamativo", "?": "punto interrogativo", "…": "puntini di sospensione",
    ouvrir: "apri le virgolette", fermer: "chiudi le virgolette", "(": "apri parentesi", ")": "chiudi parentesi", "-": "trattino", alinea: "a capo" },
};

export const ponctuationAnnoncee = (langue) => !!PONCTUATION_DITE[String(langue ?? "").slice(0, 2).toLowerCase()];

// Texte d'une phrase de dictee tel qu'il doit etre lu : la ponctuation est dite a voix haute
// ("Bonjour, le monde." devient "Bonjour, virgule, le monde, point."). options.alinea : "à la ligne" en tete.
export function textePourLecture(texte, langue, options = {}) {
  const base = String(langue ?? "").slice(0, 2).toLowerCase();
  const dit = PONCTUATION_DITE[base];
  const propre = String(texte ?? "").replace(/\s+/g, " ").trim();
  if (!dit) return propre;
  const morceaux = options.alinea ? [dit.alinea[0].toUpperCase() + dit.alinea.slice(1)] : [];
  let mots = "";
  let guillemetOuvert = false;
  const vider = () => { if (mots.trim()) morceaux.push(mots.trim()); mots = ""; };
  const jetons = propre.replace(/\.{3}/g, "…").matchAll(/([\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*)|([^\s\p{L}\p{M}\p{N}])/gu);
  for (const j of jetons) {
    if (j[1] !== undefined) { mots += (mots ? " " : "") + j[1]; continue; }
    const c = j[2];
    let mot;
    if (c === "«" || c === "“" && base !== "de" || c === "„") mot = dit.ouvrir;
    else if (c === "»" || c === "”" || c === "“") mot = dit.fermer;
    else if (c === '"') { mot = guillemetOuvert ? dit.fermer : dit.ouvrir; guillemetOuvert = !guillemetOuvert; }
    else if (/[–—―]/.test(c)) mot = dit["-"];
    else mot = dit[c];
    if (!mot) continue; // apostrophe isolee et autres signes : on ne dit rien
    vider();
    morceaux.push(mot);
  }
  vider();
  return morceaux.length ? morceaux.join(", ") + "." : "";
}

// Lecture lente : groupes d'au plus 6 mots, coupes de preference aux virgules
function decouperLecture(texte) {
  const groupes = [];
  for (const partie of texte.split(/(?<=,)\s+/)) {
    const mots = partie.split(" ");
    for (let i = 0; i < mots.length; i += 6) groupes.push(mots.slice(i, i + 6).join(" "));
  }
  return groupes.filter((g) => g.trim());
}

let enCours = null;
let derniereFin = 0; // heure de la fin de la derniere lecture (pour reveiller le son si besoin)

export function arreter() {
  if (oralDisponible()) window.speechSynthesis.cancel();
  enCours = null;
}

// Message discret quand le son ne part pas (iPhone : interrupteur silencieux, volume, voix absente)
function signalerSilence() {
  let m = document.getElementById("msgSilence");
  if (!m) {
    m = document.createElement("div");
    m.id = "msgSilence";
    m.className = "ne-pas-imprimer";
    m.setAttribute("role", "status");
    m.textContent = "Pas de son ? Vérifiez que le téléphone n'est pas en mode silencieux (petit interrupteur sur le côté de l'iPhone) et que le volume est levé.";
    m.addEventListener("click", () => { m.hidden = true; });
    document.body.appendChild(m);
  }
  m.hidden = false;
  clearTimeout(signalerSilence.t);
  signalerSilence.t = setTimeout(() => { m.hidden = true; }, 9000);
}

// Lit un texte. options : { lent, fin } ; renvoie false si l'appareil ne sait pas lire.
// Sur iPhone : speak() doit partir directement du geste de l'utilisateur, et un cancel()
// immediatement suivi d'un speak() peut annuler la lecture : on n'annule que si necessaire.
export function lire(texte, langue, options = {}) {
  if (!oralDisponible() || !String(texte ?? "").trim()) return false;
  const synth = window.speechSynthesis;
  const occupe = synth.speaking || synth.pending;
  if (occupe) synth.cancel();
  if (synth.paused) synth.resume();
  const propre = String(texte).replace(/\s+/g, " ").trim();
  // Lecture normale : d'un seul tenant (un decoupage en mots hachait la phrase).
  // Lecture lente : par groupes de quelques mots, car certains navigateurs coupent net une phrase
  // lue tres lentement apres une quinzaine de secondes.
  const morceaux = options.lent ? decouperLecture(propre) : [propre];
  const enonces = morceaux.map((m, k) => {
    const u = new SpeechSynthesisUtterance(m);
    u.lang = langue;
    const voix = trouverVoix(langue);
    if (voix) { u.voice = voix; u.lang = String(voix.lang).replace("_", "-"); }
    u.rate = options.lent ? 0.2 : 0.9;
    u.volume = 1;
    return u;
  });
  const u = enonces[0];
  const derniere = enonces[enonces.length - 1];
  let demarre = false;
  u.onstart = () => { demarre = true; };
  derniere.onend = () => { enCours = null; derniereFin = Date.now(); if (options.fin) options.fin(); };
  enonces.forEach((x) => {
    x.onerror = (e) => {
      enCours = null;
      derniereFin = Date.now();
      if (options.fin) options.fin();
      if (e && e.error && !/canceled|interrupted/.test(e.error)) signalerSilence();
    };
  });
  enCours = derniere;
  const dire = () => {
    // Son endormi (premiere lecture, ou plus de 6 s de silence) : un murmure reveille la sortie audio,
    // sinon le debut du premier mot est avale
    if (Date.now() - derniereFin > 6000) {
      const reveil = new SpeechSynthesisUtterance("hm");
      reveil.lang = langue;
      const vr = trouverVoix(langue);
      if (vr) { reveil.voice = vr; reveil.lang = String(vr.lang).replace("_", "-"); }
      reveil.volume = 0.01;
      reveil.rate = 2;
      synth.speak(reveil);
    }
    enonces.forEach((x) => synth.speak(x));
  };
  // Apres un cancel(), iOS a besoin d'un court instant avant le speak() suivant
  if (occupe) setTimeout(dire, 120); else dire();
  setTimeout(() => { if (!demarre && enCours === derniere && !synth.speaking) signalerSilence(); }, 2500);
  return true;
}

// ---- Que faire d'un passage en italique ? ---------------------------------------------
// Les IA mettent parfois du francais en italique : on ne le lit pas avec une voix etrangere.
const MOTS_PAR_TORTUE = 4; // la tortue n'apparait qu'a partir de ce nombre de mots

const ACCENTS_FR = { en: /[àâçéèêëîïôùûœ]/i, de: /[àâçéèêëîïôùûœ]/i, es: /[àâçèêëîïôùûœ]/i, it: /[âçêëîïôûœ]/i };
const MOTS_FR = {
  commun: ["les", "des", "une", "aussi", "avec", "dans", "elle", "moins", "votre", "leur", "cette", "sont", "pas", "ou", "comparatif", "comparatifs", "superlatif", "superlatifs", "adjectif", "adjectifs", "adverbe", "adverbes", "verbe", "verbes"],
  en: ["plus", "le", "la", "un", "est", "et", "du", "au", "il", "je", "nous", "vous", "que", "qui"],
  de: ["plus", "le", "la", "un", "est", "et", "au", "il", "je", "nous", "vous", "que", "qui"],
  es: ["est", "et", "du", "au", "il", "je", "nous", "vous", "qui"],
  it: ["du", "au", "je", "nous", "vous"],
};

const motsDe = (texte) => String(texte ?? "").toLowerCase().match(/[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu) ?? [];

export function estFrancais(texte, langue) {
  const base = String(langue).slice(0, 2);
  if (base === "el") return !/[\u0370-\u03ff\u1f00-\u1fff]/.test(texte); // grec : sans lettre grecque, ce n'est pas du grec
  if (!ACCENTS_FR[base]) return false;
  if (ACCENTS_FR[base].test(texte)) return true;
  const liste = new Set([...MOTS_FR.commun, ...MOTS_FR[base]]);
  return motsDe(texte).some((m) => liste.has(m) || (base !== "it" && /^(l|d|qu)['’]/.test(m)));
}

export const meriteTortue = (texte) => motsDe(texte).length >= MOTS_PAR_TORTUE;

// Rend cliquables les exemples d'une lecon ou d'une fiche de langue, et propose
// d'ecouter un texte selectionne. racine : element ; libelle : nom de la matiere.
export function brancherEcoute(racine, libelle) {
  const langue = langueDeMatiere(libelle);
  if (!racine || !langue || !oralDisponible()) return;

  if (!document.querySelector(".choix-voix-lecon")) {
    const c = creerChoixVoix(langue);
    if (c) { c.classList.add("choix-voix-lecon"); racine.insertAdjacentElement("beforebegin", c); }
  }

  racine.querySelectorAll("em, .phrase-etrangere").forEach((el) => {
    if (!el.textContent.trim() || estFrancais(el.textContent, langue)) return;
    if (el.parentElement?.closest(".ecoutable")) return; // italique dans un italique : une seule icone, pour la phrase entiere
    el.classList.add("ecoutable");
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("title", "Appuyez pour écouter");
    const jouer = (lent = false) => { if (!lire(el.textContent, langue, { lent, fin: () => el.classList.remove("en-lecture") })) return; document.querySelectorAll(".en-lecture").forEach((x) => x.classList.remove("en-lecture")); el.classList.add("en-lecture"); };
    el.addEventListener("click", () => jouer(false));
    // Petite tortue juste apres une phrase assez longue : lecture lente
    if (meriteTortue(el.textContent) && !el.nextElementSibling?.classList?.contains("btn-lent")) {
      const t = document.createElement("button");
      t.type = "button";
      t.className = "btn-lent ne-pas-imprimer";
      t.textContent = "🐢";
      t.title = "Écouter lentement";
      t.setAttribute("aria-label", "Écouter lentement");
      t.addEventListener("click", (e) => { e.stopPropagation(); jouer(true); });
      el.insertAdjacentElement("afterend", t);
    }
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); jouer(); } });
  });

  // Bouton flottant : ecouter ce que l'eleve a selectionne
  let bouton = document.getElementById("btnEcouterSelection");
  if (!bouton) {
    bouton = document.createElement("button");
    bouton.id = "btnEcouterSelection";
    bouton.type = "button";
    bouton.className = "ne-pas-imprimer";
    bouton.textContent = "🔊 Écouter la sélection";
    bouton.hidden = true;
    document.body.appendChild(bouton);
    const lent = document.createElement("button");
    lent.id = "btnEcouterSelectionLent";
    lent.type = "button";
    lent.className = "ne-pas-imprimer";
    lent.textContent = "🐢 Lentement";
    lent.hidden = true;
    document.body.appendChild(lent);
    lent.addEventListener("mousedown", (e) => e.preventDefault());
    lent.addEventListener("click", () => {
      const t = String(window.getSelection() ?? "").trim();
      if (t) lire(t, bouton.dataset.langue, { lent: true });
    });
    bouton.addEventListener("mousedown", (e) => e.preventDefault());
    bouton.addEventListener("click", () => {
      const t = String(window.getSelection() ?? "").trim();
      if (t) lire(t, bouton.dataset.langue);
    });
  }
  bouton.dataset.langue = langue;
  const maj = () => {
    const sel = window.getSelection();
    const t = sel ? String(sel).trim() : "";
    const dedans = sel && sel.rangeCount && racine.contains(sel.getRangeAt(0).commonAncestorContainer);
    bouton.hidden = !(t.length > 1 && dedans);
    const l = document.getElementById("btnEcouterSelectionLent");
    if (l) l.hidden = bouton.hidden;
  };
  document.addEventListener("selectionchange", maj);
}
