import { CapacitorHttp } from '@capacitor/core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as dbService from './dbService';
import { 构建同步API地址, 是否原生Capacitor环境 } from '../utils/nativeRuntime';
import { 设置键 } from '../utils/settingsSchema';
import { 解析图片资源引用ID } from '../utils/imageAssets';
import { safeLocalStorageGetItem, safeLocalStorageSetItem } from '../utils/safeStorage';
import { getCandidateWebsiteOrigins, getDynamicWebsiteBaseUrl } from './runtimeReleaseInfo';

export const GITHUB_TOKEN_KEY = 'github_sync_token';
export const GITHUB_REPO_KEY = 'github_sync_repo';
export const CLOUD_ZIP_FILENAME = 'WuXia_Save_Data.zip';
export const CLOUD_SETTINGS_ZIP_FILENAME = 'WuXia_Settings_Data.zip';
export const GITHUB_REPO_DESCRIPTION = 'WuXia 私有云存档仓库';
export const GITHUB_RELEASE_TAG = 'wuxia-cloud-sync';
export const GITHUB_RELEASE_NAME = 'WuXia Cloud Sync';
export const 最近云同步恢复诊断键 = 'github_sync_last_restore_diagnostics';

const 云同步ZIP格式标识 = 'wuxia-cloud-sync-zip';
const 云同步ZIP版本 = 1;
const 图片资源存储名 = 'image_assets';
const GITHUB_API_BASE = 'https://api.github.com';
const RELEASE_UPLOAD_PROXY_PATH = '/api/github/release-upload';
const RELEASE_DOWNLOAD_PROXY_PATH = '/api/github/release-download';
const PRIMARY_SYNC_API_BASE = 'https://msjh.loc.cc';
const BACKUP_SYNC_API_BASE = 'https://msjh.bacon.de5.net';
const DEVICE_LOCAL_SETTING_KEYS = new Set<string>(['visual_settings']);
const 云同步分卷大小 = 8 * 1024 * 1024;
const 单分卷上传超时毫秒 = 300000;
const 云同步分卷清单文件名 = 'WuXia_Save_Data.parts.json';
const 云同步分卷前缀 = 'WuXia_Save_Data.part';
const 设置云同步附件名集合 = new Set<string>([CLOUD_SETTINGS_ZIP_FILENAME]);

export type 云同步进度状态 = {
    direction: 'upload' | 'download' | null;
    stage: 'idle' | 'packing' | 'uploading' | 'downloading' | 'restoring';
    message: string;
    transferredBytes: number;
    totalBytes: number;
    partIndex: number;
    partCount: number;
    speedBytesPerSecond: number;
};

type 云同步进度回调 = (progress: 云同步进度状态) => void;
type 附件上传进度回调 = (uploadedBytes: number, totalBytes: number) => void;
type 云同步恢复阶段 =
    | 'reading_archive'
    | 'reading_manifest'
    | 'reading_indexes'
    | 'reading_payloads'
    | 'restoring_saves'
    | 'restoring_settings'
    | 'restoring_assets'
    | 'cleanup'
    | 'completed';

type 云同步ZIP清单 = {
    format: typeof 云同步ZIP格式标识;
    version: number;
    exportedAt: string;
    saves: {
        indexFile: string;
        count: number;
    };
    settings: {
        indexFile: string;
        count: number;
    };
    assets: {
        indexFile: string;
        count: number;
    };
    /**
     * 该存档包是否已包含提示词类设置（提示词池 / 内置提示词 / 世界书 / 世界书预设组）。
     * 旧版本上传的存档包没有这个字段，恢复时必须继续跳过提示词类设置，
     * 否则会用「包内没有」判定为「本地应当删除」，把玩家的提示词和世界书清空。
     */
    includesPromptSettings?: boolean;
};

type 云同步存档索引项 = {
    key: string;
    syncKey?: string;
    seriesId?: string;
    parentHash?: string;
    rootHash?: string;
    lineageDepth?: number;
    类型: 'manual' | 'auto';
    时间戳: number;
    标题: string;
    file: string;
};

type 云同步设置索引项 = {
    key: string;
    category: string;
    file: string;
};

type 云同步图片索引项 = {
    id: string;
    file: string;
    mimeType: string;
    createdAt: number;
};

type 图片资源记录 = {
    id: string;
    dataUrl: string;
    createdAt: number;
};

type GitHubUser = {
    login: string;
};

type RepoConfig = {
    owner: string;
    repo: string;
};

type ReleaseAsset = {
    id: number;
    name: string;
    size?: number;
    url?: string;
    browser_download_url?: string;
    updated_at?: string;
};

type ReleaseInfo = {
    id: number;
    upload_url: string;
    html_url?: string;
    assets?: ReleaseAsset[];
};

type 云同步分卷清单 = {
    format: 'wuxia-cloud-sync-multipart';
    version: number;
    exportedAt: string;
    fileName: typeof CLOUD_ZIP_FILENAME;
    totalSize: number;
    partSize: number;
    partCount: number;
    parts: Array<{
        name: string;
        size: number;
        index: number;
    }>;
};

type 下载附件结果 = {
    bytes: Uint8Array;
    contentType: string;
    contentLength: number | null;
    previewText: string | null;
};

type 附件上传结果 = {
    id?: number;
    name?: string;
    size?: number;
};

export type 云同步恢复结果 = {
    success: boolean;
    stage: 云同步恢复阶段;
    stageLabel: string;
    error: string | null;
    saveCount: number;
    settingCount: number;
    assetCount: number;
    importedSaveCount: number;
    importedSettingCount: number;
    importedAssetCount: number;
    exportedAt: string | null;
    manifestVersion: number | null;
    timestamp: string;
};

// 延迟访问 设置键 以避免循环依赖问题
const get排除提示词键集合 = () => new Set<string>([
    设置键.提示词池,
    设置键.内置提示词,
    设置键.世界书列表,
    设置键.世界书预设组,
    'wuxia_prompts'
]);

const 默认进度状态: 云同步进度状态 = {
    direction: null,
    stage: 'idle',
    message: '',
    transferredBytes: 0,
    totalBytes: 0,
    partIndex: 0,
    partCount: 0,
    speedBytesPerSecond: 0
};

const 获取恢复阶段文案 = (stage: 云同步恢复阶段): string => {
    switch (stage) {
        case 'reading_archive': return '读取压缩包';
        case 'reading_manifest': return '解析清单';
        case 'reading_indexes': return '解析索引';
        case 'reading_payloads': return '读取内容';
        case 'restoring_saves': return '恢复存档';
        case 'restoring_settings': return '恢复设置';
        case 'restoring_assets': return '恢复图片资源';
        case 'cleanup': return '收尾清理';
        case 'completed': return '恢复完成';
        default: return '未知阶段';
    }
};

const 提取错误消息 = (error: unknown): string => {
    if (error instanceof Error) return error.message || error.name;
    if (typeof error === 'string') return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const 提取文本预览 = (bytes: Uint8Array, contentType: string): string | null => {
    const normalizedType = (contentType || '').toLowerCase();
    const looksText =
        normalizedType.startsWith('text/') ||
        normalizedType.includes('json') ||
        normalizedType.includes('xml') ||
        normalizedType.includes('html');
    if (!looksText) return null;

    try {
        const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.length, 240)));
        return text.replace(/\s+/g, ' ').trim().slice(0, 180) || null;
    } catch {
        return null;
    }
};

const 读取响应头 = (headers: Record<string, string> | Headers | undefined, name: string): string => {
    if (!headers) return '';
    if (headers instanceof Headers) {
        return 读取文本(headers.get(name));
    }

    const exact = headers[name];
    if (typeof exact === 'string' && exact.trim()) return exact.trim();

    const lowerName = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === lowerName && typeof value === 'string') {
            return value.trim();
        }
    }
    return '';
};

const 转字节数组 = (view: ArrayBufferView): Uint8Array => {
    return new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
};

const 解码Base64字节 = (value: string): Uint8Array => {
    const normalized = value.replace(/\s+/g, '');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
};

const 编码Base64字节 = (bytes: Uint8Array): string => {
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return btoa(binary);
};

const 解析原生HTTP二进制 = (data: unknown): Uint8Array => {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return 转字节数组(data);
    if (Array.isArray(data)) return new Uint8Array(data);
    if (typeof data === 'string') return 解码Base64字节(data);
    if (data && typeof data === 'object') {
        const base64Value = (data as { base64?: unknown; base64String?: unknown }).base64String
            ?? (data as { base64?: unknown; base64String?: unknown }).base64;
        if (typeof base64Value === 'string' && base64Value.trim()) {
            return 解码Base64字节(base64Value);
        }
    }
    throw new Error(`无法解析原生下载响应：${Object.prototype.toString.call(data)}`);
};

