import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const MAX_BYTES = 3 * 1024 * 1024; // 3 MB cap
const HASH_RE = /^[a-f0-9]{64}$/;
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
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Hash',
    Vary: 'Origin',
  };
}

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const hash = req.headers.get('x-sync-hash') ?? '';
  if (!HASH_RE.test(hash)) {
    return Response.json({ error: 'Invalid sync hash' }, { status: 400, headers: cors });
  }

  const store = getStore({ name: 'cashlog-sync', consistency: 'strong' });
  const blobKey = `user_${hash}`;

  if (req.method === 'GET') {
    const raw = await store.get(blobKey, { type: 'text' });
    if (raw === null) {
      return Response.json({ error: 'Not found' }, { status: 404, headers: cors });
    }
    return new Response(raw, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (req.method === 'PUT') {
    const text = await req.text();
    if (!text || text.length > MAX_BYTES) {
      return Response.json({ error: 'Payload too large or empty' }, { status: 413, headers: cors });
    }
    try {
      const parsed = JSON.parse(text) as { transactions?: unknown; receipts?: unknown };
      if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.receipts)) {
        return Response.json({ error: 'Invalid CashLog state' }, { status: 400, headers: cors });
      }
    } catch {
      return Response.json({ error: 'Malformed JSON' }, { status: 400, headers: cors });
    }

    await store.set(blobKey, text);
    return Response.json({ ok: true, savedAt: Date.now() }, { status: 200, headers: cors });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
}

export const config: Config = {
  path: '/api/sync',
};
