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

export function arreter() {
  if (oralDisponible()) window.speechSynthesis.cancel();
  enCours = null;
}

// Lit un texte. options : { lent, fin } ; renvoie false si l'appareil ne sait pas lire.
export function lire(texte, langue, options = {}) {
  if (!oralDisponible() || !String(texte ?? "").trim()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(String(texte).replace(/\s+/g, " ").trim());
  u.lang = langue;
  u.rate = options.lent ? 0.6 : 0.9;
  u.onend = u.onerror = () => { enCours = null; if (options.fin) options.fin(); };
  enCours = u;
  synth.speak(u);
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
    const jouer = () => { if (!lire(el.textContent, langue, { fin: () => el.classList.remove("en-lecture") })) return; document.querySelectorAll(".en-lecture").forEach((x) => x.classList.remove("en-lecture")); el.classList.add("en-lecture"); };
    el.addEventListener("click", jouer);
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
  };
  document.addEventListener("selectionchange", maj);
}
