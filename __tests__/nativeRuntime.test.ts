import { afterEach, describe, expect, it, vi } from 'vitest';

const capacitorState = vi.hoisted(() => ({
    native: true,
    platform: 'android',
    plugins: {} as Record<string, boolean>
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: () => capacitorState.native,
        getPlatform: () => capacitorState.platform,
        isPluginAvailable: (name: string) => capacitorState.plugins[name] === true
    },
    SystemBars: {
        hide: vi.fn(),
        show: vi.fn()
    },
    SystemBarType: {
        StatusBar: 'status',
        NavigationBar: 'navigation'
    }
}));

describe('nativeRuntime App plugin guard', () => {
    afterEach(() => {
        capacitorState.native = true;
        capacitorState.platform = 'android';
        capacitorState.plugins = {};
        vi.resetModules();
        vi.unstubAllGlobals();
    });

    it('treats the App plugin as unavailable when the native bridge does not provide it', async () => {
        vi.stubGlobal('window', {
            location: {
                protocol: 'https:',
                hostname: 'msjh.loc.cc'
            },
            Capacitor: {
                isNativePlatform: () => true,
                getPlatform: () => 'android',
                isPluginAvailable: () => false
            }
        });

        const { isCapacitorPluginAvailable } = await import('../utils/nativeRuntime');

        expect(isCapacitorPluginAvailable('App')).toBe(false);
    });

    it('reports the App plugin as available only when the bridge explicitly exposes it', async () => {
        capacitorState.plugins = { App: true };
        vi.stubGlobal('window', {
            location: {
                protocol: 'capacitor:',
                hostname: 'localhost'
            },
            Capacitor: {
                isNativePlatform: () => true,
                getPlatform: () => 'android',
                isPluginAvailable: (name: string) => name === 'App'
            }
        });

        const { isCapacitorPluginAvailable } = await import('../utils/nativeRuntime');

        expect(isCapacitorPluginAvailable('App')).toBe(true);
    });

    it('uses dynamically discovered website origin in native runtime when release-info failover resolved a backup or new primary domain', async () => {
        const store = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => { store.set(key, value); },
            removeItem: (key: string) => { store.delete(key); },
            clear: () => { store.clear(); }
        });
        vi.stubGlobal('window', {
            location: {
                href: 'capacitor://localhost',
                protocol: 'capacitor:',
                hostname: 'localhost',
                origin: 'capacitor://localhost'
            },
            Capacitor: {
                isNativePlatform: () => true,
                getPlatform: () => 'android',
                isPluginAvailable: () => true
            }
        });
        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('https://msjh.loc.cc/')) {
                throw new TypeError('Primary down');
            }
            return new Response(JSON.stringify({
                versionCode: 9999,
                versionName: '2.9.999',
                websiteUrl: 'https://msjh.bacon.de5.net'
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));

        const { fetchRuntimeReleaseInfo } = await import('../services/runtimeReleaseInfo');
        await fetchRuntimeReleaseInfo();
        const { getSyncApiBaseUrl, buildSyncApiUrl } = await import('../utils/nativeRuntime');

        expect(getSyncApiBaseUrl()).toBe('https://msjh.bacon.de5.net');
        expect(buildSyncApiUrl('/api/oauth/github/exchange')).toBe('https://msjh.bacon.de5.net/api/oauth/github/exchange');
    });
});
