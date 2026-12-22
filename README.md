# 💼 Job du Jour — Trouve ton Job du Jour

Plateforme web de mise en relation entre **clients** (qui ont besoin d'un service) et **travailleurs** (qui cherchent une tâche du jour) à **Yaoundé, Cameroun**.

> Slogan : **« Trouve ton Job du Jour »**
> Monnaie : **FCFA** · Paiement : **Espèces · Orange Money · MTN MoMo** (affichage)
> Langue : **Français**

---

## 🚀 Lancer le projet

```bash
npm install
npm run dev
```

Puis ouvrir **http://localhost:5173**

C'est tout ! La commande `npm run dev` démarre **en même temps** :

- le **backend** Express + SQLite → http://localhost:3001
- le **frontend** React + Vite → http://localhost:5173 (proxifie `/api` vers le backend)

### Compte administrateur de démonstration

> **Uniquement en développement** (`NODE_ENV ≠ production`) : admin `699000000` / `admin123`.
> En **production**, la base démarre vide et le compte administrateur reçoit un **mot de passe aléatoire**, affiché une seule fois dans les logs du serveur au premier démarrage — conservez-le.

> Créez ensuite des comptes **Client** et **Travailleur** depuis la page d'inscription pour tester le parcours complet.

### Données de démonstration (publications fictives)

Insérées **uniquement en développement** (en production, aucune donnée fictive ni compte à mot de passe connu n'est créé) :

- **10 tâches** réparties sur les 10 catégories et les 5 quartiers (8 en attente, 1 en cours, 1 terminée).
- **Budgets réellement bloqués** : chaque annonce fictive débite son client de démo (`statut_paiement='bloque'`, ligne `blocage`) et la tâche terminée est déjà libérée (commission + paiement net du travailleur). Le parcours séquestre — terminer, valider, annuler, litige — est donc jouable sur ces annonces.
- **4 clients** et **3 travailleurs** de démonstration (avec compétences).
- **7 candidatures** (en attente / acceptées) et **1 avis** (Sarah notée 5★).

Comptes de démonstration, développement uniquement (mot de passe : `pass123`) :

| Rôle | Téléphone | Nom |
|------|-----------|-----|
| Client | `670000010` | Paul Kamga |
| Client | `670000011` | Rose Atangana |
| Client | `670000012` | Jean Fouda |
| Client | `670000013` | Boutique Mama |
| Travailleur | `670000020` | Marie Essomba (Ménage, Livraison) |
| Travailleur | `670000021` | Luc Mbarga (Plomberie, Électricité) |
| Travailleur | `670000022` | Sarah Ngo Bassong (Couture, Baby-sitting) |

> Chaque client de démo **recharge son portefeuille via Mobile Money simulé** (file `paiements` confirmée, puis ligne `recharge`) avant que les budgets des annonces fictives soient bloqués : aucun solde fictif, les budgets sont adossés à des recharges réellement passées par le pipeline de paiement (variable `RECHARGE_DEMO`, ex-`SOLDE_DEMO`).

> Les annonces fictives ne sont insérées qu'une seule fois (si la table `taches` est vide). Pour repartir de zéro, supprimez le fichier `database.sqlite`.

---

## 🧱 Stack technique

| Couche     | Techno                          |
|------------|---------------------------------|
| Frontend   | React 18 + Vite + Tailwind CSS  |
| Backend    | Node.js + Express               |
| Base de données | SQLite via `@libsql/client` — fichier local en dev, **Turso** (cloud) en production |
| Auth       | JWT + bcrypt                    |
| Navigation | React Router                    |

Aucun serveur externe à installer (pas de PHP, pas de WAMP, pas de MySQL).

---

## 📁 Structure du projet

```
job-du-jour/
├── client/                 # Application React (Vite)
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── index.css
│       ├── api.js          # Client HTTP (fetch + token JWT)
│       ├── context/AuthContext.jsx
│       ├── components/     # Navbar, ProtectedRoute, TaskCard
│       └── pages/
│           ├── Home.jsx
│           ├── Login.jsx
│           ├── Register.jsx
│           ├── client/     # PostTask, ClientDashboard
│           ├── travailleur/# TodayTasks, TaskDetail, MyApplications, Profile
│           └── admin/      # AdminDashboard
├── server/                 # API Express
│   ├── index.js            # Point d'entrée
│   ├── database.js         # Schéma SQLite + données de départ
│   ├── middleware.js       # Auth JWT + contrôle de rôle
│   └── routes/             # auth, competences, taches, avis, travailleur, admin
├── package.json            # Scripts "dev" / "install-all" / "build"
├── vite.config.js
├── tailwind.config.cjs
├── postcss.config.cjs
└── README.md
```

---

## 👥 Rôles & fonctionnalités

### 1. Authentification
- **Inscription** : nom, prénom, téléphone, ville, quartier, mot de passe, choix du rôle.
  Si **Travailleur** : cases à cocher des compétences (Ménage, Plomberie, Électricité, Jardinage, Maçonnerie, Livraison, Informatique, Couture, Mécanique, Baby-sitting).
- **Connexion** : téléphone + mot de passe, token JWT stocké dans `localStorage`.
- **Redirection** automatique selon le rôle après connexion.

### 2. Client
- **Poster une tâche** : titre, catégorie, description, quartier (Biteng, Odza, Mokolo, Mvog-Mbi, Nlongkak), date, heure, budget FCFA, numéro WhatsApp.
- **Tableau de bord** : liste des tâches avec statut (`en_attente` / `en_cours` / `terminee`).
  Pour chaque tâche : voir les **candidatures** (nom, compétences, note moyenne, téléphone) et **Accepter / Refuser**.
- Après une tâche **terminée** : **noter le travailleur** (1 à 5 étoiles + commentaire).

### 3. Travailleur
- **Tâches du Jour** : cartes (titre, catégorie, budget FCFA, quartier, date, nom du client) + **filtres** catégorie / quartier / budget.
- **Détail d'une tâche** + bouton **Postuler** (une seule candidature par tâche).
- **Mes candidatures** : statut coloré — En attente (orange), Acceptée (vert), Refusée (rouge).
- **Profil** : modifier ses compétences, disponibilité (« Disponible aujourd'hui » Oui/Non), photo, voir sa note moyenne.

### 4. Admin
- **Dashboard** : 4 cartes de statistiques (nb clients, travailleurs, tâches postées, tâches terminées).
- **Tableau utilisateurs** + **Tableau tâches**.
- **Supprimer** une tâche suspecte / **Suspendre** un utilisateur.

---

## 💳 Portefeuille & paiement sécurisé (séquestre / escrow)

Chaque client et travailleur possède un **portefeuille** (solde en FCFA, entiers). Quand un client publie une tâche, son budget est **immédiatement prélevé et bloqué** ; il n'est versé au travailleur qu'après exécution **et** validation.

### Cycle de vie d'une tâche
`en_attente` → `en_cours` (candidature acceptée) → `a_valider` (le travailleur déclare avoir fini) → `terminee` (le client valide, fonds libérés).
Autres issues : `annulee` (remboursement, avec frais si annulée après acceptation) et `litige` (fonds bloqués, l'admin tranche).

### Règles
- **Publication** : si `solde < budget` → erreur `SOLDE_INSUFFISANT`. Sinon, en **une transaction atomique** : création de la tâche + débit du client + ligne `blocage` + `statut_paiement = 'bloque'`.
- **Validation** : le client clique « Valider et payer ». Le travailleur reçoit `budget − commission`, la plateforme garde la commission (lignes `liberation` + `commission`), `statut_paiement = 'libere'`.
- **Auto-validation** : si le client ne valide pas sous `AUTO_VALIDATION_HEURES` (24 h) après `a_valider`, les fonds sont libérés automatiquement (tâche planifiée au démarrage, idempotente).
- **Annulation** : avant acceptation → remboursement intégral ; après acceptation, par le client → frais (`FRAIS_ANNULATION_PCT`, 10 %) au travailleur + reste remboursé ; par le travailleur → remboursement intégral.
- **Litige** : client ou travailleur ouvre un litige sur `en_cours`/`a_valider` ; l'admin tranche : `rembourser`, `liberer` ou `partager`.
- **Retrait** : le travailleur retire son solde (minimum `RETRAIT_MIN`). Un compte suspendu ne peut ni recharger, ni retirer, ni publier.
- **Intégrité** : tous les montants sont **calculés côté serveur**, entiers > 0, solde jamais négatif, chaque mouvement a une ligne `transactions` (la somme signée des transactions = solde).

### Variables d'environnement (optionnelles, valeurs par défaut)
| Variable | Défaut | Rôle |
|----------|--------|------|
| `COMMISSION_PCT` | `10` | Commission plateforme (%) |
| `AUTO_VALIDATION_HEURES` | `24` | Délai avant libération automatique |
| `FRAIS_ANNULATION_PCT` | `10` | Frais d'annulation après acceptation (%) |
| `RETRAIT_MIN` | `1000` | Montant minimum de retrait |
| `RECHARGE_MAX` | `1000000` | Plafond de recharge |
| `BUDGET_MAX` | `500000` | Plafond du budget d'une tâche |
| `SOLDE_DEMO` | `50000` | Montant des recharges Mobile Money simulées des clients de démo (alias `RECHARGE_DEMO`) |
| `JWT_SECRET` | — | Secret JWT (**obligatoire en production**) |
| `DB_PATH` | `database.sqlite` | Chemin de la base locale (tests / dev sans Turso) |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | — | Base Turso (requis en production serverless — prioritaire sur `DB_PATH`) |
| `SEED_DEMO` | — | `1` = insérer les comptes/données de démo aussi en production (démo uniquement) |
| `CORS_ORIGIN` | `*` | Origines autorisées (liste séparée par des virgules) |
| `PORT` | `3001` | Port du serveur API |
| `PAIEMENT_MODE` | `simulation` | `simulation` (développement uniquement, refusé en production) ou `cinpay` (débit réel Orange Money / MTN MoMo) |
| `PAIEMENT_WEBHOOK_SECRET` | — | Secret de signature du webhook provider |
| `CINPAY_API_KEY` / `CINPAY_SITE_ID` | — | Credentials CinetPay (requis si `PAIEMENT_MODE=cinpay`) |
| `CINPAY_RETURN_URL` / `CINPAY_NOTIFY_URL` | — | URLs de retour / notification CinetPay |

### Paiements Mobile Money (séquestre)

Les recharges et retraits passent par une **file de paiements** (`paiements`) : le solde n'est mouvementé qu'après confirmation (`reussi`) **attestée par le prestataire**.

- **Recharge réelle** (`PAIEMENT_MODE=cinpay`) : la recharge crée une session CinetPay ; le client paie sur la page sécurisée du prestataire et **son portefeuille Orange Money ou MTN MoMo est réellement débité**. Le crédit du solde n'intervient qu'après confirmation vérifiée : webhook `POST /api/paiements/webhook` (signature HMAC) **ou** sondage du statut réel via `GET /api/portefeuille/paiements/:reference/verifier` (le serveur interroge CinetPay, compare montant et devise — toute divergence est refusée avec `MONTANT_DIVERGENT` / `DEVISE_INVALIDE`). Le frontend propose « Payer maintenant » puis sonde la confirmation.
- **Retrait** : la demande reste `en_attente` jusqu'à la confirmation du versement Mobile Money par le prestataire ; le solde du travailleur n'est débité qu'à la confirmation.
- **Simulation** : réservée au développement (succès immédiat, aucun appel réseau) ; en production (`NODE_ENV=production`), toute recharge ou retrait en mode simulé est refusé avec `PAIEMENT_NON_CONFIGURE` — aucun argent ne peut être fabriqué.
- Configuration CinetPay requise : `CINPAY_API_KEY`, `CINPAY_SITE_ID`, `CINPAY_RETURN_URL` (ex. `https://jobdujour.vercel.app/portefeuille`) et `CINPAY_NOTIFY_URL` (URL publique du backend + `/api/paiements/webhook`).

### Géolocalisation

- **Travailleur** : « Partager ma position » dans *Profil* ou *Tâches du Jour* (API navigateur, `PUT /api/position`).
- **Client** : « Utiliser ma position » à la publication d'une tâche (coordonnées enregistrées sur la tâche).
- **Affichage** : distance en km sur les cartes et le détail, **carte Leaflet/OpenStreetMap** des tâches géolocalisées, filtre « Près de moi » (20 km) et tri « Plus proches ».

### Nouvelles routes API
- `GET /api/taches/publiques` — liste publique des tâches `en_attente` (champs non sensibles, pour la page d'accueil ; **sans auth**)
- `GET /api/taches?q=...` — recherche texte sur titre + description (paramètre `q`, avec `categorie`/`quartier`/`budgetMax`)
- `GET /api/portefeuille` — solde + historique paginé
- `POST /api/portefeuille/recharger` (client) · `POST /api/portefeuille/retrait` (travailleur)
- `POST /api/taches` (blocage) · `POST /api/taches/:id/terminer` (travailleur) · `POST /api/taches/:id/valider` (client) · `POST /api/taches/:id/annuler` · `POST /api/taches/:id/litige`
- `GET /api/admin/transactions` · `GET /api/admin/litiges` · `POST /api/admin/litiges/:id/trancher`
- `GET /api/notifications` · `POST /api/notifications/:id/lire` · `POST /api/notifications/lire-tout` — notifications in-app
- `GET /api/avis?travailleur_id=` — derniers avis reçus par un travailleur
- `PUT /api/position` — position GPS (client / travailleur)
- `GET /api/taches?pres_de_moi=1&tri=distance&rayon_km=20` — proximité
- `GET /api/portefeuille/paiements` · `GET /api/portefeuille/paiements/:reference/verifier` · `POST /api/paiements/webhook` — Mobile Money

### Tests automatisés
```bash
npm test        # node --test server/tests/  (blocage, insuffisant, double validation, annulations, auto-libération, litige)
```

### Parcours de test complet
1. **Client** : s'inscrire → **Portefeuille** → *Recharger* (ex. 50 000 FCFA).
2. **Poster une tâche** : le budget est bloqué, le solde diminue.
3. **Travailleur** : s'inscrire → *Tâches du Jour* → **Postuler**.
4. **Client** : *Mes tâches* → candidature → **Accepter**.
5. **Travailleur** : détail de la tâche → **J'ai terminé**.
6. **Client** : **Valider et payer** (ou attendre l'auto-validation) → le travailleur est payé.
7. **Travailleur** : **Portefeuille** → *Retirer*.
8. **Admin** (`699000000` / `admin123`) : onglets **Transactions** / **Litiges** pour la modération.

---

## 🗄️ Base de données SQLite

Le fichier `database.sqlite` est créé automatiquement au premier démarrage (dans `server/database.js`), avec les tables :

- `utilisateurs` (id, nom, prenom, telephone UNIQUE, ville, quartier, mot_de_passe, role, photo, disponibilite, suspendu, **solde**)
- `competences` (id, nom)
- `travailleur_competences` (travailleur_id, competence_id)
- `taches` (id, client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut, **montant_bloque**, **statut_paiement**, **date_declaration_fin**, **travailleur_id**)
- `candidatures` (id, tache_id, travailleur_id, statut, date_candidature)
- `avis` (id, tache_id, client_id, travailleur_id, note, commentaire)
- `transactions` (id, utilisateur_id, tache_id, type, montant, reference, date_creation)
- `litiges` (id, tache_id, ouvert_par, motif, statut, decision, date_creation)

Les 10 compétences de base sont insérées automatiquement. La migration est **idempotente** : une base existante est mise à niveau sans perte de données (les anciennes tâches ont `statut_paiement = 'aucun'`).

---

## 🔒 Sécurité

- Mots de passe hachés avec **bcrypt** (jamais stockés en clair, 6–72 caractères).
- Authentification par **JWT** (token dans `localStorage`, envoyé dans l'en-tête `Authorization: Bearer ...` ; le frontend purge la session sur 401).
- Chaque route protégée vérifie le **rôle** de l'utilisateur (`requireRole`).
- Téléphones normalisés à l'inscription (format camerounais `6XXXXXXXX`) et à la connexion (accepte `+237`, `00237`, espaces).
- Un travailleur ne peut postuler qu'**une seule fois** par tâche (contrainte `UNIQUE` + vérification serveur).
- Les comptes **suspendus** sont rejetés à chaque requête authentifiée (vérification en base, pas seulement à la connexion).
- **Anti brute-force** : 10 tentatives / 10 min par IP+téléphone sur `/login` et `/register`.
- **Quota WhatsApp** : 1 code / 60 s, 3 codes / heure par numéro, utilisateur et IP.
- La suppression admin d'une tâche **bloquée** rembourse d'abord le client (transaction atomique) ; une tâche en litige doit être tranchée avant suppression.
- Accepter une candidature vérifie que la tâche est toujours `en_attente` (atomique).
- Erreurs API toujours en JSON ; les erreurs internes (500) ne exposent jamais de détail.
- En-têtes de sécurité (`nosniff`, `DENY`, `Referrer-Policy`) et `JWT_SECRET` obligatoire en production.

---

## 🛠️ Scripts npm

| Commande          | Action                                         |
|-------------------|------------------------------------------------|
| `npm install`     | Installe toutes les dépendances                |
| `npm run dev`     | Lance backend + frontend en parallèle          |
| `npm run build`   | Build de production du frontend (client/dist)  |
| `npm start`       | Démarre le serveur (sert aussi le build)       |
| `npm test`        | Tests automatisés (`node --test`)              |
| `npm run install-all` | Alias de `npm install`                     |

> **Prérequis** : Node.js ≥ 22.13 (le serveur utilise `node:sqlite` pour la base de données).

---

## 🎨 Design

- **Mobile First**, moderne (inspiration Yango / Jumia).
- Couleurs : **bleu foncé** (`#1e3a8a`) + **orange** (`#f97316`).
- Cartes arrondies, ombres douces, badges colorés par statut/catégorie.
---

## ☁️ Déploiement (production)

Tout est hébergé sur **Vercel** — frontend statique + API Express en serverless (`api/index.js`), base **Turso** (SQLite cloud).

```bash
vercel --prod --yes   # build + déploiement (variables déjà configurées côté Vercel)
```

- Frontend : `client/` (Vite) — servi en statique.
- API : `api/index.js` — fonction serverless, routes `/api/*` (voir `vercel.json`).
- Base : `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (variables Vercel chiffrées).
- En local : `npm run dev` suffit — SQLite fichier (`file:database.sqlite`), pas besoin de Turso ni de tunnel.
- PWA : `client/public/manifest.webmanifest` + `sw.js` (installable, cache shell uniquement — l'API n'est jamais cachée).
