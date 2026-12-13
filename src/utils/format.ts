import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type ExpenseCategory,
  type GroceryItemGroup,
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

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const t1 = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const t2 = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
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

export function normalizeProductName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(hacendado|bosque verde|deliplus|carrefour|milbona|cien)\b/g, '')
    .replace(/\b\d+\s*(g|gr|kg|ml|cl|l|ud|uds)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function guessGroceryMetadata(name: string): {
  group: GroceryItemGroup;
  isFresh: boolean;
  shelfLifeDays: number | null;
} {
  const n = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Limpieza / Hogar
  if (
    /\b(detergente|suavizante|lejia|lavavajillas|estropajo|bayeta|papel higienico|servilleta|rollo cocina|bolsa basura|friegasuelos|ambientador|pilas|papel aluminio|film)\b/.test(
      n
    )
  ) {
    return { group: 'hogar_limpieza', isFresh: false, shelfLifeDays: null };
  }

  // Higiene / Farmacia
  if (
    /\b(champu|gel|desodorante|dentifrico|pasta dientes|cepillo|crema|jabon manos|maquinilla|compresa|paracetamol|ibuprofeno|colonia)\b/.test(
      n
    )
  ) {
    return { group: 'higiene', isFresh: false, shelfLifeDays: null };
  }

  // Caprichos / Bebidas / Snacks
  if (
    /\b(patatas fritas|chips|chocolate|galletas|helado|refresco|cola|fanta|cerveza|vino|bolleria|croissant|pizza|golosinas|snack|nachos|energetic)\b/.test(
      n
    )
  ) {
    return { group: 'caprichos_bebidas', isFresh: false, shelfLifeDays: null };
  }

  // Frescos críticos (carne picada, pescado fresco)
  if (/\b(carne picada|merluza|salmon fresco|boqueron|bacalao fresco|gamba|pescado)\b/.test(n) && !/congelad/.test(n)) {
    return { group: 'comida_base', isFresh: true, shelfLifeDays: 3 };
  }

  // Pollo / Pavo / Carne fresca / Ensalada bolsa
  if (
    /\b(pollo|pechuga|pavo|ternera|lomo|solomillo|hamburguesa|ensalada|espinaca|canonigos|rucula|champinon|seta)\b/.test(
      n
    ) &&
    !/congelad|lata/.test(n)
  ) {
    return { group: 'comida_base', isFresh: true, shelfLifeDays: 5 };
  }

  // Fruta y verdura fresca
  if (
    /\b(platano|banana|manzana|pera|naranja|mandarina|fresa|arandano|aguacate|tomate|pepino|calabacin|pimiento|brocoli|zanahoria|cebolla|patata|limon|kiwi)\b/.test(
      n
    )
  ) {
    return { group: 'comida_base', isFresh: true, shelfLifeDays: 7 };
  }

  // Embutido / Queso / Pan molde
  if (/\b(jamon|queso|mozzarella|fuet|pavo lonchas|pan molde|tortillas trigo|tofu|hummus)\b/.test(n)) {
    return { group: 'comida_base', isFresh: true, shelfLifeDays: 11 };
  }

  // Huevos y Yogures
  if (/\b(huevos|yogur|kefir|queso batido|mantequilla|nata)\b/.test(n)) {
    return { group: 'comida_base', isFresh: true, shelfLifeDays: 21 };
  }

  // Despensa seca / Congelados / Leche UHT
  return { group: 'comida_base', isFresh: false, shelfLifeDays: null };
}
