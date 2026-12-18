export type 游玩请求超时设置结构 = {
    首次响应超时秒: number;
    流式空闲超时秒: number;
    /** 单回合总等待上限（分钟），0=不限。到限中止本回合并走失败决策，不静默重试。 */
    单回合总等待上限分钟?: number;
};

export const 游玩请求超时下限秒 = 60;
export const 游玩请求超时上限秒 = 1800;
export const 单回合总等待上限分钟最大值 = 180;

export const 默认游玩请求超时设置: 游玩请求超时设置结构 = {
    首次响应超时秒: 120,
    流式空闲超时秒: 120,
    单回合总等待上限分钟: 0
};

const 规范化秒数 = (value: unknown, fallback: number): number => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(游玩请求超时下限秒, Math.min(游玩请求超时上限秒, Math.floor(parsed)));
};

const 规范化总等待上限分钟 = (value: unknown): number => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.min(单回合总等待上限分钟最大值, Math.floor(parsed));
};

export const 规范化游玩请求超时设置 = (raw?: Partial<游玩请求超时设置结构> | null): 游玩请求超时设置结构 => {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
        首次响应超时秒: 规范化秒数(source.首次响应超时秒, 默认游玩请求超时设置.首次响应超时秒),
        流式空闲超时秒: 规范化秒数(source.流式空闲超时秒, 默认游玩请求超时设置.流式空闲超时秒),
        单回合总等待上限分钟: 规范化总等待上限分钟(source.单回合总等待上限分钟)
    };
};

export const 游玩请求超时秒转毫秒 = (seconds: unknown, fallbackSeconds = 默认游玩请求超时设置.首次响应超时秒): number => (
    规范化秒数(seconds, fallbackSeconds) * 1000
);

export const 获取游玩请求超时毫秒 = (raw?: Partial<游玩请求超时设置结构> | null): { firstResponseMs: number; idleMs: number } => {
    const normalized = 规范化游玩请求超时设置(raw);
    return {
        firstResponseMs: normalized.首次响应超时秒 * 1000,
        idleMs: normalized.流式空闲超时秒 * 1000
    };
};

/** 开局世界观/境界生成整阶段超时：至少 300 秒，玩家调大请求超时后跟随放大。 */
export const 获取开局阶段超时毫秒 = (raw?: Partial<游玩请求超时设置结构> | null): number => {
    const normalized = 规范化游玩请求超时设置(raw);
    return Math.max(300, normalized.首次响应超时秒, normalized.流式空闲超时秒) * 1000;
};

/** 单回合总等待上限毫秒，0 表示不限。 */
export const 获取单回合总等待上限毫秒 = (raw?: Partial<游玩请求超时设置结构> | null): number => (
    规范化游玩请求超时设置(raw).单回合总等待上限分钟! * 60000
);

/** 总预算到限错误：不可重试，避免外层自动重试再等一轮。 */
export const 创建单回合总等待超时错误 = (上限分钟: number): Error & { 不可重试: boolean } => {
    const error = new Error(
        `本回合总等待已达上限 ${上限分钟} 分钟，已中止生成。可换渠道/模型后重ROLL，或在设置→游戏设置「AI 请求超时」调大/关闭单回合总等待上限。`
    ) as Error & { 不可重试: boolean };
    error.name = 'TurnBudgetExceededError';
    error.不可重试 = true;
    return error;
};
