class ApiConfig {
  static const String devBaseUrl = 'http://192.168.10.20:3000';
  static const String prodBaseUrl = 'http://docs.internal.local:3000';

  static const bool isProd = bool.fromEnvironment('dart.vm.product');

  static String get baseUrl => isProd ? prodBaseUrl : devBaseUrl;
}