const 提取响应预览文本 = (data: unknown): string | null => {
    if (typeof data === 'string') return data.replace(/\s+/g, ' ').trim().slice(0, 180) || null;
    if (data && typeof data === 'object') {
        try {
            return JSON.stringify(data).slice(0, 180) || null;
        } catch {
            return null;
        }
    }
    return null;
};

const 是设备本地设置键 = (key: string): boolean => DEVICE_LOCAL_SETTING_KEYS.has(key);

const 记录最近云同步恢复诊断 = (result: 云同步恢复结果): void => {
    try {
        localStorage.setItem(最近云同步恢复诊断键, JSON.stringify(result));
    } catch (error) {
        console.warn('写入云同步恢复诊断失败:', error);
    }
};

export const 获取最近云同步恢复诊断 = (): 云同步恢复结果 | null => {
    try {
        const raw = localStorage.getItem(最近云同步恢复诊断键);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as 云同步恢复结果;
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed;
    } catch {
        return null;
    }
};

const 是否提示词相关键 = (key: string): boolean => get排除提示词键集合().has(key);

const 读取文本 = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

const 安全路径段 = (value: string, fallback: string): string => {
    const normalized = 读取文本(value)
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return normalized || fallback;
};

const 规范化仓库名 = (value: string): string => {
    return 读取文本(value)
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[._-]+|[._-]+$/g, '')
        .slice(0, 100);
};

const pad2 = (value: number): string => Math.trunc(value).toString().padStart(2, '0');

const 构建存档键 = (save: any, index: number): string => {
    const date = new Date(save?.时间戳 || Date.now());
    const stamp = Number.isNaN(date.getTime())
        ? `${Date.now()}`
        : `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
    const title = 安全路径段(读取文本(save?.角色数据?.姓名), `save_${index + 1}`);
    const type = save?.类型 === 'auto' ? 'auto' : 'manual';
    return `${type}_${stamp}_${title}`;
};

const 安全同步键片段 = (value: unknown, fallback = 'unknown'): string => {
    const text = 读取文本(value).toLowerCase();
    return (text || fallback)
        .replace(/\s+/g, ' ')
        .replace(/[|]/g, '/')
        .slice(0, 80);
};

const 构建存档同步键 = (save: any): string => {
    const type = save?.类型 === 'auto' ? 'auto' : 'manual';
    const timestamp = Math.max(0, Math.floor(Number(save?.时间戳 || 0)));
    const title = 安全同步键片段(save?.角色数据?.姓名, '未知角色');
    return `${type}|${timestamp}|${title}`;
};

const 去重云同步存档列表 = <T extends Record<string, any>>(saves: T[]): T[] => {
    const byKey = new Map<string, T>();
    for (const save of saves) {
        if (!save || typeof save !== 'object') continue;
        const key = 构建存档同步键(save);
        if (!byKey.has(key)) {
            byKey.set(key, save);
            continue;
        }
        const previous = byKey.get(key);
        const previousUpdatedAt = Number(previous?.元数据?.updatedAt || previous?.时间戳 || 0);
        const currentUpdatedAt = Number(save?.元数据?.updatedAt || save?.时间戳 || 0);
        if (currentUpdatedAt >= previousUpdatedAt) {
            byKey.set(key, save);
        }
    }
    return Array.from(byKey.values());
};

const 从Mime推断扩展名 = (mimeType: string): string => {
    const normalized = (mimeType || '').toLowerCase();
    if (normalized.includes('jpeg') || normalized.includes('jpg')) return 'jpg';
    if (normalized.includes('webp')) return 'webp';
    if (normalized.includes('gif')) return 'gif';
    if (normalized.includes('bmp')) return 'bmp';
    if (normalized.includes('svg')) return 'svg';
    if (normalized.includes('mp3') || normalized.includes('mpeg')) return 'mp3';
    if (normalized.includes('wav')) return 'wav';
    if (normalized.includes('ogg')) return 'ogg';
    return 'bin';
};

const dataUrl转二进制 = (dataUrl: string): { bytes: Uint8Array; mimeType: string } => {
    const matched = dataUrl.match(/^data:([^;,]+);base64,(.*)$/i);
    if (!matched) {
        throw new Error('图片资源不是有效的 data URL');
    }
    const mimeType = matched[1] || 'application/octet-stream';
    const base64 = matched[2] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return { bytes, mimeType };
};

const 二进制转DataUrl = (bytes: Uint8Array, mimeType: string): string => {
    let binary = '';
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
        const chunk = bytes.subarray(index, index + chunkSize);
        binary += String.fromCharCode(...chunk);
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
};

const githubFetch = async (token: string, url: string, init?: RequestInit): Promise<Response> => {
    return fetch(url, {
        ...init,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(init?.headers || {})
        }
    });
};

const 创建进度发射器 = (onProgress?: 云同步进度回调) => {
    const startedAt = Date.now();
    return (patch: Partial<云同步进度状态>) => {
        if (!onProgress) return;
        const transferredBytes = patch.transferredBytes ?? 0;
        const elapsedSeconds = Math.max((Date.now() - startedAt) / 1000, 0.001);
        onProgress({
            ...默认进度状态,
            ...patch,
            transferredBytes,
            speedBytesPerSecond: patch.speedBytesPerSecond ?? (transferredBytes > 0 ? transferredBytes / elapsedSeconds : 0)
        });
    };
};

const 切分分卷 = (bytes: Uint8Array): Uint8Array[] => {
    const parts: Uint8Array[] = [];
    for (let offset = 0; offset < bytes.length; offset += 云同步分卷大小) {
        parts.push(bytes.slice(offset, Math.min(offset + 云同步分卷大小, bytes.length)));
    }
    return parts.length > 0 ? parts : [new Uint8Array()];
};

const 拼接分卷 = (parts: Uint8Array[]): Uint8Array => {
    const totalSize = parts.reduce((sum, part) => sum + part.length, 0);
    const output = new Uint8Array(totalSize);
    let offset = 0;
    parts.forEach((part) => {
        output.set(part, offset);
        offset += part.length;
    });
    return output;
};

const 构建分卷文件名 = (index: number): string => `${云同步分卷前缀}${String(index + 1).padStart(3, '0')}`;
const 分卷附件名正则 = new RegExp(`^${云同步分卷前缀.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);

const 读取分卷附件序号 = (name: string): number | null => {
    const matched = 读取文本(name).match(分卷附件名正则);
    if (!matched) return null;
    const value = Number(matched[1]);
    return Number.isFinite(value) && value > 0 ? value : null;
};

const 解析分卷清单 = (input: string, previewText?: string | null): 云同步分卷清单 => {
    let parsed: 云同步分卷清单;
    try {
        parsed = JSON.parse(input) as 云同步分卷清单;
    } catch {
        const preview = previewText || input.replace(/\s+/g, ' ').trim().slice(0, 180);
        throw new Error(`云同步分卷清单无效：JSON 解析失败${preview ? `，内容预览：${preview}` : ''}`);
    }
    if (parsed?.format !== 'wuxia-cloud-sync-multipart' || !Array.isArray(parsed.parts) || parsed.parts.length === 0) {
        const format = typeof (parsed as any)?.format === 'string' ? (parsed as any).format : '未知';
        throw new Error(`云同步分卷清单无效：format=${format}`);
    }
    return parsed;
};

const 获取当前用户 = async (token: string): Promise<GitHubUser> => {
    const res = await githubFetch(token, `${GITHUB_API_BASE}/user`);
    if (!res.ok) throw new Error('无法获取 GitHub 用户信息');
    const data = await res.json();
    const login = 读取文本(data?.login);
    if (!login) throw new Error('GitHub 用户名为空');
    return { login };
};

const 读取仓库名缓存 = (): string => 读取文本(safeLocalStorageGetItem(GITHUB_REPO_KEY));

const 保存仓库名缓存 = (repo: string): void => {
    const normalized = 规范化仓库名(repo);
    if (!normalized) return;
    safeLocalStorageSetItem(GITHUB_REPO_KEY, normalized);
};

const 获取或询问仓库名 = (): string => {
    const cachedRaw = 读取仓库名缓存();
    const cached = 规范化仓库名(cachedRaw);
    if (cached) {
        if (cached !== cachedRaw) {
            保存仓库名缓存(cached);
        }
        return cached;
    }
    const input = window.prompt('请输入用于云同步的 GitHub 私有仓库名（仅仓库名，不含用户名，推荐英文/数字/中划线），首次使用会自动创建私有仓库：', 'wuxia-cloud-save');
    const normalized = 规范化仓库名(input || '');
    if (!normalized) {
        throw new Error('未提供有效的私有仓库名。GitHub 仓库名请仅使用英文、数字、点、下划线或中划线。');
    }
    保存仓库名缓存(normalized);
    return normalized;
};

export const getBoundRepoConfig = (): string | null => {
    return localStorage.getItem(GITHUB_REPO_KEY);
};

export const setBoundRepoConfig = (repo: string): string | null => {
    const normalized = 规范化仓库名(repo);
    if (!normalized) return null;
    保存仓库名缓存(normalized);
    return normalized;
};

export const clearBoundRepoConfig = (): void => {
    localStorage.removeItem(GITHUB_REPO_KEY);
};

const 获取仓库配置 = async (token: string): Promise<RepoConfig> => {
    const user = await 获取当前用户(token);
    const repo = 获取或询问仓库名();
    return { owner: user.login, repo };
};

const 获取仓库URL = ({ owner, repo }: RepoConfig): string => `https://github.com/${owner}/${repo}`;
const 仓库API前缀 = ({ owner, repo }: RepoConfig): string => `${GITHUB_API_BASE}/repos/${owner}/${repo}`;

const 确保私有仓库存在 = async (token: string, config: RepoConfig): Promise<void> => {
    const repoRes = await githubFetch(token, 仓库API前缀(config));
    if (repoRes.ok) return;
    if (repoRes.status !== 404) {
        const detail = await repoRes.text().catch(() => '');
        throw new Error(`读取私有仓库失败：${repoRes.status}${detail ? ` - ${detail.slice(0, 120)}` : ''}`);
    }

    const createRes = await githubFetch(token, `${GITHUB_API_BASE}/user/repos`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            name: config.repo,
            description: GITHUB_REPO_DESCRIPTION,
            private: true,
            auto_init: true
        })
    });
    if (!createRes.ok) {
        const detail = await createRes.text().catch(() => '');
        if (createRes.status === 422) {
            throw new Error(`创建私有仓库失败：仓库名“${config.repo}”无效、已存在，或当前账号无权创建。请改用英文仓库名，例如 wuxia-cloud-save。${detail ? ` GitHub 返回：${detail.slice(0, 220)}` : ''}`);
        }
        throw new Error(`创建私有仓库失败：${createRes.status}${detail ? ` - ${detail.slice(0, 160)}` : ''}`);
    }
};

