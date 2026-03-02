import 'package:flutter/material.dart';

import '../config.dart';

class UserSelectScreen extends StatelessWidget {
  const UserSelectScreen({
    super.key,
    required this.onSelectUser,
  });

  final ValueChanged<String> onSelectUser;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Card(
          margin: const EdgeInsets.all(24),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Выберите профиль',
                    style: Theme.of(context).textTheme.headlineSmall,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  for (final userId in userIds)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: FilledButton(
                        onPressed: () => onSelectUser(userId),
                        child: Text(userId),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

