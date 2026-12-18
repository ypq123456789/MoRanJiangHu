/**
 * 最近开局配置持久化：开局阶段失败/刷新页面后，快速重开参数（建角/世界/
 * 开局配置）不应丢失。此前只存内存 state，刷新即丢，玩家设想全没了。
 * 这里只做纯校验/序列化，存取走 dbService 设置表。
 */
export interface 最近开局配置持久化结构 {
    worldConfig: Record<string, unknown>;
    charData: Record<string, unknown>;
    openingConfig?: Record<string, unknown>;
    openingStreaming: boolean;
    openingExtraPrompt: string;
    savedAt: number;
}

export const 构建最近开局配置持久化 = (value: {
    worldConfig: unknown;
    charData: unknown;
    openingConfig?: unknown;
    openingStreaming?: unknown;
    openingExtraPrompt?: unknown;
} | null | undefined): 最近开局配置持久化结构 | null => {
    if (!value || typeof value !== 'object') return null;
    if (!value.worldConfig || typeof value.worldConfig !== 'object') return null;
    if (!value.charData || typeof value.charData !== 'object') return null;
    try {
        return JSON.parse(JSON.stringify({
            worldConfig: value.worldConfig,
            charData: value.charData,
            openingConfig: value.openingConfig && typeof value.openingConfig === 'object' ? value.openingConfig : undefined,
            openingStreaming: value.openingStreaming === true,
            openingExtraPrompt: typeof value.openingExtraPrompt === 'string' ? value.openingExtraPrompt : '',
            savedAt: Date.now()
        }));
    } catch {
        return null;
    }
};

export const 解析最近开局配置持久化 = (stored: unknown): 最近开局配置持久化结构 | null => {
    if (!stored || typeof stored !== 'object') return null;
    const parsed = 构建最近开局配置持久化(stored as any);
    if (!parsed) return null;
    const savedAt = (stored as any).savedAt;
    parsed.savedAt = typeof savedAt === 'number' && Number.isFinite(savedAt) ? savedAt : 0;
    return parsed;
};
