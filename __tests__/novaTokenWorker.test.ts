import { describe, expect, it } from 'vitest';
import { onRequestGet as 获取Nova令牌 } from '../functions/api/nova-token';
import { onRequestGet as 获取NovaJwks } from '../functions/api/nova-jwks';

function base64url(input: string | ArrayBuffer | Uint8Array): string {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64url(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(fromBase64url(part))) as T;
}

async function 生成私钥Jwk(): Promise<JsonWebKey> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  return crypto.subtle.exportKey('jwk', pair.privateKey);
}

async function 验证Jwt(token: string, publicJwk: JsonWebKey, checkExp = true): Promise<boolean> {
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  if (!headerPart || !payloadPart || !signaturePart) return false;

  const payload = decodeJson<{ exp?: number }>(payloadPart);
  if (checkExp && typeof payload.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const publicKey = await crypto.subtle.importKey(
    'jwk',
    publicJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    fromBase64url(signaturePart),
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
}

async function 签测试Jwt(privateJwk: JsonWebKey, payload: Record<string, unknown>): Promise<string> {
  const header = { alg: 'ES256', typ: 'JWT', kid: 'msjh-nova-2026-01' };
  const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const key = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(input),
  );
  return `${input}.${base64url(signature)}`;
}

function request(ip = '203.0.113.1'): Request {
  return new Request('https://example.com/api/nova-token', {
    headers: { 'CF-Connecting-IP': ip },
  });
}

class FakeKV {
  data = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }
  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
}

describe('nova token worker', () => {
  it('签发后用公钥验签通过且claims正确', async () => {
    const privateJwk = await 生成私钥Jwk();
    const env = { NOVA_TOKEN_PRIVATE_JWK: JSON.stringify(privateJwk), RELEASE_MANIFEST: new FakeKV() };

    const response = await 获取Nova令牌({ request: request(), env });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');

    const body = (await response.json()) as { token: string; expiresAt: number };
    const [headerPart, payloadPart] = body.token.split('.');
    const header = decodeJson<{ alg: string; kid: string }>(headerPart);
    const payload = decodeJson<{
      iss: string;
      aud: string;
      sub: string;
      iat: number;
      exp: number;
      jti: string;
    }>(payloadPart);

    const publicJwk = { ...privateJwk };
    delete publicJwk.d;
    delete publicJwk.key_ops;
    delete publicJwk.ext;

    expect(header.alg).toBe('ES256');
    expect(header.kid).toBe('msjh-nova-2026-01');
    expect(payload.iss).toBe('msjh');
    expect(payload.aud).toBe('nova');
    expect(payload.sub).toBe('moranjianghu-client');
    expect(payload.exp).toBe(payload.iat + 300);
    expect(body.expiresAt).toBe(payload.exp);
    expect(typeof payload.jti).toBe('string');
    expect(await 验证Jwt(body.token, publicJwk)).toBe(true);
  });

  it('篡改验不过', async () => {
    const privateJwk = await 生成私钥Jwk();
    const env = { NOVA_TOKEN_PRIVATE_JWK: JSON.stringify(privateJwk), RELEASE_MANIFEST: new FakeKV() };
    const response = await 获取Nova令牌({ request: request(), env });
    const body = (await response.json()) as { token: string };
    const [headerPart, payloadPart, signaturePart] = body.token.split('.');
    const payload = decodeJson<Record<string, unknown>>(payloadPart);
    const tamperedPayload = base64url(JSON.stringify({ ...payload, aud: 'evil' }));
    const tampered = `${headerPart}.${tamperedPayload}.${signaturePart}`;
    const publicJwk = { ...privateJwk };
    delete publicJwk.d;
    delete publicJwk.key_ops;
    delete publicJwk.ext;

    expect(await 验证Jwt(tampered, publicJwk, false)).toBe(false);
  });

  it('过期令牌验不过', async () => {
    const privateJwk = await 生成私钥Jwk();
    const publicJwk = { ...privateJwk };
    delete publicJwk.d;
    delete publicJwk.key_ops;
    delete publicJwk.ext;
    const token = await 签测试Jwt(privateJwk, {
      iss: 'msjh',
      aud: 'nova',
      sub: 'moranjianghu-client',
      iat: 1,
      exp: 2,
      jti: crypto.randomUUID(),
    });

    expect(await 验证Jwt(token, publicJwk, true)).toBe(false);
    expect(await 验证Jwt(token, publicJwk, false)).toBe(true);
  });

  it('JWKS不含d', async () => {
    const privateJwk = await 生成私钥Jwk();
    const env = { NOVA_TOKEN_PRIVATE_JWK: JSON.stringify(privateJwk) };

    const response = await 获取NovaJwks({ request: new Request('https://example.com/api/nova-jwks'), env });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');

    const body = (await response.json()) as { keys: JsonWebKey[] };
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0].d).toBeUndefined();
    expect(body.keys[0].kid).toBe('msjh-nova-2026-01');
    expect(body.keys[0].use).toBe('sig');
    expect(body.keys[0].alg).toBe('ES256');
    expect(body.keys[0].x).toBe(privateJwk.x);
    expect(body.keys[0].y).toBe(privateJwk.y);
  });

  it('限流第31次429用假KV', async () => {
    const privateJwk = await 生成私钥Jwk();
    const env = { NOVA_TOKEN_PRIVATE_JWK: JSON.stringify(privateJwk), RELEASE_MANIFEST: new FakeKV() };

    let response: Response | undefined;
    for (let i = 0; i < 31; i++) {
      response = await 获取Nova令牌({ request: request('198.51.100.7'), env });
    }

    expect(response?.status).toBe(429);
    expect(response?.headers.get('Retry-After')).toBe('60');
  });

  it('未配置私钥503', async () => {
    const tokenResponse = await 获取Nova令牌({
      request: request(),
      env: { RELEASE_MANIFEST: new FakeKV() },
    });
    expect(tokenResponse.status).toBe(503);
    await expect(tokenResponse.json()).resolves.toEqual({ error: 'nova token not configured' });

    const jwksResponse = await 获取NovaJwks({
      request: new Request('https://example.com/api/nova-jwks'),
      env: {},
    });
    expect(jwksResponse.status).toBe(503);
    await expect(jwksResponse.json()).resolves.toEqual({ error: 'nova token not configured' });
  });
});
