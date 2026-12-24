import { createClient } from '@libsql/client';
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'database.sqlite');

// Turso (libsql://...) en production, fichier SQLite local en dev/test.
const DB_URL = process.env.TURSO_DATABASE_URL || `file:${DB_PATH}`;

// Garde-fou environnement : en production, on refuse une base locale ou de
// test — une fuite de config ne doit jamais exposer des données de test
// (ou pire, une base vide) aux vrais utilisateurs.
if (process.env.NODE_ENV === 'production') {
  const url = String(DB_URL).toLowerCase();
  // « preview » est autorisé : les previews Vercel tournent aussi en
  // NODE_ENV=production avec leur propre base Turso dédiée.
  const interdit = url.startsWith('file:') || url.includes('localhost') || url.includes('127.0.0.1') || /(^|[-_.])(test|staging|dev)([-_.]|$)/.test(url);
  if (interdit) {
    throw new Error(
      `Base de données interdite en production : ${DB_URL}. ` +
      'Configurez TURSO_DATABASE_URL vers la base Turso de production.'
    );
  }
}
const IS_REMOTE = DB_URL.startsWith('libsql://');
const client = createClient({
  url: DB_URL,
  authToken: process.env.TURSO_AUTH_TOKEN || undefined,
});

// --- Couche de compatibilité : même surface que node:sqlite, mais async ---
// db.prepare(sql) reste synchrone et retourne un statement dont
// get()/all()/run() sont des promesses. all() renvoie un tableau,
// run() renvoie { changes, lastInsertRowid } comme avant.

const normArgs = (args) =>
  args.flatMap((a) => (Array.isArray(a) ? a : [a])).map((a) => (a === undefined ? null : a));

function wrapResultSet(r) {
  return { rows: r.rows, rowsAffected: r.rowsAffected, lastInsertRowid: r.lastInsertRowid };
}

function clientStmt(sql) {
  const exec = (args) => client.execute({ sql, args: normArgs(args) });
  return {
    get: async (...args) => (await exec(args)).rows[0],
    all: async (...args) => (await exec(args)).rows,
    run: async (...args) => {
      const r = await exec(args);
      return { changes: r.rowsAffected, lastInsertRowid: r.lastInsertRowid };
    },
  };
}

function txStmt(tx, sql) {
  const exec = (args) => tx.execute({ sql, args: normArgs(args) });
  return {
    get: async (...args) => (await exec(args)).rows[0],
    all: async (...args) => (await exec(args)).rows,
    run: async (...args) => {
      const r = await exec(args);
      return { changes: r.rowsAffected, lastInsertRowid: r.lastInsertRowid };
    },
  };
}

// Transaction interactive courante (AsyncLocalStorage) : db.prepare()
// l'utilise automatiquement à l'intérieur de tx().
const txStore = new AsyncLocalStorage();

export const db = {
  prepare(sql) {
    const tx = txStore.getStore();
    return tx ? txStmt(tx, sql) : clientStmt(sql);
  },
  // Exécute un script multi-statements (séparés par ';').
  async exec(script) {
    const stmts = script
      .split(';')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s &&
          !/^(BEGIN|COMMIT|END)/i.test(s) &&
          // PRAGMA foreign_keys est géré ailleurs ; sur Turso les pragmas de
          // journalisation (journal_mode, synchronous…) sont refusés par hrana.
          !/^PRAGMA\s+foreign_keys/i.test(s) &&
          !(IS_REMOTE && /^PRAGMA\s+(journal_mode|synchronous|wal_checkpoint|cache_size|mmap_size|temp_store)/i.test(s))
      );
    if (stmts.length === 0) return;
    if (stmts.length === 1) {
      await client.execute(stmts[0]);
      return;
    }
    await client.batch(stmts, 'write');
  },
};

// Transaction atomique : fn() peut être async et utiliser db.prepare()
// normalement — toutes les requêtes sont routées vers la transaction.
export async function tx(fn) {
  const t = await client.transaction('write');
  try {
    const result = await txStore.run(t, fn);
    await t.commit();
    return result;
  } catch (err) {
    try {
      await t.rollback();
    } catch {
      /* ignore */
    }
    throw err;
  }
}

