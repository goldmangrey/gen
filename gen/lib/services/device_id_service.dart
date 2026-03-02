import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

const String _deviceIdStorageKey = 'sync_device_id';

class DeviceIdService {
  static Future<String> loadOrCreate({required String configuredDeviceId}) async {
    final prefs = await SharedPreferences.getInstance();
    final stored = prefs.getString(_deviceIdStorageKey);
    if (stored != null && stored.trim().isNotEmpty) {
      return stored.trim();
    }

    final trimmedConfigured = configuredDeviceId.trim();
    final shouldUseConfigured = trimmedConfigured.isNotEmpty && trimmedConfigured != 'device1';
    final deviceId = shouldUseConfigured
        ? trimmedConfigured
        : 'tablet-${const Uuid().v4().substring(0, 8)}';

    await prefs.setString(_deviceIdStorageKey, deviceId);
    return deviceId;
  }
}
