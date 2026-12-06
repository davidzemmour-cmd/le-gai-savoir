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
  // Lecture lente : certaines voix de l'iPhone ignorent la vitesse ; on decoupe donc en petits
  // groupes de mots, dits separement (pause entre chaque) a vitesse reduite
  const morceaux = [];
  if (options.lent) {
    const mots = propre.split(" ");
    for (let k = 0; k < mots.length; k += 2) morceaux.push(mots.slice(k, k + 2).join(" "));
  } else morceaux.push(propre);
  const enonces = morceaux.map((m, k) => {
    const u = new SpeechSynthesisUtterance(k === 0 ? ", , " + m : m);
    u.lang = langue;
    u.rate = options.lent ? 0.45 : 0.9;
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

// Rend cliquables les exemples d'une lecon ou d'une fiche de langue, et propose
// d'ecouter un texte selectionne. racine : element ; libelle : nom de la matiere.
export function brancherEcoute(racine, libelle) {
  const langue = langueDeMatiere(libelle);
  if (!racine || !langue || !oralDisponible()) return;

  racine.querySelectorAll("em, .phrase-etrangere").forEach((el) => {
    if (!el.textContent.trim()) return;
    el.classList.add("ecoutable");
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("title", "Appuyez pour écouter");
    const jouer = (lent = false) => { if (!lire(el.textContent, langue, { lent, fin: () => el.classList.remove("en-lecture") })) return; document.querySelectorAll(".en-lecture").forEach((x) => x.classList.remove("en-lecture")); el.classList.add("en-lecture"); };
    el.addEventListener("click", () => jouer(false));
    // Petite tortue juste apres la phrase : lecture lente
    if (!el.nextElementSibling?.classList?.contains("btn-lent")) {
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