const 获取Release = async (token: string, config: RepoConfig): Promise<ReleaseInfo | null> => {
    const res = await githubFetch(token, `${仓库API前缀(config)}/releases/tags/${GITHUB_RELEASE_TAG}`);
    if (res.status === 404) return null;
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`读取云同步 Release 失败：${res.status}${detail ? ` - ${detail.slice(0, 120)}` : ''}`);
    }
    return await res.json();
};

const 确保Release存在 = async (token: string, config: RepoConfig): Promise<ReleaseInfo> => {
    const existing = await 获取Release(token, config);
    if (existing) return existing;

    const createRes = await githubFetch(token, `${仓库API前缀(config)}/releases`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            tag_name: GITHUB_RELEASE_TAG,
            name: GITHUB_RELEASE_NAME,
            body: 'WuXia 云同步二进制存档。',
            draft: false,
            prerelease: false,
            generate_release_notes: false
        })
    });
    if (!createRes.ok) {
        const detail = await createRes.text().catch(() => '');
        throw new Error(`创建云同步 Release 失败：${createRes.status}${detail ? ` - ${detail.slice(0, 160)}` : ''}`);
    }
    return await createRes.json();
};

const 查找分卷清单附件 = (release: ReleaseInfo | null | undefined): ReleaseAsset | null => {
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    return assets.find((asset) => asset?.name === 云同步分卷清单文件名) || null;
};

const 查找分卷附件列表 = (release: ReleaseInfo | null | undefined): ReleaseAsset[] => {
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    return assets
        .filter((asset) => 读取分卷附件序号(读取文本(asset?.name)) !== null)
        .sort((a, b) => (读取分卷附件序号(读取文本(a.name)) || 0) - (读取分卷附件序号(读取文本(b.name)) || 0));
};

const 查找旧版整包附件 = (release: ReleaseInfo | null | undefined): ReleaseAsset | null => {
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    return assets.find((asset) => asset?.name === CLOUD_ZIP_FILENAME) || null;
};

const 查找设置云同步附件 = (release: ReleaseInfo | null | undefined): ReleaseAsset | null => {
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    return assets.find((asset) => 设置云同步附件名集合.has(读取文本(asset?.name))) || null;
};

const 查找旧版整包下载地址 = (release: ReleaseInfo | null | undefined): { asset: ReleaseAsset; url: string } | null => {
    const asset = 查找旧版整包附件(release);
    const url = 读取文本(asset?.url) || 读取文本(asset?.browser_download_url);
    return asset && url ? { asset, url } : null;
};

const 查找设置云同步下载地址 = (release: ReleaseInfo | null | undefined): { asset: ReleaseAsset; url: string } | null => {
    const asset = 查找设置云同步附件(release);
    const url = 读取文本(asset?.url) || 读取文本(asset?.browser_download_url);
    return asset && url ? { asset, url } : null;
};

const 从Release附件重建分卷清单 = (release: ReleaseInfo | null | undefined): 云同步分卷清单 | null => {
    const partAssets = 查找分卷附件列表(release);
    if (partAssets.length === 0) return null;
    const sizes = partAssets.map((asset) => Math.max(0, Number(asset.size) || 0));
    const totalSize = sizes.reduce((sum, size) => sum + size, 0);
    const updatedAtList = partAssets
        .map((asset) => 读取文本(asset.updated_at))
        .filter(Boolean)
        .sort();
    const newestUpdatedAt = updatedAtList.length > 0 ? updatedAtList[updatedAtList.length - 1] : '';
    return {
        format: 'wuxia-cloud-sync-multipart',
        version: 云同步ZIP版本,
        exportedAt: newestUpdatedAt || new Date().toISOString(),
        fileName: CLOUD_ZIP_FILENAME,
        totalSize,
        partSize: Math.max(...sizes, 0),
        partCount: partAssets.length,
        parts: partAssets.map((asset, index) => ({
            name: 读取文本(asset.name),
            size: Math.max(0, Number(asset.size) || 0),
            index
        }))
    };
};

const 是否无效ZIP错误 = (result: 云同步恢复结果): boolean => {
    return result.success !== true && /invalid zip data|zip|压缩包|压缩/.test(`${result.error || ''} ${result.stageLabel || ''}`);
};

const 是否ZIP文件头 = (bytes: Uint8Array): boolean => {
    if (bytes.length < 4) return false;
    return bytes[0] === 0x50 && bytes[1] === 0x4b && (
        (bytes[2] === 0x03 && bytes[3] === 0x04) ||
        (bytes[2] === 0x05 && bytes[3] === 0x06) ||
        (bytes[2] === 0x07 && bytes[3] === 0x08)
    );
};

const 构建云同步恢复失败结果 = (stage: 云同步恢复阶段, error: string): 云同步恢复结果 => ({
    success: false,
    stage,
    stageLabel: 获取恢复阶段文案(stage),
    error,
    saveCount: 0,
    settingCount: 0,
    assetCount: 0,
    importedSaveCount: 0,
    importedSettingCount: 0,
    importedAssetCount: 0,
    exportedAt: null,
    manifestVersion: null,
    timestamp: new Date().toISOString()
});

const 拼接错误 = (...items: Array<string | null | undefined>): string => (
    items.map((item) => 读取文本(item)).filter(Boolean).join('；')
);

const 删除附件 = async (token: string, config: RepoConfig, assetId: number): Promise<void> => {
    const res = await githubFetch(token, `${仓库API前缀(config)}/releases/assets/${assetId}`, {
        method: 'DELETE'
    });
    if (!res.ok && res.status !== 404) {
        const detail = await res.text().catch(() => '');
        throw new Error(`删除旧附件失败：${res.status}${detail ? ` - ${detail.slice(0, 240)}` : ''}`);
    }
};

const 删除旧云同步附件 = async (token: string, config: RepoConfig, release: ReleaseInfo): Promise<void> => {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const targets = assets.filter((asset) => {
        const name = 读取文本(asset?.name);
        return name === CLOUD_ZIP_FILENAME || name === 云同步分卷清单文件名 || name.startsWith(云同步分卷前缀);
    });
    for (const asset of targets) {
        if (asset?.id) {
            await 删除附件(token, config, asset.id);
        }
    }
    if (targets.length > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1200));
    }
};

const 删除旧设置云同步附件 = async (token: string, config: RepoConfig, release: ReleaseInfo): Promise<void> => {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const targets = assets.filter((asset) => 设置云同步附件名集合.has(读取文本(asset?.name)));
    for (const asset of targets) {
        if (asset?.id) {
            await 删除附件(token, config, asset.id);
        }
    }
    if (targets.length > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1200));
    }
};