// --- Schéma ---
const SCHEMA = `
CREATE TABLE IF NOT EXISTS utilisateurs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nom           TEXT NOT NULL,
  prenom        TEXT NOT NULL,
  telephone     TEXT UNIQUE NOT NULL,
  ville         TEXT,
  quartier      TEXT,
  mot_de_passe  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('client','travailleur','admin')),
  photo         TEXT,
  disponibilite INTEGER DEFAULT 0,
  suspendu      INTEGER DEFAULT 0,
  latitude      REAL,
  longitude     REAL
);

CREATE TABLE IF NOT EXISTS competences (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  nom  TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS travailleur_competences (
  travailleur_id INTEGER NOT NULL,
  competence_id  INTEGER NOT NULL,
  PRIMARY KEY (travailleur_id, competence_id),
  FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (competence_id)  REFERENCES competences(id)  ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS taches (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id   INTEGER NOT NULL,
  titre       TEXT NOT NULL,
  categorie   TEXT NOT NULL,
  description TEXT,
  quartier    TEXT,
  date_tache  TEXT,
  heure       TEXT,
  budget      INTEGER NOT NULL,
  whatsapp    TEXT,
  statut      TEXT NOT NULL DEFAULT 'en_attente'
              CHECK (statut IN ('en_attente','en_cours','a_valider','terminee','annulee','litige')),
  montant_bloque   INTEGER NOT NULL DEFAULT 0,
  statut_paiement  TEXT NOT NULL DEFAULT 'aucun'
              CHECK (statut_paiement IN ('aucun','bloque','libere','rembourse','litige')),
  date_declaration_fin TEXT,
  travailleur_id INTEGER,
  latitude      REAL,
  longitude     REAL,
  photos        TEXT,
  FOREIGN KEY (client_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS candidatures (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  tache_id        INTEGER NOT NULL,
  travailleur_id  INTEGER NOT NULL,
  statut          TEXT NOT NULL DEFAULT 'en_attente'
                  CHECK (statut IN ('en_attente','acceptee','refusee')),
  date_candidature TEXT DEFAULT (datetime('now')),
  UNIQUE (tache_id, travailleur_id),
  FOREIGN KEY (tache_id)       REFERENCES taches(id)      ON DELETE CASCADE,
  FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS avis (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tache_id       INTEGER NOT NULL,
  client_id      INTEGER NOT NULL,
  travailleur_id INTEGER NOT NULL,
  note           INTEGER NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire    TEXT,
  date_avis      TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (tache_id)       REFERENCES taches(id)      ON DELETE CASCADE,
  FOREIGN KEY (client_id)      REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id INTEGER NOT NULL,
  tache_id       INTEGER,
  type           TEXT NOT NULL
                 CHECK (type IN ('recharge','blocage','liberation','remboursement','commission','retrait','frais_annulation')),
  montant        INTEGER NOT NULL,
  reference      TEXT,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (tache_id)       REFERENCES taches(id)      ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS paiements (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id   INTEGER NOT NULL,
  tache_id         INTEGER,
  type             TEXT NOT NULL CHECK (type IN ('recharge','retrait')),
  montant          INTEGER NOT NULL,
  moyen            TEXT NOT NULL DEFAULT 'orange_money'
                   CHECK (moyen IN ('orange_money','mtn_momo','especes')),
  numero           TEXT,
  reference        TEXT UNIQUE NOT NULL,
  statut           TEXT NOT NULL DEFAULT 'en_attente'
                   CHECK (statut IN ('en_attente','reussi','echoue','expire')),
  provider         TEXT,
  provider_ref     TEXT,
  payment_url      TEXT,
  motif            TEXT,
  effet_applique   INTEGER NOT NULL DEFAULT 0,
  date_creation    TEXT DEFAULT (datetime('now')),
  date_confirmation TEXT,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (tache_id)       REFERENCES taches(id)      ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tache_id       INTEGER NOT NULL,
  expediteur_id  INTEGER NOT NULL,
  contenu        TEXT NOT NULL,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (tache_id)      REFERENCES taches(id)      ON DELETE CASCADE,
  FOREIGN KEY (expediteur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS preuves (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tache_id       INTEGER NOT NULL,
  utilisateur_id INTEGER NOT NULL,
  photo          TEXT NOT NULL,
  commentaire    TEXT,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (tache_id)       REFERENCES taches(id)      ON DELETE CASCADE,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS litiges (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tache_id      INTEGER NOT NULL,
  ouvert_par    INTEGER NOT NULL,
  motif         TEXT,
  statut        TEXT NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert','tranche')),
  decision      TEXT,
  date_creation TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (tache_id)   REFERENCES taches(id)      ON DELETE CASCADE,
  FOREIGN KEY (ouvert_par) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS verifications_whatsapp (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id INTEGER,
  numero         TEXT NOT NULL,
  code_hash      TEXT NOT NULL,
  expire_le      TEXT NOT NULL,
  essais         INTEGER NOT NULL DEFAULT 0,
  verifie        INTEGER NOT NULL DEFAULT 0,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_verif_whatsapp_numero ON verifications_whatsapp(numero);

CREATE TABLE IF NOT EXISTS notifications_whatsapp (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id INTEGER,
  modele         TEXT NOT NULL,
  statut         TEXT NOT NULL DEFAULT 'envoye',
  erreur         TEXT,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS whatsapp_envois (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  numero         TEXT NOT NULL,
  utilisateur_id INTEGER,
  ip             TEXT,
  date_creation  TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_envois_numero ON whatsapp_envois(numero, date_creation);

CREATE TABLE IF NOT EXISTS notifications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  utilisateur_id INTEGER NOT NULL,
  type           TEXT NOT NULL,
  titre          TEXT NOT NULL,
  message        TEXT,
  lien           TEXT,
  lue            INTEGER NOT NULL DEFAULT 0,
  date_creation  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL,
  task_id          INTEGER,
  type             TEXT NOT NULL CHECK(type IN (
                     'DEPOSIT_HOLD', 'RELEASE_TO_WORKER',
                     'REFUND_CLIENT', 'SPLIT_LITIGATION', 'ADJUSTMENT')),
  amount_fcfa      INTEGER NOT NULL CHECK(amount_fcfa > 0),
  compte_debit     TEXT NOT NULL,
  compte_credit    TEXT NOT NULL,
  balance_before   INTEGER NOT NULL,
  balance_after    INTEGER NOT NULL,
  idempotency_key  TEXT NOT NULL UNIQUE,
  motif            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES utilisateurs(id)
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_user  ON wallet_transactions(user_id, id);
-- Immuabilité : aucune route n'exécute UPDATE/DELETE sur wallet_transactions
-- (règle applicative — le splitter exec() ne supporte pas les triggers BEGIN…END).
CREATE INDEX IF NOT EXISTS idx_wallet_tx_tache ON wallet_transactions(task_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL,
  route           TEXT NOT NULL,
  cle             TEXT NOT NULL,
  empreinte       TEXT NOT NULL,
  statut          TEXT NOT NULL DEFAULT 'en_cours'
                  CHECK(statut IN ('en_cours', 'termine', 'echoue')),
  response_status INTEGER,
  response_body   TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, route, cle)
);

CREATE TABLE IF NOT EXISTS task_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL,
  from_state TEXT,
  to_state   TEXT NOT NULL,
  action     TEXT NOT NULL,
  actor_id   INTEGER,
  details    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (task_id) REFERENCES taches(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_events_task ON task_events(task_id, id);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    INTEGER NOT NULL,
  action      TEXT NOT NULL,
  cible       TEXT,
  details     TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (admin_id) REFERENCES utilisateurs(id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     INTEGER NOT NULL,
  reviewer_id INTEGER NOT NULL,
  reviewee_id INTEGER NOT NULL,
  rating      INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (task_id) REFERENCES taches(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewee_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  UNIQUE(task_id, reviewer_id)
);

CREATE INDEX IF NOT EXISTS idx_transactions_utilisateur ON transactions(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_transactions_tache       ON transactions(tache_id);
CREATE INDEX IF NOT EXISTS idx_taches_client            ON taches(client_id);
CREATE INDEX IF NOT EXISTS idx_taches_statut            ON taches(statut);
CREATE INDEX IF NOT EXISTS idx_candidatures_travailleur ON candidatures(travailleur_id);
CREATE INDEX IF NOT EXISTS idx_candidatures_tache       ON candidatures(tache_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user      ON notifications(utilisateur_id, lue, id);
CREATE INDEX IF NOT EXISTS idx_avis_travailleur         ON avis(travailleur_id);
CREATE INDEX IF NOT EXISTS idx_avis_tache               ON avis(tache_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewee         ON reviews(reviewee_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer         ON reviews(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_litiges_tache            ON litiges(tache_id);
CREATE INDEX IF NOT EXISTS idx_messages_tache           ON messages(tache_id, id);
CREATE INDEX IF NOT EXISTS idx_preuves_tache            ON preuves(tache_id);
CREATE INDEX IF NOT EXISTS idx_paiements_utilisateur    ON paiements(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_paiements_reference      ON paiements(reference);
`;

