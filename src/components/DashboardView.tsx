import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Check,
  Edit3,
  PiggyBank,
  ScanLine,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import {
  EXPENSE_CATEGORIES,
  type ActiveTab,
  type ExpenseCategory,
} from '../types/finance';
import {
  daysBetweenISO,
  formatEUR,
  formatMonthLabel,
  formatShortDate,
  formatShortMonth,
  getCategoryMeta,
  isExpenseCategory,
  shiftMonth,
  toISODate,
  toYearMonth,
} from '../utils/format';

interface DashboardViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    applyPendingRecurringForMonth,
    updateBudget,
    clearDemoData,
  } = useFinance();

  const [subView, setSubView] = useState<'month' | 'annual'>('month');
  const [editingCat, setEditingCat] = useState<ExpenseCategory | null>(null);
  const [editBudgetVal, setEditBudgetVal] = useState<string>('');

  const todayISO = toISODate();
  const currentYM = toYearMonth();

  // Monthly transactions
  const monthTxs = useMemo(
    () =>
      state.transactions
        .filter((t) => t.date.startsWith(selectedMonth))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.transactions, selectedMonth]
  );

  const metrics = useMemo(() => {
    let income = 0;
    let expenses = 0;
    let invested = 0;
    const byCat: Record<ExpenseCategory, number> = {
      supermercado: 0,
      comer_fuera: 0,
      vivienda: 0,
      transporte: 0,
      hogar: 0,
      ocio: 0,
      suscripciones: 0,
      salud: 0,
      otros: 0,
    };

    for (const tx of monthTxs) {
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'investment') invested += tx.amount;
      else if (tx.type === 'expense') {
        expenses += tx.amount;
        if (isExpenseCategory(tx.category)) {
          byCat[tx.category] += tx.amount;
        } else {
          byCat.otros += tx.amount;
        }
      }
    }

    const totalSaved = income - expenses; // True cashflow savings before deploying to investment
    const liquidLeft = totalSaved - invested; // Remaining in bank after transferring to investments
    const savingsRate = income > 0 ? (totalSaved / income) * 100 : 0;
    const totalBudget = Object.values(state.budgets).reduce((a, b) => a + b, 0);

    return {
      income,
      expenses,
      invested,
      totalSaved,
      liquidLeft,
      savingsRate,
      totalBudget,
      byCat,
    };
  }, [monthTxs, state.budgets]);

  // Pending recurring templates for selectedMonth
  const pendingRecurringCount = useMemo(() => {
    const [, mStr] = selectedMonth.split('-');
    const mNum = Number(mStr);
    const appliedIds = new Set(
      monthTxs.filter((t) => t.recurringId).map((t) => t.recurringId!)
    );
    return state.recurring.filter((tpl) => {
      if (!tpl.active) return false;
      if (tpl.frequency === 'yearly' && tpl.billingMonth && tpl.billingMonth !== mNum) return false;
      return !appliedIds.has(tpl.id);
    }).length;
  }, [state.recurring, monthTxs, selectedMonth]);

  // Expiring soon fresh items (<= 5 days)
  const urgentFreshItems = useMemo(() => {
    const list: {
      id: string;
      name: string;
      merchant: string;
      daysLeft: number;
    }[] = [];
    for (const rec of state.receipts) {
      for (const it of rec.items) {
        if (!it.isFresh || it.pantryStatus === 'consumed' || !it.estimatedExpiryDate) continue;
        const daysLeft = daysBetweenISO(todayISO, it.estimatedExpiryDate);
        if (daysLeft <= 5 && daysLeft >= -2) {
          list.push({
            id: it.id,
            name: it.name,
            merchant: rec.merchant,
            daysLeft,
          });
        }
      }
    }
    return list.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [state.receipts, todayISO]);

  // Pie chart data
  const pieData = useMemo(
    () =>
      EXPENSE_CATEGORIES.map((c) => ({
        name: c.shortLabel,
        value: Number(metrics.byCat[c.id].toFixed(2)),
        color: c.color,
      })).filter((d) => d.value > 0),
    [metrics.byCat]
  );

  // Last 6 months evolution data
  const sixMonthsData = useMemo(() => {
    const months: string[] = [];
    for (let i = -5; i <= 0; i++) {
      months.push(shiftMonth(selectedMonth, i));
    }
    return months.map((ym) => {
      let ingresos = 0;
      let gastos = 0;
      let invertido = 0;
      for (const tx of state.transactions) {
        if (!tx.date.startsWith(ym)) continue;
        if (tx.type === 'income') ingresos += tx.amount;
        else if (tx.type === 'expense') gastos += tx.amount;
        else if (tx.type === 'investment') invertido += tx.amount;
      }
      const ahorro = Math.max(0, ingresos - gastos);
      return {
        ym,
        label: formatShortMonth(ym),
        Ingresos: Number(ingresos.toFixed(2)),
        Gastos: Number(gastos.toFixed(2)),
        Ahorro: Number(ahorro.toFixed(2)),
        Invertido: Number(invertido.toFixed(2)),
      };
    });
  }, [state.transactions, selectedMonth]);

  // Salary summary across recorded payslips
  const salaryStats = useMemo(() => {
    const sorted = [...state.payslips].sort((a, b) => b.month.localeCompare(a.month));
    const totalGross = sorted.reduce((a, p) => a + p.grossSalary, 0);
    const totalNet = sorted.reduce((a, p) => a + p.netSalary, 0);
    const totalIrpf = sorted.reduce((a, p) => a + p.irpfAmount, 0);
    const totalSS = sorted.reduce((a, p) => a + p.socialSecurityAmount, 0);
    return { sorted, totalGross, totalNet, totalIrpf, totalSS };
  }, [state.payslips]);

  const startEditBudget = (cat: ExpenseCategory, current: number) => {
    setEditingCat(cat);
    setEditBudgetVal(String(current));
  };

  const commitEditBudget = () => {
    if (editingCat) {
      updateBudget(editingCat, Number(editBudgetVal) || 0);
      setEditingCat(null);
    }
  };

  const investTarget = state.settings.monthlyInvestmentTarget || 500;
  const investPct = Math.min(100, Math.round((metrics.invested / Math.max(1, investTarget)) * 100));

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      {/* Optional Demo Data Banner */}
      {state.hasDemoData && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Estás viendo <strong>datos de ejemplo</strong> (nóminas, tickets escaneados y nevera) para explorar la app.
            </span>
          </div>
          <button
            onClick={clearDemoData}
            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs transition cursor-pointer"
          >
            Vaciar ejemplo y empezar de cero
          </button>
        </div>
      )}

      {/* Top Controls: Month Navigator + Subview Switch + Quick Scan CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition cursor-pointer"
            title="Mes anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 font-bold text-sm sm:text-base text-white min-w-[165px] text-center">
            {formatMonthLabel(selectedMonth)}
          </div>
          <button
            onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition cursor-pointer"
            title="Mes siguiente"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {selectedMonth !== currentYM && (
            <button
              onClick={() => setSelectedMonth(currentYM)}
              className="px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-emerald-400 cursor-pointer"
            >
              Hoy
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-zinc-900 border border-zinc-800 p-1">
            <button
              onClick={() => setSubView('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                subView === 'month'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Vista Mes
            </button>
            <button
              onClick={() => setSubView('annual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                subView === 'annual'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Evolución &amp; Nóminas
            </button>
          </div>

          <button
            onClick={() => onNavigate('scanner')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs sm:text-sm shadow-lg shadow-emerald-500/15 transition cursor-pointer"
          >
            <ScanLine className="w-4 h-4 stroke-[2.3]" />
            <span>Escanear</span>
          </button>
        </div>
      </div>

      {subView === 'month' ? (
        <>
          {/* 4 Main KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Ingresos */}
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800/90 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5">
                <span>Ingresos (Salario)</span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {formatEUR(metrics.income)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                {monthTxs.filter((t) => t.type === 'income').length} entrada(s) este mes
              </p>
            </div>

            {/* Gastos */}
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800/90 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5">
                <span>Gastos Totales</span>
                <TrendingDown className="w-4 h-4 text-rose-400" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                {formatEUR(metrics.expenses)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1 tabular-nums">
                Presupuesto: {formatEUR(metrics.totalBudget, true)}
              </p>
            </div>

            {/* Ahorro Neto */}
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800/90 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-1.5">
                <span>Ahorro Generado</span>
                <PiggyBank className="w-4 h-4 text-amber-400" />
              </div>
              <p
                className={`text-xl sm:text-2xl font-extrabold tabular-nums ${
                  metrics.totalSaved >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatEUR(metrics.totalSaved)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1 tabular-nums">
                Tasa ahorro:{' '}
                <span className="font-bold text-zinc-200">
                  {metrics.savingsRate.toFixed(1)} %
                </span>
              </p>
            </div>

            {/* Puente a Inversión */}
            <div className="rounded-2xl bg-gradient-to-br from-sky-950/50 to-zinc-900 border border-sky-500/25 p-4">
              <div className="flex items-center justify-between text-xs text-sky-300 mb-1.5">
                <span>Enviado a Inversión</span>
                <ArrowUpRight className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-sky-300 tabular-nums">
                {formatEUR(metrics.invested)}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                <span>Obj: {formatEUR(investTarget, true)} ({investPct}%)</span>
                <span>En cuenta: {formatEUR(metrics.liquidLeft, true)}</span>
              </div>
            </div>
          </div>

          {/* Contextual Alerts: Pending Recurring + Expiring Fridge Items */}
          {(pendingRecurringCount > 0 || urgentFreshItems.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {pendingRecurringCount > 0 && (
                <div className="rounded-2xl bg-zinc-900 border border-indigo-500/30 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm text-zinc-200">
                    <CalendarClock className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>
                      Tienes <strong>{pendingRecurringCount} fijo(s)/suscripciones</strong> sin aplicar en{' '}
                      {formatMonthLabel(selectedMonth)}.
                    </span>
                  </div>
                  <button
                    onClick={() => applyPendingRecurringForMonth(selectedMonth)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold shrink-0 transition cursor-pointer"
                  >
                    Aplicar ahora
                  </button>
                </div>
              )}

              {urgentFreshItems.length > 0 && (
                <div className="rounded-2xl bg-zinc-900 border border-amber-500/30 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm text-zinc-200 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate">
                      Nevera: <strong>{urgentFreshItems[0].name}</strong>
                      {urgentFreshItems.length > 1
                        ? ` y ${urgentFreshItems.length - 1} más`
                        : ''}{' '}
                      caducan pronto (
                      {urgentFreshItems[0].daysLeft <= 0
                        ? 'hoy'
                        : `~${urgentFreshItems[0].daysLeft}d`}
                      ).
                    </span>
                  </div>
                  <button
                    onClick={() => onNavigate('groceries')}
                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-bold shrink-0 transition cursor-pointer"
                  >
                    Ver nevera
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Main 2-Column Desktop Grid: Budgets + Breakdown & Recent */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left 7 cols: Category Budgets */}
            <section className="lg:col-span-7 rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base text-white">Presupuestos por Categoría</h2>
                  <p className="text-xs text-zinc-400">
                    Pulsa en el límite de cualquier categoría para ajustarlo
                  </p>
                </div>
                <span className="text-xs font-semibold text-zinc-400 tabular-nums">
                  {formatEUR(metrics.expenses, true)} / {formatEUR(metrics.totalBudget, true)}
                </span>
              </div>

              <div className="space-y-3.5">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const spent = metrics.byCat[cat.id];
                  const limit = state.budgets[cat.id] || 0;
                  const pct = limit > 0 ? Math.min(100, (spent / limit) * 100) : spent > 0 ? 100 : 0;
                  const over = limit > 0 && spent > limit;
                  const warn = !over && pct >= 80;

                  return (
                    <div key={cat.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="font-medium text-zinc-200">{cat.label}</span>
                        </div>

                        <div className="flex items-center gap-1.5 tabular-nums">
                          <span className={over ? 'font-bold text-rose-400' : 'font-semibold text-white'}>
                            {formatEUR(spent)}
                          </span>
                          <span className="text-zinc-500">/</span>
                          {editingCat === cat.id ? (
                            <span className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                value={editBudgetVal}
                                onChange={(e) => setEditBudgetVal(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && commitEditBudget()}
                                autoFocus
                                className="w-16 px-1.5 py-0.5 rounded bg-zinc-800 border border-emerald-500 text-right text-xs text-white focus:outline-none"
                              />
                              <button
                                onClick={commitEditBudget}
                                className="p-0.5 rounded bg-emerald-500 text-zinc-950 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => startEditBudget(cat.id, limit)}
                              className="inline-flex items-center gap-1 text-zinc-400 hover:text-emerald-300 transition cursor-pointer"
                              title="Editar presupuesto"
                            >
                              <span>{formatEUR(limit, true)}</span>
                              <Edit3 className="w-3 h-3 opacity-70" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            over
                              ? 'bg-rose-500'
                              : warn
                              ? 'bg-amber-400'
                              : 'bg-emerald-500'
                          }`}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: !over && !warn ? cat.color : undefined,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right 5 cols: Donut Chart + Latest Transactions */}
            <div className="lg:col-span-5 space-y-5">
              <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5">
                <h2 className="font-bold text-base text-white mb-3">Reparto del Gasto</h2>
                {pieData.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    Aún no hay gastos registrados en {formatMonthLabel(selectedMonth)}.
                  </p>
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="w-36 h-36 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={38}
                            outerRadius={62}
                            paddingAngle={3}
                          >
                            {pieData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} stroke="none" />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(val) => formatEUR(Number(val))}
                            contentStyle={{
                              backgroundColor: '#18181b',
                              border: '1px solid #27272a',
                              borderRadius: '12px',
                              fontSize: '12px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex-1 space-y-1.5 text-xs">
                      {pieData.slice(0, 5).map((item) => (
                        <div key={item.name} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-zinc-300 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            {item.name}
                          </span>
                          <span className="font-semibold text-zinc-100 tabular-nums">
                            {formatEUR(item.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-bold text-base text-white">Últimos Movimientos</h2>
                  <button
                    onClick={() => onNavigate('ledger')}
                    className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    Ver todos →
                  </button>
                </div>

                {monthTxs.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-6 text-center">
                    Sin movimientos en este mes.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {monthTxs.slice(0, 5).map((tx) => {
                      const meta = getCategoryMeta(tx.category);
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-1.5 border-b border-zinc-800/60 last:border-none"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
                              {tx.concept}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {formatShortDate(tx.date)} · {meta.shortLabel}
                              {tx.receiptId ? ' · 🧾 Ticket' : ''}
                            </p>
                          </div>
                          <span
                            className={`text-xs sm:text-sm font-bold tabular-nums shrink-0 ${
                              tx.type === 'income'
                                ? 'text-emerald-400'
                                : tx.type === 'investment'
                                ? 'text-sky-400'
                                : 'text-zinc-200'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatEUR(tx.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      ) : (
        /* ANNUAL EVOLUTION & SALARY VIEW */
        <div className="space-y-6">
          {/* 6-Month Cashflow Chart */}
          <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-bold text-base text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  Evolución Semestral: Salario vs. Gastos vs. Ahorro
                </h2>
                <p className="text-xs text-zinc-400">
                  Comparativa mensual de flujo de caja y capacidad de inversión
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Ingresos
                </span>
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Gastos
                </span>
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" /> Invertido
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sixMonthsData} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis dataKey="label" stroke="#71717a" fontSize={12} />
                  <YAxis stroke="#71717a" fontSize={12} tickFormatter={(v) => `${v}€`} />
                  <Tooltip
                    formatter={(val) => formatEUR(Number(val))}
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid #27272a',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Ingresos" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Gastos" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Invertido" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Salary & Payslips History */}
          <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base text-white flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-amber-400" />
                  Histórico de Nóminas e Impuestos
                </h2>
                <p className="text-xs text-zinc-400">
                  Control de salario bruto, neto ingresado, retención de IRPF y Seguridad Social
                </p>
              </div>
              <button
                onClick={() => onNavigate('scanner')}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-emerald-300 transition cursor-pointer"
              >
                + Subir Nómina
              </button>
            </div>

            {salaryStats.sorted.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Todavía no has subido ninguna nómina. Súbela en PDF o foto desde la pestaña Escáner.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3">
                    <span className="text-[11px] text-zinc-400">Bruto Acumulado</span>
                    <p className="text-base sm:text-lg font-extrabold text-white tabular-nums mt-0.5">
                      {formatEUR(salaryStats.totalGross)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3">
                    <span className="text-[11px] text-zinc-400">Neto Percibido</span>
                    <p className="text-base sm:text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">
                      {formatEUR(salaryStats.totalNet)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3">
                    <span className="text-[11px] text-zinc-400">IRPF Retenido</span>
                    <p className="text-base sm:text-lg font-extrabold text-amber-400 tabular-nums mt-0.5">
                      {formatEUR(salaryStats.totalIrpf)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3">
                    <span className="text-[11px] text-zinc-400">Seguridad Social</span>
                    <p className="text-base sm:text-lg font-extrabold text-sky-400 tabular-nums mt-0.5">
                      {formatEUR(salaryStats.totalSS)}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2.5 pr-3 font-semibold">Mes</th>
                        <th className="py-2.5 px-3 font-semibold">Empresa</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Bruto</th>
                        <th className="py-2.5 px-3 font-semibold text-right">IRPF</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Seg. Social</th>
                        <th className="py-2.5 pl-3 font-semibold text-right">Neto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60 tabular-nums">
                      {salaryStats.sorted.map((p) => (
                        <tr key={p.id} className="hover:bg-zinc-800/30">
                          <td className="py-2.5 pr-3 font-semibold text-white">
                            {formatMonthLabel(p.month)}
                          </td>
                          <td className="py-2.5 px-3 text-zinc-300">{p.company}</td>
                          <td className="py-2.5 px-3 text-right text-zinc-200">
                            {formatEUR(p.grossSalary)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-amber-300">
                            {formatEUR(p.irpfAmount)} ({p.irpfPercent}%)
                          </td>
                          <td className="py-2.5 px-3 text-right text-sky-300">
                            {formatEUR(p.socialSecurityAmount)}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-bold text-emerald-400">
                            {formatEUR(p.netSalary)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