export const 构建GitHub代理地址 = (path: string): string => {
    const configured = 构建同步API地址(path);
    if (/^https?:\/\//i.test(configured)) return configured;
    if (是否原生Capacitor环境()) {
        return `${getDynamicWebsiteBaseUrl()}${path}`;
    }
    return configured;
};

export const 构建GitHub代理地址列表 = (path: string): string[] => {
    const primary = 构建GitHub代理地址(path);
    const dynamicOrigins = getCandidateWebsiteOrigins().map((origin) => `${origin}${path}`);
    const candidates = [primary, ...dynamicOrigins, `${PRIMARY_SYNC_API_BASE}${path}`, `${BACKUP_SYNC_API_BASE}${path}`];
    return Array.from(new Set(candidates.filter(Boolean)));
};

const 使用XHR上传附件 = (
    token: string,
    uploadUrl: string,
    body: Blob,
    contentType: string,
    onProgress?: 附件上传进度回调
): Promise<Response> => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', 构建GitHub代理地址(RELEASE_UPLOAD_PROXY_PATH));
    xhr.responseType = 'text';
    xhr.timeout = 单分卷上传超时毫秒;
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('X-GitHub-Token', token);
    xhr.setRequestHeader('X-GitHub-Upload-Url', uploadUrl);

    xhr.upload.onprogress = (event) => {
        if (!onProgress) return;
        const total = event.lengthComputable ? event.total : body.size;
        onProgress(event.loaded, total);
    };

    xhr.onerror = () => reject(new Error('连接云同步上传代理失败'));
    xhr.ontimeout = () => reject(new Error(`单个分卷上传超过 ${Math.round(单分卷上传超时毫秒 / 1000)} 秒，请检查网络后重试`));
    xhr.onload = () => {
        const responseText = xhr.responseText || '';
        resolve(new Response(responseText, { status: xhr.status, statusText: xhr.statusText }));
    };
    xhr.send(body);
});

const 执行Release附件上传 = async (
    token: string,
    uploadUrl: string,
    bytes: Uint8Array,
    contentType = 'application/octet-stream',
    onProgress?: 附件上传进度回调
): Promise<Response> => {
    if (是否原生Capacitor环境()) {
        onProgress?.(0, bytes.length);
        const response = await CapacitorHttp.request({
            url: 构建GitHub代理地址(RELEASE_UPLOAD_PROXY_PATH),
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-GitHub-Token': token,
                'X-GitHub-Upload-Url': uploadUrl,
                'X-WuXia-Upload-Encoding': 'base64-json'
            },
            data: {
                contentType,
                base64: 编码Base64字节(bytes)
            },
            connectTimeout: 30000,
            readTimeout: 单分卷上传超时毫秒
        });
        onProgress?.(bytes.length, bytes.length);
        const responseText = typeof response.data === 'string'
            ? response.data
            : JSON.stringify(response.data ?? {});
        return new Response(responseText, { status: response.status });
    }

    const body = new Blob([bytes.slice().buffer], { type: contentType });
    if (typeof XMLHttpRequest !== 'undefined') {
        return 使用XHR上传附件(token, uploadUrl, body, contentType, onProgress);
    }

    return fetch(构建GitHub代理地址(RELEASE_UPLOAD_PROXY_PATH), {
        method: 'POST',
        headers: {
            'Content-Type': contentType,
            'X-GitHub-Token': token,
            'X-GitHub-Upload-Url': uploadUrl
        },
        body
    });
};

const 上传单个附件 = async (
    token: string,
    release: ReleaseInfo,
    fileName: string,
    bytes: Uint8Array,
    contentType: string,
    onProgress?: 附件上传进度回调
): Promise<void> => {
    const rawUploadUrl = 读取文本(release.upload_url).replace(/\{\?name,label\}$/, '');
    if (!rawUploadUrl) throw new Error('Release 上传地址无效');
    const uploadUrl = `${rawUploadUrl}?name=${encodeURIComponent(fileName)}`;
    const res = await 执行Release附件上传(token, uploadUrl, bytes, contentType, onProgress);
    if (!res.ok) {
        const detailText = await res.text().catch(() => '');
        throw new Error(`上传附件失败：${fileName} - ${res.status}${detailText ? ` - ${detailText.slice(0, 260)}` : ''}`);
    }

    const uploaded = await res.json().catch(() => null) as 附件上传结果 | null;
    const uploadedSize = Number(uploaded?.size);
    if (!Number.isFinite(uploadedSize) || uploadedSize !== bytes.length) {
        throw new Error(`上传附件校验失败：${fileName} 期望 ${bytes.length} 字节，云端记录 ${Number.isFinite(uploadedSize) ? uploadedSize : '未知'} 字节`);
    }
};

// 下载是幂等读取，主代理不可用时可以安全地依次回退到备用代理。
// 上传不做同样的故障切换：重试可能在代理已转发但响应丢失的情况下产生重复附件，
// 与 上传单个附件 的大小校验冲突，因此上传始终只用 构建GitHub代理地址 的单一地址。
const 下载Release附件二进制 = async (token: string, url: string): Promise<下载附件结果> => {
    const candidates = 构建GitHub代理地址列表(RELEASE_DOWNLOAD_PROXY_PATH);
    let lastError: unknown = null;
    for (let index = 0; index < candidates.length; index += 1) {
        try {
            return await 通过代理下载Release附件(token, url, candidates[index]);
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError instanceof Error ? lastError : new Error('下载云存档附件失败：所有云同步代理均不可用');
};

const 通过代理下载Release附件 = async (token: string, url: string, requestUrl: string): Promise<下载附件结果> => {
    const requestHeaders = {
        'Content-Type': 'application/json',
        'X-GitHub-Token': token,
        'X-GitHub-Download-Url': url
    };

    if (是否原生Capacitor环境()) {
        const response = await CapacitorHttp.request({
            url: requestUrl,
            method: 'POST',
            headers: requestHeaders,
            responseType: 'arraybuffer',
            connectTimeout: 30000,
            readTimeout: 300000
        });
        if (response.status < 200 || response.status >= 300) {
            const detail = 提取响应预览文本(response.data);
            throw new Error(`下载云存档附件失败：${response.status}${detail ? ` - ${detail}` : ''}`);
        }

        const contentType = 读取响应头(response.headers, 'Content-Type') || 'application/octet-stream';
        const contentLengthHeader = 读取响应头(response.headers, 'Content-Length');
        const bytes = 解析原生HTTP二进制(response.data);
        return {
            bytes,
            contentType,
            contentLength: contentLengthHeader ? Number(contentLengthHeader) || null : null,
            previewText: 提取文本预览(bytes, contentType)
        };
    }

    const res = await fetch(requestUrl, {
        method: 'POST',
        headers: requestHeaders
    });
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`下载云存档附件失败：${res.status}${detail ? ` - ${detail.slice(0, 220)}` : ''}`);
    }
    const contentType = 读取响应头(res.headers, 'Content-Type') || 'application/octet-stream';
    const contentLengthHeader = 读取响应头(res.headers, 'Content-Length');
    const bytes = new Uint8Array(await res.arrayBuffer());
    return {
        bytes,
        contentType,
        contentLength: contentLengthHeader ? Number(contentLengthHeader) || null : null,
        previewText: 提取文本预览(bytes, contentType)
    };
};

const 收集图片资源引用ID = (
    value: unknown,
    refs: Set<string>,
    seen: WeakSet<object> = new WeakSet()
): void => {
    if (typeof value === 'string') {
        const refId = 解析图片资源引用ID(value);
        if (refId) refs.add(refId);
        return;
    }
    if (!value || typeof value !== 'object') return;
    if (seen.has(value as object)) return;
    seen.add(value as object);

    if (Array.isArray(value)) {
        value.forEach((item) => 收集图片资源引用ID(item, refs, seen));
        return;
    }

    Object.values(value as Record<string, unknown>).forEach((child) => {
        收集图片资源引用ID(child, refs, seen);
    });
};

const 读取图片资源记录 = async (ids: Set<string>): Promise<图片资源记录[]> => {
    if (ids.size === 0) return [];
    const db = await dbService.初始化数据库();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([图片资源存储名], 'readonly');
        const store = transaction.objectStore(图片资源存储名);
        const tasks = Array.from(ids).map((id) => new Promise<图片资源记录 | null>((taskResolve, taskReject) => {
            const request = store.get(id);
            request.onsuccess = () => {
                const record = request.result;
                const dataUrl = 读取文本(record?.dataUrl);
                if (!dataUrl) {
                    taskResolve(null);
                    return;
                }
                taskResolve({
                    id,
                    dataUrl,
                    createdAt: Number.isFinite(record?.createdAt) ? Number(record.createdAt) : Date.now()
                });
            };
            request.onerror = () => taskReject(request.error);
        }));
        Promise.all(tasks).then((items) => {
            resolve(items.filter((item): item is 图片资源记录 => Boolean(item)));
        }).catch(reject);
    });
};

const 是云同步内部设置键 = (key: string): boolean => key === GITHUB_TOKEN_KEY || key === GITHUB_REPO_KEY;

