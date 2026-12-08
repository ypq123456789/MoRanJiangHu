import { RELEASE_INFO } from '../data/releaseInfo';
import { safeLocalStorageGetItem, safeLocalStorageSetItem } from '../utils/safeStorage';

export type RuntimeReleaseEntry = {
    versionCode?: number;
    versionName?: string;
    publishedAt?: string;
    releasePublishedAt?: string;
    changes?: readonly string[];
    releaseNotes?: readonly string[];
};

export type RuntimeReleaseInfo = Omit<typeof RELEASE_INFO, 'releaseNotes' | 'releaseHistory' | 'backupWebsiteUrls'> & {
    releaseNotes: readonly string[];
    backupWebsiteUrls?: readonly string[];
    releaseHistory?: readonly RuntimeReleaseEntry[];
};

const RELEASE_INFO_CACHE_MS = 5 * 60 * 1000;
const RELEASE_INFO_REQUEST_TIMEOUT_MS = 5000;
const RUNTIME_RELEASE_INFO_STORAGE_KEY = 'moranjianghu.runtimeReleaseInfo.v1';
const RUNTIME_SITE_ORIGIN_STORAGE_KEY = 'moranjianghu.runtimeSiteOrigin.v1';

// 主站、备用1、备用2 的内置兜底列表：即使旧版 APK 内置配置仅含部分域名，运行时也能依次容灾切换。
const BUILTIN_WEBSITE_ORIGINS = [
    'https://msjh.loc.cc',
    'https://msjh.bacon.de5.net',
    'https://msjh.bacon159.pp.ua'
] as const;

let cachedRuntimeReleaseInfo: RuntimeReleaseInfo | null = null;
let cachedResolvedSiteOrigin = '';
let cachedAt = 0;
let inflightRuntimeReleaseInfo: Promise<RuntimeReleaseInfo> | null = null;

const normalizeBaseUrl = (value?: unknown): string => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed ? trimmed.replace(/\/+$/, '') : '';
};

const normalizeHttpOrigin = (value?: unknown): string => {
    const trimmed = normalizeBaseUrl(value);
    if (!trimmed) return '';
    try {
        const url = new URL(trimmed);
        if (!/^https?:$/i.test(url.protocol)) return '';
        return url.origin.replace(/\/+$/, '');
    } catch {
        return '';
    }
};

export const isHostedWebsiteHostname = (hostname?: string): boolean => {
    const normalized = typeof hostname === 'string' ? hostname.trim().toLowerCase() : '';
    return /^(msjh\.loc\.cc|msjh\.bacon\.de5\.net|msjh\.bacon159\.pp\.ua|moranjianghu\.bacon159\.pp\.ua)$/i.test(normalized);
};

const mergeReleaseInfo = (remote: Partial<RuntimeReleaseInfo>): RuntimeReleaseInfo => ({
    ...(RELEASE_INFO as RuntimeReleaseInfo),
    ...remote,
    releaseNotes: Array.isArray(remote.releaseNotes)
        ? remote.releaseNotes
        : RELEASE_INFO.releaseNotes,
    backupWebsiteUrls: Array.isArray(remote.backupWebsiteUrls)
        ? remote.backupWebsiteUrls
        : (RELEASE_INFO as RuntimeReleaseInfo).backupWebsiteUrls,
    releaseHistory: Array.isArray(remote.releaseHistory)
        ? remote.releaseHistory
        : (RELEASE_INFO as RuntimeReleaseInfo).releaseHistory
});

const isRemoteReleaseOlderThanBundled = (remote: Partial<RuntimeReleaseInfo>): boolean => {
    const bundledCode = Number(RELEASE_INFO.versionCode || 0);
    const remoteCode = Number(remote.versionCode || 0);
    if (Number.isFinite(remoteCode) && Number.isFinite(bundledCode) && remoteCode > 0 && bundledCode > 0) {
        return remoteCode < bundledCode;
    }
    return false;
};

const readPersistedReleaseInfo = (): Partial<RuntimeReleaseInfo> | null => {
    const raw = safeLocalStorageGetItem(RUNTIME_RELEASE_INFO_STORAGE_KEY);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<RuntimeReleaseInfo>;
        if (!parsed || typeof parsed !== 'object') return null;
        if (isRemoteReleaseOlderThanBundled(parsed)) return null;
        return parsed;
    } catch {
        return null;
    }
};

