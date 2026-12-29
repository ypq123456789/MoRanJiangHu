type NovaTokenEnv = {
  NOVA_TOKEN_PRIVATE_JWK?: string;
  RELEASE_MANIFEST?: KVNamespace;
};

const KID = 'msjh-nova-2026-01';
const ISSUER = 'msjh';
const AUDIENCE = 'nova';
const SUBJECT = 'moranjianghu-client';
const TOKEN_TTL_SECONDS = 300;
const RATE_LIMIT_PER_MINUTE = 30;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...(init.headers ?? {}),
    },
  });
}

function base64url(input: string | ArrayBuffer): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function parsePrivateJwk(raw?: string): JsonWebKey | null {
  if (!raw) return null;
  try {
    const jwk = JSON.parse(raw) as JsonWebKey;
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d) return null;
    return jwk;
  } catch {
    return null;
  }
}

async function importPrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

async function signJwt(jwk: JsonWebKey): Promise<{ token: string; expiresAt: number }> {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + TOKEN_TTL_SECONDS;
  const header = {
    alg: 'ES256',
    typ: 'JWT',
    kid: KID,
  };
  const payload = {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: SUBJECT,
    iat,
    exp,
    jti: crypto.randomUUID(),
  };

  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const key = await importPrivateKey(jwk);
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  );

  return {
    token: `${signingInput}.${base64url(signature)}`,
    expiresAt: exp,
  };
}

async function checkRateLimit(request: Request, env: NovaTokenEnv): Promise<Response | null> {
  const kv = env.RELEASE_MANIFEST;
  if (!kv) return null;

  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const bucket = Math.floor(Date.now() / 60_000);
  const key = `nova-token-rate:${ip}:${bucket}`;

  try {
    const current = Number((await kv.get(key)) ?? '0');
    const next = Number.isFinite(current) ? current + 1 : 1;
    await kv.put(key, String(next), { expirationTtl: 120 });
    if (next > RATE_LIMIT_PER_MINUTE) {
      return jsonResponse(
        { error: 'rate limited' },
        {
          status: 429,
          headers: {
            'Retry-After': '60',
            'Cache-Control': 'no-store',
          },
        },
      );
    }
  } catch {
    // KV 不可用时放行，避免公益站令牌服务因限流存储异常而不可用。
  }

  return null;
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function onRequestGet({
  request,
  env,
}: {
  request: Request;
  env: NovaTokenEnv;
}): Promise<Response> {
  const jwk = parsePrivateJwk(env.NOVA_TOKEN_PRIVATE_JWK);
  if (!jwk) {
    return jsonResponse(
      { error: 'nova token not configured' },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  const limited = await checkRateLimit(request, env);
  if (limited) return limited;

  const { token, expiresAt } = await signJwt(jwk);
  return jsonResponse(
    { token, expiresAt, tokenType: 'Bearer', header: 'X-Client-Token' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
