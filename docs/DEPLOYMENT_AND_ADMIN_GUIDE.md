# Deployment & App Owner Operations Guide — Digital Shop Book

## 1. Mobile App (Android) Build & Release

### Local Development (Expo Go)
```powershell
cd C:\Users\hp\Desktop\ShopAPP
npm install
npx expo start -c
```
- Scan the QR code with **Expo Go** on Android.
- Demo PIN: `1234` (Demo Recovery Key: `HARAR-2026`).

### Direct Android APK (Testing / Sideloading)
1. Install EAS CLI and sign in:
   ```powershell
   npm install -g eas-cli
   eas login
   ```
2. Set `EXPO_PUBLIC_API_URL` in EAS secrets or `.env` to your deployed backend URL (e.g., `https://api.digitalshopbook.et/api/v1`).
3. Build an installable `.apk`:
   ```powershell
   eas build -p android --profile preview
   ```

### Google Play Store Production `.aab`
```powershell
eas build -p android --profile production
```

---

## 2. Backend SaaS API (`backend/`) Deployment

### Environment Variables (`backend/.env`)
Copy [backend/.env.example](file:///C:/Users/hp/Desktop/ShopAPP/backend/.env.example) to `backend/.env` and set strong production secrets:
- `PORT=4000`
- `DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/digital_shop_book?schema=public"`
- `JWT_ACCESS_SECRET` (minimum 32 random characters)
- `JWT_REFRESH_SECRET` (minimum 32 random characters)
- `ADMIN_API_KEY` (secret key for **you**, the App Owner)
- `DEFAULT_LICENSE_FEE=200`
- `DEFAULT_CURRENCY="ETB"`

### Database Migration & Server Startup
```powershell
cd C:\Users\hp\Desktop\ShopAPP\backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run build
npm start
```

---

## 3. App Owner (Platform Admin) Operations
All App Owner endpoints require your `x-admin-key` header (or a `platform_admin` Bearer JWT) and are blocked (`403 FORBIDDEN`) for shop owners.

### Generate Single-Use 200 ETB Activation Codes
When a shopkeeper pays you via Telebirr, CBE Birr, or local agent:
```bash
curl -X POST https://your-api.com/api/v1/admin/licenses/generate \
  -H "Content-Type: application/json" \
  -H "x-admin-key: YOUR_ADMIN_API_KEY" \
  -d '{"count": 5, "feeAmount": 200, "currency": "ETB", "notes": "Telebirr batch"}'
```
The response returns plaintext codes (`DSB-XXXX-XXXX`) **once**; the database stores only SHA-256 hashes.

### View SaaS Revenue & Shop Counts
```bash
curl https://your-api.com/api/v1/admin/overview \
  -H "x-admin-key: YOUR_ADMIN_API_KEY"
```

### Manually Activate / Downgrade / Extend Trial for a Shop
```bash
curl -X POST https://your-api.com/api/v1/admin/shops/SHOP_ID/license \
  -H "Content-Type: application/json" \
  -H "x-admin-key: YOUR_ADMIN_API_KEY" \
  -d '{"status": "active"}'
```
