type NovaJwksEnv = {
  NOVA_TOKEN_PRIVATE_JWK?: string;
};

const KID = 'msjh-nova-2026-01';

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

export async function 构建NovaJwks(env: NovaJwksEnv): Promise<Response> {
  const privateJwk = parsePrivateJwk(env.NOVA_TOKEN_PRIVATE_JWK);
  if (!privateJwk) {
    return jsonResponse(
      { error: 'nova token not configured' },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign'],
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', privateKey);
  delete publicJwk.d;
  publicJwk.key_ops = undefined;
  publicJwk.ext = undefined;
  publicJwk.kid = KID;
  publicJwk.use = 'sig';
  publicJwk.alg = 'ES256';

  return jsonResponse(
    { keys: [publicJwk] },
    {
      headers: {
        'Cache-Control': 'public, max-age=3600',
      },
    },
  );
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function onRequestGet({
  env,
}: {
  request: Request;
  env: NovaJwksEnv;
}): Promise<Response> {
  return 构建NovaJwks(env);
}
