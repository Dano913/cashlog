import type { FinanceAppState } from '../types/finance';

const SYNC_PREFIX = 'CASHLOG1:';
const DEFAULT_NETLIFY_ORIGIN = 'https://cashlog-dano.netlify.app';

function getSyncEndpoint(remoteApiBase?: string): string {
  if (remoteApiBase?.trim()) {
    return `${remoteApiBase.trim().replace(/\/$/, '')}/api/sync`;
  }
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('netlify.app')) {
    return '/api/sync';
  }
  return `${DEFAULT_NETLIFY_ORIGIN}/api/sync`;
}

export async function encodeSyncCode(state: FinanceAppState): Promise<string> {
  const safePayload: FinanceAppState = {
    ...state,
    settings: {
      ...state.settings,
      syncKey: undefined,
      geminiApiKey: undefined,
    },
  };
  const json = JSON.stringify(safePayload);
  const bytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      let binary = '';
      for (let i = 0; i < compressed.length; i++) binary += String.fromCharCode(compressed[i]);
      return `${SYNC_PREFIX}GZ:${btoa(binary)}`;
    } catch {
      // Fallback
    }
  }

  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `${SYNC_PREFIX}B64:${btoa(binary)}`;
}

export async function decodeSyncCode(raw: string): Promise<FinanceAppState> {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(SYNC_PREFIX)) {
    const parsed = JSON.parse(trimmed) as FinanceAppState;
    if (!parsed || !Array.isArray(parsed.transactions)) {
      throw new Error('Código o JSON de respaldo no válido.');
    }
    return parsed;
  }

  const body = trimmed.slice(SYNC_PREFIX.length);
  const isGz = body.startsWith('GZ:');
  const b64 = isGz ? body.slice(3) : body.startsWith('B64:') ? body.slice(4) : body;

  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  let jsonText: string;
  if (isGz) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Tu navegador no soporta descompresión gzip.');
    }
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    jsonText = await new Response(ds.readable).text();
  } else {
    jsonText = new TextDecoder().decode(bytes);
  }

  const parsed = JSON.parse(jsonText) as FinanceAppState;
  if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.receipts)) {
    throw new Error('El código no contiene datos válidos de CashLog.');
  }
  return parsed;
}

export async function hashSyncKey(syncKey: string): Promise<string> {
  const normalized = syncKey.trim().toLowerCase();
  const data = new TextEncoder().encode(`cashlog-v1:${normalized}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface CloudSyncResult {
  ok: boolean;
  state?: FinanceAppState;
  notFound?: boolean;
  unavailable?: boolean;
  error?: string;
}

export async function pushCloudSync(
  syncKey: string,
  state: FinanceAppState
): Promise<CloudSyncResult> {
  if (syncKey.trim().length < 6) {
    return { ok: false, error: 'Usa una clave personal de al menos 6 caracteres.' };
  }
  try {
    const hash = await hashSyncKey(syncKey);
    const payload: FinanceAppState = {
      ...state,
      updatedAt: state.updatedAt ?? Date.now(),
      settings: {
        ...state.settings,
        syncKey: undefined,
        geminiApiKey: undefined,
      },
    };
    const res = await fetch(getSyncEndpoint(state.settings.remoteApiBase), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Hash': hash,
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 404) {
      return {
        ok: false,
        unavailable: true,
        error: 'La nube automática se activa al desplegar la app en Netlify.',
      };
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: txt || `Error de servidor (${res.status})` };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      unavailable: true,
      error: 'Sin conexión con el servidor de sincronización.',
    };
  }
}

export async function pullCloudSync(
  syncKey: string,
  remoteApiBase?: string
): Promise<CloudSyncResult> {
  if (syncKey.trim().length < 6) {
    return { ok: false, error: 'Usa una clave personal de al menos 6 caracteres.' };
  }
  try {
    const hash = await hashSyncKey(syncKey);
    const res = await fetch(getSyncEndpoint(remoteApiBase), {
      method: 'GET',
      headers: { 'X-Sync-Hash': hash },
    });

    if (res.status === 404) {
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        return { ok: true, notFound: true };
      }
      return {
        ok: false,
        unavailable: true,
        error: 'La nube automática se activa al desplegar la app en Netlify.',
      };
    }
    if (!res.ok) {
      return { ok: false, error: `Error al descargar (${res.status})` };
    }
    const remote = (await res.json()) as FinanceAppState;
    if (!remote || !Array.isArray(remote.transactions)) {
      return { ok: false, error: 'Los datos remotos no tienen formato válido.' };
    }
    return { ok: true, state: remote };
  } catch {
    return {
      ok: false,
      unavailable: true,
      error: 'Sin conexión con el servidor de sincronización.',
    };
  }
}
