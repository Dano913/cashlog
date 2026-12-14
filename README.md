# CashLog — Finanzas, Salario y Escáner de Tickets

PWA multiplataforma (PC + Móvil) alojada 100 % en **GitHub Pages** (`https://dano913.github.io/cashlog/`) para gestionar tus finanzas personales en 2 capas:

1. **Capa Financiera (Tu Mes y Salario):**
   - Control de ingresos con lector de **nóminas** (Salario Bruto, Neto, IRPF y Seguridad Social).
   - Presupuestos editables por categoría, gastos fijos/suscripciones y cálculo de tu **coste base de vida**.
   - **Puente con tu app de Inversión:** separa dinero gastado de ahorro traspasado a tu cartera (`DCA / Aportaciones`).
   - Gráficas de evolución semestral e histórico salarial.

2. **Capa Supermercado, Tickets y Nevera:**
   - **Escáner de Tickets (Foto, PDF digital o Texto):** OCR en español (`tesseract.js`) + lector PDF (`pdfjs-dist`) + opción de clave Gemini IA local.
   - **Separación inteligente:** descuenta automáticamente los artículos de *Limpieza/Hogar* e *Higiene* del presupuesto de *Comida*.
   - **Nevera y Caducidades Estimadas:** calcula la vida útil de los frescos desde la fecha del ticket (**❄️ Congelar +90d**, **🔓 Abierto 4d**, **✅ Gastado**).
   - **Radar de Inflación Personal:** compara la evolución del precio de tus productos habituales.

## Sincronización PC ↔ Móvil (GitHub Gist Privado)

En **Ajustes**, introduce tu GitHub Personal Access Token con permiso `gist` y pulsa **Crear Gist Privado y Conectar**. Después copia el código `CASHLOGPAIR:...` para vincular el móvil en un toque.

## Desarrollo y Publicación en GitHub Pages

```bash
npm install
npm run dev      # Servidor local
./publicar.sh    # Compila y despliega en la rama gh-pages
```
