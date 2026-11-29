// =====================================================================
// Le Gai Savoir - appareil photo integre a l'application
// Sur Android, l'appareil photo du telephone (bouton "Photo" classique)
// peut faire recharger l'application et perdre le formulaire : on prend
// donc les photos dans l'application, sans la quitter. Plusieurs pages
// peuvent etre photographiees a la suite.
// Renvoie une liste de fichiers JPEG (vide si l'on annule), ou null si
// l'appareil photo n'est pas disponible (on proposera alors la galerie).
// =====================================================================

export function cameraDisponible() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function prendrePhotos() {
  if (!cameraDisponible()) return null;

  let flux;
  try {
    flux = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
      audio: false,
    });
  } catch (e) {
    return null; // refus d'autorisation ou pas de camera
  }

  return new Promise((terminer) => {
    const photos = [];
    const d = document.createElement("dialog");
    d.className = "camera";
    d.innerHTML =
      '<video playsinline autoplay muted></video>' +
      '<div class="camera-haut"><span class="camera-compte">Cadrez la page entière, bien à plat et éclairée</span></div>' +
      '<div class="camera-vignettes"></div>' +
      '<div class="camera-bas">' +
      '<button type="button" class="camera-bouton annuler">Annuler</button>' +
      '<button type="button" class="camera-declencheur" aria-label="Prendre la photo"><span></span></button>' +
      '<button type="button" class="camera-bouton terminer" disabled>Terminer</button>' +
      "</div>";
    document.body.appendChild(d);
    const video = d.querySelector("video");
    video.srcObject = flux;
    d.showModal();

    const fermer = (resultat) => {
      flux.getTracks().forEach((t) => t.stop());
      d.close();
      d.remove();
      terminer(resultat);
    };
    d.addEventListener("cancel", (e) => { e.preventDefault(); fermer([]); });
    d.querySelector(".annuler").addEventListener("click", () => fermer([]));
    d.querySelector(".terminer").addEventListener("click", () => fermer(photos));

    d.querySelector(".camera-declencheur").addEventListener("click", async () => {
      if (!video.videoWidth) return;
      const echelle = Math.min(1, 2000 / Math.max(video.videoWidth, video.videoHeight));
      const toile = document.createElement("canvas");
      toile.width = Math.round(video.videoWidth * echelle);
      toile.height = Math.round(video.videoHeight * echelle);
      toile.getContext("2d").drawImage(video, 0, 0, toile.width, toile.height);
      const blob = await new Promise((ok) => toile.toBlob(ok, "image/jpeg", 0.88));
      if (!blob) return;
      const numero = photos.length + 1;
      photos.push(new File([blob], "page-" + numero + ".jpg", { type: "image/jpeg" }));

      // Eclair blanc + vignette
      d.classList.add("eclair");
      setTimeout(() => d.classList.remove("eclair"), 150);
      const img = document.createElement("img");
      img.src = toile.toDataURL("image/jpeg", 0.5);
      img.alt = "Page " + numero;
      d.querySelector(".camera-vignettes").appendChild(img);
      d.querySelector(".camera-compte").textContent =
        numero + " page" + (numero > 1 ? "s" : "") + " · photographiez la suivante ou touchez Terminer";
      const t = d.querySelector(".terminer");
      t.disabled = false;
      t.textContent = "Terminer (" + numero + ")";
    });
  });
}
