# USB Setup (adb reverse)

1. Подключить планшет по USB.
2. Выполнить:
   adb reverse tcp:3000 tcp:3000
3. Запустить сервер:
   cd server
   npm run dev
4. Запустить Flutter приложение.