const 读取全部待同步设置 = async (options?: {
    includePromptSettings?: boolean;
    includeDeviceLocalSettings?: boolean;
}): Promise<Array<{ key: string; category: string; value: unknown }>> => {
    const settingsList = await dbService.获取设置管理清单();
    const items: Array<{ key: string; category: string; value: unknown }> = [];
    for (const item of settingsList) {
        const key = item.key;
        if (!key || 是云同步内部设置键(key)) continue;
        if (options?.includePromptSettings !== true && 是否提示词相关键(key)) continue;
        if (options?.includeDeviceLocalSettings !== true && 是设备本地设置键(key)) continue;
        try {
            items.push({
                key,
                category: item.category || 'unknown',
                value: await dbService.读取设置(key)
            });
        } catch (error) {
            console.warn('读取设置失败:', key, error);
        }
    }
    return items;
};

const 写入图片资源 = async (assets: Array<{ id: string; dataUrl: string; createdAt: number }>): Promise<void> => {
    if (assets.length === 0) return;
    const db = await dbService.初始化数据库();
    await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction([图片资源存储名], 'readwrite');
        const store = transaction.objectStore(图片资源存储名);
        assets.forEach((asset) => {
            store.put({
                id: asset.id,
                dataUrl: asset.dataUrl,
                createdAt: asset.createdAt
            });
        });
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
    try {
        await dbService.预热图片资源缓存();
    } catch (error) {
        console.warn('云同步写入图片资源后预热缓存失败，已跳过缓存刷新:', error);
    }
};

const 构建云同步ZIP二进制 = async (): Promise<Uint8Array> => {
    const savePayload = await dbService.导出存档数据();
    const saves = 去重云同步存档列表(Array.isArray(savePayload.saves) ? savePayload.saves : []);
    // 完整存档包同时带上提示词类设置（提示词池 / 内置提示词 / 世界书 / 世界书预设组），
    // 这样玩家只按一个按钮就能把「存档 + 世界书」一起搬走；界面视觉设置仍按设备保留。
    const settings = await 读取全部待同步设置({ includePromptSettings: true });

    const assetIds = new Set<string>();
    收集图片资源引用ID({ ...savePayload, saves }, assetIds);
    settings.forEach((item) => 收集图片资源引用ID(item.value, assetIds));
    const assets = await 读取图片资源记录(assetIds);

    const files: Record<string, Uint8Array> = {};
    const saveIndex: 云同步存档索引项[] = [];
    const settingsIndex: 云同步设置索引项[] = [];
    const assetIndex: 云同步图片索引项[] = [];

    saves.forEach((save, index) => {
        const saveKey = 构建存档键(save, index);
        const file = `saves/${saveKey}.json`;
        saveIndex.push({
            key: saveKey,
            syncKey: 构建存档同步键(save),
            seriesId: 读取文本((save?.元数据 as any)?.存档系列ID),
            parentHash: 读取文本((save?.元数据 as any)?.存档父节点哈希),
            rootHash: 读取文本((save?.元数据 as any)?.存档根节点哈希),
            lineageDepth: Math.max(0, Math.floor(Number((save?.元数据 as any)?.存档谱系深度 || 0))),
            类型: save?.类型 === 'auto' ? 'auto' : 'manual',
            时间戳: Number(save?.时间戳) || Date.now(),
            标题: 读取文本(save?.角色数据?.姓名) || '未知角色',
            file
        });
        files[file] = strToU8(JSON.stringify(save, null, 2));
    });

    settings.forEach((item) => {
        const category = 安全路径段(item.category || 'unknown', 'unknown');
        const keySafe = 安全路径段(item.key, 'setting');
        const file = `settings/${category}/${keySafe}.json`;
        settingsIndex.push({
            key: item.key,
            category: item.category,
            file
        });
        files[file] = strToU8(JSON.stringify(item.value, null, 2));
    });

    assets.forEach((asset) => {
        const { bytes, mimeType } = dataUrl转二进制(asset.dataUrl);
        const extension = 从Mime推断扩展名(mimeType);
        const file = `assets/bin/${asset.id}.${extension}`;
        assetIndex.push({
            id: asset.id,
            file,
            mimeType,
            createdAt: asset.createdAt
        });
        files[file] = bytes;
    });

    const manifest: 云同步ZIP清单 = {
        format: 云同步ZIP格式标识,
        version: 云同步ZIP版本,
        exportedAt: new Date().toISOString(),
        saves: {
            indexFile: 'saves/index.json',
            count: saveIndex.length
        },
        settings: {
            indexFile: 'settings/index.json',
            count: settingsIndex.length
        },
        assets: {
            indexFile: 'assets/index.json',
            count: assetIndex.length
        },
        includesPromptSettings: true
    };

    files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
    files[manifest.saves.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: saveIndex }, null, 2));
    files[manifest.settings.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: settingsIndex }, null, 2));
    files[manifest.assets.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: assetIndex }, null, 2));

    return zipSync(files);
};

const 构建设置云同步ZIP二进制 = async (): Promise<Uint8Array> => {
    const settings = await 读取全部待同步设置({
        includePromptSettings: true,
        includeDeviceLocalSettings: true
    });

    const assetIds = new Set<string>();
    settings.forEach((item) => 收集图片资源引用ID(item.value, assetIds));
    const assets = await 读取图片资源记录(assetIds);

    const files: Record<string, Uint8Array> = {};
    const settingsIndex: 云同步设置索引项[] = [];
    const assetIndex: 云同步图片索引项[] = [];

    settings.forEach((item) => {
        const category = 安全路径段(item.category || 'unknown', 'unknown');
        const keySafe = 安全路径段(item.key, 'setting');
        const file = `settings/${category}/${keySafe}.json`;
        settingsIndex.push({
            key: item.key,
            category: item.category,
            file
        });
        files[file] = strToU8(JSON.stringify(item.value, null, 2));
    });

    assets.forEach((asset) => {
        const { bytes, mimeType } = dataUrl转二进制(asset.dataUrl);
        const extension = 从Mime推断扩展名(mimeType);
        const file = `assets/bin/${asset.id}.${extension}`;
        assetIndex.push({
            id: asset.id,
            file,
            mimeType,
            createdAt: asset.createdAt
        });
        files[file] = bytes;
    });

    const manifest: 云同步ZIP清单 = {
        format: 云同步ZIP格式标识,
        version: 云同步ZIP版本,
        exportedAt: new Date().toISOString(),
        saves: {
            indexFile: 'saves/index.json',
            count: 0
        },
        settings: {
            indexFile: 'settings/index.json',
            count: settingsIndex.length
        },
        assets: {
            indexFile: 'assets/index.json',
            count: assetIndex.length
        },
        includesPromptSettings: true
    };

    files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
    files[manifest.saves.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: [] }, null, 2));
    files[manifest.settings.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: settingsIndex }, null, 2));
    files[manifest.assets.indexFile] = strToU8(JSON.stringify({ version: 云同步ZIP版本, items: assetIndex }, null, 2));

    return zipSync(files);
};

const 清空并写入图片资源 = async (assets: Array<{ id: string; dataUrl: string; createdAt: number }>): Promise<void> => {
    const db = await dbService.初始化数据库();
    await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction([图片资源存储名], 'readwrite');
        const store = transaction.objectStore(图片资源存储名);
        store.clear();
        assets.forEach((asset) => {
            store.put({
                id: asset.id,
                dataUrl: asset.dataUrl,
                createdAt: asset.createdAt
            });
        });
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
    try {
        await dbService.预热图片资源缓存();
    } catch (error) {
        console.warn('云同步恢复后预热图片资源缓存失败，已跳过缓存刷新:', error);
    }
};

export async function extractSyncData(): Promise<Uint8Array> {
    return await 构建云同步ZIP二进制();
}

export async function extractSettingsSyncData(): Promise<Uint8Array> {
    return await 构建设置云同步ZIP二进制();
}

