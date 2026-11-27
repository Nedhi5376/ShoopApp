# UI/UX Specification & Prototype Review — Digital Shop Book

## 1. Brand Identity & Design System
- **Product Name:** Digital Shop Book (Harargee Shopkeeper Edition)
- **Visual Direction:** Clean, notebook-inspired clarity with commercial mobile polish; large touch targets (`>= 48dp`), high contrast for bright outdoor/shop lighting, minimal cognitive load.
- **Color Palette:**
  - Primary: Emerald Green `#059669` (Primary actions, active tabs, brand header accents)
  - Primary Dark: `#065F46` (Headers, pressed states, secondary emphasis)
  - Primary Soft: `#ECFDF5` (Selected chips, subtle highlights)
  - Background: `#F8FAFC` (Main screen canvas)
  - Card Surface: `#FFFFFF` with `#E2E8F0` 1px border
  - Text Primary: `#0F172A` (Dark charcoal)
  - Text Secondary: `#475569` / Muted `#64748B`
  - Semantic: Success `#16A34A`, Warning `#D97706`, Error `#DC2626`, Info `#0284C7`
- **Typography:** System clean sans-serif (`Roboto` on Android) supporting Latin (`en`), Qubee (`om`), and Ethiopic (`am`) scripts with generous line-height (`1.35x–1.45x`) and tabular-friendly numeric emphasis for ETB amounts.

## 2. Navigation Architecture
```text
Root Stack
├── (auth)
│   ├── splash          -> Auto-routes to onboarding or PIN lock
│   ├── onboarding      -> 3-slide/card value overview + Get Started
│   ├── language        -> Afaan Oromoo / Afaan Amaaraa / English selector
│   ├── login           -> Local PIN creation / confirmation / login + recovery modal
│   └── shop-setup      -> Shop profile setup (Name, Owner, Phone, Address, Category, Currency, Language)
├── (tabs)              -> Bottom Tab Bar (5 tabs)
│   ├── index           -> Home (Dashboard)
│   ├── products        -> Products Catalog + Search + Category Filter
│   ├── sales           -> Sales POS + Cart + Payment Method + Receipt + Sales History
│   ├── customers       -> Customers + Outstanding Balances
│   └── more            -> More Hub (Purchases, Suppliers, Debts, Expenses, Inventory, Reports, Backup, Settings)
└── Nested Feature Screens
    ├── products/[id]   -> Product Detail + Archive toggle
    ├── products/form   -> Add / Edit Product Form (React Hook Form + Zod)
    ├── purchases/index -> Purchases History + New Purchase Entry
    ├── customers/[id]  -> Customer Detail + Debt Ledger + Record Payment
    ├── suppliers/index -> Suppliers List + Add Supplier
    ├── suppliers/[id]  -> Supplier Detail + Payable Ledger + Record Payment
    ├── debts/index     -> Unified Customer Receivables & Supplier Payables Center
    ├── expenses/index  -> Expenses List + Add Expense + Custom Category
    ├── inventory/index -> Stock Levels, Low-Stock Warnings, Adjustments & Movement History
    ├── reports/index   -> Daily/Weekly/Monthly Sales, Purchases, Expenses, Debts, Inventory, Gross & Net Profit
    ├── backup/index    -> Local Export/Import Backup + Validation + Restore Confirmation
    ├── upgrade/index   -> Hybrid Plan & Upgrade (30-Day Trial -> Free Basic vs. 200 ETB Premium + Phone Link)
    ├── sync/index      -> Cloud Account Auth + Offline Sync Outbox Push/Pull Status
    └── settings/index  -> Language, Shop Profile, Currency, PIN, Sync Status, License, About, Privacy, Support
```

## 3. Complete Screen Inventory (19/19 Required Screens)
| ID | Screen | Route | Key States Implemented |
| --- | --- | --- | --- |
| A | Splash Screen | `/(auth)/splash` | Brand logo, animated loader, auto-navigation |
| B | Onboarding Screen | `/(auth)/onboarding` | 4 core benefits, skip/get started |
| C | Language Selection | `/(auth)/language` | `om`, `am`, `en` live switching |
| D | Authentication & PIN | `/(auth)/login` | Create PIN, Confirm PIN, Login PIN, Recovery code flow, error attempts |
| E | Shop Setup | `/(auth)/shop-setup` | Form validation, business categories, ETB default |
| F | Dashboard | `/(tabs)` | 6 KPI cards, quick actions, sync status, date, low-stock & recent transactions |
| G | Products List | `/(tabs)/products` | Search, category chips, stock badges, loading/empty/error demo toggle |
| H | Add/Edit & Detail Product | `/products/form`, `/products/[id]` | Zod validation, buying/selling price, unit picker, archive |
| I | Sales POS & History | `/(tabs)/sales` | Multi-item cart, qty +/-, discount, customer picker, cash/credit/partial, receipt modal |
| J | Purchases | `/purchases` | Supplier picker, multi-item cost, paid vs unpaid balance, history |
| K | Customers | `/(tabs)/customers` | Search, outstanding debt summary, add customer modal |
| L | Customer Debt | `/customers/[id]` | Credit sales, allocated payments, ledger history, record payment modal |
| M | Suppliers | `/suppliers` | Search, payable balance, add supplier modal |
| N | Supplier Debt | `/suppliers/[id]` | Purchases, payments made, remaining payable, record payment modal |
| O | Expenses | `/expenses` | Default + custom categories, add expense form, date-sorted list |
| P | Inventory | `/inventory` | Stock status filter, low-stock warnings, movement history, quick adjustment |
| Q | Reports | `/reports` | Date range filter (Today/Week/Month), sales/COGS/gross/net profit, debts, inventory |
| R | Backup & Restore | `/backup` | Last backup status, export JSON preview, import & validation confirmation |
| S | Settings | `/settings` | Language switch, shop profile edit, PIN change, sync settings, 200 ETB license status, privacy & support |
