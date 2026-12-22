# Testing Strategy — Velt (CashLog)

## 1. Document information

- Project: Velt / CashLog (`cashlog`)
- Date: 2026-12-22
- Status: In Review

## 2. Scope and risk

- **Critical flows**: proyección de tickets/ingresos desde Gist, split de
  categorías, presupuestos, recurrentes/DCA, import/export y sync/merge Gist.
- **Main risks**: cálculos financieros erróneos, pérdida de datos en sync
  last-write-wins, incompatibilidad de contratos con Cesto/Leson, fuga de
  token/datos financieros.
- **Out of scope (actual)**: E2E de navegador y service worker/PWA.

## 3. Test levels

- **Build**: `npm run build` (`tsc -b && vite build`) — OK el 2026-12-22
  (450 ms); PWA precachea 9 entradas; aviso bundle >500 kB (765,09 kB /
  217,18 kB gzip).
- **Lint**: no configurado todavía.
- **Unit tests (sync)**: `npm test` (`src/utils/syncCrypto.test.ts`, runner nativo de Node 24, 11 tests):
  pairing v2 sin token, prefijos cruzados, legacy v1, rechazo de códigos inválidos, AES-GCM
  ida/vuelta, sal/IV únicos, frase incorrecta/manipulación, sobre/legacy y `schemaVersion`.
  Resultado 2026-12-22: **11 passed (~1.0 s)**.
- **Unit tests (lógica de app)**: pendientes; candidatos `utils/format.ts` (proyección de
  tickets, split de categorías), `utils/sync.ts` (merge/backup/pairing) y
  cálculos de presupuesto/DCA.
- **Manual**: validación UI/importaciones pendiente.

## 4. Quality gates

Configurados en `.pos-quality.json` y ejecutables con
`./pos project verify cashlog`:

| Gate | Command | Evidence 2026-12-22 |
|---|---|---|
| test | `npm test` | 11 passed, ~1.0 s |
| build | `npm run build` | exit 0, 450 ms |

Comprobaciones del framework: proyecto registrado, Git, secretos, `.env` no
trackeado, `git diff --check`, documentación mínima.

## 5. Execution

```bash
cd ~/Documentos/GitHub/cashlog
npm test
npm run build
cd ~/personal-os-engineering
./pos project verify cashlog
```

- Registrar evidencia (fecha, resultado, commit) en la tarea del framework.
- CI: pendiente.

## 6. Test data and environments

- Datos demo en `src/data/defaults.ts`; estado local en `localStorage`.
- Importaciones desde Gist/fixtures JSON (tickets y turnos/nóminas) deben
  probarse con copias anonimizadas.
- Build local con `node_modules` (copiados desde copia archivada; sin red ni
  claves). Limitación: sin red automática en cálculos ni sync.

## 7. Defects and follow-up

- **Priority**: bloqueante si falla build o pérdida de datos; alta si cálculo
  financiero/importación incorrecta; alta si expone token/Gist.
- **Pending coverage**:
  - Añadir oxlint y gate `lint`.
  - Tests unitarios de `format.ts`, merge/descifrado de hermanos en `sync.ts` y presupuestos/DCA (pairing/cifrado ya cubiertos en `syncCrypto.test.ts`).
  - Tests de contrato de los tres JSON del Gist con Cesto y Leson.
  - Validación manual UI/PWA y CI futuro.
