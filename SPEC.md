# Le Gai Savoir - specification

## Dictée (accueil)

- Bouton « Une dictée » sur l'accueil, pour tous les profils, même quand les contrôles sont désactivés.
- L'élève choisit seulement la langue (français, plus les langues étudiées de son profil : anglais, espagnol, allemand) et le format : courte (2 à 4 phrases) ou complète (quelques lignes en primaire, environ une page à partir du collège). Le sujet est choisi par l'IA.
- Difficulté : la classe du profil ; en langue étrangère, l'année d'étude, déduite de la classe où l'étude a commencé (anglais depuis le CP, deuxième langue depuis la 5e), réglable par les parents dans Réglages (champ `profils.langues`).
- Deux appels d'IA : rédaction (Gemini, puis Groq, puis OpenRouter ; jamais Claude), puis relecture par une seconde IA (Claude s'il est allumé, sinon une IA gratuite différente du rédacteur).
- La dictée est enregistrée comme un contrôle (`controles.nature = 'dictee'`) avec une seule question de type `dictee` : historique, notes, tableau de bord des parents, alerte e-mail.
- Latin et grec restent seulement dans les dictées des contrôles. L'ancien choix « Dictée » de « Nouvelle demande » est retiré (1.8.0).
- À venir : lecteur phrase par phrase et champ unique, barème sévère (1.9.0) ; étiquette « Dictée » dans l'historique et cartes des mots ratés (1.10.0).

## Historique

- 2026-12-20 - 1.8.0 : bouton « Une dictée » sur l'accueil (langue et format seulement), langues de la dictée dans les Réglages des parents, retrait de « Dictée » dans « Nouvelle demande ».
- 2026-12-19 - 1.7.1 : le bandeau « Nouvelle version disponible » ne reste plus affiche en permanence (le numero interne de l'application n'avait pas ete mis a jour en 1.7.0).
- 2026-12-20 - Base de donnees : creation des familles « Famille Zamir » (1 parent titulaire) et « Famille Clerget » (1 parent titulaire), chacune avec 12 sources et les IA gratuites gemini, groq et openrouter, sans cle. Aucune invitation envoyee.
