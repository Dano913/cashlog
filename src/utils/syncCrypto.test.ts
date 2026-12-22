/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PAIR_PREFIXES,
  SYNC_API_BASE,
  pairSyncDevice,
  syncApiGet,
  syncApiPut,
  PAIR_CODE_VERSION,
  SYNC_ENVELOPE_FORMAT,
  SYNC_SCHEMA_VERSION,
  assertSupportedSchemaVersion,
  decodePairingCodeAny,
  decryptEnvelope,
  decryptRemoteJson,
  encodePairingCodeV2,
  encryptPayload,
  isSyncEnvelope,
  serializeEncryptedJson,
} from './syncCrypto.ts';

test('pairing v2 solo contiene versión y Gist ID (nunca token)', () => {
  const code = encodePairingCodeV2('SHIFTLOGPAIR:', 'gist_123');
  assert.ok(code.startsWith('SHIFTLOGPAIR:'));
  const decoded = decodePairingCodeAny(code);
  assert.deepEqual(decoded, { gistId: 'gist_123', isLegacy: false });
  const payload = JSON.parse(atob(code.slice('SHIFTLOGPAIR:'.length))) as Record<string, unknown>;
  assert.deepEqual(payload, { v: PAIR_CODE_VERSION, g: 'gist_123' });
  assert.ok(!atob(code.slice('SHIFTLOGPAIR:'.length)).includes('ghp_'));
});

test('pairing acepta prefijos de las tres apps', () => {
  for (const prefix of ALL_PAIR_PREFIXES) {
    const code = encodePairingCodeV2(prefix, 'abc999');
    const decoded = decodePairingCodeAny(code);
    assert.equal(decoded.gistId, 'abc999');
    assert.equal(decoded.isLegacy, false);
    assert.equal(decoded.legacyToken, undefined);
  }
});

test('pairing legacy v1 se detecta marcando token legacy', () => {
  const legacy = `CASHLOGPAIR:${btoa(JSON.stringify({ t: 'ghp_secret', g: 'old_gist' }))}`;
  const decoded = decodePairingCodeAny(legacy);
  assert.equal(decoded.gistId, 'old_gist');
  assert.equal(decoded.legacyToken, 'ghp_secret');
  assert.equal(decoded.isLegacy, true);
});

test('pairing rechaza códigos vacíos, ilegibles o incompletos', () => {
  assert.throws(() => decodePairingCodeAny(''), /Pega un código/);
  assert.throws(() => decodePairingCodeAny('SHIFTLOGPAIR:%%%'), /ilegible|incompleto/);
  const incomplete = `TICKETLOGPAIR:${btoa(JSON.stringify({ g: 'solo_gist' }))}`;
  assert.throws(() => decodePairingCodeAny(incomplete), /incompleto|no válido/);
});

test('cifrado AES-GCM ida y vuelta sin exponer datos en claro', async () => {
  const payload = { schemaVersion: 1, module: 'shifts', note: 'Nómina secreta' };
  const envelope = await encryptPayload(payload, 'frase-super-secreta');
  assert.equal(envelope.format, SYNC_ENVELOPE_FORMAT);
  assert.equal(envelope.schemaVersion, SYNC_SCHEMA_VERSION);
  assert.equal(envelope.alg, 'AES-GCM');
  assert.equal(isSyncEnvelope(envelope), true);
  const serialized = JSON.stringify(envelope);
  assert.ok(!serialized.includes('Nómina secreta'));
  assert.ok(!serialized.includes('shifts'));
  const decrypted = await decryptEnvelope<typeof payload>(envelope, 'frase-super-secreta');
  assert.deepEqual(decrypted, payload);
});

