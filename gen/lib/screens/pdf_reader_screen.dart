import 'package:flutter/material.dart';
import 'package:flutter_pdfview/flutter_pdfview.dart';

import '../models/app_document.dart';
import '../services/local_db_service.dart';

class DocumentReaderScreen extends StatefulWidget {
  const DocumentReaderScreen({
    super.key,
    required this.userId,
    required this.document,
  });

  final String userId;
  final AppDocument document;

  @override
  State<DocumentReaderScreen> createState() => _DocumentReaderScreenState();
}

// Backward-compatible alias used by older imports.
class PdfReaderScreen extends DocumentReaderScreen {
  const PdfReaderScreen({
    super.key,
    required super.userId,
    required super.document,
  });
}

class _DocumentReaderScreenState extends State<DocumentReaderScreen> {
  int _progress = 0;
  bool _acknowledged = false;
  int _totalPages = 0;
  int _currentPage = 1;
  String? _readerError;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  Future<void> _loadStatus() async {
    final status = await LocalDbService.instance.getStatus(widget.document.id, widget.userId);
    if (!mounted) return;
    setState(() {
      _progress = status.progress;
      _acknowledged = status.isAcknowledged;
    });
  }

  Future<void> _updateProgressFromPage(int? page) async {
    if (page == null || _totalPages <= 0) {
      return;
    }

    final currentPage = page + 1;
    final progress = (((currentPage) / _totalPages) * 100).round().clamp(0, 100);
    await LocalDbService.instance.upsertStatus(
      documentId: widget.document.id,
      userId: widget.userId,
      progress: progress,
      isAcknowledged: false,
    );

    if (!mounted) return;
    setState(() {
      _currentPage = currentPage;
      _progress = progress;
    });
  }

  Future<void> _acknowledge() async {
    await LocalDbService.instance.upsertStatus(
      documentId: widget.document.id,
      userId: widget.userId,
      progress: 100,
      isAcknowledged: true,
      ackDate: DateTime.now(),
    );

    if (!mounted) return;
    setState(() {
      _progress = 100;
      _acknowledged = true;
    });
  }

  Color _statusColor() {
    if (_acknowledged || _progress >= 100) {
      return const Color(0xFF16A34A);
    }
    if (_progress > 0) {
      return const Color(0xFFF59E0B);
    }
    return const Color(0xFF9CA3AF);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canAcknowledge = _progress >= 100 && !_acknowledged;

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Expanded(
              child: Text(
                widget.document.displayName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const SizedBox(width: 8),
            Icon(Icons.circle, size: 10, color: _statusColor()),
          ],
        ),
      ),
      body: Column(
        children: [
          if (_readerError != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(12, 8, 12, 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFFFF4E5),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFFEBE7E)),
              ),
              child: Text(
                _readerError!,
                style: theme.textTheme.bodySmall?.copyWith(color: const Color(0xFF7C2D12)),
              ),
            ),
          Expanded(
            child: PDFView(
              filePath: widget.document.localPath,
              autoSpacing: true,
              enableSwipe: true,
              swipeHorizontal: false,
              onRender: (pages) {
                if (!mounted) return;
                final totalPages = pages ?? 0;
                setState(() {
                  _totalPages = totalPages;
                  _currentPage = totalPages == 0 ? 0 : _currentPage.clamp(1, totalPages);
                });
              },
              onPageChanged: (page, _) {
                _updateProgressFromPage(page);
              },
              onError: (error) {
                if (!mounted) return;
                setState(() {
                  _readerError = 'Ошибка открытия PDF: $error';
                });
              },
            ),
          ),
          SafeArea(
            top: false,
            child: Container(
              color: theme.colorScheme.surface,
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  LinearProgressIndicator(
                    value: _progress / 100,
                    minHeight: 6,
                    borderRadius: BorderRadius.circular(99),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _totalPages > 0
                        ? 'Стр. $_currentPage из $_totalPages · $_progress%'
                        : '$_progress%',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: canAcknowledge ? _acknowledge : null,
                      child: Text(_acknowledged ? 'Ознакомлен ✓' : 'Ознакомлен'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
