// =====================================================================
// Le Gai Savoir - ecran "Reviser" : repetition espacee (boites de Leitner)
// Boite 1 = demain, 2 = 3 jours, 3 = 1 semaine, 4 = 16 jours, 5 = 35 jours
// =====================================================================

import { echapper, NOTION_DICTEE, cartesDuJour, htmlPreparationCartes } from "../outils.js";
import { lire, textePourLecture, oralDisponible, langueDictee } from "../oral.js";
import { etat, miseEnPage, entete, chargerMatieres, appelerFonction, ecranErreur } from "../commun.js";

const INTERVALLES = { 1: 1, 2: 3, 3: 7, 4: 16, 5: 35 };

// Date du jour au format AAAA-MM-JJ, selon l'heure locale
export function jourLocal(decalageJours = 0) {
  const d = new Date();
  d.setDate(d.getDate() + decalageJours);
  return d.toLocaleDateString("sv-SE");
}

// Nombre de cartes a reviser aujourd'hui et serie de jours consecutifs
export async function etatRevisions(profilId = etat.profil.id) {
  const sb = etat.supabase;
  const [rDues, rDictee, rSeances] = await Promise.all([
    sb.from("cartes_revision").select("id", { count: "exact", head: true })
      .eq("profil_id", profilId).eq("actif", true).lte("prochaine", jourLocal()),
    sb.from("cartes_revision").select("id", { count: "exact", head: true })
      .eq("profil_id", profilId).eq("actif", true).eq("notion", NOTION_DICTEE).lte("prochaine", jourLocal()),
    sb.from("seances_revision").select("jour, nb_cartes, nb_sues")
      .eq("profil_id", profilId).gte("jour", jourLocal(-60)).order("jour", { ascending: false }),
  ]);
  if (rDues.error) return null; // script 13 pas encore execute
  const jours = new Set((rSeances.data ?? []).map((s) => s.jour));
  let serie = 0;
  // La serie compte aujourd'hui s'il y a eu une seance, sinon elle part d'hier
  let decalage = jours.has(jourLocal()) ? 0 : -1;
  while (jours.has(jourLocal(decalage))) { serie++; decalage--; }
  return { dues: rDues.count ?? 0, dictee: rDictee.count ?? 0, serie, faiteAujourdHui: jours.has(jourLocal()), seances: rSeances.data ?? [] };
}

// Cartes d'une lecon ou d'une fiche, creees une seule fois, en arriere-plan
const enCreation = new Set(); // demandes parties et pas encore revenues

export function creerCartesEnFond(type, id) {
  if (etat.profil.revisions_actives === false) return;
  const cle = "gai-savoir-cartes-" + id;
  try { if (localStorage.getItem(cle)) return; } catch (e) { /* rien */ }
  if (enCreation.has(id)) return;
  enCreation.add(id);
  appelerFonction("creer-cartes", { source_type: type, source_id: id })
    .then((r) => { if (!r?.en_cours) try { localStorage.setItem(cle, "1"); } catch (e) { /* rien */ } })
    .catch(() => { /* on reessaiera a la prochaine ouverture */ })
    .finally(() => enCreation.delete(id));
}

// ---------------------------------------------------------------------
// Ecran
// ---------------------------------------------------------------------

