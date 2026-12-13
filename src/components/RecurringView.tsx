import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type TransactionCategory,
  type TransactionType,
} from '../types/finance';
import { formatEUR, formatMonthLabel, getCategoryMeta } from '../utils/format';

export const RecurringView: React.FC = () => {
  const {
    state,
    selectedMonth,
    addRecurringTemplate,
    toggleRecurringTemplate,
    deleteRecurringTemplate,
    applyPendingRecurringForMonth,
  } = useFinance();

  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('suscripciones');
  const [frequency, setFrequency] = useState<'monthly' | 'yearly'>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [billingMonth, setBillingMonth] = useState('1');
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  const summary = useMemo(() => {
    let monthlyBaseExpenses = 0;
    let monthlyPlannedInvest = 0;
    let monthlyFixedIncome = 0;

    for (const r of state.recurring) {
      if (!r.active) continue;
      const monthlyEq = r.frequency === 'yearly' ? r.amount / 12 : r.amount;
      if (r.type === 'expense') monthlyBaseExpenses += monthlyEq;
      else if (r.type === 'investment') monthlyPlannedInvest += monthlyEq;
      else if (r.type === 'income') monthlyFixedIncome += monthlyEq;
    }

    const appliedInMonth = new Set(
      state.transactions
        .filter((t) => t.recurringId && t.date.startsWith(selectedMonth))
        .map((t) => t.recurringId!)
    );

    return {
      monthlyBaseExpenses,
      monthlyPlannedInvest,
      monthlyFixedIncome,
      appliedInMonth,
    };
  }, [state.recurring, state.transactions, selectedMonth]);

  const handleTypeSwitch = (next: TransactionType) => {
    setType(next);
    if (next === 'expense') setCategory('suscripciones');
    else if (next === 'income') setCategory('salario');
    else setCategory('inversion');
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!name.trim() || amt <= 0) return;

    addRecurringTemplate({
      name: name.trim(),
      type,
      amount: Number(amt.toFixed(2)),
      category: type === 'investment' ? 'inversion' : category,
      frequency,
      dayOfMonth: Math.min(28, Math.max(1, Number(dayOfMonth) || 1)),
      billingMonth: frequency === 'yearly' ? Number(billingMonth) || 1 : undefined,
      active: true,
    });

    setName('');
    setAmount('');
  };

  const handleApplyMonth = () => {
    const count = applyPendingRecurringForMonth(selectedMonth);
    setAppliedBanner(
      count > 0
        ? `Se han aplicado ${count} movimiento(s) recurrentes en ${formatMonthLabel(selectedMonth)}.`
        : `Todos tus fijos activos ya estaban aplicados en ${formatMonthLabel(selectedMonth)}.`
    );
  };

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Repeat className="w-5 h-5 text-emerald-400" />
            Gastos Fijos, Suscripciones y DCA
          </h2>
          <p className="text-xs text-zinc-400">
            Tu coste base mensual de vida (alquiler, facturas, gym, suscripciones y traspaso periódico a inversión)
          </p>
        </div>

        <button
          onClick={handleApplyMonth}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs sm:text-sm transition cursor-pointer"
        >
          <CalendarClock className="w-4 h-4" />
          Aplicar pendientes en {formatMonthLabel(selectedMonth)}
        </button>
      </div>

      {appliedBanner && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{appliedBanner}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4">
          <span className="text-xs text-zinc-400">Coste Fijo Base de Vida / mes</span>
          <p className="text-2xl font-extrabold text-white tabular-nums mt-1">
            {formatEUR(summary.monthlyBaseExpenses)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Incluye prorrateo mensual de pagos anuales
          </p>
        </div>

        <div className="rounded-2xl bg-zinc-900/90 border border-sky-500/25 p-4">
          <span className="text-xs text-sky-300 flex items-center gap-1">
            DCA Automático a Inversión / mes <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
          <p className="text-2xl font-extrabold text-sky-300 tabular-nums mt-1">
            {formatEUR(summary.monthlyPlannedInvest)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Aportación periódica prevista a tu cartera
          </p>
        </div>

        <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-4">
          <span className="text-xs text-zinc-400">Compromiso Total Mensual</span>
          <p className="text-2xl font-extrabold text-amber-300 tabular-nums mt-1">
            {formatEUR(summary.monthlyBaseExpenses + summary.monthlyPlannedInvest)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Fijos + inversión antes de gastos variables
          </p>
        </div>
      </div>

      {/* 2-Column Layout: Form + Active Templates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form */}
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4 h-fit"
        >
          <h3 className="font-bold text-base text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" />
            Añadir Fijo o Suscripción
          </h3>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                type === 'expense'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Gasto Fijo
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('investment')}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                type === 'investment'
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              DCA Inversión
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                type === 'income'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Ingreso Fijo
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Nombre</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Alquiler, Spotify, Gimnasio, MSCI World..."
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Importe (€)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="34.90"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-bold text-white tabular-nums focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Frecuencia
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as 'monthly' | 'yearly')}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none"
              >
                <option value="monthly">Mensual</option>
                <option value="yearly">Anual</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {type !== 'investment' && (
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Categoría
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none"
                >
                  {(type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                    <option key={c.id} value={c.id}>
                      {'shortLabel' in c ? c.shortLabel : c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Día del mes (1-28)
              </label>
              <input
                type="number"
                min="1"
                max="28"
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white tabular-nums"
              />
            </div>

            {frequency === 'yearly' && (
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Mes de cobro (1-12)
                </label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white tabular-nums"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-sm transition cursor-pointer"
          >
            Guardar Plantilla Recurrente
          </button>
        </form>

        {/* List */}
        <div className="lg:col-span-7 rounded-2xl bg-zinc-900/80 border border-zinc-800/90 divide-y divide-zinc-800/70">
          {state.recurring.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No tienes gastos fijos ni suscripciones configuradas todavía.
            </div>
          ) : (
            state.recurring.map((tpl) => {
              const meta = getCategoryMeta(tpl.category);
              const isApplied = summary.appliedInMonth.has(tpl.id);

              return (
                <div
                  key={tpl.id}
                  className={`p-4 flex items-center justify-between gap-3 ${
                    !tpl.active ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-sm text-white truncate">{tpl.name}</p>
                        {isApplied && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                            Aplicado este mes
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Día {tpl.dayOfMonth} · {tpl.frequency === 'yearly' ? 'Anual' : 'Mensual'} ·{' '}
                        {meta.shortLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right tabular-nums mr-1">
                      <p
                        className={`font-extrabold text-sm ${
                          tpl.type === 'income'
                            ? 'text-emerald-400'
                            : tpl.type === 'investment'
                            ? 'text-sky-400'
                            : 'text-white'
                        }`}
                      >
                        {formatEUR(tpl.amount)}
                      </p>
                      {tpl.frequency === 'yearly' && (
                        <p className="text-[10px] text-zinc-500">
                          {formatEUR(tpl.amount / 12)}/mes
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => toggleRecurringTemplate(tpl.id)}
                      className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                      title={tpl.active ? 'Pausar' : 'Activar'}
                    >
                      {tpl.active ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => deleteRecurringTemplate(tpl.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
