import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'database.sqlite');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Transaction atomique synchrone (driver node:sqlite, pas de .transaction()).
export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

db.exec(`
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

CREATE INDEX IF NOT EXISTS idx_transactions_utilisateur ON transactions(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_transactions_tache       ON transactions(tache_id);
CREATE INDEX IF NOT EXISTS idx_taches_client            ON taches(client_id);
CREATE INDEX IF NOT EXISTS idx_taches_statut            ON taches(statut);
CREATE INDEX IF NOT EXISTS idx_candidatures_travailleur ON candidatures(travailleur_id);
CREATE INDEX IF NOT EXISTS idx_avis_travailleur         ON avis(travailleur_id);
CREATE INDEX IF NOT EXISTS idx_avis_tache               ON avis(tache_id);
CREATE INDEX IF NOT EXISTS idx_litiges_tache            ON litiges(tache_id);
CREATE INDEX IF NOT EXISTS idx_paiements_utilisateur    ON paiements(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_paiements_reference      ON paiements(reference);
`);

// --- Migrations idempotentes (bases existantes) ---
function columnNames(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
}

// utilisateurs.solde
if (!columnNames('utilisateurs').includes('solde')) {
  db.exec('ALTER TABLE utilisateurs ADD COLUMN solde INTEGER NOT NULL DEFAULT 0');
}

// utilisateurs.whatsapp / whatsapp_verifie / notifications_opt_in
{
  const ucols = columnNames('utilisateurs');
  if (!ucols.includes('whatsapp')) {
    db.exec('ALTER TABLE utilisateurs ADD COLUMN whatsapp TEXT');
  }
  if (!ucols.includes('whatsapp_verifie')) {
    db.exec('ALTER TABLE utilisateurs ADD COLUMN whatsapp_verifie INTEGER NOT NULL DEFAULT 0');
  }
  if (!ucols.includes('notifications_opt_in')) {
    db.exec('ALTER TABLE utilisateurs ADD COLUMN notifications_opt_in INTEGER NOT NULL DEFAULT 1');
  }
  if (!ucols.includes('latitude')) {
    db.exec('ALTER TABLE utilisateurs ADD COLUMN latitude REAL');
  }
  if (!ucols.includes('longitude')) {
    db.exec('ALTER TABLE utilisateurs ADD COLUMN longitude REAL');
  }
}

// taches : position GPS optionnelle (remplie à la publication)
{
  const tcols = columnNames('taches');
  if (!tcols.includes('latitude')) {
    db.exec('ALTER TABLE taches ADD COLUMN latitude REAL');
  }
  if (!tcols.includes('longitude')) {
    db.exec('ALTER TABLE taches ADD COLUMN longitude REAL');
  }
}
db.exec('CREATE INDEX IF NOT EXISTS idx_taches_position ON taches(latitude, longitude)');

// taches : reconstruire la table si l'ancien schéma (sans montant_bloque) est présent.
// Nécessaire car la contrainte CHECK(statut) d'origine n'autorise pas 'a_valider'/'litige'.
if (!columnNames('taches').includes('montant_bloque')) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`
    BEGIN;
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
      FOREIGN KEY (client_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
      FOREIGN KEY (travailleur_id) REFERENCES utilisateurs(id) ON DELETE SET NULL
    );
    INSERT INTO taches_new (id, client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut)
      SELECT id, client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut FROM taches;
    DROP TABLE taches;
    ALTER TABLE taches_new RENAME TO taches;
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON');
}

// Backfill travailleur_id pour les tâches en cours issues d'une candidature acceptée.
db.exec(`
  UPDATE taches SET travailleur_id = (
    SELECT travailleur_id FROM candidatures
    WHERE tache_id = taches.id AND statut = 'acceptee' LIMIT 1
  )
  WHERE travailleur_id IS NULL AND EXISTS (
    SELECT 1 FROM candidatures WHERE tache_id = taches.id AND statut = 'acceptee'
  );
