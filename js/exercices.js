// =====================================================================
// Le Gai Savoir - exercices structures d'un controle
// Types : tableau (a completer), trous (texte a trous), appariement, classement.
//
// Pour chaque exercice :
//   donnees        (visible de l'eleve)  la structure : grille, texte, elements
//   bonne_reponse  (texte JSON, cache)   la solution + "texte" (corrige lisible)
//   reponse        (texte JSON)          ce que l'eleve a saisi
//
// Formats :
//   tableau      donnees {colonnes:[...], etiquettes:[...]|absent, cases:[[null|"texte"]]}
//                (null = case a remplir)      reponse {cases:[["..."]]}
//                solution {cases:[["..."|["a","b"]]], texte}
//   trous        donnees {texte:"... {1} ... {2}", banque:[...]|absent}
//                reponse {"1":"...","2":"..."}  solution {reponses:{"1":"..."|[...]}, texte}
//   appariement  donnees {gauche:[{id,texte}], droite:[{id,texte}]}
//                reponse {idGauche: idDroite}   solution {paires:{idGauche:idDroite}, texte}
//   probleme     donnees {parties:[{id,consigne,mode:"nombre"|"duree"|"choix",unite?,options?,points}]}
//                reponse {idPartie: "texte" | {h,min}}   solution {parties:{idPartie: nombre|minutes|"option"}, texte}
//   classement   donnees {elements:[{id,texte}]} (melanges)
//                reponse {ordre:[id,...]}       solution {ordre:[id,...], texte}
// =====================================================================

import { echapper } from "./outils.js";
import { lire as lireTexte, arreter, oralDisponible, langueDictee, creerChoixVoix } from "./oral.js";

export const TYPES_STRUCTURES = ["tableau", "trous", "appariement", "classement", "probleme", "dictee"];
export const estStructure = (q) => TYPES_STRUCTURES.includes(q.type);

export function libelleType(type) {
  return { tableau: "Tableau à compléter", trous: "Texte à trous", appariement: "À relier", classement: "À classer", probleme: "Problème", dictee: "Dictée" }[type] ?? "";
}

// ---------- outils ----------

function lire(valeur) {
  if (valeur && typeof valeur === "object") return valeur;
  try { return JSON.parse(String(valeur ?? "")); } catch (e) { return null; }
}

const premier = (v) => (Array.isArray(v) ? v[0] : v);
const lettre = (i) => String.fromCharCode(65 + i);

// Meme comparaison que le serveur (corriger-controle) : casse, espaces, apostrophes, virgule decimale
function norm(texte) {
  return String(texte ?? "").toLowerCase().replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, " ").trim().replace(/(\d),(\d)/g, "$1.$2");
}
function accepte(attendu, donne) {
  const liste = Array.isArray(attendu) ? attendu : [attendu];
  return liste.some((a) => norm(a) === norm(donne));
}

