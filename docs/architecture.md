# Architecture Specification — Velt (CashLog)

## 1. Document information

- Project: Velt / CashLog (`cashlog`)
- Version: 0.1
- Date: 2026-12-22
- Status: In Review
- Author: OpenCode (TASK-039)
- Approved by: Pendiente

## 2. Overview

- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS 4 +
  `vite-plugin-pwa` (autoUpdate); `lucide-react`, `recharts`. ~4.270 líneas
  en `src`; **sin proveedor IA**.
- **Vistas**: `App.tsx` (~223), `DashboardView` (~752), `SettingsView`
  (~507), `QuickAddView` (~441), `RecurringView` (~403), `LedgerView` (~313).
- **Estado**: `FinanceContext.tsx` (~558) con `localStorage`
  (`cashlog_finance_tracker_v1`).
- **Lógica**: `utils/format.ts` (~213; proyección de tickets, categorías,
  formato), `utils/sync.ts` (~347; Gist/merge/emparejamiento).
- **Datos/tipos**: `data/defaults.ts` (~312), `types/finance.ts` (~201).
- **Despliegue**: GitHub Pages vía `publicar.sh` (`gh-pages`, `push --force`);
  PWA con service worker.

## 3. Component design

| Component | Responsibility | Inputs/Outputs | Notes |
|---|---|---|---|
| `FinanceContext` | Estado global, transacciones, presupuestos, sync | localStorage/Gist | Monolito a dividir |
| `DashboardView` | Resumen, presupuestos y gráficas | Transacciones | Vista más grande |
| `QuickAddView`/`LedgerView` | Alta y listado de movimientos | Transacciones | — |
| `RecurringView` | Gastos fijos/recurrentes | Plantillas | — |
| `utils/format` | Proyección tickets, split categorías, cálculo | Tickets/transacciones | Candidato a tests |
| `utils/sync` | Gist, merge y pairing multi-prefijo | JSON/Gist | Rediseño de seguridad pendiente |

## 4. Data and security

- Persistencia local en navegador; backup `CASHLOG1:`; PWA offline.
- Gist privado compartido con Cesto y Leson (mismo token/Gist):
  `cashlog_finance_sync.json`, `tickets_compra.json`,
  `turnos_nominas.json`.
- Riesgos: token GitHub en `localStorage`; pairing
  `CASHLOGPAIR:`/`TICKETLOGPAIR:`/`SHIFTLOGPAIR:` Base64 con
  `{token, gistId}` (no cifrado); datos financieros/nóminas en Gist sin
  cifrado; acoplamiento de contratos entre 3 apps sin versionado formal.
- Sin secretos en Git; localStorage/Gist fuera de `backup-nucleo`.

- **Fase 1 ADR-007 (2026-12-22)**: pairing v2 (`CASHLOGPAIR:`) solo con `{v:2, g}` (sin token); códigos legacy v1 aceptados temporalmente con aviso; contenido del Gist cifrado AES-GCM/PBKDF2-SHA256 con sobre versionado `pos-sync` (`schemaVersion: 1`); token y frase de cifrado se guardan solo en `sessionStorage` (se migran desde `localStorage` y se eliminan de ahí). Los archivos hermanos (Cesto/Leson) se descifran con la misma frase.

## 5. Quality attributes

| Attribute | Approach | Verification |
|---|---|---|
| Maintainability | TypeScript + build Vite/PWA | Gate build |
| Reliability | Persistencia local y backup | Manual; tests pendientes |
| Security | Revisión/rediseño sync | Propuesta pendiente |
| Performance | PWA; bundle principal 759,70 kB (215,50 kB gzip) | Aviso build >500 kB |

## 6. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Pairing Base64 expone token/Gist | Alto | Rediseño sync/pairing (propuesta común) |
| Datos financieros/nóminas sin cifrar | Alto | Cifrado cliente o backend propio |
| Sin lint ni tests | Medio | Añadir oxlint/Vitest en próxima tarea |
| Monolitos (`DashboardView`, `FinanceContext`) | Medio | Refactor incremental con tests |
| Contratos Gist sin versionar | Medio | Esquema/versionado común con Cesto y Leson |
| `publicar.sh` force push | Medio | Solo con aprobación y remoto verificado |

## 7. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-039) | Pendiente |
