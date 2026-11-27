# Architecture & Design Decisions — Digital Shop Book

## DEC-001: Project Root Layout
- **Decision:** Place Expo project files directly at `C:\Users\hp\Desktop\ShopAPP` with `src/app/` for Expo Router routes (Expo SDK 58 default) and `src/` for components, i18n, stores, types, utils, and mock data.
- **Rationale:** Matches SDK 58 TypeScript path alias (`@/* -> ./src/*`) cleanly while keeping `docs/`, `tests/`, and `assets/` at repository root.

## DEC-002: Standard Expo Router Tabs & Stack for Android Reliability
- **Decision:** Use standard `Tabs` and `Stack` navigators from `expo-router` with `@expo/vector-icons` (`Ionicons`) instead of experimental `NativeTabs` or CSS-only web primitives.
- **Rationale:** Ensures uniform rendering, touch targets, and testability across Android phones, web preview, and Jest + RNTL.

## DEC-003: Trilingual Support (`en`, `om`, `am`) from Day One
- **Decision:** Wire `i18next` and `react-i18next` in Phase 1 with complete dictionaries in `src/i18n/locales/en.json`, `om.json`, and `am.json`, with no hardcoded user-facing strings in components.
- **Rationale:** Required by Part 11 & Part 19; ensures Afaan Oromoo and Amharic text lengths and scripts are validated directly inside the UI prototype.

## DEC-004: Configurable Licensing & Pricing
- **Decision:** Store default license activation fee (`200 ETB`) in a centralized config constant (`src/constants/config.ts`) rather than hardcoding across screens.
- **Rationale:** Required by Part 12.3 so pricing and policies remain configurable.

## DEC-005: Strict Phase 1 Boundary (Mock Data & Prototype Store Only)
- **Decision:** Keep Phase 1 backed by realistic mock data (`src/data/mockData.ts`) and an in-memory Zustand prototype store (`src/store/usePrototypeStore.ts`), deferring SQLite, SecureStore, and backend APIs to Phases 2–5.
- **Rationale:** Required by Part 5 & Part 16.4 ("UI/UX MUST BE THE FIRST DEVELOPMENT PHASE").

## DEC-006: Hybrid Free-to-Premium Licensing Model (Option C)
- **Decision:** Adopt a 3-state hybrid monetization model (`trial` -> `free_basic` -> `active`): 30-day full-feature free trial on install, falling back to Free Basic Mode (never locking out read access, daily sales, or local backup export) with a 200 ETB one-time Premium activation and optional owner phone linking for license/backup recovery.
- **Rationale:** Builds shopkeeper trust in an offline-first market while supporting Telebirr/CBE/agent activation codes and phone-linked cloud backup in later phases.
