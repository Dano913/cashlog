import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  ReceiptText,
  Search,
  Trash2,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { GROCERY_GROUP_META, TICKETLOG_URL, type TransactionType } from '../types/finance';
import {
  formatEUR,
  formatMonthLabel,
  formatShortDate,
  getCategoryMeta,
  shiftMonth,
} from '../utils/format';

export const LedgerView: React.FC = () => {
  const {
    allTransactions,
    selectedMonth,
    setSelectedMonth,
    payslipMap,
    deleteTransaction,
  } = useFinance();

  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTransactions
      .filter((tx) => {
        if (scope === 'month' && !tx.date.startsWith(selectedMonth)) return false;
        if (filterType !== 'all' && tx.type !== filterType) return false;
        if (!q) return true;

        if (
          tx.concept.toLowerCase().includes(q) ||
          (tx.merchant && tx.merchant.toLowerCase().includes(q)) ||
          getCategoryMeta(tx.category).label.toLowerCase().includes(q)
        ) {
          return true;
        }

        if (tx.externalReceipt?.items?.some((it) => it.name.toLowerCase().includes(q))) {
          return true;
        }
        return false;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allTransactions, scope, selectedMonth, filterType, query]);

  return (
    <div className="space-y-5 pb-24 md:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-emerald-400" />
            Extracto Unificado
          </h2>
          <p className="text-xs text-zinc-400">
            Combina tus movimientos propios con los tickets sincronizados automáticamente desde TicketLog
          </p>
        </div>

        <div className="flex items-center gap-2">
          {scope === 'month' && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-white">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="inline-flex rounded-xl bg-zinc-900 border border-zinc-800 p-1">
            <button
              onClick={() => setScope('month')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                scope === 'month' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
              }`}
            >
              Mes
            </button>
            <button
              onClick={() => setScope('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                scope === 'all' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
              }`}
            >
              Todo
            </button>
          </div>
        </div>
      </div>

      {/* Search + Type Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar concepto, tienda o producto..."
            className="w-full rounded-xl bg-zinc-900 border border-zinc-800 pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="inline-flex rounded-xl bg-zinc-900 border border-zinc-800 p-1 gap-1">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'expense', label: 'Gastos' },
              { id: 'income', label: 'Ingresos' },
              { id: 'investment', label: 'Inversión' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filterType === f.id
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Transactions List */}
      <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 divide-y divide-zinc-800/70">
        {filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-zinc-500">
            No hay movimientos que coincidan con el filtro seleccionado.
          </div>
        ) : (
          filtered.map((tx) => {
            const meta = getCategoryMeta(tx.category);
            const receipt = tx.externalReceipt;
            const payslip = tx.payslipId ? payslipMap.get(tx.payslipId) : undefined;
            const expandable = Boolean(receipt || payslip);
            const isOpen = expandedId === tx.id;
            const isExternal = Boolean(tx.externalSource);

            return (
              <div key={tx.id} className="p-4 transition hover:bg-zinc-900">
                <div className="flex items-center justify-between gap-3">
                  <div
                    onClick={() => expandable && setExpandedId(isOpen ? null : tx.id)}
                    className={`flex items-center gap-3 min-w-0 flex-1 ${
                      expandable ? 'cursor-pointer' : ''
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-sm text-white truncate">{tx.concept}</p>
                        {tx.externalSource === 'ticketlog' && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/30 text-[10px] font-bold text-amber-300">
                            🔗 TicketLog
                          </span>
                        )}
                        {payslip && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                            💼 Nómina
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {formatShortDate(tx.date)} · {meta.label}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm sm:text-base font-extrabold tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-400'
                          : tx.type === 'investment'
                          ? 'text-sky-400'
                          : 'text-zinc-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatEUR(tx.amount)}
                    </span>

                    {expandable && (
                      <button
                        onClick={() => setExpandedId(isOpen ? null : tx.id)}
                        className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    {!isExternal && (
                      <button
                        onClick={() => deleteTransaction(tx.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer"
                        title="Eliminar movimiento"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded TicketLog Receipt Preview */}
                {isOpen && receipt && (
                  <div className="mt-3 pt-3 border-t border-zinc-800/80 bg-zinc-950/60 rounded-xl p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      <span>
                        Ticket de <strong className="text-zinc-200">{receipt.merchant}</strong> ({receipt.date}) · Total {formatEUR(receipt.total)}
                      </span>
                      <a
                        href={TICKETLOG_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-bold"
                      >
                        Gestionar en TicketLog <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="divide-y divide-zinc-800/50 text-xs">
                      {receipt.items.map((it) => {
                        const gm = GROCERY_GROUP_META[it.group];
                        return (
                          <div key={it.id} className="py-1.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-zinc-500 tabular-nums">{it.quantity}×</span>
                              <span className="text-zinc-200 truncate">{it.name}</span>
                              <span
                                className={`hidden sm:inline-block px-1.5 py-0.5 rounded border text-[10px] ${gm.badgeClass}`}
                              >
                                {gm.label}
                              </span>
                            </div>
                            <span className="font-semibold text-zinc-200 tabular-nums shrink-0">
                              {formatEUR(it.totalPrice)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Expanded Payslip Details */}
                {isOpen && payslip && (
                  <div className="mt-3 pt-3 border-t border-zinc-800/80 bg-zinc-950/60 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                    <div>
                      <span className="text-zinc-500">Salario Bruto</span>
                      <p className="font-bold text-white mt-0.5">{formatEUR(payslip.grossSalary)}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Retención IRPF</span>
                      <p className="font-bold text-amber-300 mt-0.5">
                        {formatEUR(payslip.irpfAmount)} ({payslip.irpfPercent}%)
                      </p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Seguridad Social</span>
                      <p className="font-bold text-sky-300 mt-0.5">
                        {formatEUR(payslip.socialSecurityAmount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Líquido Neto</span>
                      <p className="font-bold text-emerald-400 mt-0.5">
                        {formatEUR(payslip.netSalary)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
