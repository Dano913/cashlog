# CashLog — Finanzas, Salario y Escáner de Tickets

PWA multiplataforma (PC + Móvil) para gestionar tus **finanzas personales en 2 capas**:

1. **Capa Financiera (Tu Mes y Salario):**
   - Control de ingresos (con lector de **nóminas**: Salario Bruto, Neto, IRPF y Seguridad Social).
   - Presupuestos editables por categoría, gastos fijos/suscripciones y cálculo de tu **coste base de vida**.
   - **Puente con tu app de Inversión:** diferencia entre dinero gastado y ahorro traspasado a tu cartera de inversión (`DCA / Aportaciones`), calculando tu tasa de ahorro real.
   - Gráficas de evolución semestral/anual e histórico salarial.

2. **Capa Supermercado, Tickets y Nevera:**
   - **Escáner de Tickets (Foto, PDF digital o Texto):** extrae comercio, fecha, total y cada producto línea a línea.
   - **Separación inteligente:** descuenta automáticamente los artículos de *Limpieza/Hogar* e *Higiene* del presupuesto de *Comida*.
   - **Nevera y Caducidades Estimadas:** calcula la vida útil de los productos frescos desde la fecha del ticket, con botones de 1 toque para **❄️ Congelar (+90 días)**, **🔓 Abierto (4 días)** o **✅ Gastado**.
   - **Radar de Inflación Personal:** compara cómo sube o baja el precio de los productos que compras habitualmente.

## Desarrollo local

```bash
npm install
npm run dev
```

## Despliegue en Netlify (Nube PC ↔ Móvil + AI Gateway)

El proyecto incluye dos Netlify Functions listas en `netlify/functions/`:
- `sync.mts` (`/api/sync`): sincronización privada mediante hash `SHA-256` sobre **Netlify Blobs**.
- `scan.mts` (`/api/scan`): lectura multimodal de fotos y PDFs de tickets/nóminas usando **Netlify AI Gateway** (`@google/genai`) sin necesidad de configurar claves de API manualmente.

Para publicarlo en Netlify:
```bash
npx netlify init
npx netlify deploy --prod
```
*(Nota: `.netlify` ya está incluido en `.gitignore` para no subir `.netlify/state.json` al repositorio).*