`);

// --- Données de départ : compétences proposées aux travailleurs ---
const COMPETENCES = [
  'Ménage', 'Plomberie', 'Électricité', 'Jardinage', 'Maçonnerie',
  'Livraison', 'Informatique', 'Couture', 'Mécanique', 'Baby-sitting',
];
const insertComp = db.prepare('INSERT OR IGNORE INTO competences (nom) VALUES (?)');
for (const nom of COMPETENCES) insertComp.run(nom);

// --- Compte administrateur par défaut (téléphone : 699000000 / mot de passe : admin123) ---
const admin = db.prepare("SELECT id FROM utilisateurs WHERE role = 'admin' LIMIT 1").get();
if (!admin) {
  const hash = bcrypt.hashSync('admin123', 10);
  db.prepare(
    `INSERT INTO utilisateurs (nom, prenom, telephone, ville, quartier, mot_de_passe, role)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('JobDuJour', 'Admin', '699000000', 'Yaoundé', 'Centre', hash, 'admin');
}

// --- Publications fictives de démonstration (insérées une seule fois, si aucune tâche) ---
function seedDemoData() {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM taches').get().n;
  if (existing > 0) return;

  const hash = bcrypt.hashSync('pass123', 10);
  const insertUser = db.prepare(
    `INSERT INTO utilisateurs (nom, prenom, telephone, ville, quartier, mot_de_passe, role, solde)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Clients de démonstration (solde de départ offert)
  const clients = [
    ['Kamga', 'Paul', '670000010', 'Yaoundé', 'Mvog-Mbi'],
    ['Atangana', 'Rose', '670000011', 'Yaoundé', 'Odza'],
    ['Fouda', 'Jean', '670000012', 'Yaoundé', 'Mokolo'],
    ['Boutique Mama', '', '670000013', 'Yaoundé', 'Nlongkak'],
  ];
  const clientIds = clients.map((c) =>
    insertUser.run(c[0], c[1], c[2], c[3], c[4], hash, 'client', config.soldeDepartDemo).lastInsertRowid
  );

  // Travailleurs de démonstration + compétences
  const workers = [
    ['Essomba', 'Marie', '670000020', 'Yaoundé', 'Odza', ['Ménage', 'Livraison']],
    ['Mbarga', 'Luc', '670000021', 'Yaoundé', 'Mokolo', ['Plomberie', 'Électricité']],
    ['Ngo Bassong', 'Sarah', '670000022', 'Yaoundé', 'Biteng', ['Couture', 'Baby-sitting']],
  ];
  const findComp = db.prepare('SELECT id FROM competences WHERE nom = ?');
  const linkComp = db.prepare(
    'INSERT OR IGNORE INTO travailleur_competences (travailleur_id, competence_id) VALUES (?, ?)'
  );
  const workerIds = workers.map((w) => {
    const id = insertUser.run(w[0], w[1], w[2], w[3], w[4], hash, 'travailleur', 0).lastInsertRowid;
    for (const nom of w[5]) {
      const comp = findComp.get(nom);
      if (comp) linkComp.run(id, comp.id);
    }
    return id;
  });

  // Dates relatives (toujours "aujourd'hui" ou à venir)
  const fmt = (d) => d.toISOString().split('T')[0];
  const plus = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return fmt(d);
  };

  const insertTask = db.prepare(
    `INSERT INTO taches (client_id, titre, categorie, description, quartier, date_tache, heure, budget, whatsapp, statut)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const taches = [
    [clientIds[0], 'Ménage complet duplex 3 chambres', 'Ménage',
      'Nettoyage complet : sols, sanitaires, cuisine, vitres. Produits fournis.', 'Odza', plus(0), '09:00', 5000, '670000010'],
    [clientIds[1], 'Réparer une fuite de robinet cuisine', 'Plomberie',
      'Fuite sous évier, joint à remplacer. Outils sur place.', 'Mvog-Mbi', plus(0), '14:00', 8000, '670000011'],
    [clientIds[2], 'Installer 2 luminaires au salon', 'Électricité',
      'Pose de 2 plafonniers, raccordement au tableau. Échelle fournie.', 'Mokolo', plus(1), '10:00', 10000, '670000012'],
    [clientIds[3], 'Tonte pelouse et taille des haies', 'Jardinage',
      'Terrain 500 m², tonte + taille haies + désherbage. Outils fournis.', 'Nlongkak', plus(0), '08:00', 7000, '670000013'],
    [clientIds[0], 'Monter un muret de clôture 3 m', 'Maçonnerie',
      'Parpaings et ciment fournis. Main-d\'œuvre uniquement.', 'Biteng', plus(2), '07:00', 25000, '670000010'],
    [clientIds[2], 'Livrer 15 colis dans Mokolo', 'Livraison',
      'Colis légers, moto ou vélo nécessaire. Itinéraire fourni.', 'Mokolo', plus(0), '11:00', 5000, '670000012'],
    [clientIds[1], 'Installer Windows + logiciels sur PC', 'Informatique',
      'Réinstallation système, pilotes et suite bureautique. PC sur place.', 'Odza', plus(1), '15:00', 12000, '670000011'],
    [clientIds[3], 'Ourlet de 5 pantalons', 'Couture',
      'Ourlets simples, retouches légères. Tissus fournis.', 'Biteng', plus(2), '09:00', 6000, '670000013'],
    [clientIds[0], 'Vidange et diagnostic moto', 'Mécanique',
      'Vidange complète + contrôle général. Pièces à prévoir.', 'Mvog-Mbi', plus(0), '16:00', 9000, '670000010'],
    [clientIds[3], 'Garder 2 enfants en soirée', 'Baby-sitting',
      'De 18h à 23h, enfants de 4 et 7 ans. Repas fourni.', 'Nlongkak', plus(1), '18:00', 8000, '670000013'],
  ];

  const tacheIds = taches.map((t) =>
    insertTask.run(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], 'en_attente').lastInsertRowid
  );

  // Candidatures fictives
  const insertCand = db.prepare(
    "INSERT OR IGNORE INTO candidatures (tache_id, travailleur_id, statut) VALUES (?, ?, ?)"
  );
  insertCand.run(tacheIds[0], workerIds[0], 'en_attente'); // Ménage
  insertCand.run(tacheIds[5], workerIds[0], 'en_attente'); // Livraison
  insertCand.run(tacheIds[1], workerIds[1], 'en_attente'); // Plomberie
  insertCand.run(tacheIds[2], workerIds[1], 'en_attente'); // Électricité
  insertCand.run(tacheIds[7], workerIds[2], 'en_attente'); // Couture

  // Une tâche terminée avec travailleur accepté + avis (pour afficher une note moyenne)
  insertCand.run(tacheIds[9], workerIds[2], 'acceptee'); // Baby-sitting
  db.prepare("UPDATE taches SET statut = 'terminee', travailleur_id = ? WHERE id = ?").run(workerIds[2], tacheIds[9]);
  db.prepare(
    'INSERT INTO avis (tache_id, client_id, travailleur_id, note, commentaire) VALUES (?, ?, ?, ?, ?)'
  ).run(tacheIds[9], clientIds[3], workerIds[2], 5, 'Très sérieuse, enfants ravis. À recommander !');

  // Une tâche en cours
  insertCand.run(tacheIds[4], workerIds[1], 'acceptee'); // Maçonnerie
  db.prepare("UPDATE taches SET statut = 'en_cours', travailleur_id = ? WHERE id = ?").run(workerIds[1], tacheIds[4]);
}

