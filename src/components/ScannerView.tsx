import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Receipt,
  Sparkles,
  Split,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { CameraModal } from './CameraModal';
import {
  EXPENSE_CATEGORIES,
  GROCERY_GROUP_META,
  INCOME_CATEGORIES,
  type ActiveTab,
  type ExpenseCategory,
  type GroceryItemGroup,
  type ReceiptLineItem,
  type TransactionCategory,
  type TransactionType,
} from '../types/finance';
import {
  addDaysISO,
  formatEUR,
  guessGroceryMetadata,
  normalizeProductName,
  toISODate,
  uid,
} from '../utils/format';
import {
  analyzePayslipInput,
  analyzeReceiptInput,
  parseReceiptTextOffline,
} from '../utils/scanner';

interface ScannerViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

const SAMPLE_MERCADONA_TEXT = `MERCADONA S.A.
13/12/2026 18:45
2 PECHUGA POLLO FILETE 4,60 9,20
1 SALMON FRESCO BANDEJA 6,95
1 HUEVOS CAMPEROS 12UD 2,65
2 QUESO FRESCO BATIDO 1,15 2,30
1 PLATANO CANARIAS 2,15
1 ARROZ BASMATI 1KG 1,85
1 CHOCOLATE NEGRO 85% 1,65
1 DETERGENTE ROPA LIQUIDO 4,95
1 PAPEL HIGIENICO DOBLE 3,80
TOTAL (€) 35,50`;