export async function ecranReviser() {
  const p = etat.profil;
  if (p.revisions_actives === false) {
    miseEnPage("accueil", entete("Réviser") +
      '<section class="carte-revision fin"><h2 class="titre-main moyen">Révisions désactivées</h2>' +
      "<p>Vous avez désactivé les cartes de révision. Vos cartes sont conservées.</p>" +
      '<button class="bouton plein" id="btnReactiver">Réactiver les révisions</button></section>');
    document.getElementById("btnReactiver").addEventListener("click", async () => {
      const { error } = await etat.supabase.rpc("definir_revisions", { p_actives: true });
      if (!error) { p.revisions_actives = true; ecranReviser(); }
    });
    return;
  }
  // Attente avec compteur de secondes, etape en cours et duree maximale (1.11.0)
  const debut = Date.now();
  const etapes = [];
  if (p.culture_generale) etapes.push({ texte: "Création des cartes de culture générale du jour", statut: "en_cours" });
  etapes.push({ texte: "Recherche de vos cartes à réviser", statut: p.culture_generale ? "a_venir" : "en_cours" });
  const duree = p.culture_generale
    ? "Quelques secondes en général ; jusqu'à deux minutes au plus lors de la première visite du jour."
    : "Quelques secondes, dix au plus.";
  miseEnPage("accueil", entete("Réviser") + '<div id="attenteCartes"></div>');
  const dessiner = () => {
    const zone = document.getElementById("attenteCartes");
    if (!zone) return clearInterval(minuteur); // l'ecran a change
    zone.innerHTML = htmlPreparationCartes((Date.now() - debut) / 1000, etapes, duree);
  };
  const minuteur = setInterval(dessiner, 1000);
  dessiner();

  // Culture generale du jour (5 nouvelles cartes, une fois par jour)
  if (p.culture_generale) {
    const cle = "gai-savoir-culture-" + p.id + "-" + jourLocal();
    let dejaFait = false;
    try { dejaFait = !!localStorage.getItem(cle); } catch (e) { /* rien */ }
    if (!dejaFait) {
      try {
        const r = await appelerFonction("creer-cartes", { culture: true });
        if (!r?.en_cours) try { localStorage.setItem(cle, "1"); } catch (e) { /* rien */ }
      } catch (e) { /* pas bloquant */ }
    }
    etapes[0].statut = "fait";
    etapes[1].statut = "en_cours";
    dessiner();
  }

  const quota = Math.max(1, Number(p.cartes_par_jour ?? 10));
  // Les cartes « Dictée » du jour d'abord, hors limite ; les autres cartes jusqu'a la limite
  const base = () => etat.supabase.from("cartes_revision").select("*")
    .eq("profil_id", p.id).eq("actif", true).lte("prochaine", jourLocal());
  const [rDictee, rAutres] = await Promise.all([
    base().eq("notion", NOTION_DICTEE).order("date_creation").limit(50),
    base().or("notion.is.null,notion.neq." + NOTION_DICTEE).order("boite").order("prochaine").limit(quota),
  ]);
  clearInterval(minuteur);
  const error = rDictee.error || rAutres.error;
  const data = error ? null : cartesDuJour(rDictee.data, rAutres.data, quota);
  if (error) {
    return ecranErreur("accueil", "Révisions indisponibles",
      /relation|does not exist|schema cache/i.test(error.message)
        ? "Le programme de révision n'est pas encore installé : exécutez le script 13 dans Supabase."
        : error.message);
  }
  const matieres = await chargerMatieres();
  const libelle = (id) => (matieres.find((m) => m.id === id) || {}).libelle || "Culture générale";

  if (!data || data.length === 0) return ecranRien();

  // Melange leger pour ne pas toujours voir la meme matiere a la suite
  const file = data.map((c) => ({ ...c, rattrapage: false }));
  const resultat = { vues: 0, sues: 0, debut: Date.now(), dejaRatees: new Set() };
  afficherCarte(file, 0, resultat, libelle, data.length);
}

async function ecranRien() {
  const e = await etatRevisions();
  const { data: prochaine } = await etat.supabase.from("cartes_revision").select("prochaine")
    .eq("profil_id", etat.profil.id).eq("actif", true).gt("prochaine", jourLocal()).order("prochaine").limit(1);
  const total = await etat.supabase.from("cartes_revision").select("id", { count: "exact", head: true })
    .eq("profil_id", etat.profil.id).eq("actif", true);
  const nb = total.count ?? 0;
  miseEnPage("accueil",
    entete("Réviser") +
    '<section class="carte-revision fin">' +
    '<h2 class="titre-main moyen">' + (e && e.faiteAujourdHui ? "Bravo, c'est fait pour aujourd'hui !" : "Rien à réviser aujourd'hui") + "</h2>" +
    (e && e.serie ? '<p class="serie">Série : <b>' + e.serie + " jour" + (e.serie > 1 ? "s" : "") + "</b> de suite</p>" : "") +
    (nb === 0
      ? "<p>Vous n'avez pas encore de cartes. Elles sont créées automatiquement quand vous ouvrez une leçon ou une fiche, " +
        "et à partir des questions ratées de vos contrôles." +
        (etat.profil.culture_generale ? "" : " Un parent peut aussi activer la culture générale dans les Réglages.") + "</p>"
      : "<p>" + nb + " carte" + (nb > 1 ? "s" : "") + " en mémoire." +
        (prochaine && prochaine[0] ? " Prochaines révisions le " +
          new Date(prochaine[0].prochaine + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) + "." : "") + "</p>") +
    '<a class="bouton plein" href="#/accueil">Revenir à l\'accueil</a></section>');
}

