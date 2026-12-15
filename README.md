# CashLog — App Padre de Finanzas Personales (Hub)

PWA ligera de finanzas personales (PC + Móvil) alojada en **GitHub Pages** (`https://dano913.github.io/cashlog/`).

Funciona como el **Hub central** que combina tus finanzas con tus mini-apps especializadas a través de un **único GitHub Gist privado**:

- **`cashlog_finance_sync.json`** (escrito por CashLog): ingresos, nóminas, gastos sueltos, fijos/suscripciones, presupuestos y aportaciones a inversión (`DCA`).
- **`tickets_compra.json`** (leído automáticamente de [TicketLog](https://dano913.github.io/ticketlog/)): importa tus compras de supermercado y separa automáticamente *Hogar/Limpieza* e *Higiene* del gasto de *Comida*.
- **`turnos_nominas.json`** (leído automáticamente de [ShiftLog](https://dano913.github.io/shiftlog/)): horas, turnos y nóminas mensuales.

## Desarrollo y Publicación

```bash
npm install
npm run dev
./publicar.sh
```
