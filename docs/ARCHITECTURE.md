# Architecture — Digital Shop Book

## 1. Hybrid Offline-First SaaS Overview
Digital Shop Book operates 100% offline on the merchant's Android device using local SQLite as the operational source of truth. Cloud synchronization (Node.js + Express + PostgreSQL) is layered on top for backup, multi-device continuity, and license validation without ever blocking offline sales, purchases, payments, or expenses.

## 2. Six-Layer Architecture
1. **Presentation Layer (`src/app/`, `src/components/`, `src/features/`)**
   - Expo Router screens, reusable UI components, React Hook Form + Zod validation, `i18next` translations (`en`, `om`, `am`).
   - Zero SQL or financial ledger mutation logic inside screen components.
2. **Application Layer (`src/services/`, `src/store/`)**
   - Use cases, financial calculation helpers, state orchestration via Zustand.
3. **Data Layer (`src/database/`)**
   - SQLite migrations, repository pattern, transactional boundaries for multi-table writes (`sales` + `sale_items` + `stock_movements` + `payments` + `sync_outbox`).
4. **Synchronization Layer (`src/services/sync/` — Phase 6)**
   - Outbox queue with idempotency keys, connectivity checks, dependency-ordered push, cursor-based pull, conflict detection.
5. **Backend Layer (`backend/` — Phase 5)**
   - Express REST API (`/api/v1`), JWT auth, Zod validation, tenant-isolated Prisma queries.
6. **Cloud Database (PostgreSQL — Phase 5)**
   - Persistent tenant-isolated mirror and backup store.

## 3. Folder Structure
```text
ShopAPP/
├── src/
│   ├── app/                  # Expo Router routes ((auth), (tabs), feature stacks)
│   ├── components/           # ui/, cards/, forms/, navigation/
│   ├── constants/            # theme.ts, config.ts
│   ├── data/                 # Realistic mock dataset for Phase 1 UI prototype
│   ├── database/             # SQLite client, versioned migrations, seed, repositories
│   ├── features/             # Feature-specific helpers/components
│   ├── hooks/                # Custom hooks
│   ├── i18n/                 # i18next setup & locales (en, om, am)
│   ├── services/             # SecureStore PIN/session auth, bootstrap, persistence
│   ├── store/                # Zustand stores
│   ├── types/                # Domain TypeScript interfaces
│   └── utils/                # Formatting (ETB currency, dates), pure helpers
├── assets/                   # Icons, splash assets
├── docs/                     # Project living documentation
└── tests/                    # Jest + RNTL test suites
```

## 4. Non-Negotiable Architectural Rules
- All financial transactions are append-only (no physical deletes; use reversals/archives).
- Outstanding customer debt and supplier payables are derived from transactions (`credit transactions - allocated payments - valid returns/notes`), never manually overwritten fields.
- Inventory is tracked via `stock_movements` and transactional balances.
- All monetary calculations use decimal-safe arithmetic (`DECIMAL(12,2)` / integer cents).
- No hardcoded visible strings; every label, button, validation, and error message uses `i18n`.
