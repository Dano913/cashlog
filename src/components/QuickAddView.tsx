import React, { useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Zap,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  TICKETLOG_URL,
  type ActiveTab,
  type TransactionCategory,
  type TransactionType,
} from '../types/finance';
import { formatEUR, toISODate } from '../utils/format';

interface QuickAddViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const QuickAddView: React.FC<QuickAddViewProps> = ({ onNavigate }) => {
  const { setSelectedMonth, addQuickTransaction, savePayslip } = useFinance();

  const [mode, setMode] = useState<'quick' | 'payslip'>('quick');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quick Tx
  const [qType, setQType] = useState<TransactionType>('expense');
  const [qAmount, setQAmount] = useState('');
  const [qConcept, setQConcept] = useState('');
  const [qCategory, setQCategory] = useState<TransactionCategory>('comer_fuera');
  const [qDate, setQDate] = useState(() => toISODate());

  // Payslip
  const [payCompany, setPayCompany] = useState('');
  const [payMonth, setPayMonth] = useState(() => toISODate().slice(0, 7));
  const [payDate, setPayDate] = useState(() => toISODate());
  const [payGross, setPayGross] = useState('');
  const [payNet, setPayNet] = useState('');
  const [payIrpfAmt, setPayIrpfAmt] = useState('');
  const [payIrpfPct, setPayIrpfPct] = useState('');
  const [paySS, setPaySS] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const handleQuickTypeChange = (next: TransactionType) => {
    setQType(next);
    if (next === 'expense') setQCategory('comer_fuera');
    else if (next === 'income') setQCategory('salario');
    else setQCategory('inversion');
  };

  const handleSaveQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(qAmount);
    if (amt <= 0) return;

    const fallbackConcept =
      qType === 'investment'
        ? 'Aportación a cartera de inversión'
        : qType === 'income'
        ? 'Ingreso registrado'
        : 'Gasto registrado';

    addQuickTransaction({
      date: qDate,
      type: qType,
      amount: amt,
      concept: qConcept.trim() || fallbackConcept,
      category: qType === 'investment' ? 'inversion' : qCategory,
    });

