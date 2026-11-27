# Digital Shop Book

Offline-first Android shop management, bookkeeping, and inventory application built with **React Native + Expo SDK 58 + TypeScript + Expo SQLite**, paired with a **Node.js + Express + PostgreSQL + Prisma** SaaS synchronization and licensing backend (`backend/`).

## Features
- **100% Offline-First Mobile App (`src/`):**
  - Local SQLite database (`digital_shop_book.db`) with versioned migrations and serialized FIFO transaction queue.
  - Salted SHA-256 4-digit PIN lock and recovery key verification via `expo-secure-store` & `expo-crypto`.
  - Trilingual UI (**Afaan Oromoo**, **Amharic**, **English**) with live language switching.
  - Complete shop workflows: Sales POS & receipts, Products & Inventory movements, Purchases, Customers & Debt Ledger, Suppliers & Payable Ledger, Expenses, Financial Reports (Cash Flow, COGS, Gross & Net Profit), and Checksummed JSON Backup/Restore.
  - Hybrid **Option C** licensing: 30-day full free trial → Free Basic Mode (never locks read access or daily sales) → 200 ETB one-time Premium activation.
- **Multi-Tenant SaaS Backend (`backend/`):**
  - Shop Owner REST API (`/api/v1/auth`, `/shops`, `/sync/push`, `/sync/pull`, `/licenses/redeem`) with JWT auth & strict shop isolation.
  - App Owner Admin API (`/api/v1/admin/overview`, `/admin/licenses/generate`, `/admin/shops/:shopId/license`) for single-use code issuance and SaaS revenue tracking.

## Quick Start

### Mobile App
```powershell
npm install
npx expo start -c
```

### Verification
```powershell
npm run typecheck
npm test
npm --prefix backend run typecheck
npm --prefix backend test
```

See [docs/DEPLOYMENT_AND_ADMIN_GUIDE.md](docs/DEPLOYMENT_AND_ADMIN_GUIDE.md) and [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) for EAS Android APK/AAB build steps, backend deployment, and documentation.