// --- Migrations idempotentes (bases existantes) ---
async function columnNames(table) {
  return (await db.prepare(`PRAGMA table_info(${table})`).all()).map((c) => c.name);
}

// --- Données de départ : compétences proposées aux travailleurs ---
const COMPETENCES = [
  'Ménage', 'Plomberie', 'Électricité', 'Jardinage', 'Maçonnerie',
  'Livraison', 'Informatique', 'Couture', 'Mécanique', 'Baby-sitting',
];

// --- Compte administrateur ---
// Hors production : mot de passe de démonstration documenté (admin123).
// En production : mot de passe aléatoire généré une seule fois, affiché dans
// les logs au premier démarrage (jamais stocké ni rejoué ensuite).
async function ensureAdmin() {
  const adminExiste = await db.prepare("SELECT id FROM utilisateurs WHERE role = 'admin' LIMIT 1").get();
  if (adminExiste) return;
  const motDePasse =
    process.env.NODE_ENV === 'production' ? crypto.randomBytes(8).toString('hex') : 'admin123';
  const hash = bcrypt.hashSync(motDePasse, 10);
  await db.prepare(
    `INSERT INTO utilisateurs (nom, prenom, telephone, ville, quartier, mot_de_passe, role)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('JobDuJour', 'Admin', '699000000', 'Yaoundé', 'Centre', hash, 'admin');
  if (process.env.NODE_ENV === 'production') {
    console.log('\n  [admin] Compte administrateur créé.');
    console.log('  [admin] Téléphone : 699000000 — mot de passe (à conserver) :', motDePasse);
    console.log('  [admin] Ce mot de passe ne sera plus affiché.\n');
  }
}

// --- Recharge Mobile Money simulée pour la démonstration (dev uniquement) ---
// Elle passe par la file `paiements` (provider simulation, confirmation
// immédiate 'reussi') avant de créditer le portefeuille : les budgets bloqués
// des annonces de démo sont donc adossés à des fonds réellement rechargés,
// jamais à un solde fabriqué hors pipeline de paiement.
const insertPaiementSimule = db.prepare(
  `INSERT OR IGNORE INTO paiements
     (utilisateur_id, type, montant, moyen, numero, reference, statut, provider, provider_ref,
      effet_applique, date_confirmation)
   VALUES (?, 'recharge', ?, 'orange_money', ?, ?, 'reussi', 'simulation', ?, 1, datetime('now'))`
);
const insertRechargeTx = db.prepare(
  "INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, ?)"
);
const creditSolde = db.prepare('UPDATE utilisateurs SET solde = solde + ? WHERE id = ?');
async function rechargerCompteDemo(userId, telephone, montant, reference) {
  await insertPaiementSimule.run(userId, montant, telephone, reference, `SIM-${reference}`);
  await insertRechargeTx.run(userId, montant, reference);
  await creditSolde.run(montant, userId);
}

// --- Publications fictives de démonstration (insérées une seule fois, si aucune tâche) ---
async function seedDemoData() {
  const existing = (await db.prepare('SELECT COUNT(*) AS n FROM taches').get()).n;
  if (existing > 0) return;

  const hash = bcrypt.hashSync('pass123', 10);
  const insertUser = db.prepare(
    `INSERT INTO utilisateurs (nom, prenom, telephone, ville, quartier, mot_de_passe, role, solde)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Clients de démonstration (portefeuille vide au départ : ils rechargent
  // ensuite via Mobile Money simulé, comme un utilisateur réel)
  const clients = [
    ['Kamga', 'Paul', '670000010', 'Yaoundé', 'Mvog-Mbi'],
    ['Atangana', 'Rose', '670000011', 'Yaoundé', 'Odza'],
    ['Fouda', 'Jean', '670000012', 'Yaoundé', 'Mvog-Ada'],
    ['Boutique Mama', '', '670000013', 'Yaoundé', 'Nlongkak'],
  ];
  const clientIds = [];
  for (const c of clients) {
    const r = await insertUser.run(c[0], c[1], c[2], c[3], c[4], hash, 'client', 0);
    clientIds.push(r.lastInsertRowid);
  }

  // Travailleurs de démonstration + compétences
  const workers = [
    ['Essomba', 'Marie', '670000020', 'Yaoundé', 'Odza', ['Ménage', 'Livraison']],
    ['Mbarga', 'Luc', '670000021', 'Yaoundé', 'Mvog-Ada', ['Plomberie', 'Électricité']],
    ['Ngo Bassong', 'Sarah', '670000022', 'Yaoundé', 'Biteng', ['Couture', 'Baby-sitting']],
  ];
  const findComp = db.prepare('SELECT id FROM competences WHERE nom = ?');
  const linkComp = db.prepare(
    'INSERT OR IGNORE INTO travailleur_competences (travailleur_id, competence_id) VALUES (?, ?)'
  );
  const workerIds = [];
  for (const w of workers) {
    const r = await insertUser.run(w[0], w[1], w[2], w[3], w[4], hash, 'travailleur', 0);
    const id = r.lastInsertRowid;
    for (const nom of w[5]) {
      const comp = await findComp.get(nom);
      if (comp) await linkComp.run(id, comp.id);
    }
    workerIds.push(id);
  }

  // Dates relatives (toujours "aujourd'hui" ou à venir)
  const fmt = (d) => d.toISOString().split('T')[0];
  const plus = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return fmt(d);
  };

  const insertTask = db.prepare(
    `INSERT INTO taches (client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut, photos)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const taches = [
    [clientIds[0], 'Ménage complet duplex 3 chambres', 'Ménage',
      'Nettoyage complet : sols, sanitaires, cuisine, vitres. Produits fournis.', 'Odza', plus(0), '09:00', 5000, '670000010'],
    [clientIds[1], 'Réparer une fuite de robinet cuisine', 'Plomberie',
      'Fuite sous évier, joint à remplacer. Outils sur place.', 'Mvog-Mbi', plus(0), '14:00', 8000, '670000011'],
    [clientIds[2], 'Installer 2 luminaires au salon', 'Électricité',
      'Pose de 2 plafonniers, raccordement au tableau. Échelle fournie.', 'Mvog-Ada', plus(1), '10:00', 10000, '670000012'],
    [clientIds[3], 'Tonte pelouse et taille des haies', 'Jardinage',
      'Terrain 500 m², tonte + taille haies + désherbage. Outils fournis.', 'Nlongkak', plus(0), '08:00', 7000, '670000013'],
    [clientIds[0], 'Monter un muret de clôture 3 m', 'Maçonnerie',
      'Parpaings et ciment fournis. Main-d\'œuvre uniquement.', 'Biteng', plus(2), '07:00', 25000, '670000010'],
    [clientIds[2], 'Livrer 15 colis dans Mvog-Ada', 'Livraison',
      'Colis légers, moto ou vélo nécessaire. Itinéraire fourni.', 'Mvog-Ada', plus(0), '11:00', 5000, '670000012'],
    [clientIds[1], 'Installer Windows + logiciels sur PC', 'Informatique',
      'Réinstallation système, pilotes et suite bureautique. PC sur place.', 'Odza', plus(1), '15:00', 12000, '670000011'],
    [clientIds[3], 'Ourlet de 5 pantalons', 'Couture',
      'Ourlets simples, retouches légères. Tissus fournis.', 'Biteng', plus(2), '09:00', 6000, '670000013'],
    [clientIds[0], 'Vidange et diagnostic moto', 'Mécanique',
      'Vidange complète + contrôle général. Pièces à prévoir.', 'Mvog-Mbi', plus(0), '16:00', 9000, '670000010'],
    [clientIds[3], 'Garder 2 enfants en soirée', 'Baby-sitting',
      'De 18h à 23h, enfants de 4 et 7 ans. Repas fourni.', 'Nlongkak', plus(1), '18:00', 8000, '670000013'],
  ];

  const tacheIds = [];
  let tIdx = 0;
  for (const t of taches) {
    const photos = JSON.stringify([`https://picsum.photos/seed/jdj-demo-${tIdx}/640/640`]);
    const r = await insertTask.run(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], 'en_attente', photos);
    tacheIds.push(r.lastInsertRowid);
    tIdx += 1;
  }

  // Candidatures fictives
  const insertCand = db.prepare(
    "INSERT OR IGNORE INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, ?)"
  );
  await insertCand.run(tacheIds[0], workerIds[0], 'en_attente'); // Ménage
  await insertCand.run(tacheIds[5], workerIds[0], 'en_attente'); // Livraison
  await insertCand.run(tacheIds[1], workerIds[1], 'en_attente'); // Plomberie
  await insertCand.run(tacheIds[2], workerIds[1], 'en_attente'); // Électricité
  await insertCand.run(tacheIds[7], workerIds[2], 'en_attente'); // Couture

  // Une tâche terminée avec travailleur accepté + avis (pour afficher une note moyenne)
  await insertCand.run(tacheIds[9], workerIds[2], 'acceptee'); // Baby-sitting
  await db.prepare("UPDATE taches SET statut = 'terminee', travailleur_id = ? WHERE id = ?").run(workerIds[2], tacheIds[9]);
  await db.prepare(
    'INSERT INTO avis (tache_id, client_id, travailleur_id, note, commentaire) VALUES (?, ?, ?, ?, ?)'
  ).run(tacheIds[9], clientIds[3], workerIds[2], 5, 'Très sérieuse, enfants ravis. À recommander !');

  // Une tâche en cours
  await insertCand.run(tacheIds[4], workerIds[1], 'acceptee'); // Maçonnerie
  await db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(workerIds[1], tacheIds[4]);

  // --- Cohérence financière de la démo ---
  // Chaque client de démo recharge d'abord son portefeuille via Mobile Money
  // simulé (file `paiements` confirmée + ligne 'recharge'), chaque budget est
  // ensuite réellement bloqué (débit + statut_paiement='bloque'), et la tâche
  // terminée est libérée (commission plateforme + net travailleur). La somme des
  // transactions explique toujours le solde et le parcours escrow complet est
  // jouable sur les annonces fictives (terminer, valider, annuler, litige).
  const debitSolde = db.prepare('UPDATE utilisateurs SET solde = solde - ? WHERE id = ?');
  const insertTx = db.prepare(
    'INSERT INTO transactions (utilisateur_id, tache_id, type, montant, reference) VALUES (?, ?, ?, ?, ?)'
  );
  const marquerBloque = db.prepare(
    "UPDATE taches SET montant_bloque = ?, statut_paiement = 'bloque' WHERE id = ?"
  );
  for (const [i, c] of clients.entries()) {
    await rechargerCompteDemo(Number(clientIds[i]), c[2], config.soldeDepartDemo, `PAY-DEMO-${clientIds[i]}`);
  }
  for (let i = 0; i < taches.length; i++) {
    const clientId = taches[i][0];
    const budget = taches[i][7];
    const tacheId = Number(tacheIds[i]);
    await debitSolde.run(budget, clientId);
    await insertTx.run(clientId, tacheId, 'blocage', budget, `TACHE-${tacheId}`);
    await marquerBloque.run(budget, tacheId);
  }
  const budgetTerminee = taches[9][7];
  const commission = Math.floor((budgetTerminee * config.commissionPct) / 100);
  const net = budgetTerminee - commission;
  const adminId = (await db.prepare("SELECT id FROM utilisateurs WHERE role = 'admin' LIMIT 1").get())?.id;
  await creditSolde.run(net, workerIds[2]);
  await insertTx.run(workerIds[2], Number(tacheIds[9]), 'liberation', net, `TACHE-${tacheIds[9]}`);
  if (adminId) {
    await creditSolde.run(commission, adminId);
    await insertTx.run(adminId, Number(tacheIds[9]), 'commission', commission, `TACHE-${tacheIds[9]}`);
  }
  await db.prepare(
    "UPDATE taches SET statut_paiement = 'libere', montant_bloque = 0 WHERE id = ?"
  ).run(Number(tacheIds[9]));
}

