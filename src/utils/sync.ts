import type { FinanceAppState } from '../types/finance';

const SYNC_PREFIX = 'CASHLOG1:';
const PAIR_PREFIX = 'CASHLOGPAIR:';
const GIST_FILENAME = 'cashlog_finance_sync.json';

function sanitizeStateForRemote(state: FinanceAppState): FinanceAppState {
  return {
    ...state,
    updatedAt: state.updatedAt ?? Date.now(),
    settings: {
      ...state.settings,
      githubToken: undefined,
      geminiApiKey: undefined,
    },
  };
}

/** Encodes { token, gistId } into a 1-paste pairing code (like DAW2SYNC: in dawFP-tracker) */
export function encodeGistPairingCode(token: string, gistId: string): string {
  const payload = JSON.stringify({ t: token.trim(), g: gistId.trim() });
  return `${PAIR_PREFIX}${btoa(payload)}`;
}

export function decodeGistPairingCode(raw: string): { token: string; gistId: string } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(PAIR_PREFIX)) {
    throw new Error('El código de vinculación debe empezar por CASHLOGPAIR:');
  }
  const decoded = JSON.parse(atob(trimmed.slice(PAIR_PREFIX.length))) as {
    t?: string;
    g?: string;
  };
  if (!decoded.t || !decoded.g) {
    throw new Error('Código de vinculación incompleto.');
  }
  return { token: decoded.t, gistId: decoded.g };
}

/** Smart 2-way merge between PC and Mobile states without losing transactions from either device */
export function mergeFinanceStates(
  local: FinanceAppState,
  remote: FinanceAppState
): FinanceAppState {
  const preferLocal = (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0);
  const deletedSet = new Set([
    ...(remote.deletedIds ?? []),
    ...(local.deletedIds ?? []),
  ]);

  function mergeById<T extends { id: string; isDemo?: boolean }>(
    lArr: T[],
    rArr: T[],
    clearDemo: boolean
  ): T[] {
    const map = new Map<string, T>();
    const first = preferLocal ? rArr : lArr;
    const second = preferLocal ? lArr : rArr;
    for (const item of first) {
      if (!item?.id || deletedSet.has(item.id)) continue;
      if (clearDemo && item.isDemo) continue;
      map.set(item.id, item);
    }
    for (const item of second) {
      if (!item?.id || deletedSet.has(item.id)) continue;
      if (clearDemo && item.isDemo) continue;
      map.set(item.id, item);
    }
    return Array.from(map.values());
  }

  const demoCleared = local.hasDemoData === false || remote.hasDemoData === false;
  const newer = preferLocal ? local : remote;
  const older = preferLocal ? remote : local;

  return {
    version: 1,
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0, Date.now()),
    hasDemoData: !demoCleared,
    deletedIds: Array.from(deletedSet).slice(-500),
    transactions: mergeById(local.transactions, remote.transactions, demoCleared),
    receipts: mergeById(local.receipts, remote.receipts, demoCleared),
    payslips: mergeById(local.payslips, remote.payslips, demoCleared),
    recurring: mergeById(local.recurring, remote.recurring, demoCleared),
    budgets: { ...older.budgets, ...newer.budgets },
    settings: {
      ...older.settings,
      ...newer.settings,
      githubToken: local.settings.githubToken,
      gistId: local.settings.gistId || remote.settings.gistId,
      geminiApiKey: local.settings.geminiApiKey,
    },
  };
}

export async function encodeSyncCode(state: FinanceAppState): Promise<string> {
  const safePayload = sanitizeStateForRemote(state);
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

export interface GistSyncResult {
  ok: boolean;
  state?: FinanceAppState;
  gistId?: string;
  error?: string;
}

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
}

/** Creates a brand-new private (secret) GitHub Gist if user doesn't have a gistId yet */
export async function createPrivateGist(
  token: string,
  state: FinanceAppState
): Promise<GistSyncResult> {
  try {
    const safe = sanitizeStateForRemote(state);
    const res = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: ghHeaders(token),
      body: JSON.stringify({
        description: 'CashLog — Sincronización privada de Finanzas y Tickets (PC ↔ Móvil)',
        public: false,
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(safe, null, 2),
          },
        },
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        error:
          res.status === 401
            ? 'Token de GitHub inválido o sin permiso "gist".'
            : `Error de GitHub al crear Gist (${res.status}).`,
      };
    }

    const data = (await res.json()) as { id?: string };
    if (!data.id) {
      return { ok: false, error: 'GitHub no devolvió un ID de Gist válido.' };
    }
    return { ok: true, gistId: data.id };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub API.' };
  }
}

export async function pushGistSync(
  token: string,
  gistId: string,
  state: FinanceAppState
): Promise<GistSyncResult> {
  if (!token.trim()) {
    return { ok: false, error: 'Introduce tu token de GitHub con permiso "gist".' };
  }
  if (!gistId.trim()) {
    return createPrivateGist(token, state);
  }

  try {
    const safe = sanitizeStateForRemote({ ...state, settings: { ...state.settings, gistId } });
    const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
      method: 'PATCH',
      headers: ghHeaders(token),
      body: JSON.stringify({
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(safe, null, 2),
          },
        },
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        error:
          res.status === 404
            ? 'Gist no encontrado. Borra el Gist ID para crear uno nuevo automáticamente.'
            : res.status === 401
            ? 'Token de GitHub inválido o caducado.'
            : `Error al guardar en GitHub Gist (${res.status}).`,
      };
    }

    return { ok: true, gistId: gistId.trim() };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }
}

export async function pullGistSync(token: string, gistId: string): Promise<GistSyncResult> {
  if (!token.trim() || !gistId.trim()) {
    return { ok: false, error: 'Configura tu Token de GitHub y Gist ID primero.' };
  }

  try {
    const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
      method: 'GET',
      headers: ghHeaders(token),
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        ok: false,
        error:
          res.status === 404
            ? 'Gist no encontrado en GitHub.'
            : `Error al leer GitHub Gist (${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      files?: Record<string, { content?: string }>;
    };
    const fileObj =
      data.files?.[GIST_FILENAME] ?? Object.values(data.files ?? {})[0];
    if (!fileObj?.content) {
      return { ok: false, error: 'El Gist está vacío.' };
    }

    const remote = JSON.parse(fileObj.content) as FinanceAppState;
    if (!remote || !Array.isArray(remote.transactions)) {
      return { ok: false, error: 'El contenido del Gist no tiene formato CashLog.' };
    }
    return { ok: true, state: remote, gistId: gistId.trim() };
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }
}