export async function restoreSyncData(zipBytes: Uint8Array): Promise<云同步恢复结果> {
    let stage: 云同步恢复阶段 = 'reading_archive';
    let saveCount = 0;
    let settingCount = 0;
    let assetCount = 0;
    let importedSaveCount = 0;
    let importedSettingCount = 0;
    let importedAssetCount = 0;
    let exportedAt: string | null = null;
    let manifestVersion: number | null = null;

    try {
        stage = 'reading_manifest';
        const entries = unzipSync(zipBytes);
        const manifestEntry = entries['manifest.json'];
        if (!manifestEntry) {
            throw new Error('云存档缺少 manifest 清单');
        }

        const manifest = JSON.parse(strFromU8(manifestEntry)) as 云同步ZIP清单;
        exportedAt = typeof manifest?.exportedAt === 'string' ? manifest.exportedAt : null;
        manifestVersion = Number.isFinite(manifest?.version) ? Number(manifest.version) : null;
        if (manifest?.format !== 云同步ZIP格式标识 || Number(manifest?.version) !== 云同步ZIP版本) {
            throw new Error('云存档格式不受支持，请重新上传一次云存档。');
        }

        stage = 'reading_indexes';
        const savesIndexEntry = entries[manifest.saves.indexFile];
        const settingsIndexEntry = entries[manifest.settings.indexFile];
        const assetsIndexEntry = entries[manifest.assets.indexFile];
        if (!savesIndexEntry || !settingsIndexEntry || !assetsIndexEntry) {
            throw new Error('云存档索引文件不完整');
        }

        const savesIndex = JSON.parse(strFromU8(savesIndexEntry)) as { items?: 云同步存档索引项[] };
        const settingsIndex = JSON.parse(strFromU8(settingsIndexEntry)) as { items?: 云同步设置索引项[] };
        const assetsIndex = JSON.parse(strFromU8(assetsIndexEntry)) as { items?: 云同步图片索引项[] };

        const indexedSaveList = Array.isArray(savesIndex.items) ? savesIndex.items : [];
        const settingsList = Array.isArray(settingsIndex.items) ? settingsIndex.items : [];
        const assetList = Array.isArray(assetsIndex.items) ? assetsIndex.items : [];
        settingCount = settingsList.length;
        assetCount = assetList.length;

        const fallbackSaveList: 云同步存档索引项[] = indexedSaveList.length > 0
            ? []
            : Object.keys(entries)
                .filter((path) => path.startsWith('saves/') && path.endsWith('.json') && path !== manifest.saves.indexFile)
                .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
                .map((file, index) => ({
                    key: `fallback_${index}`,
                    类型: 'manual',
                    时间戳: Date.now(),
                    标题: file,
                    file
                }));

        const saveList = indexedSaveList.length > 0 ? indexedSaveList : fallbackSaveList;
        saveCount = saveList.length;

        stage = 'reading_payloads';
        const saves = 去重云同步存档列表(saveList
            .map((item) => {
                const entry = entries[item.file];
                if (!entry) {
                    throw new Error(`缺少存档文件：${item.file}`);
                }
                return JSON.parse(strFromU8(entry));
            })
            .filter((item) => item && typeof item === 'object'));

        const hasSaveData = saves.length > 0;
        const hasSettingData = settingsList.length > 0;
        const hasAssetData = assetList.length > 0;

        if (!hasSaveData && !hasSettingData && !hasAssetData) {
            throw new Error('云存档中未找到可恢复的数据');
        }

        if (hasSaveData) {
            stage = 'restoring_saves';
            // 云恢复已经在 UI 中做过明确覆盖确认，这里不再受本地“存档保护”拦截。
            const saveImportResult = await dbService.导入存档数据(saves, { 覆盖现有: true, 忽略存档保护: true });
            importedSaveCount = saveImportResult.imported;
        }

        stage = 'restoring_settings';
        // 旧版存档包不含提示词类设置：只有清单明确声明包含时才允许覆盖/删除本地提示词与世界书，
        // 否则恢复旧备份会把玩家本地的提示词池、内置提示词、世界书当成「多余项」清掉。
        const 包内包含提示词设置 = manifest.includesPromptSettings === true;
        const 应跳过恢复设置键 = (key: string): boolean => {
            if (!key || key === GITHUB_TOKEN_KEY) return true;
            if (是设备本地设置键(key)) return true;
            return !包内包含提示词设置 && 是否提示词相关键(key);
        };
        const importedSettingKeys = new Set(settingsList.map((item) => item.key).filter(Boolean));
        const currentSettings = await dbService.获取设置管理清单();
        for (const current of currentSettings) {
            if (应跳过恢复设置键(current.key)) continue;
            if (!importedSettingKeys.has(current.key)) {
                await dbService.删除设置(current.key);
            }
        }

        for (const item of settingsList) {
            if (应跳过恢复设置键(item.key)) continue;
            const entry = entries[item.file];
            if (!entry) {
                throw new Error(`缺少设置文件：${item.file}`);
            }
            const value = JSON.parse(strFromU8(entry));
            await dbService.保存设置(item.key, value);
            importedSettingCount += 1;
        }

        stage = 'restoring_assets';
        const importedAssets = assetList.map((item) => {
            const entry = entries[item.file];
            if (!entry) {
                throw new Error(`缺少图片资源文件：${item.file}`);
            }
            return {
                id: item.id,
                dataUrl: 二进制转DataUrl(entry, item.mimeType || 'application/octet-stream'),
                createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : Date.now()
            };
        });

        await 清空并写入图片资源(importedAssets);
        importedAssetCount = importedAssets.length;

        stage = 'cleanup';
        try {
            await dbService.清理未引用图片资源();
        } catch (error) {
            console.warn('云同步恢复后清理未引用图片资源失败，已跳过本次清理:', error);
        }

        const result: 云同步恢复结果 = {
            success: true,
            stage: 'completed',
            stageLabel: 获取恢复阶段文案('completed'),
            error: null,
            saveCount,
            settingCount,
            assetCount,
            importedSaveCount,
            importedSettingCount,
            importedAssetCount,
            exportedAt,
            manifestVersion,
            timestamp: new Date().toISOString()
        };
        记录最近云同步恢复诊断(result);
        return result;
    } catch (e) {
        const result: 云同步恢复结果 = {
            success: false,
            stage,
            stageLabel: 获取恢复阶段文案(stage),
            error: 提取错误消息(e),
            saveCount,
            settingCount,
            assetCount,
            importedSaveCount,
            importedSettingCount,
            importedAssetCount,
            exportedAt,
            manifestVersion,
            timestamp: new Date().toISOString()
        };
        console.error('恢复数据失败:', result, e);
        记录最近云同步恢复诊断(result);
        return result;
    }
}

export async function restoreSettingsSyncData(zipBytes: Uint8Array): Promise<云同步恢复结果> {
    let stage: 云同步恢复阶段 = 'reading_archive';
    let settingCount = 0;
    let assetCount = 0;
    let importedSettingCount = 0;
    let importedAssetCount = 0;
    let exportedAt: string | null = null;
    let manifestVersion: number | null = null;

    try {
        stage = 'reading_manifest';
        const entries = unzipSync(zipBytes);
        const manifestEntry = entries['manifest.json'];
        if (!manifestEntry) {
            throw new Error('云设置包缺少 manifest 清单');
        }

        const manifest = JSON.parse(strFromU8(manifestEntry)) as 云同步ZIP清单;
        exportedAt = typeof manifest?.exportedAt === 'string' ? manifest.exportedAt : null;
        manifestVersion = Number.isFinite(manifest?.version) ? Number(manifest.version) : null;
        if (manifest?.format !== 云同步ZIP格式标识 || Number(manifest?.version) !== 云同步ZIP版本) {
            throw new Error('云设置包格式不受支持，请重新上传一次设置。');
        }

        stage = 'reading_indexes';
        const settingsIndexEntry = entries[manifest.settings.indexFile];
        const assetsIndexEntry = entries[manifest.assets.indexFile];
        if (!settingsIndexEntry || !assetsIndexEntry) {
            throw new Error('云设置包索引文件不完整');
        }

        const settingsIndex = JSON.parse(strFromU8(settingsIndexEntry)) as { items?: 云同步设置索引项[] };
        const assetsIndex = JSON.parse(strFromU8(assetsIndexEntry)) as { items?: 云同步图片索引项[] };
        const settingsList = Array.isArray(settingsIndex.items) ? settingsIndex.items : [];
        const assetList = Array.isArray(assetsIndex.items) ? assetsIndex.items : [];
        settingCount = settingsList.length;
        assetCount = assetList.length;

        if (settingsList.length === 0 && assetList.length === 0) {
            throw new Error('云设置包中未找到可恢复的设置数据');
        }

        stage = 'restoring_settings';
        const importedSettingKeys = new Set(settingsList.map((item) => item.key).filter(Boolean));
        const currentSettings = await dbService.获取设置管理清单();
        for (const current of currentSettings) {
            if (!current.key || 是云同步内部设置键(current.key)) continue;
            if (!importedSettingKeys.has(current.key)) {
                await dbService.删除设置(current.key);
            }
        }

        for (const item of settingsList) {
            if (!item.key || 是云同步内部设置键(item.key)) continue;
            const entry = entries[item.file];
            if (!entry) {
                throw new Error(`缺少设置文件：${item.file}`);
            }
            const value = JSON.parse(strFromU8(entry));
            await dbService.保存设置(item.key, value);
            importedSettingCount += 1;
        }

        stage = 'restoring_assets';
        const importedAssets = assetList.map((item) => {
            const entry = entries[item.file];
            if (!entry) {
                throw new Error(`缺少图片资源文件：${item.file}`);
            }
            return {
                id: item.id,
                dataUrl: 二进制转DataUrl(entry, item.mimeType || 'application/octet-stream'),
                createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : Date.now()
            };
        });

        await 写入图片资源(importedAssets);
        importedAssetCount = importedAssets.length;

        stage = 'cleanup';
        try {
            await dbService.清理未引用图片资源();
        } catch (error) {
            console.warn('云设置恢复后清理未引用图片资源失败，已跳过本次清理:', error);
        }

        const result: 云同步恢复结果 = {
            success: true,
            stage: 'completed',
            stageLabel: 获取恢复阶段文案('completed'),
            error: null,
            saveCount: 0,
            settingCount,
            assetCount,
            importedSaveCount: 0,
            importedSettingCount,
            importedAssetCount,
            exportedAt,
            manifestVersion,
            timestamp: new Date().toISOString()
        };
        记录最近云同步恢复诊断(result);
        return result;
    } catch (e) {
        const result: 云同步恢复结果 = {
            success: false,
            stage,
            stageLabel: 获取恢复阶段文案(stage),
            error: 提取错误消息(e),
            saveCount: 0,
            settingCount,
            assetCount,
            importedSaveCount: 0,
            importedSettingCount,
            importedAssetCount,
            exportedAt,
            manifestVersion,
            timestamp: new Date().toISOString()
        };
        console.error('恢复设置失败:', result, e);
        记录最近云同步恢复诊断(result);
        return result;
    }
}