// --- Migration des tâches de démo créées avant l'escrow (bases existantes) ---
// Ces tâches portaient statut_paiement='aucun' : impossible de les déclarer
// terminées, validées ou annulées. La correction est limitée aux clients de
// démonstration (jamais les tâches réelles d'anciennes bases) et idempotente.
async function migrerTachesDemo() {
  const demoPhones = ['670000010', '670000011', '670000012', '670000013'];
  const placeholders = demoPhones.map(() => '?').join(',');
  const aBlocage = db.prepare("SELECT 1 FROM transactions WHERE tache_id = ? AND type = 'blocage'");
  const qTel = db.prepare('SELECT telephone FROM utilisateurs WHERE id = ?');
  const adminId = (await db.prepare("SELECT id FROM utilisateurs WHERE role = 'admin' LIMIT 1").get())?.id;

  // 1) Les anciennes lignes 'SOLDE_DEMO' (solde offert hors pipeline) deviennent
  //    des recharges adossées à un paiement confirmé de la file `paiements`.
  const lignesSoldeDemo = await db
    .prepare(
      "SELECT utilisateur_id, SUM(montant) AS total FROM transactions WHERE reference = 'SOLDE_DEMO' GROUP BY utilisateur_id"
    )
    .all();
  const setReferenceTx = db.prepare(
    "UPDATE transactions SET reference = ? WHERE utilisateur_id = ? AND reference = 'SOLDE_DEMO'"
  );
  for (const row of lignesSoldeDemo) {
    const ref = `PAY-DEMO-${row.utilisateur_id}`;
    await insertPaiementSimule.run(
      row.utilisateur_id,
      row.total,
      (await qTel.get(row.utilisateur_id))?.telephone || null,
      ref,
      `SIM-${ref}`
    );
    await setReferenceTx.run(ref, row.utilisateur_id);
  }

  const anciennes = await db
    .prepare(
      `SELECT t.* FROM taches t
       JOIN utilisateurs u ON u.id = t.client_id
       WHERE t.statut_paiement = 'aucun' AND u.telephone IN (${placeholders})`
    )
    .all(...demoPhones);

  // 2) Fonds réels nécessaires : si le solde journalisé du client de démo ne
  //    couvre pas les budgets à bloquer, on comble par une recharge Mobile
  //    Money simulée (jamais de débit à découvert).
  const besoin = new Map();
  for (const t of anciennes) {
    if (await aBlocage.get(t.id)) continue;
    besoin.set(t.client_id, (besoin.get(t.client_id) || 0) + t.budget);
  }
  const qSolde = db.prepare('SELECT solde FROM utilisateurs WHERE id = ?');
  for (const [clientId, total] of besoin) {
    const manque = total - ((await qSolde.get(clientId))?.solde ?? 0);
    if (manque > 0) {
      await rechargerCompteDemo(
        clientId,
        (await qTel.get(clientId))?.telephone || null,
        manque,
        `PAY-DEMO-TOP-${clientId}`
      );
    }
  }
  if (!anciennes.length) return;
  await tx(async () => {
    // Statements préparés DANS la transaction (routés via AsyncLocalStorage).
    const debitSolde = db.prepare('UPDATE utilisateurs SET solde = solde - ? WHERE id = ?');
    const creditSolde = db.prepare('UPDATE utilisateurs SET solde = solde + ? WHERE id = ?');
    const insertTxTx = db.prepare(
      'INSERT INTO transactions (utilisateur_id, tache_id, type, montant, reference) VALUES (?, ?, ?, ?, ?)'
    );
    for (const t of anciennes) {
      if (await aBlocage.get(t.id)) continue; // déjà corrigée
      if (t.statut === 'terminee' && t.travailleur_id) {
        const commission = Math.floor((t.budget * config.commissionPct) / 100);
        const net = t.budget - commission;
        await debitSolde.run(t.budget, t.client_id);
        await insertTxTx.run(t.client_id, t.id, 'blocage', t.budget, `TACHE-${t.id}`);
        await creditSolde.run(net, t.travailleur_id);
        await insertTxTx.run(t.travailleur_id, t.id, 'liberation', net, `TACHE-${t.id}`);
        if (adminId) {
          await creditSolde.run(commission, adminId);
          await insertTxTx.run(adminId, t.id, 'commission', commission, `TACHE-${t.id}`);
        }
        await db.prepare(
          "UPDATE taches SET statut_paiement = 'libere', montant_bloque = 0 WHERE id = ?"
        ).run(t.id);
      } else if (['en_attente', 'en_cours', 'a_valider'].includes(t.statut)) {
        await debitSolde.run(t.budget, t.client_id);
        await insertTxTx.run(t.client_id, t.id, 'blocage', t.budget, `TACHE-${t.id}`);
        await db.prepare(
          "UPDATE taches SET montant_bloque = ?, statut_paiement = 'bloque' WHERE id = ?"
        ).run(t.budget, t.id);
      } else {
        // annulee / litige ancien : soldée sans mouvement de fonds.
        await db.prepare(
          "UPDATE taches SET statut_paiement = 'rembourse', montant_bloque = 0 WHERE id = ?"
        ).run(t.id);
      }
    }
  });
}

