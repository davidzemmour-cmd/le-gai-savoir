// =====================================================================
// Le Gai Savoir - numero de version et annonce d'une nouvelle version
// A CHAQUE LIVRAISON : changer les deux numeros ici et dans version.json, puis sw.js (CACHE).
// VERSION (nombre entier) sert seulement a reperer une nouvelle version.
// VERSION_AFFICHEE suit le format majeur.mineur.correctif (regle du 13/12/2026).
// =====================================================================

export const VERSION = 87;
export const VERSION_AFFICHEE = "1.10.0";

async function versionEnLigne() {
  try {
    const r = await fetch("version.json", { cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch { return null; } // hors connexion : on ne dit rien
}

let derniere = null;
let derniereAffichee = "";

// Pas de bandeau pendant un controle : recharger ferait perdre la saisie en cours
function afficherBandeau() {
  let b = document.getElementById("bandeauVersion");
  const montrer = derniere > VERSION && !location.hash.startsWith("#/controle");
  if (!b && montrer) {
    b = document.createElement("button");
    b.id = "bandeauVersion";
    b.type = "button";
    b.className = "ne-pas-imprimer";
    b.addEventListener("click", () => location.reload());
    document.body.appendChild(b);
  }
  if (!b) return;
  b.hidden = !montrer;
  b.textContent = "Nouvelle version disponible" + (derniereAffichee ? " (" + derniereAffichee + ")" : "") + " : touchez pour mettre à jour";
}

async function verifier() {
  const v = await versionEnLigne();
  if (v) {
    derniere = Number(v.version);
    derniereAffichee = String(v.affichee ?? "");
  }
  afficherBandeau();
}

export function surveillerVersion() {
  verifier();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) verifier(); });
  window.addEventListener("hashchange", afficherBandeau);
  setInterval(verifier, 15 * 60 * 1000);
}
