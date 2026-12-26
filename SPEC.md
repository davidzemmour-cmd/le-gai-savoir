# Le Gai Savoir - specification

## Dictée (accueil)

- Bouton « Une dictée » sur l'accueil, pour tous les profils, même quand les contrôles sont désactivés.
- L'élève choisit seulement la langue (français, plus les langues étudiées de son profil : anglais, espagnol, allemand) et le format : courte (2 à 4 phrases) ou complète (quelques lignes en primaire, environ une page à partir du collège). Le sujet est choisi par l'IA.
- Difficulté : la classe du profil ; en langue étrangère, l'année d'étude, déduite de la classe où l'étude a commencé (anglais depuis le CP, deuxième langue depuis la 5e), réglable par les parents dans Réglages (champ `profils.langues`).
- Deux appels d'IA : rédaction (Gemini, puis Groq, puis OpenRouter ; jamais Claude), puis relecture par une seconde IA (Claude s'il est allumé, sinon une IA gratuite différente du rédacteur).
- La dictée est enregistrée comme un contrôle (`controles.nature = 'dictee'`) avec une seule question de type `dictee` : historique, notes, tableau de bord des parents, alerte e-mail.
- Latin et grec restent seulement dans les dictées des contrôles. L'ancien choix « Dictée » de « Nouvelle demande » est retiré (1.8.0).
- Lecteur (1.9.0) : un seul champ de saisie pour toute la dictée, un seul jeu de boutons (phrase suivante normale ou lente, relire la phrase courante normale ou lente, « Tout réécouter » une fois la dictée terminée). Lecture toujours phrase par phrase ; la ponctuation est dite à voix haute dans la langue de la dictée (`js/oral.js`) ; lecture lente (0,2) découpée en petits groupes de mots. Clavier : correcteur, majuscule automatique et suggestions coupés.
- Correction sans IA, mot à mot (`js/dictee.js`, recopiée dans `corriger-controle`, qui fait foi) : alignement des mots (un oubli ne décale rien) ; mot oublié, en trop, faux (grammaire, accord, conjugaison, homophone) = 1 faute ; majuscule ou ponctuation oubliée ou fausse = ½ faute ; accent seul oublié = faute en français, ½ faute en langue étrangère ; ü ö ä ñ ß oubliés ou remplacés = mot faux ; retours à la ligne ignorés.
- Barème : 20 moins 1 point par faute (dictée complète, plus de 4 phrases) ou 2 points par faute (courte, 4 phrases ou moins) ; plancher 0. Réponse enregistrée : `{ "texte": "..." }` ; les anciennes copies (une réponse par phrase) restent lisibles. Copie papier A4 (lignes selon la longueur) et corrigé parents (texte à phrases numérotées).
- Historique (1.10.0) : une dictée porte l'étiquette « Dictée » (historique, notes, tableau de bord parent) et l'historique a un filtre « Dictées ».
- Cartes (1.10.0) : les mots ratés d'une dictée deviennent des cartes de révision (10 au maximum, les plus fautifs d'abord), créées une seule fois par `cartes_depuis_dictee` (script SQL « dictée 3 », colonne `cartes_revision.audio`), avec boutons 🔊 et 🐢. La dictée ne passe plus par `cartes_depuis_controle`.
- Réviser (1.10.1) : les cartes « Dictée » dues passent en premier et ne comptent pas dans la limite de cartes par jour (les autres cartes s'arrêtent à la limite) ; l'encart « Révisions du jour » de l'accueil compte de la même façon (`cartesDuJour`, `nombreDuJour` dans `js/outils.js`).
- Affichage des nombres (1.10.0) : une seule fonction `nombre` (`js/outils.js`), virgule, 2 décimales au plus, utilisée partout (copie, bilans, historique, parents). Dans une dictée, le numéro de question « 1. » n'est plus affiché : il collait visuellement à la note (« 1. » + « 16 / 20 » se lisait « 1.16 / 20 »).
- Alerte e-mail (1.10.0, `corriger-controle`) : texte « dictée », note sur 20 et mots ratés ; réglage « Alertes email » respecté ; jamais bloquante ; pas d'alerte pour un adulte dont les contrôles sont désactivés.

## Connexion (1.14.0)

- Une seule façon de se connecter : « Se connecter avec RadioApps » (`js/radioapps.js`). L'écran de connexion contient le titre, le message d'information éventuel, ce bouton, la phrase « La connexion se fait avec votre compte RadioApps. » et la signature RadioApps.
- Le mot de passe (création, changement, oubli) est géré par RadioApps : aucun écran de mot de passe dans l'application.
- Un ancien lien reçu par e-mail (invitation, réinitialisation, même expiré) ou l'ancienne adresse `#/nouveau-mot-de-passe` n'ouvre plus de session : il est retiré de l'adresse et mène à l'écran de connexion, sans message d'erreur (ou à l'accueil si la personne est déjà connectée).
- Le fournisseur e-mail reste actif dans Supabase : la connexion RadioApps s'en sert (`verifyOtp`).
- Tests : `tests/connexion.test.mjs`.

