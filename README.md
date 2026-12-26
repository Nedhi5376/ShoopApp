# Digital Shop Book

Offline-first, multi-tenant shop management, POS, inventory, bookkeeping, and SaaS licensing platform built for small and medium businesses with trilingual support (**Afaan Oromoo**, **Amharic**, **English**).

This repository is a monorepo containing three applications:
1. **Mobile & Web App (`src/`)** — React Native + Expo SDK 58 + TypeScript + Expo SQLite + Zustand
2. **Backend API (`backend/`)** — Node.js + Express 5 + Prisma ORM + PostgreSQL + JWT/TOTP
3. **Platform Admin Dashboard (`admin-web/`)** — React + Vite + TypeScript

---

## Repository Structure

```text
ShopAPP/
├── src/                  # Expo React Native mobile & web client
│   ├── app/              # Expo Router screens ((auth), (tabs), products, sales, sync, backup, etc.)
│   ├── components/       # Reusable UI, cards, forms, and backup components
│   ├── constants/        # Theme, business categories, and app config
│   ├── database/         # SQLite client, versioned migrations (v1-v3), seed, repositories
│   ├── i18n/             # Translations (om, am, en)
│   ├── services/         # Auth, cloud sync, pricing, licensing, manual payments, reports, backups
│   ├── store/            # Zustand application store
│   └── utils/            # Crypto, formatting, and error helpers
├── backend/              # Express + Prisma SaaS API
│   ├── prisma/           # PostgreSQL schema & migrations
│   ├── src/              # Routes, middleware (auth, rate limit), repositories, OTP/TOTP/upload utils
│   └── tests/            # Supertest + Jest API tests
├── admin-web/            # Platform Admin Web Dashboard (Vite + React)
│   └── src/              # Admin API client & management tabs (Overview, Payments, Users, Businesses, Categories, Settings, 2FA)
├── tests/                # Jest + React Native Testing Library tests
├── docs/                 # Architecture, API, UI/UX, and deployment guides
└── doc.md                # Full system, database schema, module & API reference
```

---

## Key Features

- **5-Category Multi-Business Platform**: Supports `general_grocery`, `clothing_fashion`, `electronics_mobile`, `wholesale_bulk`, and `hardware_building` with configurable feature flags (barcodes, expiry dates, size/color variants, multiple images, serial/IMEI tracking, warranties, wholesale & customer-specific pricing, unit conversions, and weight/length units).
- **100% Offline-First Local Database**: Local SQLite (`digital_shop_book.db`) with versioned transactional migrations, serialized database task queue, and an idempotent `sync_outbox`.
- **Complete Shop Workflows**: Sales POS, Purchases, Inventory & Stock Movements, Customer & Supplier Debt Ledgers, Expenses, and Financial Reports (Revenue, COGS, Gross & Net Profit, Top Products).
- **Security & Auth**:
  - Local 4-digit salted SHA-256 PIN lock & recovery key (`expo-secure-store` + `expo-crypto`), plus email OTP PIN reset.
  - Cloud JWT authentication (`15m` access token + `30d` rotated refresh token persisted in PostgreSQL `refresh_tokens`), auth rate limiting, strict multi-tenant shop isolation (`requireShopMember`), and RFC 6238 TOTP 2FA with recovery codes for platform admins.
- **Backups & Sync**: Checksummed JSON export/import, Cloud Backup, Google Drive Backup, and incremental cloud sync (`POST /sync/push`, `GET /sync/pull`).
- **Hybrid Licensing & Manual Payments**: 15-day shared free trial (per account/device across all shops, with offline clock-rollback protection via `lastSeenTimestamp` and server time sync; existing users' saved `trialEndsAt` values are preserved) → Strict Read-Only after expiry (viewing records & exporting backups remain unrestricted; creating or modifying products, sales, purchases, customers, suppliers, or expenses requires activation) → 200 ETB one-time activation via activation code (`DSB-XXXX-XXXX`) or manual payment verification (`CBE`, `Telebirr`, `E-Birr`, `Coopebirr`).

---

## Quick Start

### 1. Mobile & Web Client (`ShopAPP`)
```powershell
npm install
npx expo start -c
```

### 2. Backend API (`backend/`)
```powershell
cd backend
npm install
copy .env.example .env   # Configure DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, ADMIN_API_KEY
npx prisma generate
npx prisma migrate deploy
npm run dev
```
*(If `DATABASE_URL` is omitted locally, the backend falls back to `InMemoryBackendStore` for development.)*

### 3. Admin Web Dashboard (`admin-web/`)
```powershell
cd admin-web
npm install
npm run dev
```

---

## Verification & Testing

Run typechecks, unit/integration tests, and production builds:

```powershell
# Mobile / Web Client
npm run typecheck
npm test

# Backend API
npm --prefix backend run typecheck
npm --prefix backend test

# Admin Web Dashboard
npm --prefix admin-web run build
```

---

## Documentation

- [doc.md](doc.md) — Complete system overview, PostgreSQL & SQLite schemas, modules/functions, and REST API reference
- [docs/DEPLOYMENT_AND_ADMIN_GUIDE.md](docs/DEPLOYMENT_AND_ADMIN_GUIDE.md) — EAS build & deployment guide
- [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) — Project status and milestones