function afficherCarte(file, index, r, libelle, total) {
  if (index >= file.length) return terminer(r);
  const c = file[index];
  const qcm = Array.isArray(c.choix) && c.choix.length > 1;
  const html =
    entete("Réviser") +
    '<div class="progression-revision"><span>' + Math.min(index + 1, file.length) + " / " + file.length + "</span>" +
    '<span class="barre"><span style="width:' + Math.round((index / file.length) * 100) + '%"></span></span></div>' +
    '<section class="carte-revision" id="carteRevision">' +
    '<div class="etiquettes"><span class="etiquette-matiere">' + echapper(libelle(c.matiere_id)) + "</span>" +
    (c.notion ? '<span class="etiquette-notion">' + echapper(c.notion) + "</span>" : "") +
    (c.rattrapage ? '<span class="etiquette-notion">2e essai</span>' : "") + "</div>" +
    '<p class="recto">' + echapper(c.recto) + "</p>" +
    (c.audio && oralDisponible()
      ? '<p><button type="button" class="btn-ecoute" id="btnEcouteCarte" aria-label="Écouter">🔊 Écouter</button> ' +
        '<button type="button" class="btn-ecoute lent" id="btnEcouteLent" aria-label="Écouter lentement">🐢 Lentement</button></p>' : "") +
    (qcm
      ? '<div class="choix-revision">' + c.choix.map((ch, i) =>
          '<button type="button" class="choix-carte" data-choix="' + i + '">' + echapper(ch) + "</button>").join("") + "</div>"
      : '<button type="button" class="bouton plein grand-bouton" id="btnRetourner">Voir la réponse</button>') +
    '<div id="zoneVerso"></div>' +
    "</section>";
  miseEnPage("accueil", html);

  if (c.audio) {
    const langue = langueDictee(libelle(c.matiere_id));
    const dire = (lent) => lire(textePourLecture(c.audio, langue), langue, { lent });
    document.getElementById("btnEcouteCarte")?.addEventListener("click", () => dire(false));
    document.getElementById("btnEcouteLent")?.addEventListener("click", () => dire(true));
  }
  const zone = document.getElementById("zoneVerso");
  const montrerVerso = (juste) => {
    zone.innerHTML = '<div class="verso">' + echapper(c.verso) + "</div>";
  };

  if (qcm) {
    document.querySelectorAll("[data-choix]").forEach((b) => b.addEventListener("click", async () => {
      const choisi = Number(b.dataset.choix);
      const juste = choisi === Number(c.bonne_index);
      document.querySelectorAll("[data-choix]").forEach((x) => {
        x.disabled = true;
        if (Number(x.dataset.choix) === Number(c.bonne_index)) x.classList.add("juste");
      });
      if (!juste) b.classList.add("faux");
      montrerVerso(juste);
      zone.insertAdjacentHTML("beforeend",
        '<p class="verdict ' + (juste ? "ok" : "ko") + '">' + (juste ? "Bonne réponse !" : "Pas tout à fait…") + "</p>" +
        '<button type="button" class="bouton plein grand-bouton" id="btnSuivante">Suivante</button>');
      await enregistrer(c, juste, file, r);
      document.getElementById("btnSuivante").addEventListener("click", () => afficherCarte(file, index + 1, r, libelle, total));
    }));
  } else {
    document.getElementById("btnRetourner").addEventListener("click", () => {
      document.getElementById("btnRetourner").remove();
      montrerVerso();
      zone.insertAdjacentHTML("beforeend",
        '<div class="auto-evaluation">' +
        '<button type="button" class="bouton rouge grand-bouton" data-savais="0">À revoir</button>' +
        '<button type="button" class="bouton plein grand-bouton vert" data-savais="1">Je savais</button></div>');
      document.querySelectorAll("[data-savais]").forEach((b) => b.addEventListener("click", async () => {
        document.querySelectorAll("[data-savais]").forEach((x) => { x.disabled = true; });
        await enregistrer(c, b.dataset.savais === "1", file, r);
        afficherCarte(file, index + 1, r, libelle, total);
      }));
    });
  }
}

// Fait avancer (ou reculer) la carte et la planifie
async function enregistrer(c, juste, file, r) {
  if (!c.rattrapage) {
    r.vues++;
    if (juste) r.sues++;
    const boite = juste ? Math.min(5, c.boite + 1) : 1;
    await etat.supabase.from("cartes_revision").update({
      boite,
      prochaine: jourLocal(INTERVALLES[boite]),
      nb_revues: c.nb_revues + 1,
      nb_reussites: c.nb_reussites + (juste ? 1 : 0),
      derniere_revue: new Date().toISOString(),
    }).eq("id", c.id);
    // Une carte ratee revient une fois en fin de seance
    if (!juste) file.push({ ...c, rattrapage: true });
  }
}

async function terminer(r) {
  const duree = Math.round((Date.now() - r.debut) / 1000);
  if (r.vues > 0) {
    await etat.supabase.from("seances_revision").insert({
      profil_id: etat.profil.id, jour: jourLocal(), nb_cartes: r.vues, nb_sues: r.sues, duree_secondes: duree,
    });
  }
  const e = await etatRevisions();
  const taux = r.vues ? Math.round((r.sues / r.vues) * 100) : 0;
  miseEnPage("accueil",
    entete("Réviser") +
    '<section class="carte-revision fin">' +
    '<h2 class="titre-main grand">Séance terminée !</h2>' +
    '<p class="score-seance"><b>' + r.sues + "</b> sue" + (r.sues > 1 ? "s" : "") + " sur <b>" + r.vues + "</b> · " + taux + " %</p>" +
    (e && e.serie ? '<p class="serie">Série : <b>' + e.serie + " jour" + (e.serie > 1 ? "s" : "") + "</b> de suite</p>" : "") +
    "<p>Les cartes réussies reviendront plus tard, celles à revoir dès demain.</p>" +
    (e && e.dues > 0 ? '<a class="bouton" href="#/reviser" id="lnkEncore">Encore ' + e.dues + " carte" + (e.dues > 1 ? "s" : "") + "</a>" : "") +
    '<a class="bouton plein" href="#/accueil">Revenir à l\'accueil</a></section>');
  // "Encore" : la meme route ne declenche pas de changement d'adresse
  document.getElementById("lnkEncore")?.addEventListener("click", (ev) => { ev.preventDefault(); ecranReviser(); });
}
