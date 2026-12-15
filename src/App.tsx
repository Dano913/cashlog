import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  ExternalLink,
  LayoutDashboard,
  PlusCircle,
  ReceiptText,
  Repeat,
  Settings,
  Wallet,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { LedgerView } from './components/LedgerView';
import { QuickAddView } from './components/QuickAddView';
import { RecurringView } from './components/RecurringView';
import { SettingsView } from './components/SettingsView';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { TICKETLOG_URL, type ActiveTab } from './types/finance';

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
  { id: 'add', label: 'Añadir / Nómina', shortLabel: 'Añadir', icon: PlusCircle },
  { id: 'ledger', label: 'Extracto Unificado', shortLabel: 'Extracto', icon: ReceiptText },
  { id: 'recurring', label: 'Fijos & DCA', shortLabel: 'Fijos', icon: Repeat },
  { id: 'settings', label: 'Ajustes & Módulos', shortLabel: 'Ajustes', icon: Settings },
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
    if (res.outcome === 'accepted') setInstallPrompt(null);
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
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-sky-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <Wallet className="w-5 h-5 text-zinc-950 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="font-extrabold text-lg tracking-tight text-white leading-none">
              CashLog
            </h1>
            <p className="text-[11px] text-zinc-500 mt-0.5">Hub de Finanzas Personales</p>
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
          <a
            href={TICKETLOG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-300 text-xs font-bold transition"
          >
            <span>🧾 Abrir TicketLog</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          {installPrompt && (
            <button
              onClick={handleInstallPWA}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Instalar App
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
                  ? 'Gist al día'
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
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 flex items-center justify-center">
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

          <a
            href={TICKETLOG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/30 text-amber-300 text-xs font-bold"
          >
            TicketLog <ExternalLink className="w-3 h-3" />
          </a>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {tab === 'dashboard' && <DashboardView onNavigate={setTab} />}
          {tab === 'add' && <QuickAddView onNavigate={setTab} />}
          {tab === 'ledger' && <LedgerView />}
          {tab === 'recurring' && <RecurringView />}
          {tab === 'settings' && (
            <SettingsView
              canInstallPWA={Boolean(installPrompt)}
              onInstallPWA={handleInstallPWA}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom 5-Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-800/90 px-2 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-16">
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
