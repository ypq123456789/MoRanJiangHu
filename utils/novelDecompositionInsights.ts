export interface 解析后伏笔洞察条目 {
    raw: string;
    内容: string;
    强度: number | null;
    分类: string;
}

export interface 解析后节奏指标条目 {
    raw: string;
    阶段标签: string;
    紧凑度: number | null;
    冲突烈度: number | null;
    摘要: string;
}

export interface 分类后世界设定规则 {
    力量规则: string[];
    地域环境: string[];
    社会秩序: string[];
    禁忌边界: string[];
}

export const 解析单条伏笔洞察 = (line: string): 解析后伏笔洞察条目 => {
    const raw = (line || '').trim();
    const strengthMatch = raw.match(/(?:强度\s*[：: ]?\s*(\d{1,2})\s*\/\s*10|(\d{1,2})\s*\/\s*10)/u);
    const parsedNum = strengthMatch ? Number(strengthMatch[1] || strengthMatch[2]) : NaN;
    const 强度 = Number.isFinite(parsedNum) ? Math.max(1, Math.min(10, parsedNum)) : null;

    const tagMatch = raw.match(/^[\[【](?:强度\s*\d{1,2}\s*\/\s*10\s*[｜|]?\s*)?([^\]】]+)[\]】]\s*/u);
    const 分类 = tagMatch?.[1]?.replace(/强度\s*\d{1,2}\s*\/\s*10/u, '').trim() || '剧情悬念';
    const 内容 = raw
        .replace(/[\[【][^\]】]*强度\s*\d{1,2}\s*\/\s*10[^\]】]*[\]】]/gu, '')
        .replace(/(?:[｜|]\s*)?强度\s*[：: ]?\s*\d{1,2}\s*\/\s*10/gu, '')
        .trim() || raw;

    return { raw, 内容, 强度, 分类 };
};

export const 提取伏笔强度列表 = (lines: string[]): 解析后伏笔洞察条目[] => (
    (Array.isArray(lines) ? lines : [])
        .map((line) => 解析单条伏笔洞察(line))
        .filter((item) => item.raw.length > 0)
        .sort((a, b) => (b.强度 ?? -1) - (a.强度 ?? -1))
);

export const 解析章节节奏指标 = (lines: string[]): 解析后节奏指标条目[] => (
    (Array.isArray(lines) ? lines : [])
        .map((rawLine) => {
            const raw = (rawLine || '').trim();
            if (!raw) return null;
            const stageMatch = raw.match(/(?:[\[【]节奏[：:\s]*([^\]】]+)[\]】])/u);
            const pacingMatch = raw.match(/紧凑度\s*[：: ]?\s*(\d{1,2})\s*\/\s*10/u);
            const conflictMatch = raw.match(/冲突烈度\s*[：: ]?\s*(\d{1,2})\s*\/\s*10/u);
            const 阶段标签 = stageMatch?.[1]?.trim() || '节拍';
            const 紧凑度 = pacingMatch ? Math.max(1, Math.min(10, Number(pacingMatch[1]))) : null;
            const 冲突烈度 = conflictMatch ? Math.max(1, Math.min(10, Number(conflictMatch[1]))) : null;
            const 摘要 = raw
                .replace(/[\[【]节奏[：:\s]*[^\]】]+[\]】]/gu, '')
                .replace(/(?:[｜|]\s*)?(?:紧凑度|冲突烈度)\s*[：: ]?\s*\d{1,2}\s*\/\s*10/gu, '')
                .replace(/^[｜|\s]+|[｜|\s]+$/gu, '')
                .trim() || raw;
            return { raw, 阶段标签, 紧凑度, 冲突烈度, 摘要 };
        })
        .filter((item): item is 解析后节奏指标条目 => Boolean(item))
);

export const 归类世界规则与边界 = (
    worldRules: string[] = [],
    boundaryRules: string[] = []
): 分类后世界设定规则 => {
    const 力量规则: string[] = [];
    const 地域环境: string[] = [];
    const 社会秩序: string[] = [];
    const 禁忌边界 = (Array.isArray(boundaryRules) ? boundaryRules : [])
        .map((s) => (s || '').trim())
        .filter(Boolean);

    for (const ruleRaw of (Array.isArray(worldRules) ? worldRules : [])) {
        const rule = (ruleRaw || '').trim();
        if (!rule) continue;
        if (/禁|不得|严禁|代价|反噬|上限|封锁|天花板/.test(rule)) {
            禁忌边界.push(rule);
        } else if (/灵气|修炼|境界|功法|异能|病毒|魔法|武学|体系|属性|能量/.test(rule)) {
            力量规则.push(rule);
        } else if (/城|镇|域|山|海|地形|气候|资源|秘境|副本|区域|感染区/.test(rule)) {
            地域环境.push(rule);
        } else {
            社会秩序.push(rule);
        }
    }

    return {
        力量规则: Array.from(new Set(力量规则)),
        地域环境: Array.from(new Set(地域环境)),
        社会秩序: Array.from(new Set(社会秩序)),
        禁忌边界: Array.from(new Set(禁忌边界))
    };
};
