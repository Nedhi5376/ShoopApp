# Implementation Plan — Digital Shop Book

## Sequential Roadmap

### Phase 0: Project Analysis & Setup
- Inspect PRD/SDD specification (`Untitled document (3).docx`).
- Initialize Git repository and Expo + TypeScript workspace.
- Install compatible UI, navigation, form validation, state, i18n, and testing dependencies.
- Document architecture, database schema, API specification, decisions, and UI/UX plan.

### Phase 1: UI/UX Design & Clickable Prototype (Current)
- **Design System (`src/constants/theme.ts`):** Emerald Green (`#059669`) primary, Dark Green (`#065F46`) secondary, clean light neutral surfaces (`#F8FAFC`, `#FFFFFF`), subtle borders (`#E2E8F0`), semantic status tokens, responsive spacing, and typography supporting Latin (`en`, `om`) and Ethiopic (`am`).
- **Multilingual Infrastructure (`src/i18n/`):** `i18next` + `react-i18next` with `en.json`, `om.json`, and `am.json`.
- **Reusable Component Library (`src/components/`):**
  - `ui/`: `AppButton`, `AppCard`, `AppInput`, `Badge`, `EmptyState`, `ErrorState`, `LoadingState`, `ScreenHeader`, `SectionHeader`, `SearchBar`, `ModalSheet`.
  - `cards/`: `SummaryCard`, `TransactionRow`, `ProductCard`, `PartyCard`.
  - `forms/`: `FormField`, `PinPad`.
- **Prototype State & Realistic Mock Data (`src/data/mockData.ts`, `src/store/usePrototypeStore.ts`):** Realistic Ethiopian retail shop data (Harargee shop profile, groceries/merchandise products in ETB, customers with credit/payments, suppliers with payables, sales, purchases, expenses, stock movements, and license/backup status) plus interactive state transitions for the prototype.
- **All 19 Required Screens:**
  - Auth/Onboarding Flow: Splash, Onboarding, Language Selection, PIN Auth & Recovery, Shop Setup.
  - Main Tabs: Home (Dashboard), Products, Sales (POS / New Sale + History), Customers, More (Hub).
  - Nested Feature Screens: Add/Edit Product & Product Detail, Purchase Entry & History, Customer Detail & Debt Ledger, Suppliers & Supplier Debt Ledger, Expenses, Inventory & Stock Adjustments, Reports, Backup & Restore, Settings & License Info.

### Phase 2: Application Foundation (Next after Phase 1 sign-off)
- Expo SQLite database initialization & versioned migrations.
- Repository interfaces and SQLite implementations.
- PIN hashing & SecureStore storage.

### Phase 3–7: Business Modules, Reports/Backup, Backend, Sync, Release
- Follow strict module-by-module cycle (Analyze -> Plan -> Design -> Implement -> Integrate -> Test -> Review -> Report -> Git Checkpoint).
