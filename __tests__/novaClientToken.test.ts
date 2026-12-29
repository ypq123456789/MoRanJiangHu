import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __测试__设置Nova令牌依赖,
  __测试__重置Nova令牌缓存,
  确保Nova令牌已就绪,
  读取缓存Nova令牌,
} from '../utils/novaClientToken';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('novaClientToken', () => {
  let now = 1_700_000_000_000;
  let originalSessionStorage: Storage | undefined;

  beforeEach(() => {
    originalSessionStorage = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: new MemoryStorage(),
      configurable: true,
    });
    __测试__重置Nova令牌缓存();
    now = 1_700_000_000_000;
    __测试__设置Nova令牌依赖({ now: () => now });
  });

  afterEach(() => {
    __测试__重置Nova令牌缓存();
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: originalSessionStorage,
      configurable: true,
    });
  });

  it('非Nova不fetch', async () => {
    const fetchMock = vi.fn();
    __测试__设置Nova令牌依赖({ fetch: fetchMock as unknown as typeof fetch });

    await 确保Nova令牌已就绪('https://api.openai.com/v1');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(读取缓存Nova令牌()).toBe('');
  });

  it('Nova领令牌缓存复用', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ token: 'token-a', expiresAt: now / 1000 + 300 }),
    }));
    __测试__设置Nova令牌依赖({ fetch: fetchMock as unknown as typeof fetch });

    await 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');
    await 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(读取缓存Nova令牌()).toBe('token-a');
  });

  it('过期刷新', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: 'token-a', expiresAt: now / 1000 + 120 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: 'token-b', expiresAt: now / 1000 + 300 }),
      });
    __测试__设置Nova令牌依赖({ fetch: fetchMock as unknown as typeof fetch });

    await 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');
    now += 70_000;
    await 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(读取缓存Nova令牌()).toBe('token-b');
  });

  it('失败降级不抛且60秒不重试', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('network');
    });
    __测试__设置Nova令牌依赖({ fetch: fetchMock as unknown as typeof fetch });

    await expect(确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1')).resolves.toBeUndefined();
    await expect(确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    now += 60_001;
    await 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('并发去重', async () => {
    let resolveResponse: ((value: unknown) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveResponse = resolve;
        }) as Promise<Response>,
    );
    __测试__设置Nova令牌依赖({ fetch: fetchMock as unknown as typeof fetch });

    const p1 = 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');
    const p2 = 确保Nova令牌已就绪('https://nova.vilk.dpdns.org/v1');
    resolveResponse?.({
      ok: true,
      json: async () => ({ token: 'token-a', expiresAt: now / 1000 + 300 }),
    });

    await Promise.all([p1, p2]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(读取缓存Nova令牌()).toBe('token-a');
  });
});
