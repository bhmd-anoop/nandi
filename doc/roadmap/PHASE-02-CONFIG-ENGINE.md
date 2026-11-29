# Phase 02: Unix-Style Configuration Engine (`app.conf`)

> **Status:** 🟢 COMPLETED (100%)  
> **Completed On:** October 15, 2026  
> **Dependency:** Phase 01

---

## 🎯 Objective
Build a lightweight, plain-text Unix-style configuration loader that enables changing any framework behavior with a 1-line edit, supporting cascading overrides, schema validation, and two-way sync with the web UI.

---

## 📋 Granular Task Checklist

- [x] **2.1 Configuration File Parser**
  - Implemented INI/conf parser supporting sections (`[app]`, `[database]`, `[modules]`, `[auth]`, `[storage]`, `[jobs]`, `[tenancy]`)
  - Supports inline comments (`#` and `;`), type coercion (booleans, numbers, arrays, strings)
- [x] **2.2 Sensible Zero-Config Defaults**
  - Default DB: `sqlite://./data/nandi.db` (auto-created)
  - Default Port: `8080`
  - Default Mode: `fullstack`
  - Default Modules: `["*"]` (auto-discover all in `/modules`)
- [x] **2.3 4-Tier Cascading Override Hierarchy**
  - Layer 1: `/etc/nandi/app.conf` (System-wide default)
  - Layer 2: `./config/app.conf` (Project-specific)
  - Layer 3: `./config/app.local.conf` (Git-ignored developer overrides)
  - Layer 4: `process.env` (Environment variables / Docker secrets)
- [x] **2.4 Two-Way Config Serializer (UI Sync)**
  - Implemented `serializeConf()` and `saveConfig()` to write config updates back to `app.conf` cleanly.
- [x] **2.5 Config Validation & Schema Guard**
  - Zod schema `nandiConfigSchema` validating `app.conf` on boot; emits friendly `E_CONFIG_INVALID` diagnostics.
- [x] **2.6 Hot-Reloading Watcher**
  - Implemented `watchConfig()` with cross-platform `fs.watchFile` polling listener.

---

## 🔍 Verification & Acceptance Criteria
- Verified via `npm run test:config` (`tests/config-engine.test.ts`):
  - 1/5: INI/Conf parsing and type coercion verified.
  - 2/5: 4-tier cascading overrides verified (ENV > local.conf > app.conf > defaults).
  - 3/5: Two-way serialization and round-trip parsing verified.
  - 4/5: Zod config schema guard verified with structured diagnostics.
  - 5/5: Hot-reloading watcher verified on live file changes.
