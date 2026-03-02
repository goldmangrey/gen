import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';

import 'config.dart';
import 'config/api_config.dart';
import 'screens/document_list_screen.dart';
import 'screens/lock_screen.dart';
import 'screens/user_select_screen.dart';
import 'services/device_id_service.dart';
import 'services/local_db_service.dart';
import 'services/sync_service.dart';

const Duration kRelockAfterBackground = Duration(seconds: 30);

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await LocalDbService.instance.database;
  runApp(const MyApp());
}

class MyApp extends StatefulWidget {
  const MyApp({super.key});

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> with WidgetsBindingObserver {
  final LocalAuthentication _localAuth = LocalAuthentication();
  String? _deviceId;
  String? _selectedUserId;
  bool _isUnlocked = false;
  bool _authInProgress = false;
  String? _lockError;
  DateTime? _backgroundedAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initDeviceId();
  }

  Future<void> _initDeviceId() async {
    final resolved = await DeviceIdService.loadOrCreate(configuredDeviceId: defaultDeviceId);
    if (!mounted) return;
    setState(() {
      _deviceId = resolved;
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      _backgroundedAt = DateTime.now();
      return;
    }

    if (state == AppLifecycleState.resumed) {
      final leftAt = _backgroundedAt;
      if (leftAt == null) {
        return;
      }

      final awayDuration = DateTime.now().difference(leftAt);
      _backgroundedAt = null;
      if (awayDuration >= kRelockAfterBackground && mounted) {
        setState(() {
          _isUnlocked = false;
          _lockError = null;
        });
      }
    }
  }

  Future<void> _unlock() async {
    if (_authInProgress) {
      return;
    }

    setState(() {
      _authInProgress = true;
      _lockError = null;
    });

    try {
      final isSupported = await _localAuth.isDeviceSupported();
      if (!isSupported) {
        if (!mounted) return;
        setState(() {
          _lockError = 'На устройстве не настроена системная аутентификация.';
        });
        return;
      }

      final authenticated = await _localAuth.authenticate(
        localizedReason: 'Для доступа к документам подтвердите личность',
        options: const AuthenticationOptions(
          biometricOnly: false,
          stickyAuth: true,
          sensitiveTransaction: true,
        ),
      );

      if (!mounted) return;
      setState(() {
        _isUnlocked = authenticated;
        _lockError = authenticated ? null : 'Не удалось подтвердить личность. Попробуйте еще раз.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _lockError = 'Не удалось подтвердить личность. Попробуйте еще раз.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _authInProgress = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeDeviceId = _deviceId;
    if (activeDeviceId == null) {
      return MaterialApp(
        title: 'Offline PDF Tablet',
        debugShowCheckedModeBanner: false,
        theme: _buildTheme(),
        home: const Scaffold(
          body: Center(child: CircularProgressIndicator()),
        ),
      );
    }

    final syncService = SyncService(
      serverBaseUrl: ApiConfig.baseUrl,
      deviceId: activeDeviceId,
      db: LocalDbService.instance,
    );

    final appContent = _selectedUserId == null
        ? UserSelectScreen(
            onSelectUser: (userId) {
              setState(() {
                _selectedUserId = userId;
              });
            },
          )
        : DocumentListScreen(
            userId: _selectedUserId!,
            syncService: syncService,
            onChangeUser: () {
              setState(() {
                _selectedUserId = null;
              });
            },
          );

    return MaterialApp(
      title: 'Offline PDF Tablet',
      debugShowCheckedModeBanner: false,
      theme: _buildTheme(),
      home: Stack(
        children: [
          appContent,
          if (!_isUnlocked)
            Positioned.fill(
              child: LockScreen(
                onUnlockPressed: _unlock,
                errorMessage: _lockError,
                busy: _authInProgress,
              ),
            ),
        ],
      ),
    );
  }
}

ThemeData _buildTheme() {
  const seedColor = Color(0xFF0F766E);
  final scheme = ColorScheme.fromSeed(
    seedColor: seedColor,
    brightness: Brightness.light,
    surface: const Color(0xFFF8FAFC),
  );

  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: const Color(0xFFF3F6F9),
    appBarTheme: AppBarTheme(
      backgroundColor: scheme.surface,
      foregroundColor: scheme.onSurface,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: Colors.white,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: scheme.outlineVariant),
      ),
    ),
    chipTheme: ChipThemeData(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      side: BorderSide.none,
      selectedColor: scheme.primaryContainer,
      backgroundColor: scheme.surfaceContainerHighest,
      labelStyle: TextStyle(color: scheme.onSurfaceVariant, fontSize: 12),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      ),
    ),
    textTheme: const TextTheme(
      titleLarge: TextStyle(fontSize: 22, fontWeight: FontWeight.w600),
      titleMedium: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
      bodyMedium: TextStyle(fontSize: 14, height: 1.35),
      bodySmall: TextStyle(fontSize: 12, height: 1.35),
    ),
  );
}
