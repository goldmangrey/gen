class AppDocument {
  AppDocument({
    required this.id,
    required this.displayName,
    required this.localPath,
    required this.syncCount,
    required this.isNew,
  });

  final String id;
  final String displayName;
  final String localPath;
  final int syncCount;
  final bool isNew;

  factory AppDocument.fromMap(Map<String, Object?> map) {
    return AppDocument(
      id: map['id']! as String,
      displayName: map['display_name']! as String,
      localPath: map['local_path']! as String,
      syncCount: map['sync_count']! as int,
      isNew: (map['is_new']! as int) == 1,
    );
  }
}

class UserDocumentStatus {
  UserDocumentStatus({
    required this.documentId,
    required this.userId,
    required this.progress,
    required this.isAcknowledged,
    required this.ackDate,
    required this.dirty,
  });

  final String documentId;
  final String userId;
  final int progress;
  final bool isAcknowledged;
  final DateTime? ackDate;
  final bool dirty;

  factory UserDocumentStatus.fromMap(Map<String, Object?> map) {
    return UserDocumentStatus(
      documentId: map['document_id']! as String,
      userId: map['user_id']! as String,
      progress: map['progress']! as int,
      isAcknowledged: (map['is_acknowledged']! as int) == 1,
      ackDate: map['ack_date'] == null ? null : DateTime.parse(map['ack_date']! as String),
      dirty: (map['dirty']! as int) == 1,
    );
  }
}

class DocumentCardVm {
  DocumentCardVm({
    required this.document,
    required this.status,
  });

  final AppDocument document;
  final UserDocumentStatus status;
}

