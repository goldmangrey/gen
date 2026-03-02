import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;

import 'local_db_service.dart';

class SyncService {
  SyncService({
    required this.serverBaseUrl,
    required this.deviceId,
    required this.db,
  });

  final String serverBaseUrl;
  final String deviceId;
  final LocalDbService db;

  Uri _uri(String path) => Uri.parse('$serverBaseUrl$path');

  Future<void> registerDevice() async {
    final response = await http.post(
      _uri('/api/devices/register'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'deviceId': deviceId, 'name': 'Android tablet'}),
    );

    if (response.statusCode >= 300) {
      throw Exception('Не удалось зарегистрировать устройство');
    }
  }

  Future<int> syncOut() async {
    await registerDevice();
    final response = await http.get(_uri('/api/devices/$deviceId/sync-out'));
    if (response.statusCode >= 300) {
      throw Exception('Ошибка sync-out');
    }

    final payload = jsonDecode(response.body) as Map<String, dynamic>;
    final docs = (payload['documents'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();

    final pdfDir = await db.ensurePdfDirectory();
    var downloaded = 0;

    for (final doc in docs) {
      final documentId = doc['documentId'] as String;
      final displayName = doc['displayName'] as String;
      final isNew = doc['isNew'] == true;
      final syncCount = (doc['syncCount'] as num?)?.toInt() ?? (isNew ? 1 : 2);
      final fileUrl = doc['fileUrl'] as String;

      final fileResponse = await http.get(Uri.parse(fileUrl));
      if (fileResponse.statusCode >= 300) {
        continue;
      }

      final localPath = p.join(pdfDir.path, '$documentId.pdf');
      final file = File(localPath);
      await file.writeAsBytes(fileResponse.bodyBytes, flush: true);

      await db.upsertDownloadedDocument(
        documentId: documentId,
        displayName: displayName,
        localPath: localPath,
        syncCount: syncCount,
        isNew: isNew,
      );
      downloaded++;
    }

    return downloaded;
  }

  Future<List<String>> syncIn() async {
    final dirtyStatuses = await db.getDirtyStatuses();
    final payload = dirtyStatuses
        .map(
          (status) => {
            'documentId': status.documentId,
            'userId': status.userId,
            'progress': status.progress,
            'isAcknowledged': status.isAcknowledged,
            'ackDate': status.ackDate?.toUtc().toIso8601String(),
          },
        )
        .toList();

    final response = await http.post(
      _uri('/api/devices/$deviceId/sync-in'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(payload),
    );

    if (response.statusCode >= 300) {
      String details = 'Ошибка sync-in';
      try {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        final error = body['error'];
        if (error is String && error.isNotEmpty) {
          details = 'Ошибка sync-in: $error';
        }
      } catch (_) {
        // ignore parse issues and keep generic error
      }
      throw Exception(details);
    }

    final json = jsonDecode(response.body) as Map<String, dynamic>;
    final toDelete = (json['toDelete'] as List<dynamic>? ?? []).cast<String>();

    if (dirtyStatuses.isNotEmpty) {
      await db.markStatusesAsClean(dirtyStatuses);
    }

    final deleted = <String>[];
    for (final documentId in toDelete) {
      await db.deleteDocument(documentId);
      deleted.add(documentId);
    }

    return deleted;
  }

  Future<({int downloaded, int deleted})> runFullSync() async {
    final downloaded = await syncOut();
    final deleted = await syncIn();
    return (downloaded: downloaded, deleted: deleted.length);
  }
}
