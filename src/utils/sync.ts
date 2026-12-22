import type {
  ExternalShiftsData,
  ExternalTicketsData,
  FinanceAppState,
} from '../types/finance';
import {
  SYNC_SCHEMA_VERSION,
  assertSupportedSchemaVersion,
  decodePairingCodeAny,
  decryptRemoteJson,
  encodePairingCodeV2,
  serializeEncryptedJson,
  type DecodedPairingCode,
} from './syncCrypto';

const SYNC_PREFIX = 'CASHLOG1:';
const PAIR_PREFIX = 'CASHLOGPAIR:';
export const FINANCE_GIST_FILENAME = 'cashlog_finance_sync.json';
export const TICKETS_GIST_FILENAME = 'tickets_compra.json';
export const SHIFTS_GIST_FILENAME = 'turnos_nominas.json';

function sanitizeStateForRemote(
  state: FinanceAppState
): FinanceAppState & { schemaVersion: number } {
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    version: 2,
    updatedAt: state.updatedAt ?? Date.now(),
    hasDemoData: state.hasDemoData,
    deletedIds: state.deletedIds,
    transactions: state.transactions,
    payslips: state.payslips,
    recurring: state.recurring,
    budgets: state.budgets,
    settings: {
      ...state.settings,
      githubToken: undefined,
    },
    // connectedModules are read from their own Gist files, never duplicated inside cashlog_finance_sync.json
    connectedModules: undefined,
  };
}

/** El código v2 solo transfiere el Gist ID (nunca el token ni la frase). */
export function encodeGistPairingCode(gistId: string): string {
  return encodePairingCodeV2(PAIR_PREFIX, gistId);
}

export function decodeGistPairingCode(raw: string): DecodedPairingCode {
  return decodePairingCodeAny(raw);
}

export function mergeFinanceStates(
  local: FinanceAppState,
  remote: FinanceAppState,
  connectedModules?: { tickets?: ExternalTicketsData | null; shifts?: ExternalShiftsData | null }
): FinanceAppState {
  const preferLocal = (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0);
  const deletedSet = new Set([...(remote.deletedIds ?? []), ...(local.deletedIds ?? [])]);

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
    version: 2,
    updatedAt: Math.max(local.updatedAt ?? 0, remote.updatedAt ?? 0, Date.now()),
    hasDemoData: !demoCleared,
    deletedIds: Array.from(deletedSet).slice(-500),
    transactions: mergeById(local.transactions, remote.transactions, demoCleared),
    payslips: mergeById(local.payslips, remote.payslips, demoCleared),
    recurring: mergeById(local.recurring, remote.recurring, demoCleared),
    budgets: { ...older.budgets, ...newer.budgets },
    settings: {
      ...older.settings,
      ...newer.settings,
      githubToken: local.settings.githubToken,
      gistId: local.settings.gistId || remote.settings.gistId,
    },
    connectedModules: connectedModules ?? local.connectedModules,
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
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    jsonText = await new Response(ds.readable).text();
  } else {
    jsonText = new TextDecoder().decode(bytes);
  }

  const parsed = JSON.parse(jsonText) as FinanceAppState;
  if (!parsed || !Array.isArray(parsed.transactions)) {
    throw new Error('El código no contiene datos válidos de CashLog.');
  }
  return parsed;
}

export interface GistSyncResult {
  ok: boolean;
  state?: FinanceAppState;
  connectedModules?: {
    tickets?: ExternalTicketsData | null;
    shifts?: ExternalShiftsData | null;
  };
  notInitialized?: boolean;
  legacyPlaintext?: boolean;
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

export async function pushGistSync(
  token: string,
  gistId: string,
  state: FinanceAppState,
  passphrase: string
): Promise<GistSyncResult> {
  if (!token.trim()) {
    return { ok: false, error: 'Introduce tu token de GitHub con permiso "gist".' };
  }
  if (!passphrase.trim()) {
    return { ok: false, error: 'Configura la frase de cifrado de sincronización en Ajustes.' };
  }

  const safe = sanitizeStateForRemote({ ...state, settings: { ...state.settings, gistId } });

  let content: string;
  try {
    content = await serializeEncryptedJson(safe, passphrase);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo cifrar el contenido.',
    };
  }

