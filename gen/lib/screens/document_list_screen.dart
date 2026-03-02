import 'package:flutter/material.dart';

import '../models/app_document.dart';
import '../services/local_db_service.dart';
import '../services/sync_service.dart';
import 'pdf_reader_screen.dart';

class DocumentListScreen extends StatefulWidget {
  const DocumentListScreen({
    super.key,
    required this.userId,
    required this.syncService,
    required this.onChangeUser,
  });

  final String userId;
  final SyncService syncService;
  final VoidCallback onChangeUser;

  @override
  State<DocumentListScreen> createState() => _DocumentListScreenState();
}

class _DocumentListScreenState extends State<DocumentListScreen> {
  bool _loading = true;
  bool _syncing = false;
  String? _error;
  List<DocumentCardVm> _documents = [];

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final docs = await LocalDbService.instance.getDocumentsForUser(widget.userId);
      if (!mounted) return;
      setState(() {
        _documents = docs;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
      });
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
        });
      }
    }
  }

  Future<void> _syncNow() async {
    setState(() {
      _syncing = true;
      _error = null;
    });

    try {
      await widget.syncService.runFullSync();
      await _refresh();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Не удалось подключиться к серверу. Проверьте, что планшет и сервер в одной сети, а сервер запущен.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _syncing = false;
        });
      }
    }
  }

  Future<void> _openReader(DocumentCardVm item) async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => DocumentReaderScreen(
          userId: widget.userId,
          document: item.document,
        ),
      ),
    );

    await _refresh();
  }

  Color _progressColor(ColorScheme scheme, UserDocumentStatus status) {
    if (status.isAcknowledged || status.progress >= 100) {
      return const Color(0xFF16A34A);
    }
    if (status.progress > 0) {
      return const Color(0xFFF59E0B);
    }
    return scheme.outline;
  }

  Widget _buildSyncAction() {
    if (_syncing) {
      return IconButton(
        onPressed: null,
        tooltip: 'Синхронизация',
        icon: const SizedBox.square(
          dimension: 18,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      );
    }

    return IconButton(
      onPressed: _syncNow,
      tooltip: 'Синхронизация',
      icon: const Icon(Icons.sync),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Документы'),
        actions: [_buildSyncAction()],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Профиль: ${widget.userId}',
                      style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                    ),
                  ),
                  IconButton(
                    onPressed: widget.onChangeUser,
                    icon: const Icon(Icons.switch_account_outlined),
                    tooltip: 'Сменить профиль',
                  ),
                ],
              ),
            ),
            if (_error != null)
              Container(
                width: double.infinity,
                margin: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF4E5),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFEBE7E)),
                ),
                child: Text(
                  _error!,
                  style: theme.textTheme.bodyMedium?.copyWith(color: const Color(0xFF7C2D12)),
                ),
              ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _documents.isEmpty
                  ? Center(
                      child: Text(
                        'Документов нет. Нажмите синхронизацию.',
                        style: theme.textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                      ),
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
                      itemCount: _documents.length,
                      itemBuilder: (context, index) {
                        final item = _documents[index];
                        final progressColor = _progressColor(scheme, item.status);

                        return Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Card(
                            child: InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => _openReader(item),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            item.document.displayName,
                                            style: theme.textTheme.titleMedium,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Chip(
                                          label: Text('${item.status.progress}%'),
                                          backgroundColor: progressColor.withValues(alpha: 0.13),
                                          labelStyle: theme.textTheme.bodySmall?.copyWith(
                                            color: progressColor,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      'Синхронизаций: ${item.document.syncCount}',
                                      style: theme.textTheme.bodySmall?.copyWith(
                                        color: scheme.onSurfaceVariant,
                                      ),
                                    ),
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        if (item.document.isNew)
                                          Chip(
                                            label: const Text('Новое'),
                                            backgroundColor: const Color(0xFFFFF7D6),
                                            labelStyle: theme.textTheme.bodySmall?.copyWith(
                                              color: const Color(0xFF92400E),
                                            ),
                                          ),
                                        if (item.status.isAcknowledged)
                                          Chip(
                                            label: const Text('Ознакомлен'),
                                            backgroundColor: const Color(0xFFDCFCE7),
                                            labelStyle: theme.textTheme.bodySmall?.copyWith(
                                              color: const Color(0xFF166534),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
