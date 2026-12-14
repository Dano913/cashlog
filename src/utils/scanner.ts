import { GoogleGenAI } from '@google/genai';
import type {
  ExpenseCategory,
  GroceryItemGroup,
  ReceiptLineItem,
} from '../types/finance';
import {
  addDaysISO,
  guessGroceryMetadata,
  normalizeProductName,
  toISODate,
  uid,
} from './format';

export interface ParsedReceiptDraft {
  merchant: string;
  date: string;
  total: number;
  defaultCategory: ExpenseCategory;
  items: ReceiptLineItem[];
  sourceEngine: 'gemini-direct' | 'local-ocr' | 'offline-parser' | 'demo';
}

export interface ParsedPayslipDraft {
  company: string;
  date: string;
  month: string;
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  bonusesAmount: number;
  notes: string;
  sourceEngine: 'gemini-direct' | 'local-ocr' | 'offline-parser' | 'demo';
}

const RECEIPT_PROMPT = `Analiza este ticket de compra, factura o recibo en español y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta (sin bloques markdown):
{
  "merchant": "Nombre de la tienda o comercio (ej. Mercadona, Lidl, Carrefour, Repsol...)",
  "date": "YYYY-MM-DD",
  "total": 0.00,
  "defaultCategory": "supermercado | comer_fuera | vivienda | transporte | hogar | ocio | suscripciones | salud | otros",
  "items": [
    {
      "name": "Nombre limpio del producto",
      "normalizedName": "nombre genérico corto en minúsculas sin marcas ni pesos variables",
      "quantity": 1,
      "unitPrice": 0.00,
      "totalPrice": 0.00,
      "group": "comida_base | caprichos_bebidas | hogar_limpieza | higiene | otros",
      "isFresh": true,
      "shelfLifeDays": 4
    }
  ]
}
Reglas:
- isFresh = true SOLO para alimentos perecederos de nevera/frutero: carne fresca/pescado (3-4), pollo/pavo/ensalada bolsa (4-5), fruta/verdura fresca (6-8), embutido/queso fresco (10-14), yogures/huevos (21-25).
- Arroz, pasta, conservas, aceite, leche UHT cerrada, congelados, snacks, limpieza o higiene: "isFresh": false y "shelfLifeDays": null.`;

const PAYSLIP_PROMPT = `Analiza esta nómina o recibo de salario en español y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta (sin bloques markdown):
{
  "company": "Nombre de la empresa",
  "date": "YYYY-MM-DD",
  "month": "YYYY-MM",
  "grossSalary": 0.00,
  "netSalary": 0.00,
  "irpfAmount": 0.00,
  "irpfPercent": 0.0,
  "socialSecurityAmount": 0.00,
  "bonusesAmount": 0.00,
  "notes": "Resumen breve de la nómina"
}`;