export const ScannerView: React.FC<ScannerViewProps> = ({ onNavigate }) => {
  const {
    state,
    setSelectedMonth,
    saveScannedReceipt,
    savePayslip,
    addQuickTransaction,
  } = useFinance();

  const [mode, setMode] = useState<'receipt' | 'payslip' | 'quick'>('receipt');
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<string>('');
  const [cameraTarget, setCameraTarget] = useState<'receipt' | 'payslip' | null>(null);
  const [ocrDebugText, setOcrDebugText] = useState<string>('');
  const [showOcrText, setShowOcrText] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string } | null>(
    null
  );

  // --- RECEIPT STATE ---
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [zoomPreview, setZoomPreview] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedReceiptText, setPastedReceiptText] = useState('');
  const [recMerchant, setRecMerchant] = useState('');
  const [recDate, setRecDate] = useState(() => toISODate());
  const [recCategory, setRecCategory] = useState<ExpenseCategory>('supermercado');
  const [recTotal, setRecTotal] = useState<string>('');
  const [recItems, setRecItems] = useState<ReceiptLineItem[]>([]);
  const [splitHousehold, setSplitHousehold] = useState<boolean>(
    state.settings.autoSplitReceipts ?? true
  );
  const [hasDraftReceipt, setHasDraftReceipt] = useState(false);

  // --- PAYSLIP STATE ---
  const [payCompany, setPayCompany] = useState('');
  const [payDate, setPayDate] = useState(() => toISODate());
  const [payMonth, setPayMonth] = useState(() => toISODate().slice(0, 7));
  const [payGross, setPayGross] = useState('');
  const [payNet, setPayNet] = useState('');
  const [payIrpfAmt, setPayIrpfAmt] = useState('');
  const [payIrpfPct, setPayIrpfPct] = useState('');
  const [paySS, setPaySS] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // --- QUICK TX STATE ---
  const [qType, setQType] = useState<TransactionType>('expense');
  const [qAmount, setQAmount] = useState('');
  const [qConcept, setQConcept] = useState('');
  const [qCategory, setQCategory] = useState<TransactionCategory>('comer_fuera');
  const [qDate, setQDate] = useState(() => toISODate());

  // --- RECEIPT HANDLERS ---
  const processReceiptFile = async (file: File) => {
    setScanning(true);
    setScanProgress('Preparando imagen...');
    setFeedback(null);
    setOcrDebugText('');
    setShowOcrText(false);
    try {
      const { draft, previewUrl, rawExtractedText, warning } = await analyzeReceiptInput({
        file,
        geminiApiKey: state.settings.geminiApiKey,
        onProgress: (msg) => setScanProgress(msg),
      });
      setReceiptPreviewUrl(previewUrl);
      setOcrDebugText(rawExtractedText ?? '');
      setRecMerchant(draft.merchant || 'Supermercado');
      setRecDate(draft.date);
      setRecCategory(draft.defaultCategory);
      setRecTotal(draft.total > 0 ? draft.total.toFixed(2) : '');
      setRecItems(draft.items);
      setHasDraftReceipt(true);

      if (warning) {
        setFeedback({ type: 'warn', msg: warning });
      } else {
        const engineLabel =
          draft.sourceEngine === 'gemini-direct'
            ? 'Gemini IA'
            : draft.sourceEngine === 'local-ocr'
            ? 'OCR en Español'
            : 'Lector PDF/Texto';
        setFeedback({
          type: 'ok',
          msg: `Ticket leído con ${engineLabel}: ${draft.items.length} productos detectados. Revisa y guarda.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'No se pudo analizar el archivo.',
      });
    } finally {
      setScanning(false);
      setScanProgress('');
    }
  };

  const handleAnalyzePastedText = () => {
    if (!pastedReceiptText.trim()) return;
    const draft = parseReceiptTextOffline(pastedReceiptText, toISODate());
    setRecMerchant(draft.merchant);
    setRecDate(draft.date);
    setRecCategory(draft.defaultCategory);
    setRecTotal(draft.total > 0 ? draft.total.toFixed(2) : '');
    setRecItems(draft.items);
    setHasDraftReceipt(true);
    setShowPasteBox(false);
    setFeedback({
      type: 'ok',
      msg: `Texto procesado: ${draft.items.length} productos detectados en ${draft.merchant}.`,
    });
  };

  const handleLoadSampleReceipt = () => {
    const draft = parseReceiptTextOffline(SAMPLE_MERCADONA_TEXT, toISODate());
    setReceiptPreviewUrl(null);
    setRecMerchant(draft.merchant);
    setRecDate(toISODate());
    setRecCategory('supermercado');
    setRecTotal(draft.total.toFixed(2));
    setRecItems(draft.items);
    setHasDraftReceipt(true);
    setFeedback({
      type: 'ok',
      msg: 'Ticket de demostración cargado: fíjate cómo separa limpieza de comida y calcula las caducidades de los frescos.',
    });
  };

  const handleAddReceiptLine = () => {
    const newItem: ReceiptLineItem = {
      id: uid('item'),
      name: '',
      normalizedName: '',
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0,
      group: 'comida_base',
      isFresh: false,
      shelfLifeDays: null,
    };
    setRecItems((prev) => [...prev, newItem]);
    setHasDraftReceipt(true);
  };

  const updateReceiptItem = (id: string, patch: Partial<ReceiptLineItem>) => {
    setRecItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const updated = { ...it, ...patch };
        if (patch.name !== undefined) {
          updated.normalizedName = normalizeProductName(patch.name) || patch.name.toLowerCase();
          // Auto-guess metadata when typing a fresh name if price wasn't set yet
          if (it.totalPrice === 0 && patch.name.length > 3) {
            const guessed = guessGroceryMetadata(patch.name);
            updated.group = guessed.group;
            updated.isFresh = guessed.isFresh;
            updated.shelfLifeDays = guessed.shelfLifeDays;
          }
        }
        if (patch.totalPrice !== undefined || patch.quantity !== undefined) {
          const q = Math.max(0.01, updated.quantity || 1);
          updated.unitPrice = Number((updated.totalPrice / q).toFixed(2));
        }
        if (updated.isFresh && !updated.shelfLifeDays) {
          updated.shelfLifeDays = 5;
        }
        if (!updated.isFresh) {
          updated.shelfLifeDays = null;
          updated.estimatedExpiryDate = undefined;
        } else if (updated.shelfLifeDays) {
          updated.estimatedExpiryDate = addDaysISO(recDate, updated.shelfLifeDays);
        }
        return updated;
      })
    );
  };

  const removeReceiptItem = (id: string) => {
    setRecItems((prev) => prev.filter((i) => i.id !== id));
  };

  const itemsSum = Number(recItems.reduce((a, i) => a + (Number(i.totalPrice) || 0), 0).toFixed(2));
  const householdPreviewSum = Number(
    recItems
      .filter((i) => i.group === 'hogar_limpieza' || i.group === 'higiene')
      .reduce((a, i) => a + (Number(i.totalPrice) || 0), 0)
      .toFixed(2)
  );

  const handleSaveReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    const numericTotal = Number(recTotal) || itemsSum;
    if (numericTotal <= 0) {
      setFeedback({ type: 'err', msg: 'Introduce un importe total mayor que 0 €.' });
      return;
    }

    const cleanItems = recItems.filter((i) => i.name.trim() && i.totalPrice >= 0);
    const saved = saveScannedReceipt({
      merchant: recMerchant || 'Supermercado',
      date: recDate,
      total: numericTotal,
      defaultCategory: recCategory,
      items: cleanItems,
      splitHousehold,
    });

    setSelectedMonth(recDate.slice(0, 7));
    setHasDraftReceipt(false);
    setRecItems([]);
    setRecMerchant('');
    setRecTotal('');
    setReceiptPreviewUrl(null);
    setFeedback({
      type: 'ok',
      msg: `Ticket de ${saved.merchant} (${formatEUR(saved.total)}) guardado en tu mes y nevera actualizada.`,
    });
  };

  // --- PAYSLIP HANDLERS ---
  const processPayslipFile = async (file: File) => {
    setScanning(true);
    setScanProgress('Preparando nómina...');
    setFeedback(null);
    try {
      const { draft, warning } = await analyzePayslipInput({
        file,
        geminiApiKey: state.settings.geminiApiKey,
        onProgress: (msg) => setScanProgress(msg),
      });
      setPayCompany(draft.company);
      setPayDate(draft.date);
      setPayMonth(draft.month);
      setPayGross(draft.grossSalary > 0 ? String(draft.grossSalary) : '');
      setPayNet(draft.netSalary > 0 ? String(draft.netSalary) : '');
      setPayIrpfAmt(draft.irpfAmount > 0 ? String(draft.irpfAmount) : '');
      setPayIrpfPct(draft.irpfPercent > 0 ? String(draft.irpfPercent) : '');
      setPaySS(draft.socialSecurityAmount > 0 ? String(draft.socialSecurityAmount) : '');
      setPayNotes(draft.notes);

      if (warning) {
        setFeedback({ type: 'warn', msg: warning });
      } else {
        setFeedback({
          type: 'ok',
          msg: 'Datos extraídos de la nómina. Verifica los importes y pulsa Guardar.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'No se pudo leer la nómina.',
      });
    } finally {
      setScanning(false);
      setScanProgress('');
    }
  };

  const handleSavePayslip = (e: React.FormEvent) => {
    e.preventDefault();
    const net = Number(payNet);
    const gross = Number(payGross) || net;
    if (net <= 0) {
      setFeedback({ type: 'err', msg: 'Introduce al menos el salario neto percibido.' });
      return;
    }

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
    setFeedback({
      type: 'ok',
      msg: `Nómina de ${formatEUR(saved.netSalary)} netos registrada y sumada a los ingresos de ${saved.month}.`,
    });
  };

  // --- QUICK TX HANDLER ---
  const handleQuickTypeChange = (next: TransactionType) => {
    setQType(next);
    if (next === 'expense') setQCategory('comer_fuera');
    else if (next === 'income') setQCategory('salario');
    else setQCategory('inversion');
  };

  const handleSaveQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(qAmount);
    if (amt <= 0) {
      setFeedback({ type: 'err', msg: 'Introduce un importe válido.' });
      return;
    }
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
    setFeedback({
      type: 'ok',
      msg: `Movimiento de ${formatEUR(amt)} guardado correctamente.`,
    });
  };

  const grossNum = Number(payGross) || 0;
  const netNum = Number(payNet) || 0;
  const irpfNum = Number(payIrpfAmt) || 0;
  const ssNum = Number(paySS) || 0;

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      {/* Header & 3-Mode Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">Escáner IA &amp; Nuevo Registro</h2>
          <p className="text-xs text-zinc-400">
            Sube o fotografía tickets en el móvil, arrastra PDFs en el PC o apunta un gasto en 3 segundos
          </p>
        </div>

        <div className="grid grid-cols-3 rounded-xl bg-zinc-900 border border-zinc-800 p-1 gap-1">
          <button
            onClick={() => {
              setMode('receipt');
              setFeedback(null);
            }}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              mode === 'receipt'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Ticket</span>
          </button>
          <button
            onClick={() => {
              setMode('payslip');
              setFeedback(null);
            }}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              mode === 'payslip'
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Nómina</span>
          </button>
          <button
            onClick={() => {
              setMode('quick');
              setFeedback(null);
            }}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              mode === 'quick'
                ? 'bg-sky-400 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Rápido</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : feedback.type === 'warn'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <span>{feedback.msg}</span>
          </div>
          {feedback.type === 'ok' && !hasDraftReceipt && (
            <button
              onClick={() => onNavigate('dashboard')}
              className="text-xs font-bold underline shrink-0 cursor-pointer"
            >
              Ir al resumen
            </button>
          )}
        </div>
      )}

      {/* ==================== MODE 1: RECEIPT SCANNER ==================== */}
      {mode === 'receipt' && (
        <div className="space-y-5">
          {/* Upload / Camera / Drag & Drop Zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void processReceiptFile(f);
            }}
            className="rounded-2xl border-2 border-dashed border-zinc-800 hover:border-emerald-500/50 bg-zinc-900/60 p-6 text-center transition"
          >
            {scanning ? (
              <div className="py-6 flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
                <p className="text-sm font-bold text-white">
                  {scanProgress || 'Analizando ticket y clasificando productos...'}
                </p>
                <p className="text-[11px] text-zinc-400">
                  La primera vez que usas OCR local descarga el diccionario español (~5 s) y luego queda en caché.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <Camera className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    Fotografía el ticket o arrastra aquí un PDF / Imagen
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1 max-w-lg mx-auto">
                    Compatible con cámara en directo (PC y móvil), fotos de galería y tickets digitales en PDF (Mercadona, Lidl, Carrefour).
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCameraTarget('receipt')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs sm:text-sm transition cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Abrir Cámara / Hacer Foto
                  </button>

                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs sm:text-sm transition cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Subir PDF o Imagen</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void processReceiptFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Pegar texto
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSampleReceipt}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Probar demo Mercadona
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Optional Paste Text Box */}
          {showPasteBox && (
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3">
              <label className="block text-xs font-semibold text-zinc-300">
                Pega aquí las líneas de tu ticket digital o correo de compra:
              </label>
              <textarea
                rows={5}
                value={pastedReceiptText}
                onChange={(e) => setPastedReceiptText(e.target.value)}
                placeholder="Ej:&#10;MERCADONA&#10;2 PECHUGA POLLO 4,60 9,20&#10;1 HUEVOS CAMPEROS 2,65"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-xs text-zinc-200 font-mono focus:outline-none focus:border-emerald-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteBox(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleAnalyzePastedText}
                  className="px-4 py-1.5 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs cursor-pointer"
                >
                  Extraer productos
                </button>
              </div>
            </div>
          )}

          {/* Manual Start Link if user wants to type a receipt from scratch */}
          {!hasDraftReceipt && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setHasDraftReceipt(true);
                  handleAddReceiptLine();
                }}
                className="text-xs text-zinc-400 hover:text-emerald-400 underline cursor-pointer"
              >
                O crear un ticket desglosado manualmente sin foto
              </button>
            </div>
          )}

          {/* Interactive Receipt Workbench */}
          {hasDraftReceipt && (
            <form
              onSubmit={handleSaveReceipt}
              className={`grid grid-cols-1 ${
                receiptPreviewUrl ? 'lg:grid-cols-12' : ''
              } gap-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5`}
            >
              {receiptPreviewUrl && (
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-zinc-400">Vista previa del ticket</p>
                    <button
                      type="button"
                      onClick={() => setZoomPreview((z) => !z)}
                      className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      {zoomPreview ? 'Ajustar (1×)' : 'Ampliar (2×)'}
                    </button>
                  </div>
                  <div
                    onClick={() => setZoomPreview((z) => !z)}
                    className="rounded-xl overflow-auto border border-zinc-800 bg-zinc-950 max-h-[600px] cursor-zoom-in"
                  >
                    <img
                      src={receiptPreviewUrl}
                      alt="Ticket escaneado"
                      className={
                        zoomPreview
                          ? 'w-[180%] max-w-none h-auto'
                          : 'w-full h-auto object-contain'
                      }
                    />
                  </div>
                </div>
              )}

              <div className={receiptPreviewUrl ? 'lg:col-span-7 space-y-4' : 'space-y-4'}>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      Comercio / Tienda
                    </label>
                    <input
                      type="text"
                      required
                      value={recMerchant}
                      onChange={(e) => setRecMerchant(e.target.value)}
                      placeholder="Mercadona, Lidl..."
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      Fecha del ticket
                    </label>
                    <input
                      type="date"
                      required
                      value={recDate}
                      onChange={(e) => setRecDate(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                      Categoría principal
                    </label>
                    <select
                      value={recCategory}
                      onChange={(e) => setRecCategory(e.target.value as ExpenseCategory)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-zinc-400">Total (€)</label>
                      {itemsSum > 0 && (
                        <button
                          type="button"
                          onClick={() => setRecTotal(itemsSum.toFixed(2))}
                          className="text-[10px] text-emerald-400 hover:underline cursor-pointer"
                        >
                          Usar suma ({itemsSum.toFixed(2)})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={recTotal}
                      onChange={(e) => setRecTotal(e.target.value)}
                      placeholder={itemsSum.toFixed(2)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-bold text-emerald-400 tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Smart Split Household Toggle */}
                {recCategory === 'supermercado' && (
                  <label className="flex items-start sm:items-center justify-between gap-3 rounded-xl bg-zinc-950/80 border border-zinc-800 px-3.5 py-2.5 cursor-pointer">
                    <div className="flex items-center gap-2.5 text-xs text-zinc-200">
                      <Split className="w-4 h-4 text-purple-400 shrink-0" />
                      <span>
                        <strong>Separar Limpieza/Hogar e Higiene</strong> del gasto de comida
                        {householdPreviewSum > 0 && splitHousehold && (
                          <span className="text-purple-300 ml-1">
                            ({formatEUR(householdPreviewSum)} irán a Hogar/Salud)
                          </span>
                        )}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={splitHousehold}
                      onChange={(e) => setSplitHousehold(e.target.checked)}
                      className="accent-emerald-500 w-4 h-4 shrink-0"
                    />
                  </label>
                )}

                {/* Products List + Live Reconciliation */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-white">
                        Productos ({recItems.length})
                      </span>
                      {Number(recTotal) > 0 && recItems.length > 0 && (() => {
                        const diff = Number((Number(recTotal) - itemsSum).toFixed(2));
                        const ok = Math.abs(diff) <= 0.05;
                        return (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums border ${
                              ok
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                            }`}
                          >
                            {ok
                              ? `✓ Cuadra (${formatEUR(itemsSum)})`
                              : `Suma: ${formatEUR(itemsSum)} · Dif: ${diff > 0 ? '+' : ''}${formatEUR(diff)}`}
                          </span>
                        );
                      })()}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddReceiptLine}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-emerald-300 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir producto
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                    {recItems.map((it, idx) => {
                      const gm = GROCERY_GROUP_META[it.group];
                      return (
                        <div
                          key={it.id}
                          className="rounded-xl bg-zinc-950/80 border border-zinc-800/90 p-3 space-y-2 hover:border-zinc-700 transition"
                        >
                          {/* Row 1: Index + Product Name + Price + Delete */}
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-zinc-500 w-5 text-right tabular-nums shrink-0">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              value={it.name}
                              onChange={(e) => updateReceiptItem(it.id, { name: e.target.value })}
                              placeholder="Nombre del producto (ej. Pechuga de pollo)"
                              className="flex-1 min-w-0 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                            />
                            <div className="relative w-24 shrink-0">
                              <input
                                type="number"
                                step="0.01"
                                value={it.totalPrice || ''}
                                onChange={(e) =>
                                  updateReceiptItem(it.id, {
                                    totalPrice: Number(e.target.value) || 0,
                                  })
                                }
                                placeholder="0.00"
                                title="Importe línea (€)"
                                className="w-full rounded-lg bg-zinc-900 border border-zinc-800 pl-2.5 pr-6 py-1.5 text-right text-sm font-extrabold text-emerald-400 tabular-nums focus:outline-none focus:border-emerald-500"
                              />
                              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-zinc-500">
                                €
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeReceiptItem(it.id)}
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 cursor-pointer shrink-0"
                              title="Quitar línea"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Row 2: Qty + Category Pill + Freshness */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pl-7 text-xs">
                            <div className="flex items-center gap-2">
                              <label className="inline-flex items-center gap-1 text-zinc-400">
                                <span>Ud:</span>
                                <input
                                  type="number"
                                  step="1"
                                  min="1"
                                  value={it.quantity}
                                  onChange={(e) =>
                                    updateReceiptItem(it.id, {
                                      quantity: Number(e.target.value) || 1,
                                    })
                                  }
                                  className="w-12 rounded-md bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-center text-zinc-200 tabular-nums"
                                />
                              </label>

                              <select
                                value={it.group}
                                onChange={(e) =>
                                  updateReceiptItem(it.id, {
                                    group: e.target.value as GroceryItemGroup,
                                  })
                                }
                                className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold focus:outline-none ${gm.badgeClass}`}
                              >
                                {Object.entries(GROCERY_GROUP_META).map(([k, m]) => (
                                  <option key={k} value={k} className="bg-zinc-900 text-zinc-100">
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                updateReceiptItem(it.id, {
                                  isFresh: !it.isFresh,
                                  shelfLifeDays: !it.isFresh ? 5 : null,
                                })
                              }
                              title="Marcar si es fresco para estimar caducidad en nevera"
                              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                it.isFresh
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                              }`}
                            >
                              {it.isFresh ? `Fresco (+${it.shelfLifeDays ?? 5}d)` : 'Despensa / Seco'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {ocrDebugText && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowOcrText((v) => !v)}
                      className="text-[11px] text-zinc-400 hover:text-emerald-300 underline cursor-pointer"
                    >
                      {showOcrText ? 'Ocultar texto OCR leído' : 'Ver texto OCR leído'}
                    </button>
                    {showOcrText && (
                      <pre className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-[11px] text-zinc-300 whitespace-pre-wrap max-h-40 overflow-y-auto font-mono">
                        {ocrDebugText}
                      </pre>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setHasDraftReceipt(false);
                      setRecItems([]);
                      setReceiptPreviewUrl(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-300 cursor-pointer"
                  >
                    Descartar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-500/20 cursor-pointer"
                  >
                    Guardar Ticket y Actualizar Presupuesto
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ==================== MODE 2: PAYSLIP / SALARY ==================== */}
      {mode === 'payslip' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Upload PDF/Photo Payslip */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void processPayslipFile(f);
            }}
            className="lg:col-span-5 rounded-2xl border-2 border-dashed border-zinc-800 hover:border-amber-400/50 bg-zinc-900/60 p-6 flex flex-col items-center justify-center text-center gap-3"
          >
            {scanning ? (
              <div className="py-8 flex flex-col items-center gap-2">
                <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                <p className="text-sm font-bold text-white">
                  {scanProgress || 'Leyendo nómina...'}
                </p>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center">
                  <Briefcase className="w-6 h-6 text-amber-400" />
                </div>
                <h3 className="font-bold text-base text-white">
                  Arrastra el PDF o haz foto a tu Nómina
                </h3>
                <p className="text-xs text-zinc-400">
                  Extrae automáticamente Salario Bruto, Neto, retención de IRPF y cotización a la Seguridad Social.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCameraTarget('payslip')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs sm:text-sm cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Foto Nómina
                  </button>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs sm:text-sm cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Subir PDF / Foto</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void processPayslipFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPayCompany('Tech Solutions S.L.');
                      setPayDate(toISODate());
                      setPayMonth(toISODate().slice(0, 7));
                      setPayGross('2450');
                      setPayNet('1938.20');
                      setPayIrpfAmt('355.25');
                      setPayIrpfPct('14.5');
                      setPaySS('156.55');
                      setPayNotes('Nómina mensual');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    Rellenar ejemplo
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Payslip Form */}
          <form
            onSubmit={handleSavePayslip}
            className="lg:col-span-7 rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 space-y-4"
          >
            <h3 className="font-bold text-base text-white">Datos del Salario / Nómina</h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Empresa / Pagador
                </label>
                <input
                  type="text"
                  value={payCompany}
                  onChange={(e) => setPayCompany(e.target.value)}
                  placeholder="Nombre empresa"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Mes devengo
                </label>
                <input
                  type="month"
                  required
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Fecha ingreso banco
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Salario Bruto (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={payGross}
                  onChange={(e) => setPayGross(e.target.value)}
                  placeholder="2450.00"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label className="block text-[11px] font-semibold text-emerald-400 mb-1">
                  Salario Neto / Líquido a percibir (€) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={payNet}
                  onChange={(e) => setPayNet(e.target.value)}
                  placeholder="1938.20"
                  className="w-full rounded-xl bg-zinc-950 border border-emerald-500/50 px-3 py-2 text-sm font-extrabold text-emerald-400 tabular-nums focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  IRPF (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={payIrpfAmt}
                  onChange={(e) => setPayIrpfAmt(e.target.value)}
                  placeholder="355.25"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-amber-300 tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  IRPF (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={payIrpfPct}
                  onChange={(e) => setPayIrpfPct(e.target.value)}
                  placeholder="14.5"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-amber-300 tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Seg. Social (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={paySS}
                  onChange={(e) => setPaySS(e.target.value)}
                  placeholder="156.55"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-sky-300 tabular-nums focus:outline-none"
                />
              </div>
            </div>

            {/* Live Gross Breakdown Bar */}
            {grossNum > 0 && netNum > 0 && (
              <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2">
                <div className="flex justify-between text-[11px] text-zinc-400 tabular-nums">
                  <span>Neto: {((netNum / grossNum) * 100).toFixed(1)}%</span>
                  <span>IRPF: {((irpfNum / grossNum) * 100).toFixed(1)}%</span>
                  <span>SS: {((ssNum / grossNum) * 100).toFixed(1)}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden flex">
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${Math.min(100, (netNum / grossNum) * 100)}%` }}
                  />
                  <div
                    className="bg-amber-400"
                    style={{ width: `${Math.min(100, (irpfNum / grossNum) * 100)}%` }}
                  />
                  <div
                    className="bg-sky-400"
                    style={{ width: `${Math.min(100, (ssNum / grossNum) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Ej. Nómina ordinaria + plus productividad"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-sm transition cursor-pointer"
            >
              Guardar Nómina y Sumar Salario al Mes
            </button>
          </form>
        </div>
      )}

      {/* ==================== MODE 3: QUICK ENTRY ==================== */}
      {mode === 'quick' && (
        <form
          onSubmit={handleSaveQuick}
          className="max-w-xl mx-auto rounded-2xl bg-zinc-900/90 border border-zinc-800 p-5 sm:p-6 space-y-5"
        >
          {/* Type Switcher */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleQuickTypeChange('expense')}
              className={`py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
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
              className={`py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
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
              className={`py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 transition cursor-pointer ${
                qType === 'investment'
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              <span>A Inversión</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Big Amount */}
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

          {/* Category Pills */}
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
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold text-left transition cursor-pointer ${
                        active
                          ? 'bg-zinc-800 border-emerald-500/60 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate">
                        {'shortLabel' in c ? c.shortLabel : c.label}
                      </span>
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
                    : 'Ej. Café y tostada / Gasolina'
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
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-sm transition cursor-pointer"
          >
            Guardar Movimiento
          </button>
        </form>
      )}

      {/* Live WebRTC Camera Modal (PC webcam + Mobile rear/front camera + native fallback) */}
      <CameraModal
        open={cameraTarget !== null}
        title={
          cameraTarget === 'payslip'
            ? 'Fotografiar Nómina'
            : 'Fotografiar Ticket de Compra'
        }
        onClose={() => setCameraTarget(null)}
        onCapture={(file) => {
          if (cameraTarget === 'payslip') {
            void processPayslipFile(file);
          } else {
            void processReceiptFile(file);
          }
        }}
      />
    </div>
  );
};
