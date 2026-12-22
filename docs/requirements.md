# Requirements Specification — Velt (CashLog)

## 1. Document information

- Project: Velt / CashLog (`cashlog`) — Finanzas
- Document version: 0.1
- Date: 2026-12-22
- Status: In Review
- Prepared by: OpenCode (TASK-039, Personal OS Engineering)
- Approved by: Pendiente

## 2. Purpose and context

- **Problem**: centralizar finanzas personales (gastos, ingresos,
  presupuestos, recurrentes, nóminas e inversión) en una app personal.
- **Users**: uso personal de Daniel.
- **Outcome**: hub financiero con dashboard, ledger, presupuestos, objetivos
  DCA, importación de gastos de Cesto y nóminas de Leson, y sync Gist.

## 3. Scope

### Included

- Dashboard, resumen mensual y presupuestos por categoría.
- QuickAdd (gastos/ingresos/inversión), Ledger e historial.
- Gastos fijos/suscripciones y recurrentes (mensual/anual).
- Nóminas/ingresos, precio/ahorro y objetivo de inversión (DCA).
- Importación de `tickets_compra.json` (Cesto) y `turnos_nominas.json` (Leson).
- Sync Gist privado compartido y auto-sync; import/export (`CASHLOG1:`),
  ajustes, pairing, demo/reset y PWA offline.

### Excluded / future

- Proveedor IA propio (no usa IA).
- Backend propio, SSO y PostgreSQL (Fase B Personal OS).
- Rediseño de seguridad de pairing/Gist (propuesta separada).
- Tests automatizados y lint (pendientes de añadir).

## 4. Functional requirements

| ID | Requirement | Priority | Acceptance criteria | Status |
|---|---|---|---|---|
| FR-001 | Dashboard, resumen mensual y presupuestos | Must | Gastos/ingresos por categoría y presupuesto visible | Implementado; verificado por build; UI no validada manualmente |
| FR-002 | QuickAdd, Ledger e historial de transacciones | Must | Alta/edición/filtrado de movimientos | Implementado; sin tests automáticos |
| FR-003 | Recurrentes y gastos fijos/suscripciones | Should | Plantillas mensuales/anuales y proyección | Implementado; sin tests automáticos |
| FR-004 | Nóminas/ingresos y objetivo de inversión DCA | Should | Registro de nóminas y cálculo/objetivo DCA | Implementado; sin tests automáticos |
| FR-005 | Importación de tickets (Cesto) y turnos/nóminas (Leson) | Must | Proyección de gastos y resumen mensual importados | Implementado; contrato Gist sin versionar |
| FR-006 | Sync Gist compartido y pairing | Should | `cashlog_finance_sync.json` y lectura de archivos hermanos | Implementado; rediseño de seguridad pendiente |
| FR-007 | Import/export backup y PWA | Must | Backup `CASHLOG1:` restaurable; PWA offline | Implementado |

## 5. Non-functional requirements

| ID | Category | Requirement | Verification method |
|---|---|---|---|
| NFR-001 | Maintainability | Build TypeScript/Vite sin errores | `npm run build` |
| NFR-002 | Reliability | Persistencia local + backup export | Manual; tests pendientes |
| NFR-003 | Security | Sin secretos en Git; pairing de un solo uso; sync Personal OS cifrado AES-GCM; token/frase solo en sesión | `pos project verify cashlog`; tests `syncCrypto` |
| NFR-004 | Compatibility | Mantener compatibilidad de contratos Gist con Cesto/Leson | Tests de contrato pendientes |

## 6. Data requirements

- Entidades: transacciones, categorías/presupuestos, recurrentes, nóminas,
  ajustes, inversión/DCA.
- Persistencia local: `localStorage` (`cashlog_finance_tracker_v1`); export
  `CASHLOG1:`.
- Gist compartido: `cashlog_finance_sync.json`, `tickets_compra.json`
  (Cesto) y `turnos_nominas.json` (Leson).

## 7. Interfaces and integrations

- UI React/PWA; sin proveedor IA.
- API GitHub Gist con token personal (mismo Gist que Cesto/Leson).
- `publicar.sh` a GitHub Pages (`push --force`; solo con aprobación).

## 8. Acceptance and validation

- Gate `./pos project verify cashlog` (build) en PASS.
- Evidencia en `docs/testing-strategy.md` y TASK-039.
- Validación manual de UI/importaciones/sync pendiente.

## 9. Open questions

| ID | Question | Impact | Status |
|---|---|---|---|
| Q-001 | ¿Backend Personal OS o cifrado cliente para sync? | Alto | Propuesta pendiente |
| Q-002 | ¿Versionar contratos Gist compartidos con Cesto/Leson? | Medio | Open |
| Q-003 | ¿Añadir oxlint/Vitest en próxima tarea? | Medio | Open |

## 10. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 0.1 | 2026-12-22 | Documento inicial (TASK-039) | Pendiente |