export async function fetchSyncMetaData(token: string, preferredRepo?: string): Promise<{ exists: boolean; updatedAt: string | null; url: string | null }> {
    try {
        if (preferredRepo) {
            setBoundRepoConfig(preferredRepo);
        }
        const config = await 获取仓库配置(token);
        await 确保私有仓库存在(token, config);
        const release = await 确保Release存在(token, config);
        const manifestAsset = 查找分卷清单附件(release);
        const partAssets = 查找分卷附件列表(release);
        return {
            exists: Boolean(manifestAsset) && partAssets.length > 0,
            updatedAt: 读取文本(manifestAsset?.updated_at) || 读取文本(partAssets[0]?.updated_at) || null,
            url: 读取文本(release?.html_url) || 获取仓库URL(config)
        };
    } catch {
        return { exists: false, updatedAt: null, url: null };
    }
}

export async function fetchSettingsSyncMetaData(token: string, preferredRepo?: string): Promise<{ exists: boolean; updatedAt: string | null; url: string | null }> {
    try {
        if (preferredRepo) {
            setBoundRepoConfig(preferredRepo);
        }
        const config = await 获取仓库配置(token);
        await 确保私有仓库存在(token, config);
        const release = await 确保Release存在(token, config);
        const settingsAsset = 查找设置云同步附件(release);
        return {
            exists: Boolean(settingsAsset),
            updatedAt: 读取文本(settingsAsset?.updated_at) || null,
            url: 读取文本(release?.html_url) || 获取仓库URL(config)
        };
    } catch {
        return { exists: false, updatedAt: null, url: null };
    }
}

export async function uploadToCloud(token: string, onProgress?: 云同步进度回调): Promise<boolean> {
    const emit = 创建进度发射器(onProgress);
    emit({ direction: 'upload', stage: 'packing', message: '正在整理本地存档与设置...', totalBytes: 0, transferredBytes: 0 });

    const config = await 获取仓库配置(token);
    await 确保私有仓库存在(token, config);
    let release = await 确保Release存在(token, config);
    const zipBytes = await extractSyncData();
    const parts = 切分分卷(zipBytes);
    const totalBytes = zipBytes.length;

    emit({
        direction: 'upload',
        stage: 'uploading',
        message: `开始上传，共 ${parts.length} 个分卷`,
        totalBytes,
        transferredBytes: 0,
        partIndex: 0,
        partCount: parts.length
    });

    await 删除旧云同步附件(token, config, release);
    release = await 确保Release存在(token, config);

    let transferredBytes = 0;
    for (let index = 0; index < parts.length; index += 1) {
        const part = parts[index];
        const fileName = 构建分卷文件名(index);
        emit({
            direction: 'upload',
            stage: 'uploading',
            message: `正在上传分卷 ${index + 1}/${parts.length}`,
            totalBytes,
            transferredBytes,
            partIndex: index + 1,
            partCount: parts.length
        });
        await 上传单个附件(token, release, fileName, part, 'application/octet-stream', (uploadedBytes, totalPartBytes) => {
            emit({
                direction: 'upload',
                stage: 'uploading',
                message: `正在上传分卷 ${index + 1}/${parts.length}`,
                totalBytes,
                transferredBytes: transferredBytes + uploadedBytes,
                partIndex: index + 1,
                partCount: parts.length
            });
            if (uploadedBytes >= totalPartBytes) {
                emit({
                    direction: 'upload',
                    stage: 'uploading',
                    message: `分卷 ${index + 1}/${parts.length} 已发送，等待云端确认...`,
                    totalBytes,
                    transferredBytes: transferredBytes + uploadedBytes,
                    partIndex: index + 1,
                    partCount: parts.length
                });
            }
        });
        transferredBytes += part.length;
        emit({
            direction: 'upload',
            stage: 'uploading',
            message: `分卷 ${index + 1}/${parts.length} 上传完成`,
            totalBytes,
            transferredBytes,
            partIndex: index + 1,
            partCount: parts.length
        });
    }

    const manifest: 云同步分卷清单 = {
        format: 'wuxia-cloud-sync-multipart',
        version: 云同步ZIP版本,
        exportedAt: new Date().toISOString(),
        fileName: CLOUD_ZIP_FILENAME,
        totalSize: totalBytes,
        partSize: 云同步分卷大小,
        partCount: parts.length,
        parts: parts.map((part, index) => ({
            name: 构建分卷文件名(index),
            size: part.length,
            index
        }))
    };

    await 上传单个附件(token, release, 云同步分卷清单文件名, strToU8(JSON.stringify(manifest, null, 2)), 'application/json');
    emit({
        direction: 'upload',
        stage: 'idle',
        message: '云同步上传完成',
        totalBytes,
        transferredBytes: totalBytes,
        partIndex: parts.length,
        partCount: parts.length
    });
    return true;
}

export async function uploadSettingsToCloud(token: string, onProgress?: 云同步进度回调): Promise<boolean> {
    const emit = 创建进度发射器(onProgress);
    emit({ direction: 'upload', stage: 'packing', message: '正在整理本地设置...', totalBytes: 0, transferredBytes: 0 });

    const config = await 获取仓库配置(token);
    await 确保私有仓库存在(token, config);
    let release = await 确保Release存在(token, config);
    const zipBytes = await 构建设置云同步ZIP二进制();
    const totalBytes = zipBytes.length;

    emit({
        direction: 'upload',
        stage: 'uploading',
        message: '正在上传设置包...',
        totalBytes,
        transferredBytes: 0,
        partIndex: 1,
        partCount: 1
    });

    await 删除旧设置云同步附件(token, config, release);
    release = await 确保Release存在(token, config);

    await 上传单个附件(token, release, CLOUD_SETTINGS_ZIP_FILENAME, zipBytes, 'application/zip', (uploadedBytes) => {
        emit({
            direction: 'upload',
            stage: 'uploading',
            message: '正在上传设置包...',
            totalBytes,
            transferredBytes: Math.min(uploadedBytes, totalBytes),
            partIndex: 1,
            partCount: 1
        });
    });

    emit({
        direction: 'upload',
        stage: 'idle',
        message: '设置同步上传完成',
        totalBytes,
        transferredBytes: totalBytes,
        partIndex: 1,
        partCount: 1
    });
    return true;
}

