export type 分块缓存变化状态 = 'baseline' | 'unchanged' | 'changed' | 'added';

export type 上下文分块哈希项 = {
    id: string;
    hash: string;
    previousHash?: string;
    status: 分块缓存变化状态;
    tokens: number;
};

export type 上下文缓存前缀分析结果 = {
    items: 上下文分块哈希项[];
    hasBaseline: boolean;
    stablePrefixCount: number;
    stablePrefixTokens: number;
    totalTokens: number;
    stablePrefixPercent: number;
    firstChangedId?: string;
    overallHash: string;
};

const 内存哈希基线缓存 = new Map<string, {
    overallHash: string;
    sectionHashes: Record<string, string>;
    previousSectionHashes?: Record<string, string>;
}>();

const STORAGE_KEY_PREFIX = 'msjh_context_hash_baseline_v1:';

const 混洗32位 = (h: number): number => {
    let x = h >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x85ebca6b) >>> 0;
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35) >>> 0;
    x ^= x >>> 16;
    return x >>> 0;
};

/**
 * 计算提示词块的确定性 10 位十六进制短哈希（同步、无外部依赖，浏览器/WebView/Node 通用）。
 * 采用双路独立 32 位哈希拼接后再混洗，避免短文本或长文本的常见碰撞。
 */
export const 计算文本短哈希 = (text: string): string => {
    const src = typeof text === 'string' ? text : '';
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < src.length; i += 1) {
        const code = src.charCodeAt(i);
        h1 ^= code;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
    }
    const p1 = 混洗32位(h1 ^ src.length).toString(16).padStart(8, '0');
    const p2 = 混洗32位(h2 ^ (src.length * 31)).toString(16).padStart(8, '0');
    return `${p1}${p2}`.slice(0, 10);
};

export const 分析上下文分块缓存状态 = (
    sections: Array<{ id: string; content: string; uploadTokens?: number }>,
    previousHashes?: Record<string, string>
): 上下文缓存前缀分析结果 => {
    const hasBaseline = Boolean(previousHashes && Object.keys(previousHashes).length > 0);
    const items: 上下文分块哈希项[] = [];
    const signatureParts: string[] = [];

    for (const section of sections) {
        const hash = 计算文本短哈希(section.content || '');
        const previousHash = previousHashes?.[section.id];
        let status: 分块缓存变化状态 = 'baseline';
        if (hasBaseline) {
            if (!previousHash) {
                status = 'added';
            } else if (previousHash === hash) {
                status = 'unchanged';
            } else {
                status = 'changed';
            }
        }
        const tokens = typeof section.uploadTokens === 'number' && Number.isFinite(section.uploadTokens) && section.uploadTokens >= 0
            ? section.uploadTokens
            : 0;
        items.push({
            id: section.id,
            hash,
            previousHash,
            status,
            tokens
        });
        signatureParts.push(`${section.id}:${hash}`);
    }

    const totalTokens = items.reduce((sum, item) => sum + item.tokens, 0);
    let stablePrefixCount = 0;
    let stablePrefixTokens = 0;
    let firstChangedId: string | undefined;

    if (hasBaseline) {
        for (const item of items) {
            if (item.status === 'unchanged') {
                stablePrefixCount += 1;
                stablePrefixTokens += item.tokens;
            } else {
                firstChangedId = item.id;
                break;
            }
        }
    }

    const stablePrefixPercent = totalTokens > 0
        ? Math.min(100, Math.round((stablePrefixTokens / totalTokens) * 1000) / 10)
        : 0;

    return {
        items,
        hasBaseline,
        stablePrefixCount,
        stablePrefixTokens,
        totalTokens,
        stablePrefixPercent,
        firstChangedId,
        overallHash: 计算文本短哈希(signatureParts.join('|'))
    };
};

const 读取基线记录 = (scopeKey: string) => {
    const mem = 内存哈希基线缓存.get(scopeKey);
    if (mem) return mem;
    try {
        if (typeof sessionStorage !== 'undefined') {
            const raw = sessionStorage.getItem(`${STORAGE_KEY_PREFIX}${scopeKey}`);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed.overallHash === 'string' && parsed.sectionHashes && typeof parsed.sectionHashes === 'object') {
                    内存哈希基线缓存.set(scopeKey, parsed);
                    return parsed as {
                        overallHash: string;
                        sectionHashes: Record<string, string>;
                        previousSectionHashes?: Record<string, string>;
                    };
                }
            }
        }
    } catch {
        // 忽略无痕模式或受限环境 storage 异常
    }
    return undefined;
};

const 写入基线记录 = (
    scopeKey: string,
    record: {
        overallHash: string;
        sectionHashes: Record<string, string>;
        previousSectionHashes?: Record<string, string>;
    }
) => {
    内存哈希基线缓存.set(scopeKey, record);
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(`${STORAGE_KEY_PREFIX}${scopeKey}`, JSON.stringify(record));
        }
    } catch {
        // 忽略受限环境 storage 异常
    }
};

/**
 * 同步计算当前分块哈希并与上一次不同快照对比；
 * 同一快照多次打开页面仍保留上一次变化对比，直到出现新快照才推进基线。
 */
export const 更新并对比上下文分块基线 = (
    scopeKey: string,
    sections: Array<{ id: string; content: string; uploadTokens?: number }>
): 上下文缓存前缀分析结果 => {
    const currentHashes: Record<string, string> = {};
    const signatureParts: string[] = [];
    for (const section of sections) {
        const h = 计算文本短哈希(section.content || '');
        currentHashes[section.id] = h;
        signatureParts.push(`${section.id}:${h}`);
    }
    const overallHash = 计算文本短哈希(signatureParts.join('|'));
    const existing = 读取基线记录(scopeKey);

    if (!existing) {
        写入基线记录(scopeKey, {
            overallHash,
            sectionHashes: currentHashes
        });
        return 分析上下文分块缓存状态(sections, undefined);
    }

    if (existing.overallHash === overallHash) {
        return 分析上下文分块缓存状态(sections, existing.previousSectionHashes);
    }

    const nextRecord = {
        overallHash,
        sectionHashes: currentHashes,
        previousSectionHashes: existing.sectionHashes
    };
    写入基线记录(scopeKey, nextRecord);
    return 分析上下文分块缓存状态(sections, existing.sectionHashes);
};

export const __测试__清空上下文哈希基线 = (): void => {
    内存哈希基线缓存.clear();
};
