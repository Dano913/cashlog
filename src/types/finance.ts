export type ActiveTab = 'dashboard' | 'add' | 'ledger' | 'recurring' | 'settings';

export type TransactionType = 'expense' | 'income' | 'investment';

export type ExpenseCategory =
  | 'supermercado'
  | 'comer_fuera'
  | 'vivienda'
  | 'transporte'
  | 'hogar'
  | 'ocio'
  | 'suscripciones'
  | 'salud'
  | 'otros';

export type IncomeCategory =
  | 'salario'
  | 'extra'
  | 'bizum_reembolso'
  | 'otros_ingresos';

export type TransactionCategory = ExpenseCategory | IncomeCategory | 'inversion';

export type GroceryItemGroup =
  | 'comida_base'
  | 'caprichos_bebidas'
  | 'hogar_limpieza'
  | 'higiene'
  | 'otros';

export interface ExternalReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  group: GroceryItemGroup;
}

export interface ExternalReceiptRecord {
  id: string;
  merchant: string;
  date: string; // YYYY-MM-DD
  total: number;
  items: ExternalReceiptItem[];
  isDemo?: boolean;
}

export interface ExternalTicketsData {
  updatedAt: number;
  receipts: ExternalReceiptRecord[];
}

export interface ExternalShiftMonthSummary {
  month: string; // YYYY-MM
  estimatedNet?: number;
  estimatedGross?: number;
  totalHours?: number;
  nightHours?: number;
  holidayHours?: number;
  extraHours?: number;
}

export interface ExternalShiftsData {
  updatedAt: number;
  summaryByMonth?: Record<string, ExternalShiftMonthSummary>;
}

export interface PayslipRecord {
  id: string;
  company: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  bonusesAmount?: number;
  notes?: string;
  linkedTransactionId?: string;
  isDemo?: boolean;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  amount: number;
  concept: string;
  merchant?: string;
  category: TransactionCategory;
  payslipId?: string;
  recurringId?: string;
  notes?: string;
  isDemo?: boolean;
  /** Read-only virtual transactions projected from connected Gist modules (e.g. TicketLog) */
  externalSource?: 'ticketlog' | 'turnos';
  externalReceipt?: ExternalReceiptRecord;
}

export interface RecurringTemplate {
  id: string;
  name: string;
  type: TransactionType;
  amount: number;
  category: TransactionCategory;
  frequency: 'monthly' | 'yearly';
  dayOfMonth: number;
  billingMonth?: number;
  active: boolean;
  isDemo?: boolean;
}

export type CategoryBudgets = Record<ExpenseCategory, number>;

export interface UserSettings {
  monthlyInvestmentTarget: number;
  splitTicketLogHousehold: boolean;
  autoCloudSync: boolean;
  githubToken?: string; // Local only
  gistId?: string; // Shared Gist ID across CashLog + TicketLog + Turnos Prosegur
}

export interface FinanceAppState {
  version: number;
  updatedAt: number;
  hasDemoData?: boolean;
  deletedIds?: string[];
  transactions: Transaction[];
  payslips: PayslipRecord[];
  recurring: RecurringTemplate[];
  budgets: CategoryBudgets;
  settings: UserSettings;
  /** Cached snapshots read automatically from sibling module files in the same GitHub Gist */
  connectedModules?: {
    tickets?: ExternalTicketsData | null;
    shifts?: ExternalShiftsData | null;
  };
}

export const TICKETLOG_URL = 'https://dano913.github.io/ticketlog/';

export const EXPENSE_CATEGORIES: {
  id: ExpenseCategory;
  label: string;
  color: string;
  shortLabel: string;
}[] = [
  { id: 'supermercado', label: 'Supermercado y Comida', shortLabel: 'Súper', color: '#10b981' },
  { id: 'comer_fuera', label: 'Restaurantes y Cafés', shortLabel: 'Comer fuera', color: '#f59e0b' },
  { id: 'vivienda', label: 'Vivienda y Facturas', shortLabel: 'Vivienda', color: '#3b82f6' },
  { id: 'transporte', label: 'Transporte y Gasolina', shortLabel: 'Transporte', color: '#06b6d4' },
  { id: 'hogar', label: 'Hogar, Limpieza y Compras', shortLabel: 'Hogar', color: '#a855f7' },
  { id: 'ocio', label: 'Ocio y Caprichos', shortLabel: 'Ocio', color: '#ec4899' },
  { id: 'suscripciones', label: 'Suscripciones y Gym', shortLabel: 'Suscripc.', color: '#6366f1' },
  { id: 'salud', label: 'Salud, Farmacia e Higiene', shortLabel: 'Salud', color: '#14b8a6' },
  { id: 'otros', label: 'Otros Gastos', shortLabel: 'Otros', color: '#71717a' },
];

export const INCOME_CATEGORIES: {
  id: IncomeCategory;
  label: string;
  color: string;
}[] = [
  { id: 'salario', label: 'Salario / Nómina', color: '#10b981' },
  { id: 'extra', label: 'Paga Extra / Freelance', color: '#34d399' },
  { id: 'bizum_reembolso', label: 'Bizum / Reembolso', color: '#38bdf8' },
  { id: 'otros_ingresos', label: 'Otros Ingresos', color: '#a3e635' },
];

export const GROCERY_GROUP_META: Record<
  GroceryItemGroup,
  { label: string; badgeClass: string; color: string }
> = {
  comida_base: {
    label: 'Comida base',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    color: '#10b981',
  },
  caprichos_bebidas: {
    label: 'Caprichos / Bebidas',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    color: '#f59e0b',
  },
  hogar_limpieza: {
    label: 'Hogar / Limpieza',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    color: '#a855f7',
  },
  higiene: {
    label: 'Higiene / Salud',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    color: '#14b8a6',
  },
  otros: {
    label: 'Otros',
    badgeClass: 'bg-zinc-800 text-zinc-300 border-zinc-700',
    color: '#71717a',
  },
};