export async function downloadFromCloud(token: string, onProgress?: 云同步进度回调): Promise<云同步恢复结果> {
    const emit = 创建进度发射器(onProgress);
    const config = await 获取仓库配置(token);
    await 确保私有仓库存在(token, config);
    const release = await 确保Release存在(token, config);
    const manifestAsset = 查找分卷清单附件(release);
    const manifestUrl = 读取文本(manifestAsset?.url) || 读取文本(manifestAsset?.browser_download_url);
    if (!manifestAsset || !manifestUrl) {
        const rebuiltManifest = 从Release附件重建分卷清单(release);
        if (rebuiltManifest) {
            const rebuiltResult = await 下载分卷并恢复(token, release, rebuiltManifest, emit, '未找到分卷清单，已根据云端分卷附件继续恢复');
            if (rebuiltResult.success || !是否无效ZIP错误(rebuiltResult)) return rebuiltResult;

            const legacyResult = await 尝试旧版整包恢复(token, release, emit, '分卷内容不可用，正在改用旧版云端存档整包...');
            if (legacyResult?.success) return legacyResult;
            return {
                ...rebuiltResult,
                error: 拼接错误(
                    rebuiltResult.error || 'invalid zip data',
                    legacyResult?.error ? `旧版整包也无法恢复：${legacyResult.error}` : null,
                    '云端分卷内容不是有效存档压缩包，可能是上一次上传中断或云端附件不完整；请在仍有完整本地存档的设备上重新上传一次云存档。'
                )
            };
        }

        const legacyResult = await 尝试旧版整包恢复(token, release, emit, '正在读取旧版云端存档整包...');
        if (!legacyResult) {
            throw new Error('未在私有仓库 Release 中找到云同步分卷清单或旧版云存档整包');
        }
        return legacyResult;
    }

    emit({ direction: 'download', stage: 'downloading', message: '正在读取云端分卷清单...', totalBytes: 0, transferredBytes: 0 });
    const manifestDownload = await 下载Release附件二进制(token, manifestUrl);
    let manifest: 云同步分卷清单;
    try {
        manifest = 解析分卷清单(strFromU8(manifestDownload.bytes), manifestDownload.previewText);
    } catch (manifestError) {
        const rebuiltManifest = 从Release附件重建分卷清单(release);
        if (rebuiltManifest) {
            const rebuiltResult = await 下载分卷并恢复(token, release, rebuiltManifest, emit, '分卷清单不可用，已根据云端分卷附件继续恢复');
            if (rebuiltResult.success || !是否无效ZIP错误(rebuiltResult)) return rebuiltResult;

            const legacyResult = await 尝试旧版整包恢复(token, release, emit, '分卷内容不可用，正在改用旧版云端存档整包...');
            if (legacyResult?.success) return legacyResult;
            return {
                ...rebuiltResult,
                error: 拼接错误(
                    rebuiltResult.error || 'invalid zip data',
                    legacyResult?.error ? `旧版整包也无法恢复：${legacyResult.error}` : null,
                    '云端分卷内容不是有效存档压缩包，可能是上一次上传中断或云端附件不完整；请在仍有完整本地存档的设备上重新上传一次云存档。'
                )
            };
        }

        const legacyResult = await 尝试旧版整包恢复(token, release, emit, '分卷清单不可用，正在改用旧版云端存档整包...');
        if (legacyResult) return legacyResult;
        throw manifestError;
    }
    const multipartResult = await 下载分卷并恢复(token, release, manifest, emit);
    if (multipartResult.success) return multipartResult;

    const legacyResult = await 尝试旧版整包恢复(token, release, emit, '分卷内容不可用，正在改用旧版云端存档整包...');
    if (legacyResult?.success) return legacyResult;

    return {
        ...multipartResult,
        error: 拼接错误(
            multipartResult.error,
            legacyResult?.error ? `旧版整包也无法恢复：${legacyResult.error}` : null,
            是否无效ZIP错误(multipartResult)
                ? '云端分卷内容不是有效存档压缩包，可能是上一次上传中断或云端附件不完整；请在仍有完整本地存档的设备上重新上传一次云存档。'
                : null
        )
    };
}

export async function downloadSettingsFromCloud(token: string, onProgress?: 云同步进度回调): Promise<云同步恢复结果> {
    const emit = 创建进度发射器(onProgress);
    const config = await 获取仓库配置(token);
    await 确保私有仓库存在(token, config);
    const release = await 确保Release存在(token, config);
    const settingsPackage = 查找设置云同步下载地址(release);
    if (!settingsPackage) {
        throw new Error('未在私有仓库 Release 中找到云端设置包，请先上传一次设置。');
    }

    emit({ direction: 'download', stage: 'downloading', message: '正在下载云端设置...', totalBytes: Number(settingsPackage.asset.size) || 0, transferredBytes: 0, partIndex: 1, partCount: 1 });
    const download = await 下载Release附件二进制(token, settingsPackage.url);
    emit({ direction: 'download', stage: 'restoring', message: '正在恢复本地设置...', totalBytes: download.bytes.length, transferredBytes: download.bytes.length, partIndex: 1, partCount: 1 });
    const result = await restoreSettingsSyncData(download.bytes);
    emit({
        direction: 'download',
        stage: 'idle',
        message: result.success ? '设置同步恢复完成' : '设置同步恢复失败',
        totalBytes: download.bytes.length,
        transferredBytes: download.bytes.length,
        partIndex: 1,
        partCount: 1
    });
    return result;
}

const 下载分卷并恢复 = async (
    token: string,
    release: ReleaseInfo,
    manifest: 云同步分卷清单,
    emit: (patch: Partial<云同步进度状态>) => void,
    firstMessage?: string
): Promise<云同步恢复结果> => {
    const assetMap = new Map((release.assets || []).map((asset) => [asset.name, asset]));

    let transferredBytes = 0;
    const parts: Uint8Array[] = [];
    for (let index = 0; index < manifest.parts.length; index += 1) {
        const partMeta = manifest.parts[index];
        const asset = assetMap.get(partMeta.name);
        const downloadUrl = 读取文本(asset?.url) || 读取文本(asset?.browser_download_url);
        if (!asset || !downloadUrl) {
            throw new Error(`缺少云端分卷：${partMeta.name}`);
        }
        emit({
            direction: 'download',
            stage: 'downloading',
            message: index === 0 && firstMessage ? firstMessage : `正在下载分卷 ${index + 1}/${manifest.partCount}`,
            totalBytes: manifest.totalSize,
            transferredBytes,
            partIndex: index + 1,
            partCount: manifest.partCount
        });
        const partDownload = await 下载Release附件二进制(token, downloadUrl);
        const partBytes = partDownload.bytes;
        const expectedPartSize = Number(partMeta.size) || 0;
        const normalizedContentType = partDownload.contentType.toLowerCase();
        const suspiciousContentType =
            normalizedContentType.includes('text/html') ||
            normalizedContentType.includes('application/json') ||
            normalizedContentType.includes('text/plain');

        if (suspiciousContentType) {
            throw new Error(
                `分卷 ${partMeta.name} 返回了异常内容类型 ${partDownload.contentType}` +
                `${partDownload.previewText ? `，内容预览：${partDownload.previewText}` : ''}`
            );
        }

        if (expectedPartSize > 0 && partBytes.length !== expectedPartSize) {
            throw new Error(
                `分卷 ${partMeta.name} 大小不匹配，期望 ${expectedPartSize} 字节，实际 ${partBytes.length} 字节` +
                `${partDownload.contentType ? `，内容类型：${partDownload.contentType}` : ''}` +
                `${partDownload.previewText ? `，内容预览：${partDownload.previewText}` : ''}`
            );
        }

        parts.push(partBytes);
        transferredBytes += partBytes.length;
        emit({
            direction: 'download',
            stage: 'downloading',
            message: `分卷 ${index + 1}/${manifest.partCount} 下载完成`,
            totalBytes: manifest.totalSize,
            transferredBytes,
            partIndex: index + 1,
            partCount: manifest.partCount
        });
    }

    emit({
        direction: 'download',
        stage: 'restoring',
        message: '正在拼接分卷并恢复本地数据...',
        totalBytes: manifest.totalSize,
        transferredBytes: manifest.totalSize,
        partIndex: manifest.partCount,
        partCount: manifest.partCount
    });

    const zipBytes = 拼接分卷(parts);
    if (!是否ZIP文件头(zipBytes)) {
        const preview = 提取文本预览(zipBytes, 'text/plain');
        const result = 构建云同步恢复失败结果(
            'reading_archive',
            `云端分卷拼接后不是有效 zip data${preview ? `，内容预览：${preview}` : ''}`
        );
        记录最近云同步恢复诊断(result);
        return result;
    }
    const restored = await restoreSyncData(zipBytes);
    emit({
        direction: 'download',
        stage: 'idle',
        message: restored.success ? '云同步恢复完成' : `云同步恢复失败：${restored.stageLabel}${restored.error ? ` - ${restored.error}` : ''}`,
        totalBytes: manifest.totalSize,
        transferredBytes: manifest.totalSize,
        partIndex: manifest.partCount,
        partCount: manifest.partCount
    });
    return restored;
};

const 尝试旧版整包恢复 = async (
    token: string,
    release: ReleaseInfo,
    emit: (patch: Partial<云同步进度状态>) => void,
    startMessage: string
): Promise<云同步恢复结果 | null> => {
    const legacy = 查找旧版整包下载地址(release);
    if (!legacy) return null;

    emit({ direction: 'download', stage: 'downloading', message: startMessage, totalBytes: Number(legacy.asset.size) || 0, transferredBytes: 0 });
    const legacyDownload = await 下载Release附件二进制(token, legacy.url);
    const restored = await restoreSyncData(legacyDownload.bytes);
    emit({
        direction: 'download',
        stage: 'idle',
        message: restored.success ? '旧版云同步恢复完成' : `旧版云同步恢复失败：${restored.stageLabel}${restored.error ? ` - ${restored.error}` : ''}`,
        totalBytes: legacyDownload.bytes.length,
        transferredBytes: legacyDownload.bytes.length,
        partIndex: 1,
        partCount: 1
    });
    return restored;
};
