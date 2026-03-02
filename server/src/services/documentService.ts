import fs from "node:fs";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import { db } from "../db/client.js";
import { PDF_DIR } from "../utils/paths.js";
import { toIsoNow } from "../utils/date.js";
import { SyncInPayloadItem, USER_IDS } from "../types/common.js";

type DocRow = {
  id: string;
  displayName: string;
  originalName: string;
  storedFileName: string;
  uploadDate: string;
};

type DeviceStatusRow = {
  documentId: string;
  syncCount: number;
  isAcknowledged: number;
  isArchivedForDevice: number;
  progress: number;
};

type UserStatusRow = {
  documentId: string;
  userId: string;
  progress: number;
  isAcknowledged: number;
};

type SyncOutDoc = {
  id: string;
  displayName: string;
  storedFileName: string;
  syncCount: number;
};

const activeSyncByDevice = new Set<string>();
const MAX_SYNC_BEFORE_ARCHIVE = 3;

function inTransaction(work: () => void): void {
  db.exec("BEGIN");
  try {
    work();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function getSyncOutDocuments(deviceId: string): SyncOutDoc[] {
  return db
    .prepare(
      `
      SELECT d.id,
             d.displayName,
             d.storedFileName,
             COALESCE(s.syncCount, 0) AS syncCount
      FROM documents d
      LEFT JOIN document_device_status s ON s.documentId = d.id AND s.deviceId = ?
      WHERE COALESCE(s.isArchivedForDevice, 0) = 0
      ORDER BY d.uploadDate ASC
      `,
    )
    .all(deviceId) as SyncOutDoc[];
}

export function ensureDevice(deviceId: string, name?: string): void {
  const existing = db
    .prepare("SELECT id FROM devices WHERE id = ?")
    .get(deviceId) as { id: string } | undefined;

  if (!existing) {
    db.prepare("INSERT INTO devices (id, name, lastSyncAt) VALUES (?, ?, ?)")
      .run(deviceId, name ?? null, null);
    return;
  }

  if (name && name.trim().length > 0) {
    db.prepare("UPDATE devices SET name = ? WHERE id = ?").run(name.trim(), deviceId);
  }
}

export function listRegisteredDevices() {
  return db
    .prepare(
      `
      SELECT id, name, lastSyncAt
      FROM devices
      ORDER BY CASE WHEN lastSyncAt IS NULL THEN 1 ELSE 0 END,
               lastSyncAt DESC,
               id ASC
      `,
    )
    .all() as Array<{ id: string; name: string | null; lastSyncAt: string | null }>;
}

export function createDocuments(
  files: Array<{ buffer: Buffer; originalname: string }>,
): Array<{ id: string; displayName: string; originalName: string; uploadDate: string }> {
  const now = toIsoNow();
  const insertStmt = db.prepare(
    "INSERT INTO documents (id, displayName, originalName, storedFileName, uploadDate) VALUES (?, ?, ?, ?, ?)",
  );

  const result: Array<{ id: string; displayName: string; originalName: string; uploadDate: string }> = [];

  inTransaction(() => {
    for (const file of files) {
      const id = uuidv4();
      const storedFileName = `${uuidv4()}.pdf`;
      const displayName = path.basename(file.originalname, path.extname(file.originalname));

      fs.writeFileSync(path.resolve(PDF_DIR, storedFileName), file.buffer);
      insertStmt.run(id, displayName, file.originalname, storedFileName, now);
      result.push({ id, displayName, originalName: file.originalname, uploadDate: now });
    }
  });

  return result;
}

export function listDocuments(deviceId: string) {
  ensureDevice(deviceId);

  const docs = db
    .prepare("SELECT id, displayName, originalName, storedFileName, uploadDate FROM documents ORDER BY uploadDate DESC")
    .all() as DocRow[];

  const deviceStatusRows = db
    .prepare(
      `SELECT documentId, syncCount, isAcknowledged, isArchivedForDevice, progress
       FROM document_device_status
       WHERE deviceId = ?`,
    )
    .all(deviceId) as DeviceStatusRow[];

  const userRows = db
    .prepare(
      "SELECT documentId, userId, progress, isAcknowledged FROM document_user_status WHERE deviceId = ?",
    )
    .all(deviceId) as UserStatusRow[];

  const deviceStatusMap = new Map(deviceStatusRows.map((row) => [row.documentId, row]));
  const userMap = new Map<string, Map<string, UserStatusRow>>();

  for (const row of userRows) {
    if (!userMap.has(row.documentId)) {
      userMap.set(row.documentId, new Map());
    }
    userMap.get(row.documentId)?.set(row.userId, row);
  }

  return docs.map((doc) => {
    const ds = deviceStatusMap.get(doc.id);
    const userStats = userMap.get(doc.id) ?? new Map<string, UserStatusRow>();

    const users = Object.fromEntries(
      USER_IDS.map((userId) => {
        const userStatus = userStats.get(userId);
        return [
          userId,
          {
            progress: userStatus?.progress ?? 0,
            isAcknowledged: Boolean(userStatus?.isAcknowledged ?? 0),
          },
        ];
      }),
    );

    let syncStatus = "Не синхронизирован";
    if (ds?.isArchivedForDevice) {
      syncStatus = "Архивирован";
    } else if (ds?.isAcknowledged) {
      syncStatus = "Ознакомлен";
    } else if ((ds?.syncCount ?? 0) > 0) {
      syncStatus = "Синхронизирован";
    }

    return {
      id: doc.id,
      displayName: doc.displayName,
      originalName: doc.originalName,
      uploadDate: doc.uploadDate,
      sync: {
        deviceId,
        syncCount: ds?.syncCount ?? 0,
        progress: ds?.progress ?? 0,
        isAcknowledged: Boolean(ds?.isAcknowledged ?? 0),
        status: syncStatus,
      },
      users,
    };
  });
}

export function renameDocument(documentId: string, displayName: string) {
  const trimmed = displayName.trim();
  db.prepare("UPDATE documents SET displayName = ? WHERE id = ?").run(trimmed, documentId);

  return db
    .prepare("SELECT id, displayName, originalName, uploadDate FROM documents WHERE id = ?")
    .get(documentId) as { id: string; displayName: string; originalName: string; uploadDate: string } | undefined;
}

export function getDocumentFile(documentId: string): { filePath: string; originalName: string } | null {
  const row = db
    .prepare("SELECT storedFileName, originalName FROM documents WHERE id = ?")
    .get(documentId) as { storedFileName: string; originalName: string } | undefined;

  if (!row) {
    return null;
  }

  return {
    filePath: path.resolve(PDF_DIR, row.storedFileName),
    originalName: row.originalName,
  };
}

export function syncOut(deviceId: string, baseUrl: string) {
  ensureDevice(deviceId);
  const docs = getSyncOutDocuments(deviceId);
  const syncOutItems = docs.map((doc) => ({
    documentId: doc.id,
    displayName: doc.displayName,
    fileUrl: `${baseUrl}/api/documents/${doc.id}/file`,
    isNew: doc.syncCount === 0,
  }));

  return syncOutItems;
}

export function syncOutForDevice(deviceId: string, baseUrl: string) {
  ensureDevice(deviceId);
  const now = toIsoNow();
  const docs = getSyncOutDocuments(deviceId);

  const upsertStatus = db.prepare(
    `
    INSERT INTO document_device_status (
      documentId,
      deviceId,
      syncCount,
      isAcknowledged,
      ackDate,
      isArchivedForDevice,
      progress,
      updatedAt
    )
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT(documentId, deviceId)
    DO UPDATE SET syncCount = excluded.syncCount,
                  isArchivedForDevice = excluded.isArchivedForDevice,
                  updatedAt = excluded.updatedAt
    `,
  );
  const getExistingStatus = db.prepare(
    `SELECT syncCount, isAcknowledged, ackDate
     FROM document_device_status
     WHERE documentId = ? AND deviceId = ?`,
  );
  const syncOutItems: Array<{ documentId: string; displayName: string; isNew: boolean }> = [];

  inTransaction(() => {
    for (const doc of docs) {
      const existing = getExistingStatus.get(doc.id, deviceId) as
        | { syncCount: number; isAcknowledged: number; ackDate: string | null }
        | undefined;

      const previousSyncCount = existing?.syncCount ?? 0;
      const nextSyncCount = previousSyncCount + 1;
      // Archive only after a document has completed three sync cycles on this device.
      const shouldArchiveForDevice = nextSyncCount >= MAX_SYNC_BEFORE_ARCHIVE;

      upsertStatus.run(
        doc.id,
        deviceId,
        nextSyncCount,
        existing?.isAcknowledged ?? 0,
        existing?.ackDate ?? null,
        shouldArchiveForDevice ? 1 : 0,
        now,
      );

      syncOutItems.push({
        documentId: doc.id,
        displayName: doc.displayName,
        isNew: previousSyncCount === 0,
      });
    }
  });

  return syncOutItems.map((item) => ({
    documentId: item.documentId,
    displayName: item.displayName,
    fileUrl: `${baseUrl}/api/documents/${item.documentId}/file`,
    isNew: item.isNew,
  }));
}

function recalcDeviceStatus(documentId: string, deviceId: string, now: string): void {
  const rows = db
    .prepare(
      "SELECT userId, progress, isAcknowledged, ackDate FROM document_user_status WHERE documentId = ? AND deviceId = ?",
    )
    .all(documentId, deviceId) as Array<{
      userId: string;
      progress: number;
      isAcknowledged: number;
      ackDate: string | null;
    }>;

  const statusByUser = new Map(rows.map((row) => [row.userId, row]));
  let totalProgress = 0;
  let hasAcknowledgedUser = false;
  let maxAckDate: string | null = null;

  for (const userId of USER_IDS) {
    const row = statusByUser.get(userId);
    totalProgress += row?.progress ?? 0;
    const acknowledged = Boolean(row?.isAcknowledged ?? 0);
    hasAcknowledgedUser = hasAcknowledgedUser || acknowledged;
    if (acknowledged && row?.ackDate && (!maxAckDate || row.ackDate > maxAckDate)) {
      maxAckDate = row.ackDate;
    }
  }

  const progress = Math.round(totalProgress / USER_IDS.length);
  const ackDate = hasAcknowledgedUser ? maxAckDate ?? now : null;

  db.prepare(
    `
    INSERT INTO document_device_status (
      documentId,
      deviceId,
      syncCount,
      isAcknowledged,
      ackDate,
      isArchivedForDevice,
      progress,
      updatedAt
    )
    VALUES (?, ?, 0, ?, ?, 0, ?, ?)
    ON CONFLICT(documentId, deviceId)
    DO UPDATE SET isAcknowledged = excluded.isAcknowledged,
                  ackDate = excluded.ackDate,
                  progress = excluded.progress,
                  updatedAt = excluded.updatedAt
    `,
  ).run(documentId, deviceId, hasAcknowledgedUser ? 1 : 0, ackDate, progress, now);
}

export function syncIn(deviceId: string, items: SyncInPayloadItem[]) {
  ensureDevice(deviceId);
  const now = toIsoNow();

  const docExistsStmt = db.prepare("SELECT id FROM documents WHERE id = ?");
  const getDeviceStatusStmt = db.prepare(
    `SELECT isArchivedForDevice
     FROM document_device_status
     WHERE documentId = ? AND deviceId = ?`,
  );
  const upsertUserStmt = db.prepare(
    `
    INSERT INTO document_user_status (documentId, deviceId, userId, progress, isAcknowledged, ackDate, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(documentId, deviceId, userId)
    DO UPDATE SET progress = excluded.progress,
                  isAcknowledged = excluded.isAcknowledged,
                  ackDate = excluded.ackDate,
                  updatedAt = excluded.updatedAt
    `,
  );

  const affectedDocs = new Set<string>();
  let updatedStatuses = 0;

  inTransaction(() => {
    for (const item of items) {
      const exists = docExistsStmt.get(item.documentId) as { id: string } | undefined;
      if (!exists) {
        console.warn(`[sync-in] skip unknown document: ${item.documentId}`);
        continue;
      }

      const deviceStatus = getDeviceStatusStmt.get(item.documentId, deviceId) as
        | { isArchivedForDevice: number }
        | undefined;
      if (deviceStatus?.isArchivedForDevice === 1) {
        console.warn(`[sync-in] skip archived document for device ${deviceId}: ${item.documentId}`);
        continue;
      }

      upsertUserStmt.run(
        item.documentId,
        deviceId,
        item.userId,
        item.progress,
        item.isAcknowledged ? 1 : 0,
        item.isAcknowledged ? item.ackDate ?? now : null,
        now,
      );

      affectedDocs.add(item.documentId);
      updatedStatuses += 1;
    }

    for (const documentId of affectedDocs) {
      recalcDeviceStatus(documentId, deviceId, now);
    }

  });

  const toDeleteRows = db
    .prepare(
      `SELECT documentId
       FROM document_device_status
       WHERE deviceId = ?
         AND isArchivedForDevice = 1`,
    )
    .all(deviceId) as Array<{ documentId: string }>;
  const toDelete = toDeleteRows.map((row) => row.documentId);

  return {
    success: true,
    toDelete,
    updatedStatuses,
    archivedDocuments: toDelete.length,
  };
}

export class SyncAlreadyRunningError extends Error {
  constructor(deviceId: string) {
    super(`Синхронизация уже выполняется для устройства ${deviceId}`);
    this.name = "SyncAlreadyRunningError";
  }
}

export function triggerSync(deviceId: string, baseUrl: string) {
  if (activeSyncByDevice.has(deviceId)) {
    throw new SyncAlreadyRunningError(deviceId);
  }

  activeSyncByDevice.add(deviceId);
  ensureDevice(deviceId);

  try {
    const device = db
      .prepare("SELECT lastSyncAt FROM devices WHERE id = ?")
      .get(deviceId) as { lastSyncAt: string | null };

    const outgoingDocuments = syncOut(deviceId, baseUrl).length;

    const updatedStatuses = db
      .prepare(
        `
        SELECT COUNT(*) AS count
        FROM document_user_status
        WHERE deviceId = ?
          AND (? IS NULL OR updatedAt > ?)
        `,
      )
      .get(deviceId, device?.lastSyncAt ?? null, device?.lastSyncAt ?? null) as { count: number };

    const archivedDocuments = db
      .prepare(
        `
        SELECT COUNT(*) AS count
        FROM document_device_status
        WHERE deviceId = ?
          AND isArchivedForDevice = 1
          AND (? IS NULL OR updatedAt > ?)
        `,
      )
      .get(deviceId, device?.lastSyncAt ?? null, device?.lastSyncAt ?? null) as { count: number };

    db.prepare("UPDATE devices SET lastSyncAt = ? WHERE id = ?").run(toIsoNow(), deviceId);

    return {
      success: true,
      outgoingDocuments,
      updatedStatuses: updatedStatuses.count,
      archivedDocuments: archivedDocuments.count,
    };
  } finally {
    activeSyncByDevice.delete(deviceId);
  }
}
