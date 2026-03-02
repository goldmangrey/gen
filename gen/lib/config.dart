const String defaultDeviceId = String.fromEnvironment(
  'DEVICE_ID',
  // Bootstrap-only value; each tablet persists its own unique device id on first run.
  defaultValue: 'device1',
);

const List<String> userIds = ['user1', 'user2', 'user3'];