const readPersistedSiteOrigin = (): string => (
    normalizeHttpOrigin(safeLocalStorageGetItem(RUNTIME_SITE_ORIGIN_STORAGE_KEY))
);

export const getResolvedRuntimeWebsiteOrigin = (): string => (
    cachedResolvedSiteOrigin || readPersistedSiteOrigin()
);

export const getCachedRuntimeReleaseInfo = (): RuntimeReleaseInfo => {
    if (cachedRuntimeReleaseInfo) return cachedRuntimeReleaseInfo;
    const persisted = readPersistedReleaseInfo();
    return persisted ? mergeReleaseInfo(persisted) : (RELEASE_INFO as RuntimeReleaseInfo);
};

export const markWorkingWebsiteOrigin = (rawOriginOrUrl: string): void => {
    const normalized = normalizeHttpOrigin(rawOriginOrUrl);
    if (!normalized) return;
    cachedResolvedSiteOrigin = normalized;
    safeLocalStorageSetItem(RUNTIME_SITE_ORIGIN_STORAGE_KEY, normalized);
};

export const getCandidateWebsiteOrigins = (): string[] => {
    const currentRelease = getCachedRuntimeReleaseInfo();
    const bundledRelease = RELEASE_INFO as RuntimeReleaseInfo;
    const list: string[] = [];

    if (typeof window !== 'undefined') {
        try {
            const current = new URL(window.location.href);
            if (/^https?:$/i.test(current.protocol) && isHostedWebsiteHostname(current.hostname)) {
                list.push(current.origin);
            }
        } catch {
            // Ignore malformed window.location.
        }
    }

    list.push(
        getResolvedRuntimeWebsiteOrigin(),
        currentRelease.websiteUrl,
        bundledRelease.websiteUrl,
        currentRelease.backupWebsiteUrl,
        bundledRelease.backupWebsiteUrl,
        ...(Array.isArray(currentRelease.backupWebsiteUrls) ? currentRelease.backupWebsiteUrls : []),
        ...(Array.isArray(bundledRelease.backupWebsiteUrls) ? bundledRelease.backupWebsiteUrls : []),
        ...BUILTIN_WEBSITE_ORIGINS
    );

    const seen = new Set<string>();
    const result: string[] = [];
    for (const candidate of list) {
        const origin = normalizeHttpOrigin(candidate);
        if (!origin || seen.has(origin)) continue;
        seen.add(origin);
        result.push(origin);
    }
    return result;
};

export const getDynamicWebsiteBaseUrl = (): string => (
    getResolvedRuntimeWebsiteOrigin()
    || normalizeHttpOrigin(getCachedRuntimeReleaseInfo().websiteUrl)
    || normalizeHttpOrigin((RELEASE_INFO as RuntimeReleaseInfo).websiteUrl)
    || BUILTIN_WEBSITE_ORIGINS[0]
);

