import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  LayoutDashboard,
  ReceiptText,
  Repeat,
  ScanLine,
  Settings,
  ShoppingBasket,
  Wallet,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { GroceriesView } from './components/GroceriesView';
import { LedgerView } from './components/LedgerView';
import { RecurringView } from './components/RecurringView';
import { ScannerView } from './components/ScannerView';
import { SettingsView } from './components/SettingsView';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import type { ActiveTab } from './types/finance';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Mi Mes & Salario', shortLabel: 'Resumen', icon: LayoutDashboard },
  { id: 'scanner', label: 'Escáner & Nuevo', shortLabel: 'Escáner', icon: ScanLine },
  { id: 'ledger', label: 'Extracto & Tickets', shortLabel: 'Extracto', icon: ReceiptText },
  { id: 'groceries', label: 'Súper & Nevera', shortLabel: 'Súper', icon: ShoppingBasket },
  { id: 'recurring', label: 'Fijos & DCA', shortLabel: 'Fijos', icon: Repeat },
  { id: 'settings', label: 'Ajustes & Nube', shortLabel: 'Ajustes', icon: Settings },
];

const CashLogShell: React.FC = () => {
  const { state, cloudSyncStatus } = useFinance();
  const [tab, setTab] = useState<ActiveTab>('dashboard');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPWA = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const hasCloudSync = Boolean(
    state.settings.autoCloudSync &&
      state.settings.githubToken?.trim() &&
      state.settings.gistId?.trim()
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-zinc-800/80 bg-zinc-950/95 px-4 py-6 z-30">
        <div className="flex items-center gap-3 px-2 mb-8">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-amber-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <Wallet className="w-5 h-5 text-zinc-950 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="font-extrabold text-lg tracking-tight text-white leading-none">
              CashLog
            </h1>
            <p className="text-[11px] text-zinc-500 mt-0.5">Finanzas, Salario &amp; Tickets</p>
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-900 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-zinc-800/80 space-y-2">
          <button
            onClick={() => setTab('scanner')}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition cursor-pointer"
          >
            <ScanLine className="w-4 h-4 stroke-[2.3]" />
            Escanear Ticket / Nómina
          </button>

          {installPrompt && (
            <button
              onClick={handleInstallPWA}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Instalar App en PC
            </button>
          )}

          {hasCloudSync && (
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 pt-1">
              <Cloud
                className={`w-3.5 h-3.5 ${
                  cloudSyncStatus === 'synced'
                    ? 'text-emerald-400'
                    : cloudSyncStatus === 'syncing'
                    ? 'text-sky-400 animate-pulse'
                    : 'text-zinc-500'
                }`}
              />
              <span>
                {cloudSyncStatus === 'syncing'
                  ? 'Sincronizando...'
                  : cloudSyncStatus === 'synced'
                  ? 'Nube al día'
                  : 'Sync activo'}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="md:hidden sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-lg border-b border-zinc-800/80 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-amber-500 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-zinc-950 stroke-[2.5]" />
            </div>
            <span className="font-extrabold text-base tracking-tight text-white">CashLog</span>
            {hasCloudSync && (
              <Cloud
                className={`w-3.5 h-3.5 ${
                  cloudSyncStatus === 'synced'
                    ? 'text-emerald-400'
                    : cloudSyncStatus === 'syncing'
                    ? 'text-sky-400 animate-pulse'
                    : 'text-zinc-500'
                }`}
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            {installPrompt && (
              <button
                onClick={handleInstallPWA}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                App
              </button>
            )}
            <button
              onClick={() => setTab('scanner')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-extrabold"
            >
              <ScanLine className="w-3.5 h-3.5 stroke-[2.3]" />
              Ticket
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {tab === 'dashboard' && <DashboardView onNavigate={setTab} />}
          {tab === 'scanner' && <ScannerView onNavigate={setTab} />}
          {tab === 'ledger' && <LedgerView />}
          {tab === 'groceries' && <GroceriesView />}
          {tab === 'recurring' && <RecurringView />}
          {tab === 'settings' && (
            <SettingsView
              canInstallPWA={Boolean(installPrompt)}
              onInstallPWA={handleInstallPWA}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-800/90 px-2 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-6 h-16">
          {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex flex-col items-center justify-center gap-1 transition ${
                  active ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : ''}`} />
                <span className="text-[10px] font-semibold">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export function App() {
  return (
    <FinanceProvider>
      <CashLogShell />
    </FinanceProvider>
  );
}

export default App;
