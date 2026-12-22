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
  PayslipRecord,
  RecurringTemplate,
  Transaction,
  TransactionCategory,
  TransactionType,
  UserSettings,
} from '../types/finance';
import { projectTicketLogTransactions, toISODate, uid } from '../utils/format';
import { mergeFinanceStates, pullFinanceSync, pushFinanceSync } from '../utils/sync';
import { SESSION_KEYS, readSessionValue } from '../utils/syncCrypto';

const STORAGE_KEY = 'cashlog_finance_tracker_v1';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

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
  /** Combined transactions: CashLog core + projected expenses from TicketLog Gist module */
  allTransactions: Transaction[];
  selectedMonth: string;
  setSelectedMonth: (ym: string) => void;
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
  savePayslip: (input: SavePayslipInput) => PayslipRecord;
  deletePayslip: (id: string) => void;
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

function applySessionSecrets(state: FinanceAppState): FinanceAppState {
  return {
    ...state,
    settings: { ...state.settings, githubToken: undefined, gistId: undefined },
  };
}

function loadInitialState(): FinanceAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return applySessionSecrets(createInitialDemoState());
    const parsed = JSON.parse(raw) as FinanceAppState;
    if (!parsed || !Array.isArray(parsed.transactions)) {
      return applySessionSecrets(createInitialDemoState());
    }
    return applySessionSecrets({
      ...parsed,
      version: 2,
      budgets: { ...DEFAULT_BUDGETS, ...(parsed.budgets ?? {}) },
      payslips: Array.isArray(parsed.payslips) ? parsed.payslips : [],
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      connectedModules: parsed.connectedModules ?? {},
      settings: {
        monthlyInvestmentTarget: 500,
        splitTicketLogHousehold: true,
        autoCloudSync: true,
        ...((parsed.settings as Partial<UserSettings> | undefined) ?? {}),
      },
    });
  } catch {
    return applySessionSecrets(createInitialDemoState());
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
  const syncVersionRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const persisted = {
        ...state,
        settings: { ...state.settings, githubToken: undefined, gistId: undefined },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // ignore quota
    }
  }, [state]);

  const syncCloud = useCallback(
    async (mode: 'push' | 'pull' | 'auto'): Promise<{ ok: boolean; msg: string }> => {
      const current = stateRef.current;
      const token = readSessionValue(SESSION_KEYS.syncToken).trim();
      const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
      if (!token) {
        const msg = 'Empareja este dispositivo en Ajustes con un código de un solo uso.';
        setCloudSyncStatus('error');
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }
      if (!passphrase) {
        const msg = 'Configura la frase de cifrado de sincronización en Ajustes (solo se guarda en esta pestaña).';
        setCloudSyncStatus('error');
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      setCloudSyncStatus('syncing');

      if (mode === 'push') {
        const res = await pushFinanceSync(token, current, passphrase, syncVersionRef.current ?? 0);
        if (res.ok) {
          syncVersionRef.current = res.version ?? syncVersionRef.current;
          setCloudSyncStatus('synced');
          const msg = 'Datos de Velt guardados en Personal OS.';
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'Error al subir.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (mode === 'pull') {
        const res = await pullFinanceSync(token, passphrase);
        if (res.ok && res.state) {
          syncVersionRef.current = res.version ?? null;
          skipNextAutoPushRef.current = true;
          setState((prev) => ({
            ...res.state!,
            connectedModules: res.connectedModules ?? prev.connectedModules,
            settings: {
              ...res.state!.settings,
              githubToken: undefined,
              gistId: undefined,
            },
          }));
          setCloudSyncStatus('synced');
          const tkCount = res.connectedModules?.tickets?.receipts.length ?? 0;
          const msg = `Sincronizado desde Personal OS${tkCount > 0 ? ` (${tkCount} tickets de Cesto conectados)` : ''}.`;
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        if (res.ok && res.notInitialized) {
          const nextState: FinanceAppState = {
            ...current,
            connectedModules: res.connectedModules ?? current.connectedModules,
          };
          skipNextAutoPushRef.current = true;
          const initPush = await pushFinanceSync(token, nextState, passphrase, 0);
          if (initPush.ok) {
            syncVersionRef.current = initPush.version ?? null;
            setState(nextState);
            setCloudSyncStatus('synced');
            const tkCount = res.connectedModules?.tickets?.receipts.length ?? 0;
            const msg = `Velt conectado a Personal OS${tkCount > 0 ? ` · ${tkCount} tickets de Cesto importados` : ''}.`;
            setCloudSyncMessage(msg);
            return { ok: true, msg };
          }
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'No se pudo leer Personal OS.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      // Auto mode: pull cashlog + sibling modules (tickets / shifts), merge, push cashlog
      const pullRes = await pullFinanceSync(token, passphrase);
      if (!pullRes.ok) {
        setCloudSyncStatus('error');
        const msg = pullRes.error ?? 'Error al conectar con Personal OS.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (pullRes.notInitialized) {
        const nextState: FinanceAppState = {
          ...current,
          connectedModules: pullRes.connectedModules ?? current.connectedModules,
        };
        const pushInit = await pushFinanceSync(token, nextState, passphrase, 0);
        if (!pushInit.ok) {
          setCloudSyncStatus('error');
          const msg = pushInit.error ?? 'Error guardando en Personal OS.';
          setCloudSyncMessage(msg);
          return { ok: false, msg };
        }
        syncVersionRef.current = pushInit.version ?? null;
        skipNextAutoPushRef.current = true;
        setState(nextState);
        setCloudSyncStatus('synced');
        const tkCount = pullRes.connectedModules?.tickets?.receipts.length ?? 0;
        const msg = `Velt conectado a Personal OS${tkCount > 0 ? ` · ${tkCount} tickets de Cesto integrados` : ''}.`;
        setCloudSyncMessage(msg);
        return { ok: true, msg };
      }

      const merged = pullRes.state
        ? mergeFinanceStates(current, pullRes.state, pullRes.connectedModules)
        : { ...current, connectedModules: pullRes.connectedModules ?? current.connectedModules };

      skipNextAutoPushRef.current = true;
      const pushRes = await pushFinanceSync(token, merged, passphrase, pullRes.version ?? 0);
      if (pushRes.ok) {
        syncVersionRef.current = pushRes.version ?? null;
        setState(merged);
        setCloudSyncStatus('synced');
        const tkCount = pullRes.connectedModules?.tickets?.receipts.length ?? 0;
        const msg = `Personal OS al día${tkCount > 0 ? ` · ${tkCount} tickets de Cesto integrados` : ''}.`;
        setCloudSyncMessage(msg);
        return { ok: true, msg };
      }
      setCloudSyncStatus('error');
      return { ok: false, msg: pushRes.error ?? 'Error guardando en Personal OS.' };
    },
    []
  );

  useEffect(() => {
    const hasCredentials = () =>
      Boolean(
        readSessionValue(SESSION_KEYS.syncToken).trim() &&
          readSessionValue(SESSION_KEYS.syncPassphrase).trim()
      );
    if (stateRef.current.settings.autoCloudSync && hasCredentials()) {
      void syncCloud('auto');
    }
    const onFocus = () => {
      if (stateRef.current.settings.autoCloudSync && hasCredentials()) {
        void syncCloud('auto');
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [syncCloud]);

  useEffect(() => {
    const token = readSessionValue(SESSION_KEYS.syncToken).trim();
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!state.settings.autoCloudSync || !token || !passphrase) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void pushFinanceSync(token, stateRef.current, passphrase, syncVersionRef.current ?? 0).then((res) => {
        if (res.ok) {
          syncVersionRef.current = res.version ?? syncVersionRef.current;
          setCloudSyncStatus('synced');
        }
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [state.updatedAt, state.settings.autoCloudSync]);

  const payslipMap = useMemo(() => {
    const map = new Map<string, PayslipRecord>();
    for (const p of state.payslips) map.set(p.id, p);
    return map;
  }, [state.payslips]);

  // Combine core CashLog transactions + live projected transactions from TicketLog!
  const allTransactions = useMemo(() => {
    const ticketTxs = projectTicketLogTransactions(
      state.connectedModules?.tickets?.receipts,
      state.settings.splitTicketLogHousehold ?? true
    );
    return [...state.transactions, ...ticketTxs].sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, state.connectedModules?.tickets, state.settings.splitTicketLogHousehold]);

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

  const addRecurringTemplate = useCallback((input: Omit<RecurringTemplate, 'id'>) => {
    const tpl: RecurringTemplate = { ...input, id: uid('rec_tpl') };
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
      budgets: { ...prev.budgets, [cat]: Math.max(0, Math.round(amount)) },
    }));
  }, []);

  const updateSettings = useCallback((partial: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      settings: { ...prev.settings, ...partial },
    }));
  }, []);

  const clearDemoData = useCallback(() => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      hasDemoData: false,
      transactions: prev.transactions.filter((t) => !t.isDemo),
      payslips: prev.payslips.filter((p) => !p.isDemo),
      recurring: prev.recurring.filter((r) => !r.isDemo),
    }));
  }, []);

  const resetAllData = useCallback(() => {
    setState((prev) => ({
      ...createEmptyState(),
      connectedModules: prev.connectedModules,
      settings: {
        ...createEmptyState().settings,
        githubToken: undefined,
        gistId: undefined,
      },
    }));
  }, []);

  const exportBackupJSON = useCallback(() => {
    const safe: FinanceAppState = {
      ...stateRef.current,
      settings: { ...stateRef.current.settings, githubToken: undefined, gistId: undefined },
    };
    return JSON.stringify(safe, null, 2);
  }, []);

  const applyImportedState = useCallback((incoming: FinanceAppState) => {
    setState((prev) => ({
      ...incoming,
      version: 2,
      updatedAt: Date.now(),
      budgets: { ...DEFAULT_BUDGETS, ...(incoming.budgets ?? {}) },
      connectedModules: prev.connectedModules,
      settings: {
        ...incoming.settings,
        githubToken: undefined,
        gistId: undefined,
      },
    }));
  }, []);

  const importBackupJSON = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw) as FinanceAppState;
        if (!parsed || !Array.isArray(parsed.transactions)) {
          return { ok: false, error: 'El archivo JSON no tiene formato válido de CashLog.' };
        }
        applyImportedState(parsed);
        return { ok: true };
      } catch {
        return { ok: false, error: 'No se pudo leer el archivo JSON.' };
      }
    },
    [applyImportedState]
  );

  return (
    <FinanceContext.Provider
      value={{
        state,
        allTransactions,
        selectedMonth,
        setSelectedMonth,
        payslipMap,
        cloudSyncStatus,
        cloudSyncMessage,
        syncCloud,
        addQuickTransaction,
        deleteTransaction,
        savePayslip,
        deletePayslip,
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
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
