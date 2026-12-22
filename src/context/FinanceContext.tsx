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
import { mergeFinanceStates, pullGistSync, pushGistSync } from '../utils/sync';
import { SESSION_KEYS, readSessionValue, writeSessionValue } from '../utils/syncCrypto';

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
  const sessionToken = readSessionValue(SESSION_KEYS.githubToken);
  const legacyToken = state.settings.githubToken?.trim();
  const githubToken = sessionToken || legacyToken || undefined;
  if (githubToken && !sessionToken) writeSessionValue(SESSION_KEYS.githubToken, githubToken);
  return { ...state, settings: { ...state.settings, githubToken } };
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

  useEffect(() => {
    writeSessionValue(SESSION_KEYS.githubToken, state.settings.githubToken?.trim() ?? '');
    try {
      const persisted = {
        ...state,
        settings: { ...state.settings, githubToken: undefined },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // ignore quota
    }
  }, [state]);

  const syncCloud = useCallback(
    async (mode: 'push' | 'pull' | 'auto'): Promise<{ ok: boolean; msg: string }> => {
      const current = stateRef.current;
      const token = current.settings.githubToken?.trim() ?? '';
      const gistId = current.settings.gistId?.trim() ?? '';

      const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
      if (!token) {
        return {
          ok: false,
          msg: 'Introduce tu Token de GitHub (permiso "gist") para sincronizar.',
        };
      }
      if (!passphrase) {
        return {
          ok: false,
          msg: 'Configura la frase de cifrado de sincronización en Ajustes (solo se guarda en esta pestaña).',
        };
      }

      setCloudSyncStatus('syncing');

      if (!gistId) {
        const created = await pushGistSync(token, '', current, passphrase);
        if (created.ok && created.gistId) {
          skipNextAutoPushRef.current = true;
          setState((prev) => ({
            ...prev,
            settings: { ...prev.settings, gistId: created.gistId },
          }));
          setCloudSyncStatus('synced');
          const msg = `Gist privado creado (${created.gistId.slice(0, 8)}…). Usa este mismo Gist en TicketLog.`;
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = created.error ?? 'Error al crear Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (mode === 'push') {
        const res = await pushGistSync(token, gistId, current, passphrase);
        if (res.ok) {
          setCloudSyncStatus('synced');
          const msg = 'Datos de Velt guardados en GitHub Gist.';
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'Error al subir.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      if (mode === 'pull') {
        const res = await pullGistSync(token, gistId, passphrase);
        if (res.ok && res.state) {
          skipNextAutoPushRef.current = true;
          setState((prev) => ({
            ...res.state!,
            connectedModules: res.connectedModules ?? prev.connectedModules,
            settings: {
              ...res.state!.settings,
              githubToken: prev.settings.githubToken,
              gistId: prev.settings.gistId || gistId,
            },
          }));
          setCloudSyncStatus('synced');
          const tkCount = res.connectedModules?.tickets?.receipts.length ?? 0;
          const msg = `Sincronizado desde Gist${tkCount > 0 ? ` (${tkCount} tickets de TicketLog conectados)` : ''}.`;
          setCloudSyncMessage(msg);
          return { ok: true, msg };
        }
        if (res.ok && res.notInitialized) {
          const nextState: FinanceAppState = {
            ...current,
            connectedModules: res.connectedModules ?? current.connectedModules,
          };
          skipNextAutoPushRef.current = true;
          setState(nextState);
          const initPush = await pushGistSync(token, gistId, nextState, passphrase);
          if (initPush.ok) {
            setCloudSyncStatus('synced');
            const tkCount = res.connectedModules?.tickets?.receipts.length ?? 0;
            const msg = `Velt conectado al Gist compartido${tkCount > 0 ? ` · ${tkCount} tickets de TicketLog importados` : ''}.`;
            setCloudSyncMessage(msg);
            return { ok: true, msg };
          }
        }
        setCloudSyncStatus('error');
        const msg = res.error ?? 'No se pudo leer el Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      // Auto mode: pull cashlog + sibling modules (TicketLog / Turnos), merge, push cashlog
      const pullRes = await pullGistSync(token, gistId, passphrase);
      if (!pullRes.ok) {
        setCloudSyncStatus('error');
        const msg = pullRes.error ?? 'Error al conectar con GitHub Gist.';
        setCloudSyncMessage(msg);
        return { ok: false, msg };
      }

      const merged = pullRes.state
        ? mergeFinanceStates(current, pullRes.state, pullRes.connectedModules)
        : { ...current, connectedModules: pullRes.connectedModules ?? current.connectedModules };

      skipNextAutoPushRef.current = true;
      setState(merged);

      const pushRes = await pushGistSync(token, gistId, merged, passphrase);
      if (pushRes.ok) {
        setCloudSyncStatus('synced');
        const tkCount = pullRes.connectedModules?.tickets?.receipts.length ?? 0;
        const msg = `Gist al día${tkCount > 0 ? ` · ${tkCount} tickets de TicketLog integrados` : ''}.`;
        setCloudSyncMessage(msg);
        return { ok: true, msg };
      }
      setCloudSyncStatus('error');
      return { ok: false, msg: pushRes.error ?? 'Error guardando en Gist.' };
    },
    []
  );

  useEffect(() => {
    const token = stateRef.current.settings.githubToken?.trim() ?? '';
    const gistId = stateRef.current.settings.gistId?.trim() ?? '';
    const hasPassphrase = () => Boolean(readSessionValue(SESSION_KEYS.syncPassphrase).trim());
    if (stateRef.current.settings.autoCloudSync && token && gistId && hasPassphrase()) {
      void syncCloud('auto');
    }
    const onFocus = () => {
      const t = stateRef.current.settings.githubToken?.trim() ?? '';
      const g = stateRef.current.settings.gistId?.trim() ?? '';
      if (stateRef.current.settings.autoCloudSync && t && g && hasPassphrase()) {
        void syncCloud('auto');
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [syncCloud]);

  useEffect(() => {
    const token = state.settings.githubToken?.trim() ?? '';
    const gistId = state.settings.gistId?.trim() ?? '';
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!state.settings.autoCloudSync || !token || !gistId || !passphrase) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void pushGistSync(token, gistId, stateRef.current, passphrase).then((res) => {
        if (res.ok) setCloudSyncStatus('synced');
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [state.updatedAt, state.settings.autoCloudSync, state.settings.githubToken, state.settings.gistId]);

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
        githubToken: prev.settings.githubToken,
        gistId: prev.settings.gistId,
      },
    }));
  }, []);

  const exportBackupJSON = useCallback(() => {
    const safe: FinanceAppState = {
      ...stateRef.current,
      settings: { ...stateRef.current.settings, githubToken: undefined },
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
        githubToken: prev.settings.githubToken,
        gistId: prev.settings.gistId || incoming.settings?.gistId,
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