seedDemoData();

// --- Solde de départ (une seule fois) pour les clients de démo d'une base existante ---
// On enregistre aussi la transaction "recharge" correspondante pour que la somme
// des transactions explique toujours le solde.
{
  const demoPhones = ['670000010', '670000011', '670000012', '670000013'];
  const placeholders = demoPhones.map(() => '?').join(',');
  const aGranter = db
    .prepare(
      `SELECT id FROM utilisateurs
       WHERE role = 'client' AND solde = 0 AND telephone IN (${placeholders})
         AND NOT EXISTS (SELECT 1 FROM transactions WHERE utilisateur_id = utilisateurs.id)`
    )
    .all(...demoPhones);
  const insertRecharge = db.prepare(
    "INSERT INTO transactions (utilisateur_id, type, montant, reference) VALUES (?, 'recharge', ?, 'SOLDE_DEMO')"
  );
  const setSolde = db.prepare('UPDATE utilisateurs SET solde = ? WHERE id = ?');
  for (const u of aGranter) {
    insertRecharge.run(u.id, config.soldeDepartDemo);
    setSolde.run(config.soldeDepartDemo, u.id);
  }
}

// --- Comptes de démo : considérés comme ayant un WhatsApp vérifié ---
db.exec(`
  UPDATE utilisateurs SET whatsapp = telephone, whatsapp_verifie = 1
  WHERE whatsapp_verifie = 0
    AND telephone IN ('670000010','670000011','670000012','670000013','670000020','670000021','670000022')
`);

export default db;