## Déconnexion (1.12.0)

- « Se déconnecter » déconnecte la personne de toutes ses applications RadioApps (RadioApps, Transcripteur, Le Gai Savoir), sur tous ses appareils. Sous le bouton : « Vous serez déconnecté de toutes vos applications RadioApps, sur tous vos appareils. »
- Trois endroits, même comportement (`js/deconnexion.js`) : bas de l'accueil, menu de gauche (ordinateur) et écran « Profil introuvable ».
- Fonction Supabase `deconnexion-generale` (installée dans Supabase, hors de ce dépôt) : appelée en POST avec la connexion en cours de la personne, sans e-mail ni autre information ; elle ferme toutes ses connexions.
- Pendant l'appel (20 secondes au plus au total), le bouton est désactivé et affiche « Déconnexion en cours… » ; un seul appel à la fois.
- Réponse 200 : la connexion de cet appareil seulement est effacée en local, puis l'écran de connexion s'affiche.
- Réponse 401 : un seul renouvellement de la connexion, puis un second appel. Si la connexion n'existe plus, même résultat que 200. Renouvellement impossible à cause du réseau : échec.
- Toute autre réponse, délai dépassé ou absence de réseau : la personne reste connectée et voit « La déconnexion n'a pas abouti. Vérifiez votre connexion internet et réessayez. ».
- Seule la connexion est effacée : réglages et brouillons restent sur l'appareil.
- Les écrans restés ouverts sur les autres appareils se ferment en une minute environ (voir ci-dessous).

## Fermeture des écrans restés ouverts (1.13.0)

- But : après une déconnexion faite ailleurs, un écran déjà ouvert restait utilisable jusqu'à une heure (durée de l'accès). Il se ferme maintenant en une minute environ (`js/fermeture.js`).
- Vérification auprès du serveur (`auth.getUser`) au retour sur l'application, au retour du réseau, puis chaque minute tant que l'écran est visible. Aucune vérification écran caché, sans connexion ou pendant « Se déconnecter » ; jamais deux à la fois ; 15 secondes au plus. Elle passe par un second client Supabase qui ne garde rien : `getUser` efface sinon la connexion de lui-même, même pendant un contrôle.
- Le serveur confirme que la connexion n'existe plus : elle est effacée de cet appareil seulement, en local, puis l'écran de connexion affiche « Vous avez été déconnecté. Reconnectez-vous pour continuer. ». `deconnexion-generale` n'est jamais appelée dans ce cas.
- Panne, absence de réseau, délai dépassé, trop de demandes ou réponse illisible : rien ne se ferme, nouvel essai à la vérification suivante. Un accès expiré est d'abord renouvelé ; « trop de demandes » pendant ce renouvellement ne déconnecte plus.
- Reconnexion entre-temps (autre onglet) : la nouvelle connexion n'est pas touchée. Si une autre personne s'est connectée, l'écran de la première est quitté tout de suite.
- Contrôle ou dictée en cours (préparation, copie ouverte, correction) et saisie d'une note papier : pas d'interruption. Un avis au-dessus de « Rendre ma copie » prévient la personne ; l'écran se ferme dès que la copie est corrigée et enregistrée (cartes de révision comprises), ou quand elle quitte la copie. Une copie laissée ouverte reste donc affichée.
- Copie refusée par le serveur parce que la connexion n'existe plus : les réponses restent sur l'appareil (brouillon du contrôle), un message l'explique et propose « Se reconnecter ». Avec le même compte, la copie rouverte (accueil ou Parcours) retrouve ses réponses. Une autre personne ne les voit jamais : le brouillon n'est lu que pour l'élève à qui appartient la copie.
- Tests : `tests/fermeture.test.mjs` (faux serveur).

