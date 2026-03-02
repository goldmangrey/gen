import { DatabaseSync } from "node:sqlite";

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      displayName TEXT NOT NULL,
      originalName TEXT NOT NULL,
      storedFileName TEXT NOT NULL,
      uploadDate TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT,
      lastSyncAt TEXT
    );

    CREATE TABLE IF NOT EXISTS document_device_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      documentId TEXT NOT NULL,
      deviceId TEXT NOT NULL,
      syncCount INTEGER NOT NULL DEFAULT 0,
      isAcknowledged INTEGER NOT NULL DEFAULT 0,
      ackDate TEXT,
      isArchivedForDevice INTEGER NOT NULL DEFAULT 0,
      progress INTEGER NOT NULL DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
      updatedAt TEXT NOT NULL,
      UNIQUE(documentId, deviceId),
      FOREIGN KEY(documentId) REFERENCES documents(id) ON DELETE CASCADE,
      FOREIGN KEY(deviceId) REFERENCES devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS document_user_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      documentId TEXT NOT NULL,
      deviceId TEXT NOT NULL,
      userId TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
      isAcknowledged INTEGER NOT NULL DEFAULT 0,
      ackDate TEXT,
      updatedAt TEXT NOT NULL,
      UNIQUE(documentId, deviceId, userId),
      FOREIGN KEY(documentId) REFERENCES documents(id) ON DELETE CASCADE,
      FOREIGN KEY(deviceId) REFERENCES devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sync_selections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deviceId TEXT NOT NULL,
      documentId TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      UNIQUE(deviceId, documentId),
      FOREIGN KEY(deviceId) REFERENCES devices(id) ON DELETE CASCADE,
      FOREIGN KEY(documentId) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_document_status_device ON document_device_status(deviceId, documentId);
    CREATE INDEX IF NOT EXISTS idx_user_status_device_doc ON document_user_status(deviceId, documentId);
    CREATE INDEX IF NOT EXISTS idx_sync_selections_device ON sync_selections(deviceId, createdAt);

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const columns = db.prepare("PRAGMA table_info(document_device_status)").all() as Array<{ name: string }>;
  const hasSyncCountColumn = columns.some((column) => column.name === "syncCount");
  const hasArchiveColumn = columns.some((column) => column.name === "isArchivedForDevice");
  if (!hasSyncCountColumn) {
    db.exec("ALTER TABLE document_device_status ADD COLUMN syncCount INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasArchiveColumn) {
    db.exec("ALTER TABLE document_device_status ADD COLUMN isArchivedForDevice INTEGER NOT NULL DEFAULT 0");
  }

}