export const getDynamicSiteUrl = (rawConfiguredUrl?: string, fallbackPath = ''): string => {
    const activeBase = getDynamicWebsiteBaseUrl();
    const trimmed = normalizeBaseUrl(rawConfiguredUrl);
    if (!trimmed) {
        const normalizedPath = fallbackPath ? (fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`) : '';
        return `${activeBase}${normalizedPath}`;
    }
    if (trimmed.startsWith('/')) {
        return `${activeBase}${trimmed}`;
    }
    try {
        const parsed = new URL(trimmed);
        // 若配置指向我们自身托管域名之一，而当前运行时已经切换到更健康/更新的域名，则自动改写到 activeBase。
        if (isHostedWebsiteHostname(parsed.hostname)) {
            const activeOrigin = normalizeHttpOrigin(activeBase);
            if (activeOrigin) {
                return `${activeOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
            }
        }
        return parsed.toString();
    } catch {
        return `${activeBase}${fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`}`;
    }
};

export const getDynamicUpdateManifestUrls = (): string[] => {
    const currentRelease = getCachedRuntimeReleaseInfo();
    const origins = getCandidateWebsiteOrigins();
    const candidates: string[] = [];

    const configuredManifest = normalizeBaseUrl(currentRelease.updateManifestUrl || RELEASE_INFO.updateManifestUrl);
    const activeOrigin = getDynamicWebsiteBaseUrl();

    if (configuredManifest) {
        const rewritten = getDynamicSiteUrl(configuredManifest, '/api/apk/latest.json');
        candidates.push(rewritten);
        candidates.push(configuredManifest);
    }

    if (activeOrigin) {
        candidates.push(`${activeOrigin}/api/apk/latest.json`);
    }

    let manifestPath = '/api/apk/latest.json';
    if (configuredManifest) {
        try {
            const parsed = new URL(configuredManifest, activeOrigin || BUILTIN_WEBSITE_ORIGINS[0]);
            manifestPath = `${parsed.pathname}${parsed.search}` || '/api/apk/latest.json';
        } catch {
            manifestPath = '/api/apk/latest.json';
        }
    }

    for (const origin of origins) {
        candidates.push(`${origin}${manifestPath}`);
    }

    return Array.from(new Set(candidates.filter(Boolean)));
};

const fetchReleaseInfoFromOrigin = async (origin: string): Promise<Partial<RuntimeReleaseInfo>> => {
    const endpoint = new URL(`${origin}/release-info.json`);
    endpoint.searchParams.set('t', String(Date.now()));
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
        ? globalThis.setTimeout(() => controller.abort(), RELEASE_INFO_REQUEST_TIMEOUT_MS)
        : null;

    try {
        const response = await fetch(endpoint.toString(), {
            cache: 'no-store',
            headers: {
                Accept: 'application/json',
                'Cache-Control': 'no-cache'
            },
            ...(controller ? { signal: controller.signal } : {})
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (!payload || typeof payload !== 'object') {
            throw new Error('Invalid release-info payload');
        }
        return payload as Partial<RuntimeReleaseInfo>;
    } finally {
        if (timeoutId !== null) {
            globalThis.clearTimeout(timeoutId);
        }
    }
};

export const fetchRuntimeReleaseInfo = async (options?: { force?: boolean }): Promise<RuntimeReleaseInfo> => {
    const now = Date.now();
    if (!options?.force && cachedRuntimeReleaseInfo && now - cachedAt < RELEASE_INFO_CACHE_MS) {
        return cachedRuntimeReleaseInfo;
    }
    if (!options?.force && inflightRuntimeReleaseInfo) {
        return inflightRuntimeReleaseInfo;
    }

    inflightRuntimeReleaseInfo = (async () => {
        const origins = getCandidateWebsiteOrigins();
        const failedOrigins = new Set<string>();
        let lastError: unknown = null;

        try {
            for (const origin of origins) {
                try {
                    const payload = await fetchReleaseInfoFromOrigin(origin);
                    if (isRemoteReleaseOlderThanBundled(payload)) {
                        const bundled = RELEASE_INFO as RuntimeReleaseInfo;
                        cachedRuntimeReleaseInfo = bundled;
                        cachedAt = Date.now();
                        return bundled;
                    }

                    const merged = mergeReleaseInfo(payload);
                    const declaredPrimary = normalizeHttpOrigin(merged.websiteUrl);
                    const activeOrigin = declaredPrimary && !failedOrigins.has(declaredPrimary)
                        ? declaredPrimary
                        : origin;

                    cachedRuntimeReleaseInfo = merged;
                    cachedAt = Date.now();
                    markWorkingWebsiteOrigin(activeOrigin);
                    safeLocalStorageSetItem(RUNTIME_RELEASE_INFO_STORAGE_KEY, JSON.stringify(merged));
                    return merged;
                } catch (error) {
                    failedOrigins.add(origin);
                    lastError = error;
                }
            }
            throw lastError || new Error('All release-info endpoints failed');
        } catch (error) {
            console.warn('Failed to fetch runtime release info from all endpoints, using cached/bundled fallback:', error);
            const fallback = getCachedRuntimeReleaseInfo();
            cachedRuntimeReleaseInfo = fallback;
            cachedAt = Date.now();
            return fallback;
        } finally {
            inflightRuntimeReleaseInfo = null;
        }
    })();

    return inflightRuntimeReleaseInfo;
};
