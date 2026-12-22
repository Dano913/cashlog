// Utilidades compartidas de emparejamiento y cifrado para el sync de Personal OS.
// Sin dependencias externas; usa WebCrypto (navegador y Node >= 20).

export const SYNC_SCHEMA_VERSION = 1;
export const SYNC_ENVELOPE_FORMAT = 'pos-sync';
export const SYNC_ENVELOPE_VERSION = 1;
export const PAIR_CODE_VERSION = 2;
export const PBKDF2_ITERATIONS = 210_000;

export const ALL_PAIR_PREFIXES = [
  'SHIFTLOGPAIR:',
  'TICKETLOGPAIR:',
  'CASHLOGPAIR:',
] as const;

export const SESSION_KEYS = {
  githubToken: 'pos_github_token',
  syncPassphrase: 'pos_sync_passphrase',
} as const;

export interface DecodedPairingCode {
  gistId: string;
  /** Solo presente al aceptar códigos legacy (v1); deben migrarse/rotarse. */
  legacyToken?: string;
  isLegacy: boolean;
}

export interface SyncEnvelope {
  format: typeof SYNC_ENVELOPE_FORMAT;
  v: typeof SYNC_ENVELOPE_VERSION;
  schemaVersion: number;
  alg: 'AES-GCM';
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  iv: string;
  data: string;
}

export interface DecryptedRemote<T> {
  data: T;
  encrypted: boolean;
  legacyPlaintext: boolean;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodePairingCodeV2(prefix: string, gistId: string): string {
  const g = gistId.trim();
  if (!g) throw new Error('Falta el Gist ID para generar el código.');
  if (!prefix.endsWith(':')) throw new Error('Prefijo de emparejamiento inválido.');
  return `${prefix}${btoa(JSON.stringify({ v: PAIR_CODE_VERSION, g }))}`;
}

export function decodePairingCodeAny(raw: string): DecodedPairingCode {
  const trimmed = raw.trim();
  const prefix = ALL_PAIR_PREFIXES.find((p) => trimmed.startsWith(p));
  if (!prefix) {
    throw new Error(
      'Pega un código SHIFTLOGPAIR:..., TICKETLOGPAIR:... o CASHLOGPAIR:...'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(trimmed.slice(prefix.length)));
  } catch {
    throw new Error('Código de emparejamiento ilegible.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Código de emparejamiento incompleto.');
  }
  const obj = parsed as Record<string, unknown>;
  if (
    obj.v === PAIR_CODE_VERSION &&
    typeof obj.g === 'string' &&
    obj.g.trim()
  ) {
    return { gistId: obj.g.trim(), isLegacy: false };
  }
  // Compatibilidad temporal con códigos v1 que incluían token + gistId.
  if (
    typeof obj.t === 'string' &&
    obj.t.trim() &&
    typeof obj.g === 'string' &&
    obj.g.trim()
  ) {
    return { gistId: obj.g.trim(), legacyToken: obj.t.trim(), isLegacy: true };
  }
  throw new Error('Código de emparejamiento incompleto o no válido.');
}

function assertPassphrase(passphrase: string): void {
  if (!passphrase || !passphrase.trim()) {
    throw new Error('La frase de cifrado no puede estar vacía.');
  }
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isSyncEnvelope(value: unknown): value is SyncEnvelope {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (
    obj.format !== SYNC_ENVELOPE_FORMAT ||
    obj.v !== SYNC_ENVELOPE_VERSION ||
    obj.alg !== 'AES-GCM' ||
    typeof obj.iv !== 'string' ||
    typeof obj.data !== 'string' ||
    !obj.kdf ||
    typeof obj.kdf !== 'object'
  ) {
    return false;
  }
  const kdf = obj.kdf as Record<string, unknown>;
  return (
    kdf.name === 'PBKDF2' &&
    kdf.hash === 'SHA-256' &&
    typeof kdf.iterations === 'number' &&
    typeof kdf.salt === 'string'
  );
}

export async function encryptPayload(
  value: unknown,
  passphrase: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<SyncEnvelope> {
  assertPassphrase(passphrase);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  return {
    format: SYNC_ENVELOPE_FORMAT,
    v: SYNC_ENVELOPE_VERSION,
    schemaVersion: SYNC_SCHEMA_VERSION,
    alg: 'AES-GCM',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: bytesToBase64(salt),
    },
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptEnvelope<T>(
  envelope: SyncEnvelope,
  passphrase: string
): Promise<T> {
  assertPassphrase(passphrase);
  if (!isSyncEnvelope(envelope)) {
    throw new Error('Sobre cifrado no válido.');
  }
  if (envelope.schemaVersion !== SYNC_SCHEMA_VERSION) {
    throw new Error(
      `Versión de esquema no soportada: ${String(envelope.schemaVersion)}.`
    );
  }
  const { iterations, salt } = envelope.kdf;
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 2_000_000) {
    throw new Error('Parámetros KDF no válidos.');
  }
  try {
    const key = await deriveKey(passphrase, base64ToBytes(salt), iterations);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
      key,
      base64ToBytes(envelope.data)
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  } catch {
    throw new Error('Frase de cifrado incorrecta o datos corruptos.');
  }
}

export async function serializeEncryptedJson(
  value: unknown,
  passphrase: string
): Promise<string> {
  const envelope = await encryptPayload(value, passphrase);
  return JSON.stringify(envelope);
}

export async function decryptRemoteJson<T>(
  content: string,
  passphrase: string
): Promise<DecryptedRemote<T>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('El contenido remoto no es JSON válido.');
  }
  if (isSyncEnvelope(parsed)) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('Falta la frase de cifrado para descifrar el Gist.');
    }
    const data = await decryptEnvelope<T>(parsed, passphrase);
    return { data, encrypted: true, legacyPlaintext: false };
  }
  return {
    data: parsed as T,
    encrypted: false,
    legacyPlaintext: true,
  };
}

export function assertSupportedSchemaVersion(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const obj = value as { schemaVersion?: unknown };
  if (obj.schemaVersion === undefined) return;
  if (obj.schemaVersion !== SYNC_SCHEMA_VERSION) {
    throw new Error(
      `Versión de esquema no soportada: ${String(obj.schemaVersion)}.`
    );
  }
}

export function readSessionValue(key: string): string {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    return sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export function writeSessionValue(key: string, value: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    // ignore storage errors (private mode/cuota)
  }
}
