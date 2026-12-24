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

## Historique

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