test('cifrado usa sal e IV únicos en cada operación', async () => {
  const [a, b] = await Promise.all([
    encryptPayload({ x: 1 }, 'misma-frase'),
    encryptPayload({ x: 1 }, 'misma-frase'),
  ]);
  assert.notEqual(a.kdf.salt, b.kdf.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('frase incorrecta o sobre manipulado falla', async () => {
  const envelope = await encryptPayload({ ok: true }, 'frase-correcta');
  await assert.rejects(() => decryptEnvelope(envelope, 'frase-incorrecta'), /incorrecta|corruptos/);
  const tampered = { ...envelope, data: bytesToTampered(envelope.data) };
  await assert.rejects(() => decryptEnvelope(tampered, 'frase-correcta'), /incorrecta|corruptos/);
});

function bytesToTampered(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  bytes[0] = bytes[0] ^ 0xff;
  return btoa(String.fromCharCode(...bytes));
}

test('serializeEncryptedJson y decryptRemoteJson con formato moderno', async () => {
  const payload = { schemaVersion: 1, transactions: [] };
  const content = await serializeEncryptedJson(payload, 'frase');
  const result = await decryptRemoteJson<typeof payload>(content, 'frase');
  assert.equal(result.encrypted, true);
  assert.equal(result.legacyPlaintext, false);
  assert.deepEqual(result.data, payload);
});

test('decryptRemoteJson acepta Gist legacy en claro para migración', async () => {
  const legacy = JSON.stringify({ module: 'shifts', shifts: [] });
  const result = await decryptRemoteJson<{ module: string; shifts: unknown[] }>(legacy, '');
  assert.equal(result.encrypted, false);
  assert.equal(result.legacyPlaintext, true);
  assert.equal(result.data.module, 'shifts');
});

test('decryptRemoteJson exige frase si el contenido está cifrado', async () => {
  const content = await serializeEncryptedJson({ x: 1 }, 'frase');
  await assert.rejects(() => decryptRemoteJson(content, ''), /frase de cifrado/i);
});

test('schemaVersion rechaza versiones futuras y acepta legacy sin campo', () => {
  assert.doesNotThrow(() => assertSupportedSchemaVersion({}));
  assert.doesNotThrow(() => assertSupportedSchemaVersion({ schemaVersion: 1 }));
  assert.throws(() => assertSupportedSchemaVersion({ schemaVersion: 2 }), /no soportada/);
});


test('cliente API de sync: pairing, GET, PUT y conflicto', async () => {
  const calls: Array<{ url: string; opts: RequestInit }> = [];
  const responses = [
    new Response(JSON.stringify({ ok: true, deviceId: 'dev_1', deviceName: 'Móvil', scopes: ['shifts'], token: 'tok' }), { status: 200 }),
    new Response(JSON.stringify({ app: 'shifts', version: 2, schemaVersion: 1, payload: { x: 1 }, updatedAt: '2026-12-22T00:00:00Z' }), { status: 200 }),
    new Response(JSON.stringify({ ok: true, app: 'shifts', version: 3, updatedAt: '2026-12-22T00:01:00Z' }), { status: 200 }),
    new Response(JSON.stringify({ error: 'conflict', currentVersion: 3 }), { status: 409 }),
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, opts: RequestInit = {}) => {
    calls.push({ url: String(url), opts });
    const next = responses.shift();
    if (!next) throw new Error('sin respuesta simulada');
    return next;
  }) as typeof fetch;
  try {
    const paired = await pairSyncDevice('ABCD-EFGH-JKLM', 'Móvil');
    assert.equal(paired.ok, true);
    assert.equal(paired.token, 'tok');
    assert.equal(calls[0].url, `${SYNC_API_BASE}/auth/pair`);
    assert.equal(calls[0].opts.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0].opts.body)), { code: 'ABCD-EFGH-JKLM', deviceName: 'Móvil' });

    const got = await syncApiGet('tok', 'shifts');
    assert.equal(got.ok, true);
    assert.equal(got.version, 2);
    assert.equal(calls[1].url, `${SYNC_API_BASE}/sync/shifts`);
    assert.equal((calls[1].opts.headers as Record<string, string>).Authorization, 'Bearer tok');

    const put = await syncApiPut('tok', 'shifts', 1, { x: 2 }, 2);
    assert.equal(put.ok, true);
    assert.equal(put.version, 3);
    assert.deepEqual(JSON.parse(String(calls[2].opts.body)), { schemaVersion: 1, payload: { x: 2 }, baseVersion: 2 });

    const conflict = await syncApiPut('tok', 'shifts', 1, { x: 2 }, 1);
    assert.equal(conflict.ok, false);
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.currentVersion, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
