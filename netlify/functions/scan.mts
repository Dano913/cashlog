import { GoogleGenAI } from '@google/genai';
import type { Config, Context } from '@netlify/functions';

interface ScanRequestBody {
  mode: 'receipt' | 'payslip';
  mimeType?: string;
  base64Data?: string;
  rawText?: string;
  todayISO?: string;
}

const RECEIPT_PROMPT = `Analiza este ticket de compra, factura o recibo en español y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta (sin bloques markdown):
{
  "merchant": "Nombre de la tienda o comercio (ej. Mercadona, Lidl, Carrefour, Repsol, Restaurante...)",
  "date": "YYYY-MM-DD (fecha impresa en el ticket; si no aparece usa la fecha de referencia)",
  "total": 0.00,
  "defaultCategory": "supermercado | comer_fuera | vivienda | transporte | hogar | ocio | suscripciones | salud | otros",
  "items": [
    {
      "name": "Nombre limpio y legible del producto (ej. Pechuga de pollo, Leche entera 6x1L)",
      "normalizedName": "nombre genérico corto en minúsculas sin marcas ni pesos variables para comparar precios en el tiempo (ej. pechuga de pollo, leche entera, huevos m, detergente ropa)",
      "quantity": 1,
      "unitPrice": 0.00,
      "totalPrice": 0.00,
      "group": "comida_base | caprichos_bebidas | hogar_limpieza | higiene | otros",
      "isFresh": true,
      "shelfLifeDays": 4
    }
  ]
}
Reglas clave para shelfLifeDays e isFresh:
- isFresh = true SOLO para alimentos perecederos de nevera/frutero: carne fresca o pescado (shelfLifeDays: 3-4), pollo/pavo envasado o ensaladas de bolsa (4-5), fruta/verdura fresca (6-8), embutido/queso fresco (10-14), yogures/huevos (21-25).
- Para arroz, pasta, conservas, aceite, congelados, leche UHT cerrada, snacks, limpieza o higiene: pon "isFresh": false y "shelfLifeDays": null.
- Asegúrate de que totalPrice = quantity * unitPrice aproximado y que los importes sean números decimales con punto.`;

const PAYSLIP_PROMPT = `Analiza esta nómina o recibo de salario en español y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta (sin bloques markdown):
{
  "company": "Nombre de la empresa",
  "date": "YYYY-MM-DD (fecha de abono o último día del mes de la nómina)",
  "month": "YYYY-MM",
  "grossSalary": 0.00,
  "netSalary": 0.00,
  "irpfAmount": 0.00,
  "irpfPercent": 0.0,
  "socialSecurityAmount": 0.00,
  "bonusesAmount": 0.00,
  "notes": "Breve resumen (ej. Nómina mensual ordinaria / Incluye prorrata paga extra)"
}
Reglas:
- grossSalary = Total devengado (Salario Bruto).
- netSalary = Líquido total a percibir (Salario Neto ingresado en banco).
- irpfAmount = Euros retenidos de I.R.P.F.
- irpfPercent = Porcentaje de retención IRPF (ej. 14.5).
- socialSecurityAmount = Suma de aportaciones del trabajador a la Seguridad Social (contingencias comunes + desempleo + formación + MEI).`;

const ALLOWED_ORIGINS = new Set([
  'https://cashlog-dano.netlify.app',
  'https://dano913.github.io',
  'http://127.0.0.1:5175',
  'http://localhost:5175',
  'http://localhost:5173',
]);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://cashlog-dano.netlify.app';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  }

  const hasGateway = Boolean(
    Netlify.env.get('GOOGLE_GEMINI_BASE_URL') || Netlify.env.get('GEMINI_API_KEY')
  );
  if (!hasGateway) {
    return Response.json(
      {
        error:
          'Netlify AI Gateway no activo todavía en este entorno. Despliega una vez en Netlify o añade tu clave Gemini opcional en Ajustes.',
        gatewayInactive: true,
      },
      { status: 503, headers: cors }
    );
  }

  let body: ScanRequestBody;
  try {
    body = (await req.json()) as ScanRequestBody;
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400, headers: cors });
  }

  const { mode, mimeType, base64Data, rawText, todayISO } = body;
  if (mode !== 'receipt' && mode !== 'payslip') {
    return Response.json({ error: 'Modo no válido' }, { status: 400, headers: cors });
  }
  if (!base64Data && !rawText?.trim()) {
    return Response.json({ error: 'Falta imagen, PDF o texto para analizar' }, { status: 400, headers: cors });
  }

  try {
    const genAI = new GoogleGenAI({});
    const systemPrompt = mode === 'receipt' ? RECEIPT_PROMPT : PAYSLIP_PROMPT;
    const dateHint = todayISO ? `\nFecha de referencia actual: ${todayISO}.` : '';

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: systemPrompt + dateHint },
    ];

    if (base64Data && mimeType) {
      parts.push({
        inlineData: {
          mimeType,
          data: base64Data,
        },
      });
    }
    if (rawText?.trim()) {
      parts.push({
        text: `\nTexto extraído del documento:\n${rawText.trim()}`,
      });
    }

    const result = await genAI.models.generateContent({
      model: 'gemini-flash-latest',
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });

    const text = result.text?.trim() ?? '';
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const data = JSON.parse(cleaned) as unknown;

    return Response.json({ ok: true, mode, data }, { status: 200, headers: cors });
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : 'Error al procesar con IA',
      },
      { status: 500, headers: cors }
    );
  }
}

export const config: Config = {
  path: '/api/scan',
};