  if (!gistId.trim()) {
    try {
      const res = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: ghHeaders(token),
        body: JSON.stringify({
          description: 'Ecosistema Personal — Datos privados cifrados (Velt + Cesto + Leson)',
          public: false,
          files: {
            [FINANCE_GIST_FILENAME]: { content },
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
      if (!data.id) return { ok: false, error: 'GitHub no devolvió Gist ID.' };
      return { ok: true, gistId: data.id };
    } catch {
      return { ok: false, error: 'Sin conexión con GitHub API.' };
    }
  }

  try {
    const res = await fetch(`https://api.github.com/gists/${gistId.trim()}`, {
      method: 'PATCH',
      headers: ghHeaders(token),
      body: JSON.stringify({
        files: {
          [FINANCE_GIST_FILENAME]: { content },
        },
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        error:
          res.status === 404
            ? 'Gist no encontrado.'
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

/**
 * Pulls cashlog_finance_sync.json AND automatically reads sibling module files
 * (tickets_compra.json from Cesto, turnos_nominas.json from Leson) in the same Gist.
 * Admite datos cifrados (misma frase) o legacy en claro para migrarlos al siguiente push.
 */
export async function pullGistSync(
  token: string,
  gistId: string,
  passphrase: string
): Promise<GistSyncResult> {
  if (!token.trim() || !gistId.trim()) {
    return { ok: false, error: 'Configura tu Token de GitHub y Gist ID primero.' };
  }

  let files: Record<string, { content?: string }>;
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
    files = data.files ?? {};
  } catch {
    return { ok: false, error: 'Sin conexión con GitHub.' };
  }

  // 1. Parse sibling module: tickets_compra.json (Cesto)
  let tickets: ExternalTicketsData | null = null;
  const ticketsRaw = files[TICKETS_GIST_FILENAME]?.content;
  if (ticketsRaw) {
    try {
      const parsed = await decryptRemoteJson<ExternalTicketsData>(ticketsRaw, passphrase);
      assertSupportedSchemaVersion(parsed.data);
      if (parsed.data && Array.isArray(parsed.data.receipts)) {
        tickets = {
          updatedAt: parsed.data.updatedAt ?? Date.now(),
          receipts: parsed.data.receipts,
        };
      }
    } catch {
      // ignore malformed or undecryptable sibling file
    }
  }

  // 2. Parse sibling module: turnos_nominas.json (Leson)
  let shifts: ExternalShiftsData | null = null;
  const shiftsRaw = files[SHIFTS_GIST_FILENAME]?.content;
  if (shiftsRaw) {
    try {
      const parsed = await decryptRemoteJson<ExternalShiftsData>(shiftsRaw, passphrase);
      assertSupportedSchemaVersion(parsed.data);
      if (parsed.data && typeof parsed.data === 'object') {
        shifts = parsed.data;
      }
    } catch {
      // ignore malformed or undecryptable sibling file
    }
  }

  // 3. Parse core finance file
  const financeRaw = files[FINANCE_GIST_FILENAME]?.content;
  if (!financeRaw) {
    return {
      ok: true,
      notInitialized: true,
      gistId: gistId.trim(),
      connectedModules: { tickets, shifts },
    };
  }

  let remote: FinanceAppState;
  let legacyPlaintext = false;
  try {
    const parsed = await decryptRemoteJson<FinanceAppState>(financeRaw, passphrase);
    assertSupportedSchemaVersion(parsed.data);
    remote = parsed.data;
    legacyPlaintext = parsed.legacyPlaintext;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo descifrar el Gist.',
    };
  }

  if (!remote || !Array.isArray(remote.transactions)) {
    return { ok: false, error: 'El contenido de cashlog_finance_sync.json no es válido.' };
  }

  return {
    ok: true,
    state: remote,
    connectedModules: { tickets, shifts },
    gistId: gistId.trim(),
    legacyPlaintext,
  };
}
