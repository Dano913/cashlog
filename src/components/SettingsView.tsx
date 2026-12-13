import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { toISODate } from '../utils/format';
import { decodeSyncCode, encodeSyncCode } from '../utils/sync';

interface SettingsViewProps {
  canInstallPWA: boolean;
  onInstallPWA: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ canInstallPWA, onInstallPWA }) => {
  const {
    state,
    cloudSyncStatus,
    cloudSyncMessage,
    syncCloud,
    updateSettings,
    clearDemoData,
    resetAllData,
    exportBackupJSON,
    importBackupJSON,
    applyImportedState,
  } = useFinance();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [pasteCode, setPasteCode] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleCloudAction = async (mode: 'push' | 'pull' | 'auto') => {
    const res = await syncCloud(mode);
    setFeedback({ type: res.ok ? 'ok' : 'err', msg: res.msg });
  };

  const handleCopySyncCode = async () => {
    try {
      const code = await encodeSyncCode(state);
      await navigator.clipboard.writeText(code);
      setFeedback({
        type: 'ok',
        msg: 'Código comprimido copiado. Pégalo en tu móvil o PC para clonar tus datos.',
      });
    } catch {
      setFeedback({ type: 'err', msg: 'No se pudo copiar al portapapeles.' });
    }
  };

  const handleApplySyncCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteCode.trim()) return;
    try {
      const parsed = await decodeSyncCode(pasteCode);
      applyImportedState(parsed);
      setPasteCode('');
      setFeedback({ type: 'ok', msg: 'Datos sincronizados correctamente desde el código.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Código no válido.',
      });
    }
  };

  const handleExportJSON = () => {
    const json = exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cashlog-backup-${toISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', msg: 'Copia de seguridad JSON descargada.' });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackupJSON(String(reader.result ?? ''));
      if (res.ok) {
        setFeedback({ type: 'ok', msg: 'Respaldo JSON restaurado correctamente.' });
      } else {
        setFeedback({ type: 'err', msg: res.error ?? 'Error al importar.' });
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 pb-24 md:pb-10 max-w-3xl">
      <div>
        <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
          <Settings className="w-5 h-5 text-emerald-400" />
          Ajustes, Sincronización Móvil ↔ PC e IA
        </h2>
        <p className="text-xs text-zinc-400">
          Configura la nube privada entre tu ordenador y móvil, objetivos de inversión y escáner IA
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* 1. Install PWA */}
      <section className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-sm text-white">Instalar como App en PC y Móvil (PWA)</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              En Brave/Chrome en PC o Android/iOS puedes instalar CashLog como ventana independiente sin barra de direcciones.
            </p>
          </div>
        </div>
        {canInstallPWA && (
          <button
            onClick={onInstallPWA}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Instalar App
          </button>
        )}
      </section>

      {/* 2. Cloud Sync (Netlify Blobs) */}
      <section className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-sky-400" />
            <h3 className="font-bold text-base text-white">
              Sincronización Automática en la Nube (PC ↔ Móvil)
            </h3>
          </div>
          <span className="text-xs text-zinc-400">
            {cloudSyncStatus === 'syncing'
              ? 'Sincronizando...'
              : cloudSyncStatus === 'synced'
              ? '✓ Nube al día'
              : 'Local'}
          </span>
        </div>

        <p className="text-xs text-zinc-400">
          Igual que en IronLog: escribe la misma frase o clave secreta (mínimo 6 caracteres) en tu PC y en tu móvil. Se deriva un hash SHA-256 privado para sincronizar tus tickets y finanzas sin crear cuentas.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Clave personal de sincronización
            </label>
            <input
              type="password"
              value={state.settings.syncKey ?? ''}
              onChange={(e) => updateSettings({ syncKey: e.target.value })}
              placeholder="Mínimo 6 caracteres..."
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              URL Netlify remota (opcional si abres en local)
            </label>
            <input
              type="url"
              value={state.settings.remoteApiBase ?? ''}
              onChange={(e) => updateSettings({ remoteApiBase: e.target.value })}
              placeholder="https://tu-sitio.netlify.app"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={state.settings.autoCloudSync}
            onChange={(e) => updateSettings({ autoCloudSync: e.target.checked })}
            className="accent-emerald-500 w-4 h-4"
          />
          Sincronizar automáticamente al hacer cambios
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCloudAction('auto')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sincronizar ahora
          </button>
          <button
            type="button"
            onClick={() => void handleCloudAction('push')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            Subir a la nube
          </button>
          <button
            type="button"
            onClick={() => void handleCloudAction('pull')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs cursor-pointer"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            Descargar de la nube
          </button>
        </div>

        {cloudSyncMessage && (
          <p className="text-[11px] text-zinc-500">{cloudSyncMessage}</p>
        )}
      </section>

      {/* 3. Financial Preferences & AI Key Fallback */}
      <section className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-base text-white">
            Objetivo de Inversión y Motor de Escáner IA
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Objetivo mensual a enviar a Inversión (€)
            </label>
            <input
              type="number"
              step="10"
              value={state.settings.monthlyInvestmentTarget}
              onChange={(e) =>
                updateSettings({ monthlyInvestmentTarget: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-bold text-white tabular-nums focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1 flex items-center gap-1">
              <KeyRound className="w-3 h-3 text-amber-400" />
              Clave Gemini opcional (solo si usas sin Netlify)
            </label>
            <input
              type="password"
              value={state.settings.geminiApiKey ?? ''}
              onChange={(e) => updateSettings({ geminiApiKey: e.target.value })}
              placeholder="Automático en Netlify AI Gateway"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={state.settings.autoSplitReceipts}
            onChange={(e) => updateSettings({ autoSplitReceipts: e.target.checked })}
            className="accent-emerald-500 w-4 h-4"
          />
          Separar por defecto productos de Limpieza/Hogar e Higiene al escanear tickets de supermercado
        </label>
      </section>

      {/* 4. Offline Sync Code + JSON Backup + Reset */}
      <section className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-emerald-400" />
          <h3 className="font-bold text-base text-white">Respaldo Manual y Gestión de Datos</h3>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportJSON}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar Backup JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar JSON
          </button>

          <button
            type="button"
            onClick={() => void handleCopySyncCode()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-emerald-300 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar código comprimido
          </button>
        </div>

        <form onSubmit={handleApplySyncCode} className="flex gap-2">
          <input
            type="text"
            value={pasteCode}
            onChange={(e) => setPasteCode(e.target.value)}
            placeholder="Pega aquí un código CASHLOG1:... para restaurar"
            className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-200 focus:outline-none"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white cursor-pointer"
          >
            Aplicar
          </button>
        </form>

        <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          {state.hasDemoData && (
            <button
              type="button"
              onClick={clearDemoData}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer"
            >
              Limpiar solo datos de ejemplo
            </button>
          )}

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Borrar todos los datos
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">¿Seguro?</span>
              <button
                type="button"
                onClick={() => {
                  resetAllData();
                  setConfirmReset(false);
                  setFeedback({ type: 'ok', msg: 'Todos los datos se han reiniciado en blanco.' });
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Sí, borrar todo
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
