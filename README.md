## LAN Setup (No ADB)

1. Start server:
   - `cd server`
   - `npm run dev`

2. Ensure server is reachable in LAN:
   - host: `0.0.0.0`
   - port: `3000`
   - from another device: `http://192.168.10.20:3000/api/health`

3. Flutter uses LAN API endpoint:
   - `gen/lib/config/api_config.dart`
   - dev: `http://192.168.10.20:3000`
   - prod: set your internal DNS/IP in `prodBaseUrl`