## Historique

- 2026-12-26 - 1.14.0 : l'ancienne connexion par e-mail et mot de passe est retirée ; la seule connexion est « Se connecter avec RadioApps » (aucun changement dans Supabase) ; à valider.
- 2026-12-26 - 1.13.0 (demande n° 26) validée en ligne par le propriétaire.
- 2026-12-26 - 1.13.0 : les écrans restés ouverts après une déconnexion faite ailleurs se ferment en une minute environ, sans interrompre un contrôle ou une dictée (aucun changement dans Supabase) ; à valider.
- 2026-12-26 - 1.12.0 (demande n° 25) validée en ligne par David.
- 2026-12-25 - 1.12.0 : « Se déconnecter » ferme toutes les connexions de la personne, dans toutes ses applications RadioApps et sur tous ses appareils (fonction `deconnexion-generale`, déjà installée dans Supabase) ; à valider.
- 2026-12-25 - 1.11.3 validée par David.
- 2026-12-25 - 1.11.3 : une connexion fermée à distance ou expirée n'affiche plus « Profil introuvable » : la connexion est retirée de cet appareil seulement et l'écran de connexion dit « Vous avez été déconnecté. Reconnectez-vous pour continuer. ». Sans réseau ou service indisponible, la connexion est gardée et un écran propose « Réessayer ». « Profil introuvable » ne reste que pour un compte sans profil (aucun changement dans Supabase) ; à valider en ligne.
- 2026-12-24 - 1.11.2 et nouvelle adresse validées en ligne par le propriétaire (connexion, « Mot de passe oublié », signature sous le formulaire). Le fichier `CNAME` (créé par GitHub) porte le domaine : ne pas le supprimer.
- 2026-12-24 - 1.11.2 : écran de connexion, la signature RadioApps revient sous le formulaire (elle s'affichait à droite). L'application est désormais à https://gaisavoir.radioapps.fr (correspondance avec Supabase et Comptes RadioApps mise à jour) ; à valider en ligne.
- 2026-12-22 - 1.11.1 : la connexion « Se connecter avec RadioApps » passe par la nouvelle adresse du service de comptes, https://compte.radioapps.fr (aucun changement dans Supabase ; aucun écran ajouté). Nouvelle règle dans CLAUDE.md : bouton « Mot de passe oublié » sur tout écran qui demande un mot de passe.
- 2026-12-20 - 1.11.0 : « Préparation de vos cartes… » dans Réviser affiche le compteur de secondes, l'étape en cours et la durée maximale, comme la leçon, la fiche, le contrôle et la dictée (`htmlPreparationCartes`, `js/outils.js`) ; création des cartes inchangée (aucun changement dans Supabase).
- 2026-12-20 - 1.10.2 : plus de carte « dictée entière » illisible dans Réviser : `cartes_depuis_controle` ignore les questions de type dictée (seuls les mots ratés deviennent des cartes) et la carte déjà créée est masquée (nécessite le script SQL « correctif 1.10.2 » dans Supabase, à passer avant la fusion).
- 2026-12-20 - 1.10.1 : les cartes « Dictée » passent en premier dans Réviser, hors limite de cartes par jour, et sont comptées dans « Révisions du jour » (aucun changement dans Supabase).
- 2026-12-20 - 1.10.0 : étiquette et filtre « Dictée », cartes de révision des mots ratés, e-mail d'alerte « dictée » (nécessite le script SQL dictée 3 et la nouvelle `corriger-controle` dans Supabase).
- 2026-12-20 - 1.9.0 : nouveau lecteur de la dictée, champ unique, correction mot à mot sans IA et nouveau barème (nécessite la nouvelle version de `corriger-controle` dans Supabase).
- 2026-12-20 - 1.8.0 : bouton « Une dictée » sur l'accueil (langue et format seulement), langues de la dictée dans les Réglages des parents, retrait de « Dictée » dans « Nouvelle demande ».
- 2026-12-19 - 1.7.1 : le bandeau « Nouvelle version disponible » ne reste plus affiche en permanence (le numero interne de l'application n'avait pas ete mis a jour en 1.7.0).
- 2026-12-20 - Base de donnees : creation de deux familles (1 parent titulaire chacune), chacune avec 12 sources et les IA gratuites gemini, groq et openrouter, sans cle. Aucune invitation envoyee.
