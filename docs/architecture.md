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
  formato), `utils/sync.ts` (+347; sync Personal OS, merge y hermanos).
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

- Persistencia local en navegador; export/import JSON manual; PWA offline.
- **Sync Personal OS (Fase 2 ADR-007/ADR-008)**: `POST /auth/pair` con código de un solo uso generado en el PC (`pos sync pair --device "..." --scope cashlog --scope tickets:ro --scope shifts:ro`) → token de dispositivo con scopes guardado solo en `sessionStorage`; `GET/PUT /sync/cashlog` versionado (`baseVersion` → 409) con payload cifrado AES-GCM 256 + PBKDF2-SHA256 (sobre `pos-sync` v1, `schemaVersion: 1`) y frase de cifrado en `sessionStorage` (misma en Leson/Cesto/Velt para compartir datos). Velt lee además `tickets` y `shifts` con scopes `:ro`. La app ya no usa GitHub Gist ni tokens de terceros.
- Servicio backend: `https://cachyos-dano.taildff672.ts.net:11443` (Tailscale, solo tailnet), auth central mínima, tokens revocables y auditoría (ver `docs/architecture/sync-service.md` del framework).
- Riesgos residuales: token/frase en `sessionStorage` (se pierden al cerrar la pestaña; exposición ante XSS mientras siga abierta); n/a (sin IA) a IA de terceros solo con opt-in; sin OIDC/MFA ni PostgreSQL todavía (evolución Fase 3/4).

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
| Token/frase en sesión expuestos ante XSS | Medio | sessionStorage + HTTPS Tailscale; no persistir en localStorage |
| Datos financieros/nóminas en tránsito/reposo | Medio | TLS Tailscale + cifrado AES-GCM cliente |
| Sin lint ni tests | Medio | Añadir oxlint/Vitest en próxima tarea |
| Monolitos (`DashboardView`, `FinanceContext`) | Medio | Refactor incremental con tests |
| Contratos Gist sin versionar | Medio | Esquema/versionado común con Cesto y Leson |
| `publicar.sh` force push | Medio | Solo con aprobación y remoto verificado |

## 7. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-039) | Pendiente |