// 1 = exact, 0,5 = juste a l'accent pres (sanction mesuree), 0 = faux. Meme regle que le serveur.
function sansAccents(t) { return String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
// Orthographe severe en francais uniquement : un accent oublie = faux. Ailleurs (langues comprises) : demi-point.
let orthoStricte = false;
let langueOrale = null;
export function definirOrthographe(libelleMatiere) {
  langueOrale = langueDictee(libelleMatiere);
  orthoStricte = /fran[cç]ais/i.test(String(libelleMatiere ?? ""));
}
function noteCase(attendu, donne) {
  const d = norm(donne);
  if (d === "") return 0;
  let meilleur = 0;
  for (const a of Array.isArray(attendu) ? attendu : [attendu]) {
    const n = norm(a);
    if (n === d) return 1;
    if (!orthoStricte && sansAccents(n) === sansAccents(d)) meilleur = 0.5;
  }
  return meilleur;
}
const classeNote = (n) => (n === 1 ? "ok" : n > 0 ? "presque" : "ko");

// Note d'une phrase de dictee, meme regle que le serveur : mot a mot, ponctuation et casse ignorees,
// mot juste a l'accent pres = 0,5 (sauf en francais), mots en trop penalises
function motsDictee(t) {
  return String(t ?? "").toLowerCase().replace(/[’‘`´]/g, "'").replace(/[.,;:!?¿¡"«»()[\]…–—]/g, " ")
    .split(/\s+/).map((m) => m.replace(/^'+|'+$/g, "")).filter((m) => m !== "");
}
function noteDictee(attendu, donne) {
  let meilleur = 0;
  for (const v of Array.isArray(attendu) ? attendu : [attendu]) {
    const a = motsDictee(v), b = motsDictee(donne);
    if (!a.length || !b.length) continue;
    const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      const m = a[i - 1] === b[j - 1] ? 1 : (!orthoStricte && sansAccents(a[i - 1]) === sansAccents(b[j - 1]) ? 0.5 : 0);
      t[i][j] = Math.max(t[i - 1][j], t[i][j - 1], t[i - 1][j - 1] + m);
    }
    meilleur = Math.max(meilleur, t[a.length][b.length] / Math.max(a.length, b.length));
  }
  return meilleur;
}

function aDesValeurs(v) {
  if (v == null) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (typeof v === "number") return true;
  if (Array.isArray(v)) return v.some(aDesValeurs);
  if (typeof v === "object") return Object.values(v).some(aDesValeurs);
  return false;
}

export function estVide(valeur) { return !String(valeur ?? "").trim(); }

function textePar(liste, id) {
  const x = (liste ?? []).find((e) => String(e.id) === String(id));
  return x ? x.texte : "";
}

// ---- probleme a etapes : memes regles que le serveur (corriger-controle) ----
function lireNombre(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = String(v ?? "").replace(/\s/g, "").replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}
function lireMinutes(v) {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    if (String(v.h ?? "").trim() === "" && String(v.min ?? "").trim() === "") return null;
    return (lireNombre(v.h) ?? 0) * 60 + (lireNombre(v.min) ?? 0);
  }
  if (typeof v === "number") return v;
  const t = String(v ?? "").toLowerCase().replace(/\s/g, "");
  const m = t.match(/^(\d+)h(\d+)?(min)?$/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : lireNombre(t);
}
function partieJuste(p, attendu, donne) {
  if (attendu === undefined || attendu === null) return false;
  const liste = Array.isArray(attendu) ? attendu : [attendu];
  if (p.mode === "nombre") {
    const n = lireNombre(donne);
    return n !== null && liste.some((a) => { const v = lireNombre(a); return v !== null && Math.abs(n - v) <= Math.max(0.011, Math.abs(v) * 0.0005); });
  }
  if (p.mode === "duree") {
    const n = lireMinutes(donne);
    return n !== null && liste.some((a) => lireMinutes(a) === n);
  }
  return accepte(liste, donne);
}
function formatNombre(v) { return String(Math.round(v * 1e6) / 1e6).replace(".", ","); }
function formatDuree(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return (h ? h + " h" : "") + (h && m ? " " : "") + (m || !h ? m + " min" : "");
}
// Reponse (eleve ou solution) mise en texte lisible
function texteReponse(p, v) {
  const x = premier(v);
  if (x === undefined || x === null || x === "") return "";
  if (p.mode === "duree") { const n = lireMinutes(v && !Array.isArray(v) ? v : x); return n === null ? "" : formatDuree(n); }
  if (p.mode === "nombre") { const n = lireNombre(x); return n === null ? String(x) : formatNombre(n) + (p.unite ? " " + p.unite : ""); }
  return String(x);
}
const pointsPartie = (p) => (Number(p.points) > 0 ? " <span class=\"pts-partie\">(" + formatNombre(Number(p.points)) + " pt" + (Number(p.points) > 1 ? "s" : "") + ")</span>" : "");

// ---------------------------------------------------------------------
// Saisie a l'ecran
// ---------------------------------------------------------------------

export function htmlSaisie(q, brouillon) {
  const d = lire(q.donnees);
  if (!d) return '<p class="aide">Cet exercice est illisible.</p>';
  const saved = lire(brouillon) ?? {};
  const id = echapper(q.id);

  if (q.type === "tableau") {
    const cols = d.colonnes ?? [];
    const lignes = (d.cases ?? []).map((ligne, i) =>
      "<tr>" + (d.etiquettes ? '<th scope="row">' + echapper(d.etiquettes[i] ?? "") + "</th>" : "") +
      ligne.map((c, j) => c === null
        ? '<td class="a-remplir"' + etiquetteCol(cols, j) + '><input type="text" class="case-saisie" data-i="' + i + '" data-j="' + j +
          '" value="' + echapper(saved.cases?.[i]?.[j] ?? "") + '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Ligne ' +
          (i + 1) + ", colonne " + echapper(cols[j] ?? j + 1) + '"></td>'
        : '<td class="donnee"' + etiquetteCol(cols, j) + ">" + echapper(c) + "</td>").join("") + "</tr>").join("");
    return '<div class="exo exo-tableau" data-exo="' + id + '"><div class="defilement"><table class="tableau-exo' + classeEmpile(d) + '"><thead><tr>' +
      (d.etiquettes ? "<th></th>" : "") + cols.map((c) => "<th>" + echapper(c) + "</th>").join("") +
      "</tr></thead><tbody>" + lignes + "</tbody></table></div></div>";
  }

  if (q.type === "trous") {
    return '<div class="exo exo-trous" data-exo="' + id + '">' + banqueHtml(d) +
      '<div class="texte-trous">' + trousHtml(d.texte, (k) =>
        '<input type="text" class="trou-saisie" style="width:' + largeurTrou(d) + 'ch" data-k="' + k + '" value="' + echapper(saved[k] ?? "") +
        '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Trou ' + k + '">') + "</div></div>";
  }

  if (q.type === "appariement") {
    const droite = d.droite ?? [];
    return '<div class="exo exo-appariement" data-exo="' + id + '">' +
      '<ol class="propositions" type="A">' + droite.map((x, i) =>
        '<li><span class="lettre">' + lettre(i) + "</span> " + echapper(x.texte) + "</li>").join("") + "</ol>" +
      (d.gauche ?? []).map((g, n) =>
        '<div class="ligne-appar"><span class="gauche"><b>' + (n + 1) + ".</b> " + echapper(g.texte) + "</span>" +
        '<select class="choix-appar" data-g="' + echapper(g.id) + '" aria-label="Choix pour ' + (n + 1) + '"><option value="">—</option>' +
        droite.map((x, i) => '<option value="' + echapper(x.id) + '"' + (String(saved[g.id] ?? "") === String(x.id) ? " selected" : "") +
          ">" + lettre(i) + "</option>").join("") + "</select></div>").join("") + "</div>";
  }

  if (q.type === "dictee") {
    const possible = oralDisponible() && langueOrale;
    return '<div class="exo exo-dictee" data-exo="' + id + '" data-langue="' + echapper(langueOrale ?? "") + '">' +
      (possible ? '<p class="aide">Appuyez sur « Écouter », puis écrivez la phrase exactement comme vous l\'entendez. Vous pouvez la réécouter.</p>'
        : '<p class="aide">Cet appareil ne sait pas lire à voix haute : demandez à un parent de vous dicter les phrases.</p>') +
      '<ol class="parties">' + (d.phrases ?? []).map((p, n) =>
        '<li class="partie"><div class="boutons-dictee">' + (possible
          ? '<button type="button" class="btn-ecoute" data-audio="' + echapper(p.audio) + '">🔊 Écouter</button>' +
            '<button type="button" class="btn-ecoute lent" data-audio="' + echapper(p.audio) + '" data-lent="1">🐢 Lentement</button>'
          : "") + "</div>" +
        '<textarea class="dictee-saisie" rows="2" data-p="' + echapper(p.id) + '" aria-label="Phrase ' + (n + 1) + '" autocomplete="off" autocapitalize="off" spellcheck="false">' +
        echapper(saved[p.id] ?? "") + "</textarea></li>").join("") + "</ol></div>";
  }

  if (q.type === "probleme") {
    return '<div class="exo exo-probleme" data-exo="' + id + '"><ol class="parties">' + (d.parties ?? []).map((p) => {
      const v = saved[p.id];
      let champ = "";
      if (p.mode === "duree") {
        champ = '<span class="champ-duree"><input type="text" inputmode="numeric" class="part-saisie" data-p="' + echapper(p.id) + '" data-champ="h" value="' + echapper(v?.h ?? "") +
          '" aria-label="Heures" autocomplete="off"> h <input type="text" inputmode="numeric" class="part-saisie" data-p="' + echapper(p.id) + '" data-champ="min" value="' + echapper(v?.min ?? "") +
          '" aria-label="Minutes" autocomplete="off"> min</span>';
      } else if (p.mode === "choix") {
        champ = '<select class="part-saisie" data-p="' + echapper(p.id) + '" aria-label="Votre choix"><option value="">—</option>' + (p.options ?? []).map((o) =>
          '<option value="' + echapper(o) + '"' + (String(v ?? "") === String(o) ? " selected" : "") + ">" + echapper(o) + "</option>").join("") + "</select>";
      } else {
        champ = '<span class="champ-nombre"><input type="text" inputmode="decimal" class="part-saisie" data-p="' + echapper(p.id) + '" value="' + echapper(v ?? "") +
          '" aria-label="Votre réponse" autocomplete="off" autocapitalize="off" spellcheck="false">' + (p.unite ? ' <span class="unite">' + echapper(p.unite) + "</span>" : "") + "</span>";
      }
      return '<li class="partie"><div class="consigne-partie">' + echapper(p.consigne) + pointsPartie(p) + "</div>" + champ + "</li>";
    }).join("") + "</ol></div>";
  }

  if (q.type === "classement") {
    let elements = [...(d.elements ?? [])];
    const touche = Array.isArray(saved.ordre) && saved.ordre.length === elements.length;
    if (touche) elements = saved.ordre.map((i) => elements.find((e) => String(e.id) === String(i))).filter(Boolean);
    return '<div class="exo exo-classement" data-exo="' + id + '" data-touche="' + (touche ? "1" : "0") + '">' +
      '<p class="aide">Classez ces éléments avec les flèches, du premier au dernier.</p>' +
      '<ol class="liste-classement">' + elements.map((e, i) =>
        '<li data-id="' + echapper(e.id) + '"><span class="rang">' + (i + 1) + '</span><span class="texte">' + echapper(e.texte) + "</span>" +
        '<span class="fleches"><button type="button" data-sens="-1" aria-label="Monter">▲</button>' +
        '<button type="button" data-sens="1" aria-label="Descendre">▼</button></span></li>').join("") + "</ol></div>";
  }
  return "";
}

// Branche les fleches du classement ; renvoie rien. A appeler apres l'insertion du HTML.
export function brancherExercices(racine, lectureSeule = false) {
  if (!racine) return;
  racine.querySelectorAll(".exo-dictee").forEach((bloc) => {
    if (!lectureSeule && bloc.dataset.langue && !bloc.querySelector(".choix-voix")) {
      const c = creerChoixVoix(bloc.dataset.langue);
      if (c) bloc.insertBefore(c, bloc.querySelector("ol"));
    }
    bloc.querySelectorAll(".btn-ecoute").forEach((b) => {
      if (lectureSeule) { b.disabled = true; return; }
      b.addEventListener("click", () => lireTexte(b.dataset.audio, bloc.dataset.langue, { lent: b.dataset.lent === "1" }));
    });
  });
  racine.querySelectorAll(".exo-classement").forEach((bloc) => {
    const liste = bloc.querySelector(".liste-classement");
    const numeroter = () => liste.querySelectorAll("li").forEach((li, i) => { li.querySelector(".rang").textContent = i + 1; });
    bloc.querySelectorAll("button[data-sens]").forEach((b) => {
      if (lectureSeule) { b.disabled = true; return; }
      b.addEventListener("click", () => {
        const li = b.closest("li");
        const sens = Number(b.dataset.sens);
        if (sens < 0 && li.previousElementSibling) liste.insertBefore(li, li.previousElementSibling);
        else if (sens > 0 && li.nextElementSibling) liste.insertBefore(li.nextElementSibling, li);
        else return;
        bloc.dataset.touche = "1";
        numeroter();
        bloc.dispatchEvent(new Event("change", { bubbles: true }));
        b.focus();
      });
    });
  });
}

// Reponse de l'eleve en texte JSON ("" si rien n'a ete saisi)
export function lireSaisie(q) {
  const bloc = document.querySelector('[data-exo="' + CSS.escape(q.id) + '"]');
  if (!bloc) return "";
  const d = lire(q.donnees) ?? {};
  let rep = null;

  if (q.type === "tableau") {
    const cases = (d.cases ?? []).map((ligne) => ligne.map(() => ""));
    bloc.querySelectorAll(".case-saisie").forEach((inp) => { cases[Number(inp.dataset.i)][Number(inp.dataset.j)] = inp.value.trim(); });
    rep = { cases };
  } else if (q.type === "trous") {
    rep = {};
    bloc.querySelectorAll(".trou-saisie").forEach((inp) => { rep[inp.dataset.k] = inp.value.trim(); });
  } else if (q.type === "appariement") {
    rep = {};
    bloc.querySelectorAll("select[data-g]").forEach((s) => { rep[s.dataset.g] = s.value; });
  } else if (q.type === "dictee") {
    rep = {};
    bloc.querySelectorAll(".dictee-saisie").forEach((t) => { rep[t.dataset.p] = t.value.trim(); });
  } else if (q.type === "probleme") {
    rep = {};
    bloc.querySelectorAll(".part-saisie").forEach((el) => {
      const pid = el.dataset.p;
      if (el.dataset.champ) { rep[pid] = rep[pid] ?? { h: "", min: "" }; rep[pid][el.dataset.champ] = el.value.trim(); }
      else rep[pid] = el.value.trim();
    });
  } else if (q.type === "classement") {
    if (bloc.dataset.touche !== "1") return "";
    rep = { ordre: [...bloc.querySelectorAll(".liste-classement li")].map((li) => li.dataset.id) };
    return JSON.stringify(rep);
  }
  return aDesValeurs(rep) ? JSON.stringify(rep) : "";
}

// ---------------------------------------------------------------------
// Copie papier vierge
// ---------------------------------------------------------------------

export function htmlPapier(q) {
  const d = lire(q.donnees);
  if (!d) return "";

  if (q.type === "tableau") {
    const cols = d.colonnes ?? [];
    return '<table class="tableau-papier"><thead><tr>' + (d.etiquettes ? "<th></th>" : "") +
      cols.map((c) => "<th>" + echapper(c) + "</th>").join("") + "</tr></thead><tbody>" +
      (d.cases ?? []).map((ligne, i) => "<tr>" + (d.etiquettes ? "<th>" + echapper(d.etiquettes[i] ?? "") + "</th>" : "") +
        ligne.map((c) => c === null ? '<td class="case-papier"></td>' : "<td>" + echapper(c) + "</td>").join("") + "</tr>").join("") +
      "</tbody></table>";
  }
  if (q.type === "trous") {
    return banqueHtml(d) + '<div class="texte-trous texte-trous-papier">' + trousHtml(d.texte, () => '<span class="trou-papier"></span>') + "</div>";
  }
  if (q.type === "appariement") {
    return '<div class="appar-papier"><div class="col-gauche">' + (d.gauche ?? []).map((g, n) =>
      '<div class="ligne-papier"><b>' + (n + 1) + ".</b> " + echapper(g.texte) + ' <span class="boite-lettre"></span></div>').join("") +
      '</div><ol class="propositions" type="A">' + (d.droite ?? []).map((x, i) =>
        '<li><span class="lettre">' + lettre(i) + "</span> " + echapper(x.texte) + "</li>").join("") +
      '</ol></div><p class="aide">Écrivez dans chaque case la lettre qui correspond.</p>';
  }
  if (q.type === "dictee") {
    return '<p class="aide">Un parent lit chaque phrase à voix haute (deux fois). Écrivez-la exactement comme vous l\'entendez.</p><ol class="parties parties-papier">' +
      (d.phrases ?? []).map(() => '<li class="partie"><div class="ligne-dictee"></div><div class="ligne-dictee"></div></li>').join("") + "</ol>";
  }
  if (q.type === "probleme") {
    return '<ol class="parties parties-papier">' + (d.parties ?? []).map((p) => {
      let zone = "";
      if (p.mode === "duree") zone = '<span class="ligne-reponse">Réponse : <span class="trou-papier trou-court"></span> h <span class="trou-papier trou-court"></span> min</span>';
      else if (p.mode === "choix") zone = '<span class="ligne-reponse">' + (p.options ?? []).map((o) => '<span class="option-papier"><span class="boite-lettre"></span> ' + echapper(o) + "</span>").join(" ") + "</span>";
      else zone = '<span class="ligne-reponse">Réponse : <span class="trou-papier trou-long"></span> ' + echapper(p.unite ?? "") + "</span>";
      return '<li class="partie"><div class="consigne-partie">' + echapper(p.consigne) + pointsPartie(p) + "</div>" + zone +
        '<div class="zone-calcul">Calculs :</div></li>';
    }).join("") + "</ol>";
  }
  if (q.type === "classement") {
    const els = d.elements ?? [];
    return '<ol class="propositions" type="A">' + els.map((e, i) => '<li><span class="lettre">' + lettre(i) + "</span> " + echapper(e.texte) + "</li>").join("") +
      '</ol><p class="ordre-papier">Ordre (écrivez les lettres) : ' + els.map(() => '<span class="boite-lettre"></span>').join(" ") + "</p>";
  }
  return "";
}

// ---------------------------------------------------------------------
// Copie corrigee : reponse de l'eleve (colorée) et corrigé
// ---------------------------------------------------------------------

function pasDeReponse() { return "<i>pas de réponse</i>"; }

// Colore chaque mot ecrit : juste, juste a l'accent pres, faux (meme alignement que la note)
function motsColores(attendu, donne) {
  const a = motsDictee(premier(attendu));
  const ecrits = String(donne).trim().split(/\s+/).map((brut) => ({ brut, mot: motsDictee(brut).join(" ") }));
  const utiles = ecrits.filter((x) => x.mot);
  const vaut = (x, y) => x === y ? 1 : (!orthoStricte && sansAccents(x) === sansAccents(y) ? 0.5 : 0);
  const t = Array.from({ length: a.length + 1 }, () => new Array(utiles.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= utiles.length; j++) {
    t[i][j] = Math.max(t[i - 1][j], t[i][j - 1], t[i - 1][j - 1] + vaut(a[i - 1], utiles[j - 1].mot));
  }
  utiles.forEach((x) => { x.classe = "ko"; });
  for (let i = a.length, j = utiles.length; i > 0 && j > 0;) {
    const v = vaut(a[i - 1], utiles[j - 1].mot);
    if (v > 0 && t[i][j] === t[i - 1][j - 1] + v) { utiles[j - 1].classe = v === 1 ? "ok" : "presque"; i--; j--; }
    else if (t[i][j] === t[i - 1][j]) i--;
    else j--;
  }
  return ecrits.map((x) => x.classe && x.classe !== "ok" ? '<span class="mot-rendu ' + x.classe + '">' + echapper(x.brut) + "</span>" : echapper(x.brut)).join(" ");
}

function boutonsPhrase(p) {
  if (!oralDisponible() || !langueOrale) return "";
  const commun = '<button type="button" class="btn-ecoute petit" data-audio="' + echapper(p.audio) + '" data-langue="' + echapper(langueOrale) + '"';
  return ' <span class="ecoute-phrase">' + commun + ' aria-label="Écouter">🔊</button>' + commun + ' data-lent="1" aria-label="Écouter lentement">🐢</button></span>';
}

// Dictee corrigee : chaque phrase ecrite, suivie de la phrase juste
function dicteeRendue(q) {
  const d = lire(q.donnees) ?? {};
  const sol = lire(q.bonne_reponse);
  const rep = lire(q.reponse_donnee) ?? {};
  return '<div class="exo-rendu copie-dictee"><ol class="parties">' + (d.phrases ?? []).map((p) => {
    const donne = String(rep[p.id] ?? "").trim();
    const attendu = sol?.phrases ? premier(sol.phrases[p.id]) || p.audio : "";
    return '<li class="partie"><div class="phrase-ecrite">' +
      (!donne ? "<i>pas de réponse</i>" : attendu ? motsColores(attendu, donne) : echapper(donne)) + "</div>" +
      (attendu ? '<div class="phrase-juste"><b class="reponse-juste">' + echapper(attendu) + "</b>" + boutonsPhrase(p) + "</div>" : "") + "</li>";
  }).join("") + "</ol></div>";
}

export function htmlReponseEleve(q) {
  if (q.type === "dictee") return dicteeRendue(q);
  const brute = q.reponse_donnee;
  const rep = lire(brute);
  if (!rep || typeof rep !== "object") {
    return String(brute ?? "").trim() ? '<div class="exo-rendu">' + echapper(brute) + "</div>" : pasDeReponse();
  }
  if (!aDesValeurs(rep)) return pasDeReponse();
  const d = lire(q.donnees) ?? {};
  const sol = lire(q.bonne_reponse); // absent quand le corrige n'est plus lisible

  if (q.type === "tableau") {
    return '<div class="exo-rendu">' + tableauRendu(d, (i, j) => {
      const donne = rep.cases?.[i]?.[j] ?? "";
      const attendu = sol?.cases?.[i]?.[j];
      const classe = sol ? classeNote(noteCase(attendu ?? "", donne)) : "";
      return { texte: donne === "" ? "·" : donne, classe };
    }) + "</div>";
  }
  if (q.type === "trous") {
    return '<div class="exo-rendu texte-trous">' + trousHtml(d.texte, (k) => {
      const donne = rep[k] ?? "";
      const classe = sol?.reponses ? classeNote(noteCase(sol.reponses[k] ?? "", donne)) : "";
      return '<span class="mot-rendu ' + classe + '">' + (donne ? echapper(donne) : "…") + "</span>";
    }) + "</div>";
  }
  if (q.type === "appariement") {
    return '<div class="exo-rendu">' + (d.gauche ?? []).map((g, n) => {
      const choix = rep[g.id] ?? "";
      const classe = sol?.paires ? (String(sol.paires[g.id]) === String(choix) && choix !== "" ? "ok" : "ko") : "";
      const i = (d.droite ?? []).findIndex((x) => String(x.id) === String(choix));
      return '<div class="ligne-rendu ' + classe + '"><b>' + (n + 1) + ".</b> " + echapper(g.texte) + " → " +
        (i >= 0 ? "<b>" + lettre(i) + ".</b> " + echapper(d.droite[i].texte) : "<i>pas de choix</i>") + "</div>";
    }).join("") + "</div>";
  }
  if (q.type === "probleme") {
    return '<div class="exo-rendu"><ol class="parties">' + (d.parties ?? []).map((p) => {
      const donne = rep[p.id];
      const vide = p.mode === "duree" ? lireMinutes(donne) === null : String(donne ?? "").trim() === "";
      const classe = sol?.parties ? (!vide && partieJuste(p, sol.parties[p.id], donne) ? "ok" : "ko") : "";
      const txt = vide ? "<i>pas de réponse</i>" : echapper(p.mode === "duree" ? formatDuree(lireMinutes(donne)) : String(donne) + (p.mode === "nombre" && p.unite ? " " + p.unite : ""));
      return '<li class="partie ligne-rendu ' + classe + '"><div class="consigne-partie">' + echapper(p.consigne) + "</div><b>" + txt + "</b></li>";
    }).join("") + "</ol></div>";
  }
  if (q.type === "classement") {
    const ordre = Array.isArray(rep.ordre) ? rep.ordre : [];
    return '<div class="exo-rendu"><ol class="liste-rendu">' + ordre.map((id, i) => {
      const classe = sol?.ordre ? (String(sol.ordre[i]) === String(id) ? "ok" : "ko") : "";
      return '<li class="' + classe + '">' + echapper(textePar(d.elements, id)) + "</li>";
    }).join("") + "</ol></div>";
  }
  return "";
}

export function htmlCorrige(q) {
  const d = lire(q.donnees) ?? {};
  const sol = lire(q.bonne_reponse);
  if (!sol) return '<div class="corrige-ligne">Corrigé indisponible.</div>';
  let corps = "";

  if (q.type === "tableau") {
    corps = tableauRendu(d, (i, j) => ({ texte: premier(sol.cases?.[i]?.[j]) || "·", classe: "ok" }));
  } else if (q.type === "trous") {
    corps = '<div class="texte-trous">' + trousHtml(d.texte, (k) => '<span class="mot-rendu ok">' + echapper(premier(sol.reponses?.[k]) ?? "") + "</span>") + "</div>";
  } else if (q.type === "appariement") {
    corps = (d.gauche ?? []).map((g, n) => {
      const i = (d.droite ?? []).findIndex((x) => String(x.id) === String(sol.paires?.[g.id]));
      return '<div class="corrige-ligne"><b>' + (n + 1) + ".</b> " + echapper(g.texte) + " → " +
        (i >= 0 ? "<b>" + lettre(i) + ".</b> " + echapper(d.droite[i].texte) : "") + "</div>";
    }).join("");
  } else if (q.type === "dictee") {
    const ecoute = oralDisponible() && langueOrale;
    corps = '<ol class="parties">' + (d.phrases ?? []).map((p) => '<li class="partie"><b class="reponse-juste">' +
      echapper(premier(sol.phrases?.[p.id]) || p.audio) + "</b>" + (ecoute
        ? ' <button type="button" class="btn-ecoute petit" data-audio="' + echapper(p.audio) + '" data-langue="' + echapper(langueOrale) + '">🔊</button>' +
          ' <button type="button" class="btn-ecoute petit" data-audio="' + echapper(p.audio) + '" data-langue="' + echapper(langueOrale) + '" data-lent="1">🐢</button>'
        : "") + "</li>").join("") + "</ol>";
  } else if (q.type === "probleme") {
    corps = '<ol class="parties">' + (d.parties ?? []).map((p) =>
      '<li class="partie"><div class="consigne-partie">' + echapper(p.consigne) + '</div><b class="reponse-juste">' +
      echapper(texteReponse(p, sol.parties?.[p.id])) + "</b></li>").join("") + "</ol>";
  } else if (q.type === "classement") {
    corps = '<ol class="liste-rendu">' + (sol.ordre ?? []).map((id) => "<li>" + echapper(textePar(d.elements, id)) + "</li>").join("") + "</ol>";
  }
  return '<div class="corrige-entete">Corrigé</div>' + corps +
    (sol.texte && q.type !== "dictee" ? '<div class="corrige-ligne explication">' + echapper(sol.texte) + "</div>" : "");
}

// Texte brut du corrige (cartes de revision, par exemple)
export function texteCorrige(q) {
  const sol = lire(q.bonne_reponse);
  return sol && sol.texte ? String(sol.texte) : "";
}

// ---------- morceaux communs ----------

function banqueHtml(d) {
  const mots = Array.isArray(d.banque) ? d.banque : [];
  return mots.length ? '<p class="banque"><b>Mots à placer :</b> ' + mots.map((m) => "<span>" + echapper(m) + "</span>").join("") + "</p>" : "";
}

// Largeur d'un trou (en caracteres) : au moins celle du plus long mot de la banque, sinon une largeur confortable
function largeurTrou(d) {
  const banque = Array.isArray(d.banque) ? d.banque : [];
  const plus = banque.reduce((m, x) => Math.max(m, String(x).length), 0);
  return Math.min(30, Math.max(12, plus + 4));
}

// Remplace {1}, {2}... dans le texte par ce que renvoie fabrique(numero)
function trousHtml(texte, fabrique) {
  return String(texte ?? "").split(/\{(\d+)\}/).map((morceau, i) => (i % 2 === 1 ? fabrique(morceau) : echapper(morceau))).join("");
}

// Sur telephone, un tableau qui risque de deborder (3 colonnes ou plus avec du texte un peu long,
// ou beaucoup de colonnes) est empile : une carte par ligne
function classeEmpile(d) {
  const cols = d.colonnes ?? [];
  const nbCol = cols.length + (d.etiquettes ? 1 : 0);
  const textes = [...cols, ...(d.cases ?? []).flat().filter((c) => c !== null)];
  const long = textes.some((t) => String(t).length > 6);
  return (nbCol >= 3 && long) || nbCol >= 9 ? " empile" : "";
}
const etiquetteCol = (cols, j) => ' data-label="' + echapper(cols[j] ?? "") + '"';

// Tableau en lecture seule ; cellule(i, j) -> { texte, classe } pour les cases a remplir
function tableauRendu(d, cellule) {
  const cols = d.colonnes ?? [];
  return '<div class="defilement"><table class="tableau-exo rendu' + classeEmpile(d) + '"><thead><tr>' + (d.etiquettes ? "<th></th>" : "") +
    cols.map((c) => "<th>" + echapper(c) + "</th>").join("") + "</tr></thead><tbody>" +
    (d.cases ?? []).map((ligne, i) => "<tr>" + (d.etiquettes ? '<th scope="row">' + echapper(d.etiquettes[i] ?? "") + "</th>" : "") +
      ligne.map((c, j) => {
        if (c !== null) return '<td class="donnee"' + etiquetteCol(cols, j) + ">" + echapper(c) + "</td>";
        const x = cellule(i, j);
        return '<td class="a-remplir ' + (x.classe ? "case-" + x.classe : "") + '"' + etiquetteCol(cols, j) + ">" + echapper(x.texte) + "</td>";
      }).join("") + "</tr>").join("") + "</tbody></table></div>";
}

// Reecoute dans la correction (boutons ajoutes apres coup dans les corriges)
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".corrige .btn-ecoute, .copie-dictee .btn-ecoute");
    if (b) lireTexte(b.dataset.audio, b.dataset.langue, { lent: b.dataset.lent === "1" });
  });
}