    setSelectedMonth(qDate.slice(0, 7));
    setQAmount('');
    setQConcept('');
    setFeedback(`Movimiento de ${formatEUR(amt)} guardado.`);
  };

  const handleSavePayslip = (e: React.FormEvent) => {
    e.preventDefault();
    const net = Number(payNet);
    if (net <= 0) return;
    const gross = Number(payGross) || net;

    const saved = savePayslip({
      company: payCompany || 'Mi Empresa',
      date: payDate,
      month: payMonth || payDate.slice(0, 7),
      grossSalary: gross,
      netSalary: net,
      irpfAmount: Number(payIrpfAmt) || 0,
      irpfPercent: Number(payIrpfPct) || 0,
      socialSecurityAmount: Number(paySS) || 0,
      notes: payNotes,
    });

    setSelectedMonth(saved.month);
    setPayGross('');
    setPayNet('');
    setPayIrpfAmt('');
    setPayIrpfPct('');
    setPaySS('');
    setPayNotes('');
    setFeedback(`Nómina de ${formatEUR(saved.netSalary)} netos registrada en ${saved.month}.`);
  };

  const grossNum = Number(payGross) || 0;
  const netNum = Number(payNet) || 0;
  const irpfNum = Number(payIrpfAmt) || 0;
  const ssNum = Number(paySS) || 0;

  return (
    <div className="space-y-5 pb-24 md:pb-10 max-w-2xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">Nuevo Movimiento o Nómina</h2>
          <p className="text-xs text-zinc-400">
            Apunta gastos sueltos, traspasos a inversión o tu nómina del mes
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-zinc-900 border border-zinc-800 p-1 gap-1 self-start">
          <button
            onClick={() => {
              setMode('quick');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              mode === 'quick' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Rápido
          </button>
          <button
            onClick={() => {
              setMode('payslip');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              mode === 'payslip' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Nómina
          </button>
        </div>
      </div>

      {/* Shortcut banner to TicketLog module */}
      <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-zinc-400">
          ¿Vas a registrar una compra del súper? Escanéala en <strong className="text-amber-300">Cesto</strong> y entrará sola aquí por el sync de Personal OS.
        </span>
        <a
          href={TICKETLOG_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-amber-400 hover:text-amber-300 shrink-0"
        >
          Abrir Cesto <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            onClick={() => onNavigate('dashboard')}
            className="text-xs font-bold underline cursor-pointer"
          >
            Ver Mi Mes
          </button>
        </div>
      )}

      {mode === 'quick' ? (
        <form
          onSubmit={handleSaveQuick}
          className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 sm:p-6 space-y-5"
        >
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleQuickTypeChange('expense')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                qType === 'expense'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Gasto
            </button>
            <button
              type="button"
              onClick={() => handleQuickTypeChange('income')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                qType === 'income'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Ingreso Extra
            </button>
            <button
              type="button"
              onClick={() => handleQuickTypeChange('investment')}
              className={`py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                qType === 'investment'
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              <span>A Inversión</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Importe (€)</label>
            <input
              type="number"
              step="0.01"
              required
              autoFocus
              value={qAmount}
              onChange={(e) => setQAmount(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-2xl bg-zinc-950 border border-zinc-800 px-4 py-3.5 text-3xl font-extrabold text-white tabular-nums focus:outline-none focus:border-emerald-500"
            />
          </div>

          {qType !== 'investment' && (
            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-2">Categoría</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(qType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => {
                  const active = qCategory === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setQCategory(c.id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold text-left cursor-pointer ${
                        active
                          ? 'bg-zinc-800 border-emerald-500/60 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate">{'shortLabel' in c ? c.shortLabel : c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-400 mb-1">Concepto</label>
              <input
                type="text"
                value={qConcept}
                onChange={(e) => setQConcept(e.target.value)}
                placeholder={
                  qType === 'investment'
                    ? 'Ej. Aportación MSCI World / MyInvestor'
                    : qType === 'income'
                    ? 'Ej. Bizum cena amigos'
                    : 'Ej. Gasolina / Cena / Café'
                }
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1">Fecha</label>
              <input
                type="date"
                required
                value={qDate}
                onChange={(e) => setQDate(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm text-white focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-sm cursor-pointer"
          >
            Guardar Movimiento
          </button>
        </form>
      ) : (
        <form
          onSubmit={handleSavePayslip}
          className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 sm:p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Empresa</label>
              <input
                type="text"
                value={payCompany}
                onChange={(e) => setPayCompany(e.target.value)}
                placeholder="Nombre de tu empresa"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Mes</label>
              <input
                type="month"
                required
                value={payMonth}
                onChange={(e) => setPayMonth(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Fecha cobro</label>
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Bruto (€)</label>
              <input
                type="number"
                step="0.01"
                value={payGross}
                onChange={(e) => setPayGross(e.target.value)}
                placeholder="2450.00"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-semibold text-white tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] font-semibold text-emerald-400 mb-1">
                Salario Neto ingresado (€) *
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={payNet}
                onChange={(e) => setPayNet(e.target.value)}
                placeholder="1938.20"
                className="w-full rounded-xl bg-zinc-950 border border-emerald-500/50 px-3 py-2 text-sm font-extrabold text-emerald-400 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">IRPF (€)</label>
              <input
                type="number"
                step="0.01"
                value={payIrpfAmt}
                onChange={(e) => setPayIrpfAmt(e.target.value)}
                placeholder="355.25"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-amber-300 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">IRPF (%)</label>
              <input
                type="number"
                step="0.1"
                value={payIrpfPct}
                onChange={(e) => setPayIrpfPct(e.target.value)}
                placeholder="14.5"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-amber-300 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Seg. Social (€)</label>
              <input
                type="number"
                step="0.01"
                value={paySS}
                onChange={(e) => setPaySS(e.target.value)}
                placeholder="156.55"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-sky-300 tabular-nums"
              />
            </div>
          </div>

          {grossNum > 0 && netNum > 0 && (
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2">
              <div className="flex justify-between text-[11px] text-zinc-400 tabular-nums">
                <span>Neto: {((netNum / grossNum) * 100).toFixed(1)}%</span>
                <span>IRPF: {((irpfNum / grossNum) * 100).toFixed(1)}%</span>
                <span>SS: {((ssNum / grossNum) * 100).toFixed(1)}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden flex">
                <div className="bg-emerald-500" style={{ width: `${Math.min(100, (netNum / grossNum) * 100)}%` }} />
                <div className="bg-amber-400" style={{ width: `${Math.min(100, (irpfNum / grossNum) * 100)}%` }} />
                <div className="bg-sky-400" style={{ width: `${Math.min(100, (ssNum / grossNum) * 100)}%` }} />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">Notas</label>
            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Ej. Nómina ordinaria + nocturnidad y festivos"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-200"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-sm cursor-pointer"
          >
            Guardar Nómina y Sumar Salario al Mes
          </button>
        </form>
      )}
    </div>
  );
};
