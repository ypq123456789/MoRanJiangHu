import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../data/releaseInfo', () => ({
    RELEASE_INFO: {
        versionCode: 504,
        versionName: '1.0.504',
        releaseChannel: 'stable',
        releasePublishedAt: '2026-06-21T21:21:28+08:00',
        releaseNotes: ['内置发布说明'],
        releaseHistory: [],
        websiteUrl: 'https://msjh.loc.cc/',
        backupWebsiteUrl: 'https://msjh.bacon.de5.net/',
        backupWebsiteUrls: ['https://msjh.bacon.de5.net/', 'https://msjh.bacon159.pp.ua/'],
        updateManifestUrl: 'https://msjh.loc.cc/api/apk/latest.json',
        apkDownloadUrl: 'https://msjh.loc.cc/api/apk/latest.apk'
    }
}));

const createLocalStorageMock = () => {
    const store = new Map<string, string>();
    return {
        getItem: vi.fn((key: string) => store.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => {
            store.set(key, value);
        }),
        removeItem: vi.fn((key: string) => {
            store.delete(key);
        }),
        clear: vi.fn(() => {
            store.clear();
        })
    };
};

describe('runtimeReleaseInfo', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.stubGlobal('localStorage', createLocalStorageMock());
        vi.stubGlobal('window', {
            location: {
                href: 'capacitor://localhost',
                protocol: 'capacitor:',
                origin: 'capacitor://localhost',
                hostname: 'localhost'
            },
            setTimeout
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('loads public release-info over HTTPS so APK display metadata is not limited to bundled values', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({
            versionCode: 505,
            versionName: '1.0.505',
            releasePublishedAt: '2026-06-21T22:10:00+08:00',
            releaseNotes: ['线上发布说明'],
            releaseHistory: [{
                versionCode: 505,
                versionName: '1.0.505',
                publishedAt: '2026-06-21T22:10:00+08:00',
                changes: ['线上发布说明']
            }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        vi.stubGlobal('fetch', fetchMock);

        const { fetchRuntimeReleaseInfo } = await import('../services/runtimeReleaseInfo');
        const info = await fetchRuntimeReleaseInfo();

        expect(String(fetchMock.mock.calls[0][0])).toMatch(/^https:\/\/msjh\.loc\.cc\/release-info\.json\?/);
        expect(info.versionName).toBe('1.0.505');
        expect(info.versionCode).toBe(505);
        expect(info.releasePublishedAt).toBe('2026-06-21T22:10:00+08:00');
        expect(info.releaseNotes).toEqual(['线上发布说明']);
    });

    it('falls back to bundled release metadata when the public release-info request has a NetworkError', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => {
            throw new TypeError('NetworkError when attempting to fetch resource.');
        }));

        const { fetchRuntimeReleaseInfo } = await import('../services/runtimeReleaseInfo');
        const info = await fetchRuntimeReleaseInfo();

        expect(info.versionName).toBe('1.0.504');
        expect(info.releasePublishedAt).toBe('2026-06-21T21:21:28+08:00');
    });

    it('keeps bundled APK metadata when the public release-info is older than the installed package', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
            versionCode: 503,
            versionName: '1.0.503',
            releasePublishedAt: '2026-06-21T20:10:00+08:00',
            releaseNotes: ['旧线上发布说明']
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })));

        const { fetchRuntimeReleaseInfo } = await import('../services/runtimeReleaseInfo');
        const info = await fetchRuntimeReleaseInfo();

        expect(info.versionName).toBe('1.0.504');
        expect(info.versionCode).toBe(504);
        expect(info.releasePublishedAt).toBe('2026-06-21T21:21:28+08:00');
        expect(info.releaseNotes).toEqual(['内置发布说明']);
    });

    it('fails over from primary to backup1/backup2 and dynamically adopts updated websiteUrl across runtime callers', async () => {
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('https://msjh.loc.cc/')) {
                throw new TypeError('Failed to fetch primary');
            }
            if (url.startsWith('https://msjh.bacon.de5.net/')) {
                return new Response('unavailable', { status: 503 });
            }
            if (url.startsWith('https://msjh.bacon159.pp.ua/')) {
                return new Response(JSON.stringify({
                    versionCode: 510,
                    versionName: '1.0.510',
                    websiteUrl: 'https://msjh.new-primary.example',
                    updateManifestUrl: 'https://msjh.new-primary.example/api/apk/latest.json',
                    apkDownloadUrl: 'https://msjh.new-primary.example/api/apk/latest.apk',
                    releaseNotes: ['启用动态新域名']
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            throw new Error(`Unexpected url: ${url}`);
        });
        vi.stubGlobal('fetch', fetchMock);

        const runtimeModule = await import('../services/runtimeReleaseInfo');
        const info = await runtimeModule.fetchRuntimeReleaseInfo();

        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(String(fetchMock.mock.calls[0][0])).toMatch(/^https:\/\/msjh\.loc\.cc\/release-info\.json\?/);
        expect(String(fetchMock.mock.calls[1][0])).toMatch(/^https:\/\/msjh\.bacon\.de5\.net\/release-info\.json\?/);
        expect(String(fetchMock.mock.calls[2][0])).toMatch(/^https:\/\/msjh\.bacon159\.pp\.ua\/release-info\.json\?/);
        expect(info.versionName).toBe('1.0.510');
        expect(runtimeModule.getDynamicWebsiteBaseUrl()).toBe('https://msjh.new-primary.example');
        expect(runtimeModule.getDynamicUpdateManifestUrls()[0]).toBe('https://msjh.new-primary.example/api/apk/latest.json');
    });

    it('switches working origin to responsive backup domain when primary is down even if remote websiteUrl still points to unreachable primary', async () => {
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('https://msjh.loc.cc/')) {
                throw new TypeError('NetworkError');
            }
            return new Response(JSON.stringify({
                versionCode: 508,
                versionName: '1.0.508',
                websiteUrl: 'https://msjh.loc.cc',
                releaseNotes: ['备站接管']
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);

        const runtimeModule = await import('../services/runtimeReleaseInfo');
        await runtimeModule.fetchRuntimeReleaseInfo();

        expect(runtimeModule.getDynamicWebsiteBaseUrl()).toBe('https://msjh.bacon.de5.net');
    });
});