/** Compresses large photos client-side so camera images upload fast & stay well under 4 MB */
export async function prepareFileForScan(
  file: File
): Promise<{ mimeType: string; base64Data: string; previewUrl: string | null }> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return {
      mimeType: 'application/pdf',
      base64Data: btoa(binary),
      previewUrl: null,
    };
  }

  // Image: resize to max 1700px for crisp OCR and fast upload
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => {
        const comma = dataUrl.indexOf(',');
        resolve({
          mimeType: file.type || 'image/jpeg',
          base64Data: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
          previewUrl: dataUrl,
        });
      };
      img.onload = () => {
        const maxDim = 1700;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const comma = dataUrl.indexOf(',');
          resolve({
            mimeType: file.type || 'image/jpeg',
            base64Data: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
            previewUrl: dataUrl,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);
        const comma = compressedUrl.indexOf(',');
        resolve({
          mimeType: 'image/jpeg',
          base64Data: comma >= 0 ? compressedUrl.slice(comma + 1) : compressedUrl,
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Creates a high-contrast grayscale copy of a photo to improve paper-receipt OCR accuracy */
async function preprocessImageForOCR(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      // Convert to grayscale and boost contrast for thermal receipt ink
      const contrast = 1.45;
      const intercept = 128 * (1 - contrast);
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const v = Math.max(0, Math.min(255, lum * contrast + intercept));
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
      }
      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.src = dataUrl;
  });
}

/** Lazy-loads Tesseract.js Spanish OCR for camera photos when no Gemini key is configured */
export async function extractImageTextOCR(
  imageSource: string | File,
  onProgress?: (msg: string) => void
): Promise<string> {
  onProgress?.('Iniciando motor OCR en español...');
  const { createWorker } = await import('tesseract.js');
  const source =
    typeof imageSource === 'string' && imageSource.startsWith('data:image/')
      ? await preprocessImageForOCR(imageSource)
      : imageSource;

  const worker = await createWorker('spa', 1, {
    logger: (m) => {
      if (!onProgress) return;
      const pct = Math.round((m.progress ?? 0) * 100);
      if (m.status === 'loading tesseract core') {
        onProgress(`Cargando motor OCR (${pct}%)...`);
      } else if (m.status === 'loading language traineddata') {
        onProgress(`Descargando diccionario español (${pct}%)...`);
      } else if (m.status === 'recognizing text') {
        onProgress(`Leyendo texto del ticket (${pct}%)...`);
      }
    },
  });

  try {
    const ret = await worker.recognize(source);
    return ret.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

/** Lazy-loads pdfjs-dist only when parsing a digital PDF locally */
export async function extractPdfTextOffline(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const lines: string[] = [];

  for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let currentLine = '';

    for (const item of content.items) {
      if ('str' in item) {
        const y = Math.round(item.transform[5] ?? 0);
        if (lastY !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = item.str;
        } else {
          currentLine += (currentLine ? ' ' : '') + item.str;
        }
        lastY = y;
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
  }

  return lines.join('\n');
}

function parseSpanishNumber(raw: string): number {
  const cleaned = raw.replace(/[€\s]/g, '').trim();
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // 1.850,40 -> 1850.40
    return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return Number(cleaned.replace(',', '.')) || 0;
}

function detectDateISO(text: string, fallbackISO: string): string {
  // DD/MM/YYYY or DD-MM-YYYY
  const m1 = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (m1) {
    const d = m1[1].padStart(2, '0');
    const m = m1[2].padStart(2, '0');
    const y = m1[3];
    return `${y}-${m}-${d}`;
  }
  const m2 = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (m2) return m2[0];
  return fallbackISO;
}

export function parseReceiptTextOffline(
  rawText: string,
  todayISO = toISODate()
): ParsedReceiptDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const knownMerchants = [
    'Mercadona',
    'Lidl',
    'Carrefour',
    'Consum',
    'Alcampo',
    'Dia',
    'Aldi',
    'Eroski',
    'El Corte Inglés',
    'Ahorramas',
    'Bonpreu',
    'Repsol',
    'Cepsa',
    'Amazon',
  ];
  let merchant = 'Supermercado';
  for (const km of knownMerchants) {
    if (rawText.toLowerCase().includes(km.toLowerCase())) {
      merchant = km;
      break;
    }
  }
  if (merchant === 'Supermercado' && lines[0] && lines[0].length < 36) {
    merchant = lines[0];
  }

  const date = detectDateISO(rawText, todayISO);
  const items: ReceiptLineItem[] = [];
  let explicitTotal = 0;

  const ignoreRe =
    /\b(total|subtotal|iva|base imponible|tarjeta|efectivo|cambio|entregado|iva incluido|factura simplificada|telefono|nif|cif)\b/i;

  for (const line of lines) {
    const totalMatch = line.match(
      /\b(?:total|importe|a\s*pagar)(?:\s*\(€\)|\s*eur|\s*a\s*pagar)?\s*[:\s]*(\d{1,4}[.,]\d{2})\b/i
    );
    if (totalMatch) {
      const val = parseSpanishNumber(totalMatch[1]);
      if (val > explicitTotal) explicitTotal = val;
      continue;
    }
    if (ignoreRe.test(line)) continue;

    // Pattern A (Mercadona / Lidl / Carrefour style, tolerating trailing tax letter A/B or €):
    // "2 PECHUGA POLLO 4,50 9,00" or "1 LECHE ENTERA 1,15 A"
    const mMercadona = line.match(
      /^(\d+)\s+([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9.,/%+\-\s]{3,48}?)\s+(?:(\d+[.,]\d{2})\s+)?(\d+[.,]\d{2})\s*(?:€|EUR|[A-Z])?$/
    );
    if (mMercadona) {
      const qty = Math.max(1, Number(mMercadona[1]) || 1);
      const name = mMercadona[2].trim();
      const totalPrice = parseSpanishNumber(mMercadona[4]);
      const unitPrice = mMercadona[3]
        ? parseSpanishNumber(mMercadona[3])
        : Number((totalPrice / qty).toFixed(2));
      if (totalPrice > 0 && totalPrice < 600) {
        const meta = guessGroceryMetadata(name);
        items.push({
          id: uid('item'),
          name,
          normalizedName: normalizeProductName(name) || name.toLowerCase(),
          quantity: qty,
          unitPrice,
          totalPrice,
          group: meta.group,
          isFresh: meta.isFresh,
          shelfLifeDays: meta.shelfLifeDays,
          estimatedExpiryDate:
            meta.isFresh && meta.shelfLifeDays ? addDaysISO(date, meta.shelfLifeDays) : undefined,
          pantryStatus: meta.isFresh ? 'fresh' : undefined,
        });
        continue;
      }
    }

    // Pattern B: "PRODUCTO .... 3,45" (with optional trailing tax code A/B or €)
    const mGeneric = line.match(
      /^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9.,/%+\-\s]{2,48}?)\s+(?:[xX](\d+)\s+)?(\d+[.,]\d{2})\s*(?:€|EUR|[A-Z])?$/
    );
    if (mGeneric) {
      const name = mGeneric[1].trim();
      const qty = Math.max(1, Number(mGeneric[2]) || 1);
      const totalPrice = parseSpanishNumber(mGeneric[3]);
      if (totalPrice > 0 && totalPrice < 600) {
        const meta = guessGroceryMetadata(name);
        items.push({
          id: uid('item'),
          name,
          normalizedName: normalizeProductName(name) || name.toLowerCase(),
          quantity: qty,
          unitPrice: Number((totalPrice / qty).toFixed(2)),
          totalPrice,
          group: meta.group,
          isFresh: meta.isFresh,
          shelfLifeDays: meta.shelfLifeDays,
          estimatedExpiryDate:
            meta.isFresh && meta.shelfLifeDays ? addDaysISO(date, meta.shelfLifeDays) : undefined,
          pantryStatus: meta.isFresh ? 'fresh' : undefined,
        });
      }
    }
  }

  const itemsSum = Number(items.reduce((acc, it) => acc + it.totalPrice, 0).toFixed(2));
  const total = explicitTotal > 0 ? explicitTotal : itemsSum;

  const defaultCategory: ExpenseCategory = /repsol|cepsa|galp|bp/i.test(merchant)
    ? 'transporte'
    : /restaurante|bar|cafe|burger|pizza/i.test(merchant)
    ? 'comer_fuera'
    : 'supermercado';

  return {
    merchant,
    date,
    total,
    defaultCategory,
    items,
    sourceEngine: 'offline-parser',
  };
}

export function parsePayslipTextOffline(
  rawText: string,
  todayISO = toISODate()
): ParsedPayslipDraft {
  const date = detectDateISO(rawText, todayISO);
  const month = date.slice(0, 7);

  const grossMatch =
    rawText.match(/total\s+devengado[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/bruto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);

  const netMatch =
    rawText.match(/l[ií]quido\s+(?:total\s+)?a\s+percibir[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/neto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);

  const irpfPctMatch = rawText.match(/i\.?r\.?p\.?f\.?[^\d%]{0,25}(\d{1,2}(?:[.,]\d{1,2})?)\s*%/i);
  const irpfAmtMatch = rawText.match(
    /i\.?r\.?p\.?f\.?(?:[^\d\n]{0,30}\d{1,2}(?:[.,]\d{1,2})?\s*%)?[^\d\n]{0,25}(\d{2,4}[.,]\d{2})/i
  );
  const ssMatch = rawText.match(
    /(?:aportaci[oó]n\s+trabajador|seguridad\s+social|contingencias\s+comunes)[^\d\n]{0,35}(\d{2,4}[.,]\d{2})/i
  );

  const grossSalary = grossMatch ? parseSpanishNumber(grossMatch[1]) : 0;
  const netSalary = netMatch ? parseSpanishNumber(netMatch[1]) : 0;
  const irpfPercent = irpfPctMatch ? parseSpanishNumber(irpfPctMatch[1]) : 0;
  const irpfAmount = irpfAmtMatch
    ? parseSpanishNumber(irpfAmtMatch[1])
    : grossSalary > 0 && irpfPercent > 0
    ? Number(((grossSalary * irpfPercent) / 100).toFixed(2))
    : 0;
  const socialSecurityAmount = ssMatch
    ? parseSpanishNumber(ssMatch[1])
    : grossSalary > 0 && netSalary > 0 && grossSalary > netSalary + irpfAmount
    ? Number((grossSalary - netSalary - irpfAmount).toFixed(2))
    : 0;

  const firstLine = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 3 && !/n[oó]mina|recibo|periodo/i.test(l));

  return {
    company: firstLine?.slice(0, 40) || 'Mi Empresa',
    date,
    month,
    grossSalary,
    netSalary,
    irpfAmount,
    irpfPercent,
    socialSecurityAmount,
    bonusesAmount: 0,
    notes: 'Nómina extraída del documento',
    sourceEngine: 'offline-parser',
  };
}

function hydrateReceiptResponse(
  raw: Record<string, unknown>,
  todayISO: string,
  sourceEngine: ParsedReceiptDraft['sourceEngine']
): ParsedReceiptDraft {
  const merchant = typeof raw.merchant === 'string' && raw.merchant.trim() ? raw.merchant.trim() : 'Comercio';
  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayISO;

  const validCats: ExpenseCategory[] = [
    'supermercado',
    'comer_fuera',
    'vivienda',
    'transporte',
    'hogar',
    'ocio',
    'suscripciones',
    'salud',
    'otros',
  ];
  const defaultCategory: ExpenseCategory = validCats.includes(raw.defaultCategory as ExpenseCategory)
    ? (raw.defaultCategory as ExpenseCategory)
    : 'supermercado';

  const validGroups: GroceryItemGroup[] = [
    'comida_base',
    'caprichos_bebidas',
    'hogar_limpieza',
    'higiene',
    'otros',
  ];

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: ReceiptLineItem[] = rawItems.map((entry) => {
    const it = (entry ?? {}) as Record<string, unknown>;
    const name = typeof it.name === 'string' && it.name.trim() ? it.name.trim() : 'Producto';
    const quantity = Math.max(0.01, Number(it.quantity) || 1);
    const totalPrice = Math.max(0, Number(it.totalPrice) || Number(it.unitPrice) || 0);
    const unitPrice =
      Number(it.unitPrice) > 0 ? Number(it.unitPrice) : Number((totalPrice / quantity).toFixed(2));
    const fallbackMeta = guessGroceryMetadata(name);
    const group: GroceryItemGroup = validGroups.includes(it.group as GroceryItemGroup)
      ? (it.group as GroceryItemGroup)
      : fallbackMeta.group;
    const isFresh = typeof it.isFresh === 'boolean' ? it.isFresh : fallbackMeta.isFresh;
    const shelfLifeDays =
      isFresh && Number(it.shelfLifeDays) > 0
        ? Math.round(Number(it.shelfLifeDays))
        : fallbackMeta.shelfLifeDays;

    return {
      id: uid('item'),
      name,
      normalizedName:
        typeof it.normalizedName === 'string' && it.normalizedName.trim()
          ? normalizeProductName(it.normalizedName)
          : normalizeProductName(name) || name.toLowerCase(),
      quantity,
      unitPrice,
      totalPrice,
      group,
      isFresh,
      shelfLifeDays,
      estimatedExpiryDate:
        isFresh && shelfLifeDays ? addDaysISO(date, shelfLifeDays) : undefined,
      pantryStatus: isFresh ? 'fresh' : undefined,
    };
  });

  const sum = Number(items.reduce((acc, i) => acc + i.totalPrice, 0).toFixed(2));
  const total = Number(raw.total) > 0 ? Number(raw.total) : sum;

  return {
    merchant,
    date,
    total,
    defaultCategory,
    items,
    sourceEngine,
  };
}

function hydratePayslipResponse(
  raw: Record<string, unknown>,
  todayISO: string,
  sourceEngine: ParsedPayslipDraft['sourceEngine']
): ParsedPayslipDraft {
  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayISO;
  const month =
    typeof raw.month === 'string' && /^\d{4}-\d{2}$/.test(raw.month) ? raw.month : date.slice(0, 7);

  return {
    company: typeof raw.company === 'string' && raw.company.trim() ? raw.company.trim() : 'Empresa',
    date,
    month,
    grossSalary: Math.max(0, Number(raw.grossSalary) || 0),
    netSalary: Math.max(0, Number(raw.netSalary) || 0),
    irpfAmount: Math.max(0, Number(raw.irpfAmount) || 0),
    irpfPercent: Math.max(0, Number(raw.irpfPercent) || 0),
    socialSecurityAmount: Math.max(0, Number(raw.socialSecurityAmount) || 0),
    bonusesAmount: Math.max(0, Number(raw.bonusesAmount) || 0),
    notes: typeof raw.notes === 'string' ? raw.notes : 'Nómina mensual',
    sourceEngine,
  };
}

export async function analyzeReceiptInput(params: {
  file?: File | null;
  rawText?: string;
  geminiApiKey?: string;
  onProgress?: (status: string) => void;
}): Promise<{
  draft: ParsedReceiptDraft;
  previewUrl: string | null;
  rawExtractedText?: string;
  warning?: string;
}> {
  const todayISO = toISODate();
  let mimeType: string | undefined;
  let base64Data: string | undefined;
  let previewUrl: string | null = null;
  let extractedText = params.rawText?.trim() ?? '';

  if (params.file) {
    params.onProgress?.('Preparando imagen / documento...');
    const prep = await prepareFileForScan(params.file);
    mimeType = prep.mimeType;
    base64Data = prep.base64Data;
    previewUrl = prep.previewUrl;

    if (mimeType === 'application/pdf' && !extractedText) {
      params.onProgress?.('Extrayendo texto del PDF...');
      try {
        extractedText = await extractPdfTextOffline(params.file);
      } catch {
        // Multimodal AI will read scanned PDF bytes directly
      }
    }
  }

  // 1. Direct Gemini multimodal AI (if user configured optional local Gemini API key)
  if (params.geminiApiKey?.trim()) {
    params.onProgress?.('Analizando con Gemini IA multimodal...');
    const genAI = new GoogleGenAI({ apiKey: params.geminiApiKey.trim() });
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: `${RECEIPT_PROMPT}\nFecha actual: ${todayISO}` },
    ];
    if (base64Data && mimeType) {
      parts.push({ inlineData: { mimeType, data: base64Data } });
    }
    if (extractedText) {
      parts.push({ text: `\nTexto extraído:\n${extractedText}` });
    }
    const result = await genAI.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }],
      config: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const cleaned = (result.text ?? '')
      .replace(/^```json\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    return {
      draft: hydrateReceiptResponse(parsed, todayISO, 'gemini-direct'),
      previewUrl,
      rawExtractedText: extractedText || undefined,
    };
  }

  // 2. Local Spanish OCR for camera photos / images
  if (!extractedText && (previewUrl || params.file) && mimeType?.startsWith('image/')) {
    try {
      const ocrText = await extractImageTextOCR(previewUrl ?? params.file!, params.onProgress);
      if (ocrText.trim()) {
        const parsed = parseReceiptTextOffline(ocrText, todayISO);
        return {
          draft: { ...parsed, sourceEngine: 'local-ocr' },
          previewUrl,
          rawExtractedText: ocrText,
          warning:
            parsed.items.length === 0
              ? 'OCR completado, pero el ticket tenía poco contraste para detectar líneas automáticas. Puedes revisar el texto leído, editar las líneas o añadir tu clave Gemini gratuita en Ajustes.'
              : undefined,
        };
      }
    } catch (err) {
      return {
        draft: {
          merchant: '',
          date: todayISO,
          total: 0,
          defaultCategory: 'supermercado',
          items: [],
          sourceEngine: 'local-ocr',
        },
        previewUrl,
        warning: `No se pudo cargar el motor OCR local (${
          err instanceof Error ? err.message : 'error de red'
        }). Comprueba tu conexión o añade una clave Gemini en Ajustes.`,
      };
    }
  }

  // 3. Offline parser (digital PDFs / pasted receipt text)
  if (extractedText) {
    return {
      draft: parseReceiptTextOffline(extractedText, todayISO),
      previewUrl,
      rawExtractedText: extractedText,
    };
  }

  // 4. Fallback editable template next to image preview
  return {
    draft: {
      merchant: '',
      date: todayISO,
      total: 0,
      defaultCategory: 'supermercado',
      items: [],
      sourceEngine: 'offline-parser',
    },
    previewUrl,
    warning:
      'No se detectó texto nítido en la imagen. Puedes rellenar las líneas viendo el ticket al lado o pegar una clave gratuita de Gemini en Ajustes para lectura IA.',
  };
}

export async function analyzePayslipInput(params: {
  file?: File | null;
  rawText?: string;
  geminiApiKey?: string;
  onProgress?: (status: string) => void;
}): Promise<{ draft: ParsedPayslipDraft; previewUrl: string | null; warning?: string }> {
  const todayISO = toISODate();
  let mimeType: string | undefined;
  let base64Data: string | undefined;
  let previewUrl: string | null = null;
  let extractedText = params.rawText?.trim() ?? '';

  if (params.file) {
    params.onProgress?.('Preparando documento de nómina...');
    const prep = await prepareFileForScan(params.file);
    mimeType = prep.mimeType;
    base64Data = prep.base64Data;
    previewUrl = prep.previewUrl;

    if (mimeType === 'application/pdf' && !extractedText) {
      params.onProgress?.('Extrayendo texto de la nómina PDF...');
      try {
        extractedText = await extractPdfTextOffline(params.file);
      } catch {
        // Fallback to multimodal
      }
    }
  }

  // 1. Optional client Gemini API key
  if (params.geminiApiKey?.trim()) {
    params.onProgress?.('Analizando nómina con Gemini IA...');
    const genAI = new GoogleGenAI({ apiKey: params.geminiApiKey.trim() });
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: `${PAYSLIP_PROMPT}\nFecha actual: ${todayISO}` },
    ];
    if (base64Data && mimeType) {
      parts.push({ inlineData: { mimeType, data: base64Data } });
    }
    if (extractedText) {
      parts.push({ text: `\nTexto extraído:\n${extractedText}` });
    }
    const result = await genAI.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }],
      config: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const cleaned = (result.text ?? '')
      .replace(/^```json\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    return {
      draft: hydratePayslipResponse(parsed, todayISO, 'gemini-direct'),
      previewUrl,
    };
  }

  // 2. Local Spanish OCR for payslip photos
  if (!extractedText && (previewUrl || params.file) && mimeType?.startsWith('image/')) {
    try {
      const ocrText = await extractImageTextOCR(previewUrl ?? params.file!, params.onProgress);
      if (ocrText.trim()) {
        const parsed = parsePayslipTextOffline(ocrText, todayISO);
        return {
          draft: { ...parsed, sourceEngine: 'local-ocr' },
          previewUrl,
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Offline PDF/text parser
  if (extractedText) {
    return {
      draft: parsePayslipTextOffline(extractedText, todayISO),
      previewUrl,
    };
  }

  return {
    draft: {
      company: '',
      date: todayISO,
      month: todayISO.slice(0, 7),
      grossSalary: 0,
      netSalary: 0,
      irpfAmount: 0,
      irpfPercent: 0,
      socialSecurityAmount: 0,
      bonusesAmount: 0,
      notes: '',
      sourceEngine: 'offline-parser',
    },
    previewUrl,
    warning:
      'Con PDFs digitales o fotos nítidas la lectura es automática. Si la foto es borrosa, puedes añadir tu clave gratuita de Gemini en Ajustes.',
  };
}
