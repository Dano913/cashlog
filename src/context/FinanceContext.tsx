import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createEmptyState, createInitialDemoState, DEFAULT_BUDGETS } from '../data/defaults';
import type {
  ExpenseCategory,
  FinanceAppState,
  PantryStatus,
  PayslipRecord,
  ReceiptLineItem,
  ReceiptRecord,
  RecurringTemplate,
  Transaction,
  TransactionCategory,
  TransactionType,
  UserSettings,
} from '../types/finance';
import { addDaysISO, toISODate, uid } from '../utils/format';
import { mergeFinanceStates, pullGistSync, pushGistSync } from '../utils/sync';

const STORAGE_KEY = 'cashlog_finance_tracker_v1';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface SaveReceiptInput {
  merchant: string;
  date: string;
  total: number;
  defaultCategory: ExpenseCategory;
  items: ReceiptLineItem[];
  splitHousehold: boolean;
  notes?: string;
}

interface SavePayslipInput {
  company: string;
  date: string;
  month: string;
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  bonusesAmount?: number;
  notes?: string;
}

interface FinanceContextValue {
  state: FinanceAppState;
  selectedMonth: string;
  setSelectedMonth: (ym: string) => void;
  receiptMap: Map<string, ReceiptRecord>;
  payslipMap: Map<string, PayslipRecord>;
  cloudSyncStatus: CloudSyncStatus;
  cloudSyncMessage: string | null;
  syncCloud: (mode: 'push' | 'pull' | 'auto') => Promise<{ ok: boolean; msg: string }>;
  addQuickTransaction: (input: {
    date: string;
    type: TransactionType;
    amount: number;
    concept: string;
    merchant?: string;
    category: TransactionCategory;
    notes?: string;
  }) => void;
  deleteTransaction: (id: string) => void;
  saveScannedReceipt: (input: SaveReceiptInput) => ReceiptRecord;
  savePayslip: (input: SavePayslipInput) => PayslipRecord;
  deletePayslip: (id: string) => void;
  updatePantryItemStatus: (receiptId: string, itemId: string, status: PantryStatus) => void;
  adjustPantryExpiryDays: (receiptId: string, itemId: string, deltaDays: number) => void;
  addRecurringTemplate: (input: Omit<RecurringTemplate, 'id'>) => void;
  toggleRecurringTemplate: (id: string) => void;
  deleteRecurringTemplate: (id: string) => void;
  applyPendingRecurringForMonth: (ym: string) => number;
  updateBudget: (cat: ExpenseCategory, amount: number) => void;
  updateSettings: (partial: Partial<UserSettings>) => void;
  clearDemoData: () => void;
  resetAllData: () => void;
  exportBackupJSON: () => string;
  importBackupJSON: (raw: string) => { ok: boolean; error?: string };
  applyImportedState: (incoming: FinanceAppState) => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function loadInitialState(): FinanceAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialDemoState();
    const parsed = JSON.parse(raw) as FinanceAppState;
    if (!parsed || !Array.isArray(parsed.transactions)) {
      return createInitialDemoState();
    }
    return {
      ...parsed,
      budgets: { ...DEFAULT_BUDGETS, ...(parsed.budgets ?? {}) },
      receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
      payslips: Array.isArray(parsed.payslips) ? parsed.payslips : [],
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      settings: {
        monthlyInvestmentTarget: 500,
        autoSplitReceipts: true,
        autoCloudSync: true,
        ...((parsed.settings as Partial<UserSettings> | undefined) ?? {}),
      },
    };
  } catch {
    return createInitialDemoState();
  }
}

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<FinanceAppState>(loadInitialState);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => toISODate().slice(0, 7));
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const skipNextAutoPushRef = useRef(false);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota
    }
  }, [state]);

  const syncCloud = useCallback(
    async (mode: 'push' | 'pull' | 'auto'): Promise<{ ok: boolean; msg: string }> => {
      const current = stateRef.current;
      const token = current.settings.githubToken?.trim() ?? '';
      const gistId = current.settings.gistId?.trim() ?? '';

      if (!token) {
        return {
          ok: false,
          msg: 'Introduce tu Token de GitHub (permiso "gist") para sincronizar en GitHub Gist.',
        };
      }

      setCloudSyncStatus('syncing');

      // If no gistId yet, create a private Gist automatically
      if (!gistId) {
        const created = await pushGistSync(token, '', current);
        if (created.ok && created.gistId) {
          skipNextAutoPushRef.current = true;
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, gistId: created.gistId },
          }));
          setCloudSyncStatus('synced');
          const msg = `Gist privado creado (${created.gistId.slice(0, 8)}…) y datos sincronizados.`;
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = created.error ?? 'No se pudo crear el Gist en GitHub.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (mode === 'push') {
        const res = await pushGistSync(token, gistId, current);
        if (res.ok) {
          setCloudSyncStatus('synced');
          const msg = 'Datos guardados en tu GitHub Gist privado.';
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'Error al subir a GitHub Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (mode === 'pull') {
        const res = await pullGistSync(token, gistId);
        if (res.ok && res.state) {
          skipNextAutoPushRef.current = true;
          setState((prev) => ({
            ...res.state!,
            settings: {
              ...res.state!.settings,
              githubToken: prev.settings.githubToken,
              gistId: prev.settings.gistId || gistId,
              geminiApiKey: prev.settings.geminiApiKey,
            },
          }));
          setCloudSyncStatus('synced');
          const msg = 'Datos descargados desde tu GitHub Gist.';
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'No se pudo leer el Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      // Auto mode: smart 2-way merge PC <-> Mobile + push merged state
      const pullRes = await pullGistSync(token, gistId);
      if (!pullRes.ok || !pullRes.state) {
        setCloudSyncStatus('error');
        const msg = pullRes.error ?? 'Error al conectar con GitHub Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      const merged = mergeFinanceStates(current, pullRes.state);
      skipNextAutoPushRef.current = true;
      setState(merged);

      const pushRes = await pushGistSync(token, gistId, merged);
      if (pushRes.ok) {
        setCloudSyncStatus('synced');
        const msg = 'Sincronizado con GitHub Gist (fusión PC ↔ Móvil al día).';
        setCloudSyncMessage(msg);
        return { ok: true, msg };
      }
      setCloudSyncStatus('error');
      return { ok: false, msg: pushRes.error ?? 'Error al guardar fusión en Gist.' };
    },
    []
  );

  // Initial sync on boot & window focus if GitHub Gist configured
  useEffect(() => {
    const token = stateRef.current.settings.githubToken?.trim() ?? '';
    const gistId = stateRef.current.settings.gistId?.trim() ?? '';
    if (stateRef.current.settings.autoCloudSync && token && gistId) {
      void syncCloud('auto');
    }

    const onFocus = () => {
      const t = stateRef.current.settings.githubToken?.trim() ?? '';
      const g = stateRef.current.settings.gistId?.trim() ?? '';
      if (stateRef.current.settings.autoCloudSync && t && g) {
        void syncCloud('auto');
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [syncCloud]);

  // Debounced auto-push on state changes
  useEffect(() => {
    const token = state.settings.githubToken?.trim() ?? '';
    const gistId = state.settings.gistId?.trim() ?? '';
    if (!state.settings.autoCloudSync || !token || !gistId) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void pushGistSync(token, gistId, stateRef.current).then((res) => {
        if (res.ok) setCloudSyncStatus('synced');
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [state.updatedAt, state.settings.autoCloudSync, state.settings.githubToken, state.settings.gistId]);

  const receiptMap = useMemo(() => {
    const map = new Map<string, ReceiptRecord>();
    for (const r of state.receipts) map.set(r.id, r);
    return map;
  }, [state.receipts]);

  const payslipMap = useMemo(() => {
    const map = new Map<string, PayslipRecord>();
    for (const p of state.payslips) map.set(p.id, p);
    return map;
  }, [state.payslips]);

  const addQuickTransaction: FinanceContextValue['addQuickTransaction'] = useCallback((input) => {
    const newTx: Transaction = {
      id: uid('tx'),
      date: input.date,
      type: input.type,
      amount: Number(input.amount.toFixed(2)),
      concept: input.concept.trim(),
      merchant: input.merchant?.trim() || undefined,
      category: input.category,
      notes: input.notes?.trim() || undefined,
    };
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      transactions: [newTx, ...prev.transactions],
    }));
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      deletedIds: [...(prev.deletedIds ?? []).slice(-490), id],
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
  }, []);

  const saveScannedReceipt = useCallback((input: SaveReceiptInput): ReceiptRecord => {
    const receiptId = uid('rec');
    const cleanMerchant = input.merchant.trim() || 'Supermercado';
    const hydratedItems: ReceiptLineItem[] = input.items.map((it) => ({
      ...it,
      id: it.id || uid('item'),
      estimatedExpiryDate:
        it.isFresh && it.shelfLifeDays
          ? addDaysISO(input.date, it.shelfLifeDays)
          : it.estimatedExpiryDate,
      pantryStatus: it.isFresh ? it.pantryStatus ?? 'fresh' : undefined,
    }));

    const itemsSum = Number(
      hydratedItems.reduce((acc, i) => acc + Number(i.totalPrice || 0), 0).toFixed(2)
    );
    const finalTotal = Number((input.total > 0 ? input.total : itemsSum).toFixed(2));

    const newReceipt: ReceiptRecord = {
      id: receiptId,
      merchant: cleanMerchant,
      date: input.date,
      total: finalTotal,
      items: hydratedItems,
      splitHouseholdFromFood: input.splitHousehold,
      notes: input.notes,
    };

    const newTxs: Transaction[] = [];

    if (input.splitHousehold && hydratedItems.length > 0 && input.defaultCategory === 'supermercado') {
      const householdSum = Number(
        hydratedItems
          .filter((i) => i.group === 'hogar_limpieza')
          .reduce((a, i) => a + i.totalPrice, 0)
          .toFixed(2)
      );
      const hygieneSum = Number(
        hydratedItems
          .filter((i) => i.group === 'higiene')
          .reduce((a, i) => a + i.totalPrice, 0)
          .toFixed(2)
      );
      const nonFoodSum = Number((householdSum + hygieneSum).toFixed(2));
      const foodAmount = Number(Math.max(0, finalTotal - nonFoodSum).toFixed(2));

      if (foodAmount > 0) {
        newTxs.push({
          id: uid('tx'),
          date: input.date,
          type: 'expense',
          amount: foodAmount,
          concept: `${cleanMerchant} · Alimentación`,
          merchant: cleanMerchant,
          category: 'supermercado',
          receiptId,
        });
      }
      if (householdSum > 0) {
        newTxs.push({
          id: uid('tx'),
          date: input.date,
          type: 'expense',
          amount: householdSum,
          concept: `${cleanMerchant} · Hogar y Limpieza`,
          merchant: cleanMerchant,
          category: 'hogar',
          receiptId,
        });
      }
      if (hygieneSum > 0) {
        newTxs.push({
          id: uid('tx'),
          date: input.date,
          type: 'expense',
          amount: hygieneSum,
          concept: `${cleanMerchant} · Higiene y Salud`,
          merchant: cleanMerchant,
          category: 'salud',
          receiptId,
        });
      }
    }

    if (newTxs.length === 0) {
      newTxs.push({
        id: uid('tx'),
        date: input.date,
        type: 'expense',
        amount: finalTotal,
        concept:
          hydratedItems.length > 0
            ? `Ticket ${cleanMerchant} (${hydratedItems.length} prod.)`
            : `Ticket ${cleanMerchant}`,
        merchant: cleanMerchant,
        category: input.defaultCategory,
        receiptId,
      });
    }

    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      receipts: [newReceipt, ...prev.receipts],
      transactions: [...newTxs, ...prev.transactions],
    }));

    return newReceipt;
  }, []);

  const savePayslip = useCallback((input: SavePayslipInput): PayslipRecord => {
    const payslipId = uid('pay');
    const txId = uid('tx');
    const company = input.company.trim() || 'Mi Empresa';

    const record: PayslipRecord = {
      id: payslipId,
      company,
      date: input.date,
      month: input.month || input.date.slice(0, 7),
      grossSalary: Number(input.grossSalary.toFixed(2)),
      netSalary: Number(input.netSalary.toFixed(2)),
      irpfAmount: Number(input.irpfAmount.toFixed(2)),
      irpfPercent: Number(input.irpfPercent.toFixed(2)),
      socialSecurityAmount: Number(input.socialSecurityAmount.toFixed(2)),
      bonusesAmount: input.bonusesAmount ? Number(input.bonusesAmount.toFixed(2)) : undefined,
      notes: input.notes?.trim() || undefined,
      linkedTransactionId: txId,
    };

    const salaryTx: Transaction = {
      id: txId,
      date: input.date,
      type: 'income',
      amount: record.netSalary,
      concept: `Nómina ${company} (${record.month})`,
      merchant: company,
      category: 'salario',
      payslipId,
      notes: record.notes,
    };

    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      payslips: [record, ...prev.payslips],
      transactions: [salaryTx, ...prev.transactions],
    }));

    return record;
  }, []);

  const deletePayslip = useCallback((id: string) => {
    setState((prev) => {
      const linkedIds = prev.transactions.filter((t) => t.payslipId === id).map((t) => t.id);
      return {
        ...prev,
        updatedAt: Date.now(),
        deletedIds: [...(prev.deletedIds ?? []).slice(-480), id, ...linkedIds],
        payslips: prev.payslips.filter((p) => p.id !== id),
        transactions: prev.transactions.filter((t) => t.payslipId !== id),
      };
    });
  }, []);

  const updatePantryItemStatus = useCallback(
    (receiptId: string, itemId: string, status: PantryStatus) => {
      const today = toISODate();
      setState((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        receipts: prev.receipts.map((rec) => {
          if (rec.id !== receiptId) return rec;
          return {
            ...rec,
            items: rec.items.map((it) => {
              if (it.id !== itemId) return it;
              let nextExpiry = it.estimatedExpiryDate;
              if (status === 'frozen') {
                nextExpiry = addDaysISO(today, 90);
              } else if (status === 'opened') {
                nextExpiry = addDaysISO(today, 4);
              } else if (status === 'fresh' && it.shelfLifeDays) {
                nextExpiry = addDaysISO(rec.date, it.shelfLifeDays);
              }
              return {
                ...it,
                pantryStatus: status,
                estimatedExpiryDate: nextExpiry,
              };
            }),
          };
        }),
      }));
    },
    []
  );

  const adjustPantryExpiryDays = useCallback(
    (receiptId: string, itemId: string, deltaDays: number) => {
      setState((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        receipts: prev.receipts.map((rec) => {
          if (rec.id !== receiptId) return rec;
          return {
            ...rec,
            items: rec.items.map((it) => {
              if (it.id !== itemId) return it;
              const base = it.estimatedExpiryDate ?? toISODate();
              return {
                ...it,
                estimatedExpiryDate: addDaysISO(base, deltaDays),
              };
            }),
          };
        }),
      }));
    },
    []
  );

  const addRecurringTemplate = useCallback((input: Omit<RecurringTemplate, 'id'>) => {
    const tpl: RecurringTemplate = {
      ...input,
      id: uid('rec_tpl'),
    };
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      recurring: [...prev.recurring, tpl],
    }));
  }, []);

  const toggleRecurringTemplate = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      recurring: prev.recurring.map((r) => (r.id === id ? { ...r, active: !r.active } : r)),
    }));
  }, []);

  const deleteRecurringTemplate = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      deletedIds: [...(prev.deletedIds ?? []).slice(-490), id],
      recurring: prev.recurring.filter((r) => r.id !== id),
    }));
  }, []);

  const applyPendingRecurringForMonth = useCallback((ym: string): number => {
    const [, monthStr] = ym.split('-');
    const monthNum = Number(monthStr);
    let createdCount = 0;

    setState((prev) => {
      const existingIds = new Set(
        prev.transactions
          .filter((t) => t.recurringId && t.date.startsWith(ym))
          .map((t) => t.recurringId!)
      );

      const newTxs: Transaction[] = [];
      for (const tpl of prev.recurring) {
        if (!tpl.active) continue;
        if (tpl.frequency === 'yearly' && tpl.billingMonth && tpl.billingMonth !== monthNum) {
          continue;
        }
        if (existingIds.has(tpl.id)) continue;

        const dayStr = String(Math.min(28, Math.max(1, tpl.dayOfMonth))).padStart(2, '0');
        newTxs.push({
          id: uid('tx'),
          date: `${ym}-${dayStr}`,
          type: tpl.type,
          amount: tpl.amount,
          concept: tpl.name,
          category: tpl.category,
          recurringId: tpl.id,
        });
      }

      createdCount = newTxs.length;
      if (newTxs.length === 0) return prev;

      return {
        ...prev,
        updatedAt: Date.now(),
        transactions: [...newTxs, ...prev.transactions],
      };
    });

    return createdCount;
  }, []);

  const updateBudget = useCallback((cat: ExpenseCategory, amount: number) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      budgets: {
        ...prev.budgets,
        [cat]: Math.max(0, Math.round(amount)),
      },
    }));
  }, []);

  const updateSettings = useCallback((partial: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      settings: {
        ...prev.settings,
        ...partial,
      },
    }));
  }, []);

  const clearDemoData = useCallback(() => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      hasDemoData: false,
      transactions: prev.transactions.filter((t) => !t.isDemo),
      receipts: prev.receipts.filter((r) => !r.isDemo),
      payslips: prev.payslips.filter((p) => !p.isDemo),
      recurring: prev.recurring.filter((r) => !r.isDemo),
    }));
  }, []);

  const resetAllData = useCallback(() => {
    setState((prev) => ({
      ...createEmptyState(),
      settings: {
        ...createEmptyState().settings,
        githubToken: prev.settings.githubToken,
        gistId: prev.settings.gistId,
        geminiApiKey: prev.settings.geminiApiKey,
      },
    }));
  }, []);

  const exportBackupJSON = useCallback(() => {
    const safe: FinanceAppState = {
      ...stateRef.current,
      settings: {
        ...stateRef.current.settings,
        githubToken: undefined,
        geminiApiKey: undefined,
      },
    };
    return JSON.stringify(safe, null, 2);
  }, []);

  const applyImportedState = useCallback((incoming: FinanceAppState) => {
    setState((prev) => ({
      ...incoming,
      updatedAt: Date.now(),
      budgets: { ...DEFAULT_BUDGETS, ...(incoming.budgets ?? {}) },
      settings: {
        ...incoming.settings,
        githubToken: prev.settings.githubToken,
        gistId: prev.settings.gistId || incoming.settings?.gistId,
        geminiApiKey: prev.settings.geminiApiKey,
      },
    }));
  }, []);

  const importBackupJSON = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw) as FinanceAppState;
        if (!parsed || !Array.isArray(parsed.transactions)) {
          return { ok: false, error: 'El archivo JSON no tiene un formato válido de CashLog.' };
        }
        applyImportedState(parsed);
        return { ok: true };
      } catch {
        return { ok: false, error: 'No se pudo leer el archivo JSON.' };
      }
    },
    [applyImportedState]
  );

  const value: FinanceContextValue = {
    state,
    selectedMonth,
    setSelectedMonth,
    receiptMap,
    payslipMap,
    cloudSyncStatus,
    cloudSyncMessage,
    syncCloud,
    addQuickTransaction,
    deleteTransaction,
    saveScannedReceipt,
    savePayslip,
    deletePayslip,
    updatePantryItemStatus,
    adjustPantryExpiryDays,
    addRecurringTemplate,
    toggleRecurringTemplate,
    deleteRecurringTemplate,
    applyPendingRecurringForMonth,
    updateBudget,
    updateSettings,
    clearDemoData,
    resetAllData,
    exportBackupJSON,
    importBackupJSON,
    applyImportedState,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
