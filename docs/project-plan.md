# Project Plan — Velt (CashLog)

## 1. Document information

- Project: Velt / CashLog (`cashlog`)
- Date: 2026-12-22
- Status: In Review
- Source: auditoría `docs/architecture/app-audits/2026-12-22-finanzas.md`
  (TASK-031) + TASK-039.

## 2. Estado actual

- **Repositorio**: `~/Documentos/GitHub/cashlog` (`Dano913/cashlog`, `main`,
  commit `9e7fbd2`), limpio y sincronizado; registrado en `projects.yaml`.
- **Funcionalidad**: dashboard/presupuestos, quick add/ledger, recurrentes,
  nóminas/ingresos/DCA, importación de tickets y turnos/nóminas, sync Gist
  compartido, import/export y PWA.
- **Calidad**: `npm run build` OK (457 ms; aviso bundle 759,70 kB / 215,50 kB
  gzip); **sin lint ni tests**; gate `build` en `.pos-quality.json`.
- **Documentación**: `docs/{requirements,project-plan,architecture,testing-strategy}.md`
  añadida; README con nombres antiguos (pendiente actualizar).
- **Copia antigua**: `~/.local/share/pos-archive/scratch-2026-12-22/finance-tracker`
  (no editar; respaldo histórico).

## 3. Fases

### Fase A — Estabilización (2026-12-22)

- [x] Auditoría, confirmación de ruta canónica, clonado y registro (TASK-031/TASK-033).
- [x] Gate `.pos-quality.json` con `build`; `./pos project verify cashlog` PASS.
- [x] Documentación estándar en `docs/`.
- [x] Verificación real de build.
- [ ] Añadir lint (`oxlint`) y tests (`format.ts`, `sync.ts`, presupuestos/DCA).
- [ ] Rediseño de seguridad de sync/pairing y contratos Gist versionados.
- [ ] Actualizar README/nombres a Velt.

### Fase B — Evolución (pendiente de decisión)

- Refactor de `DashboardView`/`FinanceContext` con tests previos.
- Backend Personal OS o cifrado cliente para sync.
- Revisar `publicar.sh` (force push) y documentar rollback.
- Despliegue/SSO/PostgreSQL en fases posteriores.

## 4. Próximos pasos

1. Configurar `oxlint` y tests unitarios; añadir gates `lint`/`test`.
2. Aplicar la propuesta común de rediseño de pairing/Gist/sync y versionado
   de contratos compartidos con Cesto y Leson.
3. Validación manual de UI, importaciones y presupuestos.

## 5. Trazabilidad

- Framework: `docs/architecture/app-audits/2026-12-22-finanzas.md`,
  `TASK-031`, `TASK-033`, `TASK-039`.
