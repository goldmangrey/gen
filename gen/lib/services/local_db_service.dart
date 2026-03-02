import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

import '../models/app_document.dart';

class LocalDbService {
  LocalDbService._();

  static final LocalDbService instance = LocalDbService._();

  Database? _db;

  Future<Database> get database async {
    if (_db != null) return _db!;

    final docsDir = await getApplicationDocumentsDirectory();
    final dbPath = p.join(docsDir.path, 'offline_pdf.sqlite');

    _db = await openDatabase(
      dbPath,
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE documents (
            id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            local_path TEXT NOT NULL,
            sync_count INTEGER NOT NULL,
            is_new INTEGER NOT NULL,
            updated_at TEXT NOT NULL
          )
        ''');

        await db.execute('''
          CREATE TABLE user_status (
            document_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            progress INTEGER NOT NULL,
            is_acknowledged INTEGER NOT NULL,
            ack_date TEXT,
            dirty INTEGER NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (document_id, user_id),
            FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
          )
        ''');
      },
    );

    return _db!;
  }

  Future<void> upsertDownloadedDocument({
    required String documentId,
    required String displayName,
    required String localPath,
    required int syncCount,
    required bool isNew,
  }) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();

    await db.insert(
      'documents',
      {
        'id': documentId,
        'display_name': displayName,
        'local_path': localPath,
        'sync_count': syncCount,
        'is_new': isNew ? 1 : 0,
        'updated_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<DocumentCardVm>> getDocumentsForUser(String userId) async {
    final db = await database;
    final rows = await db.rawQuery('''
      SELECT
        d.id,
        d.display_name,
        d.local_path,
        d.sync_count,
        d.is_new,
        COALESCE(s.progress, 0) AS progress,
        COALESCE(s.is_acknowledged, 0) AS is_acknowledged,
        s.ack_date,
        COALESCE(s.dirty, 0) AS dirty
      FROM documents d
      LEFT JOIN user_status s ON s.document_id = d.id AND s.user_id = ?
      ORDER BY d.updated_at DESC
    ''', [userId]);

    return rows.map((row) {
      final doc = AppDocument.fromMap(row);
      final status = UserDocumentStatus(
        documentId: doc.id,
        userId: userId,
        progress: row['progress'] as int,
        isAcknowledged: (row['is_acknowledged'] as int) == 1,
        ackDate: row['ack_date'] == null ? null : DateTime.parse(row['ack_date'] as String),
        dirty: (row['dirty'] as int) == 1,
      );
      return DocumentCardVm(document: doc, status: status);
    }).toList();
  }

  Future<UserDocumentStatus> getStatus(String documentId, String userId) async {
    final db = await database;
    final rows = await db.query(
      'user_status',
      where: 'document_id = ? AND user_id = ?',
      whereArgs: [documentId, userId],
      limit: 1,
    );

    if (rows.isEmpty) {
      return UserDocumentStatus(
        documentId: documentId,
        userId: userId,
        progress: 0,
        isAcknowledged: false,
        ackDate: null,
        dirty: false,
      );
    }

    return UserDocumentStatus.fromMap(rows.first);
  }

  Future<void> upsertStatus({
    required String documentId,
    required String userId,
    required int progress,
    required bool isAcknowledged,
    DateTime? ackDate,
    bool markAsDirty = true,
  }) async {
    final db = await database;
    final existing = await getStatus(documentId, userId);
    final nextProgress = isAcknowledged ? 100 : (progress > existing.progress ? progress : existing.progress);
    final nextAcknowledged = isAcknowledged || existing.isAcknowledged;
    final nextAckDate = nextAcknowledged
        ? (ackDate ?? existing.ackDate ?? DateTime.now())
        : null;

    await db.insert(
      'user_status',
      {
        'document_id': documentId,
        'user_id': userId,
        'progress': nextProgress,
        'is_acknowledged': nextAcknowledged ? 1 : 0,
        'ack_date': nextAckDate?.toIso8601String(),
        'dirty': markAsDirty ? 1 : (existing.dirty ? 1 : 0),
        'updated_at': DateTime.now().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );

    if (nextProgress > 0) {
      await db.update(
        'documents',
        {
          'is_new': 0,
          'updated_at': DateTime.now().toIso8601String(),
        },
        where: 'id = ?',
        whereArgs: [documentId],
      );
    }
  }

  Future<List<UserDocumentStatus>> getDirtyStatuses() async {
    final db = await database;
    final rows = await db.query('user_status', where: 'dirty = 1');
    return rows.map(UserDocumentStatus.fromMap).toList();
  }

  Future<void> markStatusesAsClean(List<UserDocumentStatus> statuses) async {
    if (statuses.isEmpty) return;
    final db = await database;
    final batch = db.batch();

    for (final status in statuses) {
      batch.update(
        'user_status',
        {
          'dirty': 0,
          'updated_at': DateTime.now().toIso8601String(),
        },
        where: 'document_id = ? AND user_id = ?',
        whereArgs: [status.documentId, status.userId],
      );
    }

    await batch.commit(noResult: true);
  }

  Future<void> deleteDocument(String documentId) async {
    final db = await database;
    final rows = await db.query('documents', columns: ['local_path'], where: 'id = ?', whereArgs: [documentId]);

    if (rows.isNotEmpty) {
      final localPath = rows.first['local_path'] as String;
      final file = File(localPath);
      if (await file.exists()) {
        await file.delete();
      }
    }

    await db.delete('documents', where: 'id = ?', whereArgs: [documentId]);
  }

  Future<Directory> ensurePdfDirectory() async {
    final docsDir = await getApplicationDocumentsDirectory();
    final pdfDir = Directory(p.join(docsDir.path, 'pdfs'));
    if (!await pdfDir.exists()) {
      await pdfDir.create(recursive: true);
    }
    return pdfDir;
  }
}

