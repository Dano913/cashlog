import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type ExpenseCategory,
  type ExternalReceiptRecord,
  type Transaction,
  type TransactionCategory,
} from '../types/finance';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function toISODate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toYearMonth(d: Date = new Date()): string {
  return toISODate(d).slice(0, 7);
}

const eurFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const eurCompactFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatEUR(amount: number, compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return compact ? eurCompactFormatter.format(safe) : eurFormatter.format(safe);
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_MONTH_NAMES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatShortMonth(ym: string): string {
  const [, m] = ym.split('-').map(Number);
  if (!m) return ym;
  return SHORT_MONTH_NAMES[m - 1] ?? ym;
}

export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  if (!m || !d) return iso;
  return `${d} ${SHORT_MONTH_NAMES[m - 1]}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function getCategoryMeta(cat: TransactionCategory): {
  label: string;
  shortLabel: string;
  color: string;
} {
  if (cat === 'inversion') {
    return { label: 'Aportación a Inversión', shortLabel: 'Inversión', color: '#38bdf8' };
  }
  const exp = EXPENSE_CATEGORIES.find((c) => c.id === cat);
  if (exp) return exp;
  const inc = INCOME_CATEGORIES.find((c) => c.id === cat);
  if (inc) return { label: inc.label, shortLabel: inc.label, color: inc.color };
  return { label: String(cat), shortLabel: String(cat), color: '#71717a' };
}

export function isExpenseCategory(cat: string): cat is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((c) => c.id === cat);
}

/**
 * Projects receipts synced from TicketLog (tickets_compra.json) into virtual CashLog
 * expense transactions, optionally splitting Hogar/Limpieza & Higiene out of Supermercado.
 */
export function projectTicketLogTransactions(
  receipts: ExternalReceiptRecord[] | undefined,
  splitHousehold: boolean
): Transaction[] {
  if (!receipts || receipts.length === 0) return [];
  const out: Transaction[] = [];

  for (const rec of receipts) {
    if (splitHousehold && rec.items && rec.items.length > 0) {
      const householdSum = Number(
        rec.items
          .filter((i) => i.group === 'hogar_limpieza')
          .reduce((a, i) => a + i.totalPrice, 0)
          .toFixed(2)
      );
      const hygieneSum = Number(
        rec.items
          .filter((i) => i.group === 'higiene')
          .reduce((a, i) => a + i.totalPrice, 0)
          .toFixed(2)
      );
      const nonFood = Number((householdSum + hygieneSum).toFixed(2));
      const foodAmount = Number(Math.max(0, rec.total - nonFood).toFixed(2));

      if (foodAmount > 0) {
        out.push({
          id: `ext_tk_${rec.id}_food`,
          date: rec.date,
          type: 'expense',
          amount: foodAmount,
          concept: `${rec.merchant} · Alimentación`,
          merchant: rec.merchant,
          category: 'supermercado',
          externalSource: 'ticketlog',
          externalReceipt: rec,
        });
      }
      if (householdSum > 0) {
        out.push({
          id: `ext_tk_${rec.id}_home`,
          date: rec.date,
          type: 'expense',
          amount: householdSum,
          concept: `${rec.merchant} · Hogar y Limpieza`,
          merchant: rec.merchant,
          category: 'hogar',
          externalSource: 'ticketlog',
          externalReceipt: rec,
        });
      }
      if (hygieneSum > 0) {
        out.push({
          id: `ext_tk_${rec.id}_hyg`,
          date: rec.date,
          type: 'expense',
          amount: hygieneSum,
          concept: `${rec.merchant} · Higiene y Salud`,
          merchant: rec.merchant,
          category: 'salud',
          externalSource: 'ticketlog',
          externalReceipt: rec,
        });
      }
      if (foodAmount === 0 && householdSum === 0 && hygieneSum === 0 && rec.total > 0) {
        out.push({
          id: `ext_tk_${rec.id}`,
          date: rec.date,
          type: 'expense',
          amount: rec.total,
          concept: `Ticket ${rec.merchant}`,
          merchant: rec.merchant,
          category: 'supermercado',
          externalSource: 'ticketlog',
          externalReceipt: rec,
        });
      }
    } else {
      out.push({
        id: `ext_tk_${rec.id}`,
        date: rec.date,
        type: 'expense',
        amount: rec.total,
        concept: `Ticket ${rec.merchant} (${rec.items?.length ?? 0} prod.)`,
        merchant: rec.merchant,
        category: 'supermercado',
        externalSource: 'ticketlog',
        externalReceipt: rec,
      });
    }
  }

  return out;
}
