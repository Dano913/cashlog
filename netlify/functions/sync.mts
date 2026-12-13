import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

const MAX_BYTES = 3 * 1024 * 1024; // 3 MB cap
const HASH_RE = /^[a-f0-9]{64}$/;

export default async function handler(req: Request, _context: Context): Promise<Response> {
  const hash = req.headers.get('x-sync-hash') ?? '';
  if (!HASH_RE.test(hash)) {
    return Response.json({ error: 'Invalid sync hash' }, { status: 400 });
  }

  const store = getStore({ name: 'cashlog-sync', consistency: 'strong' });
  const blobKey = `user_${hash}`;

  if (req.method === 'GET') {
    const raw = await store.get(blobKey, { type: 'text' });
    if (raw === null) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }
    return new Response(raw, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (req.method === 'PUT') {
    const text = await req.text();
    if (!text || text.length > MAX_BYTES) {
      return Response.json({ error: 'Payload too large or empty' }, { status: 413 });
    }
    try {
      const parsed = JSON.parse(text) as { transactions?: unknown; receipts?: unknown };
      if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.receipts)) {
        return Response.json({ error: 'Invalid CashLog state' }, { status: 400 });
      }
    } catch {
      return Response.json({ error: 'Malformed JSON' }, { status: 400 });
    }

    await store.set(blobKey, text);
    return Response.json({ ok: true, savedAt: Date.now() });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405 });
}

export const config: Config = {
  path: '/api/sync',
};
