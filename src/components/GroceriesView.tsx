import React, { useMemo, useState } from 'react';
import {
  Check,
  PackageOpen,
  Search,
  ShoppingBasket,
  Snowflake,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { GROCERY_GROUP_META, type GroceryItemGroup } from '../types/finance';
import {
  daysBetweenISO,
  formatEUR,
  formatShortDate,
  toISODate,
} from '../utils/format';

export const GroceriesView: React.FC = () => {
  const {
    state,
    updatePantryItemStatus,
    adjustPantryExpiryDays,
  } = useFinance();

  const [priceSearch, setPriceSearch] = useState('');
  const [showConsumed, setShowConsumed] = useState(false);
  const todayISO = toISODate();

  // 1. Fresh Pantry / Fridge Items with estimated expiry
  const pantryItems = useMemo(() => {
    const list: {
      receiptId: string;
      merchant: string;
      purchaseDate: string;
      itemId: string;
      name: string;
      quantity: number;
      status: 'fresh' | 'opened' | 'frozen' | 'consumed';
      expiryISO: string;
      daysLeft: number;
    }[] = [];

    for (const rec of state.receipts) {
      for (const it of rec.items) {
        if (!it.isFresh || !it.estimatedExpiryDate) continue;
        const status = it.pantryStatus ?? 'fresh';
        if (!showConsumed && status === 'consumed') continue;
        list.push({
          receiptId: rec.id,
          merchant: rec.merchant,
          purchaseDate: rec.date,
          itemId: it.id,
          name: it.name,
          quantity: it.quantity,
          status,
          expiryISO: it.estimatedExpiryDate,
          daysLeft: daysBetweenISO(todayISO, it.estimatedExpiryDate),
        });
      }
    }
    return list.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [state.receipts, showConsumed, todayISO]);

  // 2. Basket Quality Breakdown across all scanned receipts
  const basketStats = useMemo(() => {
    const totals: Record<GroceryItemGroup, number> = {
      comida_base: 0,
      caprichos_bebidas: 0,
      hogar_limpieza: 0,
      higiene: 0,
      otros: 0,
    };
    let grandTotal = 0;

    for (const rec of state.receipts) {
      for (const it of rec.items) {
        totals[it.group] += it.totalPrice;
        grandTotal += it.totalPrice;
      }
    }

    return { totals, grandTotal };
  }, [state.receipts]);

  // 3. Personal Inflation Radar (price evolution per normalized product)
  const priceHistoryList = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        displayName: string;
        observations: { date: string; unitPrice: number; merchant: string }[];
      }
    >();

    const sortedReceipts = [...state.receipts].sort((a, b) => a.date.localeCompare(b.date));
    for (const rec of sortedReceipts) {
      for (const it of rec.items) {
        const key = it.normalizedName || it.name.toLowerCase();
        if (!key) continue;
        const existing = map.get(key);
        const obs = {
          date: rec.date,
          unitPrice: it.unitPrice,
          merchant: rec.merchant,
        };
        if (existing) {
          existing.displayName = it.name;
          existing.observations.push(obs);
        } else {
          map.set(key, {
            key,
            displayName: it.name,
            observations: [obs],
          });
        }
      }
    }

    const q = priceSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((entry) => !q || entry.displayName.toLowerCase().includes(q) || entry.key.includes(q))
      .map((entry) => {
        const first = entry.observations[0];
        const latest = entry.observations[entry.observations.length - 1];
        const diffPct =
          first.unitPrice > 0
            ? ((latest.unitPrice - first.unitPrice) / first.unitPrice) * 100
            : 0;
        return {
          ...entry,
          count: entry.observations.length,
          firstPrice: first.unitPrice,
          latestPrice: latest.unitPrice,
          latestMerchant: latest.merchant,
          latestDate: latest.date,
          diffPct,
        };
      })
      .sort((a, b) => b.count - a.count || Math.abs(b.diffPct) - Math.abs(a.diffPct));
  }, [state.receipts, priceSearch]);

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      <div>
        <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
          <ShoppingBasket className="w-5 h-5 text-emerald-400" />
          Supermercado, Nevera e Inflación Personal
        </h2>
        <p className="text-xs text-zinc-400">
          La 2.ª capa de tus tickets: caducidades estimadas de frescos, calidad de la cesta y evolución de precios
        </p>
      </div>

      {/* Basket Quality Breakdown */}
      <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-white">Radiografía de tu Cesta de Compra</h3>
            <p className="text-xs text-zinc-400">
              Qué parte del dinero del súper es comida real frente a caprichos o limpieza
            </p>
          </div>
          <span className="text-xs font-bold text-zinc-300 tabular-nums">
            Analizado en tickets: {formatEUR(basketStats.grandTotal)}
          </span>
        </div>

        {basketStats.grandTotal > 0 ? (
          <>
            <div className="h-3.5 rounded-full bg-zinc-800 overflow-hidden flex">
              {(Object.keys(GROCERY_GROUP_META) as GroceryItemGroup[]).map((g) => {
                const amt = basketStats.totals[g];
                const pct = (amt / basketStats.grandTotal) * 100;
                if (pct <= 0) return null;
                return (
                  <div
                    key={g}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: GROCERY_GROUP_META[g].color,
                    }}
                    title={`${GROCERY_GROUP_META[g].label}: ${formatEUR(amt)}`}
                  />
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              {(
                ['comida_base', 'caprichos_bebidas', 'hogar_limpieza', 'higiene'] as GroceryItemGroup[]
              ).map((g) => {
                const amt = basketStats.totals[g];
                const pct =
                  basketStats.grandTotal > 0 ? (amt / basketStats.grandTotal) * 100 : 0;
                return (
                  <div
                    key={g}
                    className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3 space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: GROCERY_GROUP_META[g].color }}
                      />
                      <span className="truncate">{GROCERY_GROUP_META[g].label}</span>
                    </div>
                    <p className="text-base font-extrabold text-white">{formatEUR(amt)}</p>
                    <p className="text-[11px] text-zinc-500">{pct.toFixed(1)} % de tus tickets</p>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <p className="text-xs text-zinc-500 py-4">
            Escanea tu primer ticket de supermercado para ver la radiografía de productos.
          </p>
        )}
      </section>

      {/* 2-Column Grid: Fridge Expiry Tracker + Price Inflation Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 6 cols: Fresh Fridge Tracker */}
        <section className="lg:col-span-6 rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base text-white">Nevera y Caducidades Estimadas</h3>
              <p className="text-xs text-zinc-400">
                Calculadas desde la fecha del ticket · Pulsa ❄️ si lo metes al congelador
              </p>
            </div>
            <button
              onClick={() => setShowConsumed((v) => !v)}
              className="text-xs text-zinc-400 hover:text-white underline cursor-pointer shrink-0"
            >
              {showConsumed ? 'Ocultar gastados' : 'Ver gastados'}
            </button>
          </div>

          {pantryItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No tienes frescos pendientes en nevera ahora mismo.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pantryItems.map((item) => {
                const isExpired = item.daysLeft < 0;
                const isUrgent = item.daysLeft >= 0 && item.daysLeft <= 3;
                const isFrozen = item.status === 'frozen';
                const isConsumed = item.status === 'consumed';

                return (
                  <div
                    key={item.itemId}
                    className={`rounded-xl border p-3.5 transition ${
                      isConsumed
                        ? 'bg-zinc-950/40 border-zinc-800/50 opacity-60'
                        : isFrozen
                        ? 'bg-sky-950/20 border-sky-500/25'
                        : isExpired || isUrgent
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-zinc-950/70 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-white">
                          {item.quantity > 1 ? `${item.quantity}× ` : ''}
                          {item.name}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {item.merchant} · comprado el {formatShortDate(item.purchaseDate)}
                        </p>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums shrink-0 ${
                          isConsumed
                            ? 'bg-zinc-800 text-zinc-400'
                            : isFrozen
                            ? 'bg-sky-500/20 text-sky-300'
                            : isExpired
                            ? 'bg-rose-500/20 text-rose-300'
                            : isUrgent
                            ? 'bg-amber-400/20 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {isConsumed
                          ? 'Consumido'
                          : isFrozen
                          ? `❄️ Congelado (~${item.daysLeft}d)`
                          : isExpired
                          ? `Caducó hace ${Math.abs(item.daysLeft)}d`
                          : item.daysLeft === 0
                          ? 'Consumir hoy'
                          : `~${item.daysLeft} días`}
                      </span>
                    </div>

                    {!isConsumed && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-zinc-800/70">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              updatePantryItemStatus(
                                item.receiptId,
                                item.itemId,
                                isFrozen ? 'fresh' : 'frozen'
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                              isFrozen
                                ? 'bg-sky-500/20 border-sky-500/40 text-sky-200'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-sky-300'
                            }`}
                          >
                            <Snowflake className="w-3 h-3" />
                            {isFrozen ? 'Descongelar' : 'Congelar'}
                          </button>

                          <button
                            onClick={() =>
                              updatePantryItemStatus(item.receiptId, item.itemId, 'opened')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-semibold text-zinc-300 hover:text-amber-300 cursor-pointer"
                            title="Marcar envase abierto (recalcula a 4 días)"
                          >
                            <PackageOpen className="w-3 h-3" />
                            Abierto
                          </button>

                          <button
                            onClick={() =>
                              adjustPantryExpiryDays(item.receiptId, item.itemId, 2)
                            }
                            className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                            title="Añadir 2 días al margen estimado"
                          >
                            +2d
                          </button>
                        </div>

                        <button
                          onClick={() =>
                            updatePantryItemStatus(item.receiptId, item.itemId, 'consumed')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-[11px] font-bold text-emerald-300 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Gastado
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right 6 cols: Personal Inflation / Price History */}
        <section className="lg:col-span-6 rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5 space-y-4">
          <div>
            <h3 className="font-bold text-base text-white">Radar de Precios (Inflación Personal)</h3>
            <p className="text-xs text-zinc-400">
              Compara automáticamente a qué precio pagas cada producto respecto a compras anteriores
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={priceSearch}
              onChange={(e) => setPriceSearch(e.target.value)}
              placeholder="Filtrar producto (ej. pollo, huevos, aceite, leche...)"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="divide-y divide-zinc-800/70 max-h-[460px] overflow-y-auto pr-1">
            {priceHistoryList.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Aún no hay productos registrados.
              </p>
            ) : (
              priceHistoryList.map((prod) => {
                const rose = prod.count > 1 && prod.diffPct > 0.5;
                const dropped = prod.count > 1 && prod.diffPct < -0.5;

                return (
                  <div
                    key={prod.key}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-zinc-100 truncate">
                        {prod.displayName}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Última vez en <strong className="text-zinc-300">{prod.latestMerchant}</strong> ·{' '}
                        {prod.count} compra(s)
                        {prod.count > 1 && ` · antes ${formatEUR(prod.firstPrice)}/ud`}
                      </p>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-extrabold text-sm text-white">
                        {formatEUR(prod.latestPrice)}
                        <span className="text-[10px] font-normal text-zinc-500">/ud</span>
                      </p>
                      {prod.count > 1 ? (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${
                            rose
                              ? 'text-rose-400'
                              : dropped
                              ? 'text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          {rose && <TrendingUp className="w-3 h-3" />}
                          {dropped && <TrendingDown className="w-3 h-3" />}
                          {prod.diffPct > 0 ? '+' : ''}
                          {prod.diffPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-500">1.º registro</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
