# Règles de travail

- Lire `SPEC.md` avant de toucher au code. Le dépôt ne contient que le front : les Edge Functions et les scripts SQL sont dans Supabase, pas ici.
- Une demande de fusion par fonctionnalité, bug ou décision ; branche de départ `main`. Ne jamais réécrire l'historique Git déjà envoyé. Une session ne peut pas supprimer de branche (erreur 403) : le dire au lieu d'insister.
- À chaque livraison de l'application, modifier ensemble `js/version.js` et `version.json` (même numéro interne), puis `CACHE` dans `sw.js`. Le numéro affiché suit « majeur.mineur.correctif » : correctif pour une réparation, mineur pour une nouveauté, majeur pour une refonte.
- Ne jamais lancer de vraie génération d'IA ni appeler les services gratuits (Groq, Gemini, OpenRouter) pour tester : lancer les tests automatiques et dire au propriétaire quoi tester lui-même sur l'application en ligne.
- Ne jamais dégrader la qualité de l'IA d'une application pour gagner du temps ou du quota ; si l'attente est longue, l'annoncer à l'utilisateur.
- Tous les textes destinés aux utilisateurs vouvoient. Jamais le nom du propriétaire dans l'application : écrire « l'équipe RadioApps ».
- La seule connexion est « Se connecter avec RadioApps ». Le mot de passe et le bouton « Mot de passe oublié » sont gérés par RadioApps : ne pas ajouter d'écran de mot de passe dans cette application.
- Jamais de clé, mot de passe, jeton, prénom d'enfant ou nom de famille dans le dépôt (il est public).
- Ne changer que ce qui est demandé. Le propriétaire ne lit pas et n'écrit pas de code : expliquer en langage courant, et dire quoi tester et ce qu'il doit voir.
