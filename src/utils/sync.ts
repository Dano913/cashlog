import type {
  ExternalShiftsData,
  ExternalTicketsData,
  FinanceAppState,
} from '../types/finance';
import {
  SYNC_SCHEMA_VERSION,
  assertSupportedSchemaVersion,
  decryptRemoteJson,
  encryptPayload,
  syncApiGet,
  syncApiPut,
} from './syncCrypto';

const SYNC_PREFIX = 'CASHLOG1:';
export const SYNC_APP_ID = 'cashlog';
export const TICKETS_APP_ID = 'tickets';
export const SHIFTS_APP_ID = 'shifts';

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
      gistId: undefined,
    },
    // connectedModules are read from their own sync app documents, never duplicated here
    connectedModules: undefined,
  };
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
      githubToken: undefined,
      gistId: undefined,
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
    throw new Error('El código no contiene datos válidos de Velt.');
  }
  return parsed;
}

export interface SyncResult {
  ok: boolean;
  state?: FinanceAppState;
  connectedModules?: {
    tickets?: ExternalTicketsData | null;
    shifts?: ExternalShiftsData | null;
  };
  version?: number;
  notInitialized?: boolean;
  legacyPlaintext?: boolean;
  conflict?: boolean;
  currentVersion?: number;
  error?: string;
}

export async function pushFinanceSync(
  token: string,
  state: FinanceAppState,
  passphrase: string,
  baseVersion?: number
): Promise<SyncResult> {
  if (!passphrase.trim()) {
    return { ok: false, error: 'Configura la frase de cifrado de sincronización en Ajustes.' };
  }
  const safe = sanitizeStateForRemote(state);
  let payload: unknown;
  try {
    payload = await encryptPayload(safe, passphrase);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo cifrar el contenido.',
    };
  }
  const res = await syncApiPut(token, SYNC_APP_ID, SYNC_SCHEMA_VERSION, payload, baseVersion);
  if (!res.ok) {
    return {
      ok: false,
      conflict: res.conflict,
      currentVersion: res.currentVersion,
      error: res.error,
    };
  }
  return { ok: true, version: res.version };
}

async function pullSibling<T>(
  token: string,
  app: string,
  passphrase: string
): Promise<T | null> {
  const res = await syncApiGet(token, app);
  if (!res.ok || res.notFound) return null;
  try {
    const parsed = await decryptRemoteJson<T>(JSON.stringify(res.payload), passphrase);
    assertSupportedSchemaVersion(parsed.data);
    return parsed.data;
  } catch {
    return null;
  }
}

export async function pullFinanceSync(
  token: string,
  passphrase: string
): Promise<SyncResult> {
  const res = await syncApiGet(token, SYNC_APP_ID);
  if (!res.ok) return { ok: false, error: res.error };

  const [ticketsData, shiftsData] = await Promise.all([
    pullSibling<ExternalTicketsData>(token, TICKETS_APP_ID, passphrase),
    pullSibling<ExternalShiftsData>(token, SHIFTS_APP_ID, passphrase),
  ]);
  const tickets: ExternalTicketsData | null =
    ticketsData && Array.isArray(ticketsData.receipts)
      ? { updatedAt: ticketsData.updatedAt ?? Date.now(), receipts: ticketsData.receipts }
      : null;
  const shifts: ExternalShiftsData | null =
    shiftsData && typeof shiftsData === 'object' ? shiftsData : null;
  const connectedModules = { tickets, shifts };

  if (res.notFound) {
    return { ok: true, notInitialized: true, version: 0, connectedModules };
  }

  let remote: FinanceAppState;
  let legacyPlaintext = false;
  try {
    const parsed = await decryptRemoteJson<FinanceAppState>(
      JSON.stringify(res.payload),
      passphrase
    );
    assertSupportedSchemaVersion(parsed.data);
    remote = parsed.data;
    legacyPlaintext = parsed.legacyPlaintext;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo descifrar el contenido remoto.',
    };
  }
  if (!remote || !Array.isArray(remote.transactions)) {
    return { ok: false, error: 'El contenido de Velt no es válido.' };
  }
  return {
    ok: true,
    state: remote,
    connectedModules,
    version: res.version,
    legacyPlaintext,
  };
}