// --- Initialisation (idempotente) : schéma + migrations + seeds ---
let initPromise = null;
export function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      await db.exec(SCHEMA);
      await db.exec('PRAGMA journal_mode = WAL;');
      await db.exec('PRAGMA foreign_keys = ON;');

      // utilisateurs.solde
      if (!(await columnNames('utilisateurs')).includes('solde')) {
        await db.exec('ALTER TABLE utilisateurs ADD COLUMN solde INTEGER NOT NULL DEFAULT 0');
      }

      // utilisateurs.whatsapp / whatsapp_verifie / notifications_opt_in / GPS
      {
        const ucols = await columnNames('utilisateurs');
        if (!ucols.includes('whatsapp')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN whatsapp TEXT');
        }
        if (!ucols.includes('whatsapp_verifie')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN whatsapp_verifie INTEGER NOT NULL DEFAULT 0');
        }
        if (!ucols.includes('notifications_opt_in')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN notifications_opt_in INTEGER NOT NULL DEFAULT 1');
        }
        if (!ucols.includes('latitude')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN latitude REAL');
        }
        if (!ucols.includes('longitude')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN longitude REAL');
        }
        if (!ucols.includes('is_verified')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0');
        }
        if (!ucols.includes('verified_at')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN verified_at TEXT');
        }
        if (!ucols.includes('justificatif')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN justificatif TEXT');
        }
        if (!ucols.includes('bio')) {
          await db.exec('ALTER TABLE utilisateurs ADD COLUMN bio TEXT');
        }
      }

      // taches.commission_pct : taux de commission figé à la publication.
      {
        const tcols2 = await columnNames('taches');
        if (!tcols2.includes('commission_pct')) {
          await db.exec('ALTER TABLE taches ADD COLUMN commission_pct INTEGER');
        }
      }

      // taches : position GPS optionnelle (remplie à la publication)
      {
        const tcols = await columnNames('taches');
        if (!tcols.includes('latitude')) {
          await db.exec('ALTER TABLE taches ADD COLUMN latitude REAL');
        }
        if (!tcols.includes('longitude')) {
          await db.exec('ALTER TABLE taches ADD COLUMN longitude REAL');
        }
        if (!tcols.includes('photos')) {
          await db.exec('ALTER TABLE taches ADD COLUMN photos TEXT');
        }
      }
      // Quartier « Mokolo » (un marché, pas un quartier) → remplacé par Mvog-Ada.
      await db.exec("UPDATE utilisateurs SET quartier = 'Mvog-Ada' WHERE quartier = 'Mokolo'");
      await db.exec("UPDATE taches SET quartier = 'Mvog-Ada' WHERE quartier = 'Mokolo'");
      await db.exec('CREATE INDEX IF NOT EXISTS idx_taches_position ON taches(latitude, longitude)');

      // taches : reconstruire la table si l'ancien schéma (sans montant_bloque) est présent.
      // Nécessaire car la contrainte CHECK(statut) d'origine n'autorise pas 'a_valider'/'litige'.
      if (!(await columnNames('taches')).includes('montant_bloque')) {
        await db.exec('PRAGMA foreign_keys = OFF');
        await db.exec(`
          CREATE TABLE taches_new (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id   INTEGER NOT NULL,
            titre       TEXT NOT NULL,
            categorie   TEXT NOT NULL,
            description TEXT,
            quartier    TEXT,
            date_tache  TEXT,
            heure       TEXT,
            budget      INTEGER NOT NULL,
            whatsapp    TEXT,
            statut      TEXT NOT NULL DEFAULT 'en_attente'
                        CHECK (statut IN ('en_attente','en_cours','a_valider','terminee','annulee','litige')),
            montant_bloque   INTEGER NOT NULL DEFAULT 0,
            statut_paiement  TEXT NOT NULL DEFAULT 'aucun'
                        CHECK (statut_paiement IN ('aucun','bloque','libere','rembourse','litige')),
            date_declaration_fin TEXT,
            travailleur_id INTEGER,
            latitude      REAL,
            longitude     REAL,
            photos        TEXT,
            FOREIGN KEY (client_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
            FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE SET NULL
          )
        `);
        await db.exec(`
          INSERT INTO taches_new (id, client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut)
            SELECT id, client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut FROM taches
        `);
        await db.exec('DROP TABLE taches');
        await db.exec('ALTER TABLE taches_new RENAME TO taches');
        await db.exec('PRAGMA foreign_keys = ON');
      }

      // Backfill photos pour les tâches existantes sans image (démo & anciennes).
      // URLs placeholders stables (picsum) — format JSON array comme en prod.
      await db.exec(`
        UPDATE taches
        SET photos = '["https://picsum.photos/seed/jdj-' || id || '/640/640"]'
        WHERE photos IS NULL OR photos = ''
      `);

      // Backfill travailleur_id pour les tâches en cours issues d'une candidature acceptée.
      await db.exec(`
        UPDATE taches SET travailleur_id = (
          SELECT travailleur_id FROM candidatures
          WHERE tache_id = taches.id AND statut = 'acceptee' LIMIT 1
        )
        WHERE travailleur_id IS NULL AND EXISTS (
          SELECT 1 FROM candidatures WHERE tache_id = taches.id AND statut = 'acceptee'
        )
      `);

      // Compétences de départ
      const insertComp = db.prepare('INSERT OR IGNORE INTO competences (nom) VALUES (?)');
      for (const nom of COMPETENCES) await insertComp.run(nom);

      await ensureAdmin();

      // --- Environnement ---
      // Comptes et annonces de démonstration (mots de passe faibles connus, recharges
      // simulées) : uniquement en développement, sauf si SEED_DEMO=1 est posé
      // explicitement (démo/hebergement de présentation).
      if (process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO === '1') {
        await seedDemoData();
        await migrerTachesDemo();

        // --- Comptes de démo : considérés comme ayant un WhatsApp vérifié ---
        await db.exec(`
          UPDATE utilisateurs SET whatsapp = telephone, whatsapp_verifie = 1
          WHERE whatsapp_verifie = 0
            AND telephone IN ('670000010','670000011','670000012','670000013','670000020','670000021','670000022')
        `);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export default db;
