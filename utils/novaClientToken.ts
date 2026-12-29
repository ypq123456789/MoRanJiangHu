const NOVA_HOST = 'nova.vilk.dpdns.org';
const NOVA_TOKEN_URL = 'https://msjh.loc.cc/api/nova-token';
const STORAGE_KEY = 'moranjianghu.nova.token.v1';
const REFRESH_SKEW_SECONDS = 60;
const FAILURE_BACKOFF_MS = 60_000;
const FETCH_TIMEOUT_MS = 3_000;

type Nova令牌缓存 = {
  token: string;
  expiresAt: number;
};

type Nova令牌响应 = {
  token?: unknown;
  expiresAt?: unknown;
};

type 可注入Fetch = typeof fetch;

let 内存缓存: Nova令牌缓存 | null = null;
let 进行中的请求: Promise<void> | null = null;
let 失败静默到 = 0;
let 当前Fetch: 可注入Fetch | null = null;
let 当前Now = () => Date.now();

function 获取Fetch(): 可注入Fetch | null {
  return 当前Fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
}

function 当前秒(): number {
  return Math.floor(当前Now() / 1000);
}

function 是否Nova主机(baseUrl?: string): boolean {
  if (!baseUrl) return false;
  try {
    return new URL(baseUrl).hostname.toLowerCase() === NOVA_HOST;
  } catch {
    return false;
  }
}

function 读取SessionStorage(): Storage | null {
  try {
    if (typeof globalThis.sessionStorage === 'undefined') return null;
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
}

function 解析缓存(raw: string | null | undefined): Nova令牌缓存 | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Nova令牌缓存>;
    if (typeof parsed.token !== 'string' || !parsed.token) return null;
    if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function 读取持久缓存(): Nova令牌缓存 | null {
  const storage = 读取SessionStorage();
  if (!storage) return null;
  return 解析缓存(storage.getItem(STORAGE_KEY));
}

function 写入持久缓存(cache: Nova令牌缓存): void {
  const storage = 读取SessionStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // sessionStorage 写入失败不影响请求，静默降级。
  }
}

function 清理持久缓存(): void {
  const storage = 读取SessionStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function 获取缓存(): Nova令牌缓存 | null {
  if (内存缓存) return 内存缓存;
  const persisted = 读取持久缓存();
  if (persisted) 内存缓存 = persisted;
  return persisted;
}

function 是否仍可用于请求(cache: Nova令牌缓存 | null): cache is Nova令牌缓存 {
  return !!cache && cache.expiresAt > 当前秒();
}

function 是否需要刷新(cache: Nova令牌缓存 | null): boolean {
  return !cache || cache.expiresAt <= 当前秒() + REFRESH_SKEW_SECONDS;
}

/**
 * customRequestHeaders 需要同步读取缓存；本文件不反向 import customRequestHeaders，
 * Nova 主机判断在本文件内独立实现，避免请求头构建与令牌刷新形成循环依赖。
 */
export function 读取缓存Nova令牌(): string {
  const cache = 获取缓存();
  if (!是否仍可用于请求(cache)) return '';
  return cache.token;
}

export async function 确保Nova令牌已就绪(baseUrl?: string): Promise<void> {
  if (!是否Nova主机(baseUrl)) return;

  const cache = 获取缓存();
  if (!是否需要刷新(cache)) return;

  const nowMs = 当前Now();
  if (nowMs < 失败静默到) return;
  if (进行中的请求) return 进行中的请求;

  进行中的请求 = (async () => {
    const fetchImpl = 获取Fetch();
    if (!fetchImpl) return;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetchImpl(NOVA_TOKEN_URL, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`nova token http ${response.status}`);

      const data = (await response.json()) as Nova令牌响应;
      if (typeof data.token !== 'string' || !data.token) throw new Error('invalid nova token');
      if (typeof data.expiresAt !== 'number' || !Number.isFinite(data.expiresAt)) {
        throw new Error('invalid nova token expiresAt');
      }

      const nextCache = { token: data.token, expiresAt: data.expiresAt };
      内存缓存 = nextCache;
      写入持久缓存(nextCache);
    } catch {
      失败静默到 = 当前Now() + FAILURE_BACKOFF_MS;
    } finally {
      clearTimeout(timeoutId);
      进行中的请求 = null;
    }
  })();

  return 进行中的请求;
}

export function __测试__重置Nova令牌缓存(): void {
  内存缓存 = null;
  进行中的请求 = null;
  失败静默到 = 0;
  当前Fetch = null;
  当前Now = () => Date.now();
  清理持久缓存();
}

export function __测试__设置Nova令牌依赖(deps: {
  fetch?: 可注入Fetch | null;
  now?: (() => number) | null;
}): void {
  if ('fetch' in deps) 当前Fetch = deps.fetch ?? null;
  if ('now' in deps) 当前Now = deps.now ?? (() => Date.now());
}
