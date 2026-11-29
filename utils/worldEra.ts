import { normalizeCanonicalGameTime } from '../hooks/useGame/timeUtils';

// 含阶位的普通人境界（如「普通人一阶」）同样是凡人：现代/末日题材用它们表示尚未入道的起步状态。
const 凡人境界正则 = /^(凡人|普通人|未入境|无|未入门|凡俗)(?:[一二三四五六七八九十百\d]+阶|初阶|中阶|高阶|圆满)?$/;

/**
 * 功法入口是否应对玩家可见。
 *
 * 存档级开关 `启用修炼体系=false` 有两种来源：
 * 1. 玩家在设置页主动关闭（`启用修炼体系已手动设置 === true`）—— 尊重玩家，入口隐藏；
 * 2. 自定义题材包的 `identity.usesCultivation` 被写成 false（例如 baseMode 是武侠却跑了修仙剧情）或旧档遗留 ——
 *    玩家从未主动关闭，剧本里却已经学了功法、入了境界，此时入口不能跟着开关一起消失，否则玩家找不到自己的功法。
 * 规则：开关开启 → 可见；开关关闭且玩家手动设置过 → 隐藏；开关关闭且未手动设置、存档里已有功法或非凡人境界 → 仍可见。
 */
export const 功法入口应可见 = (
    role: { 功法列表?: unknown; 境界?: unknown } | null | undefined,
    cultivationSystemEnabled: boolean,
    manuallySetByPlayer = false
): boolean => {
    if (cultivationSystemEnabled) return true;
    if (manuallySetByPlayer) return false;
    const kungfuList = role?.功法列表;
    const hasKungfu = Array.isArray(kungfuList) && kungfuList.some(
        (item: any) => item && String(item?.名称 || '').trim()
    );
    if (hasKungfu) return true;
    const realm = String(role?.境界 ?? '').trim();
    return Boolean(realm) && !凡人境界正则.test(realm);
};

/** 世界纪年：由世界基底生成阶段产出，用来给开局一个真实的历史年份锚点。 */
export interface 世界纪年结构 {
    /** 纪年体系名称，例如「天启历」「灵历」「公元」。 */
    纪年名: string;
    /** 当前年号（可有可无，例如「天启」）。 */
    年号: string;
    /** 开局所处年份（纪年体系内的累计年数，>= 2；第 1 年视为未给出）。 */
    开局年份: number;
    /** 开局所处月份（1-12），为 0 表示未指定。 */
    开局月份: number;
    /** 开局所处日（1-31），为 0 表示未指定。 */
    开局日: number;
    /** 纪年说明：给玩家与后续回合看的一句话（含历史沿革简述）。 */
    纪年说明: string;
}

/** 开局默认占位时间；若开局时间仍是它，说明玩家没有自定义开局时间。 */
export const 默认开局占位时间 = '1:01:01:00:00';

const 取有界整数 = (value: unknown, min: number, max: number): number => {
    const num = typeof value === 'number' ? value : Number(typeof value === 'string' ? value.trim() : NaN);
    if (!Number.isFinite(num)) return 0;
    const int = Math.trunc(num);
    if (int < min || int > max) return 0;
    return int;
};

const 取文本 = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** 开局年份下限：提示词明确要求「禁止写成 1 年」，校验与生成要求保持一致，第 1 年视为无效并触发修补。 */
const 开局年份下限 = 2;

/** 从模型返回的任意对象里规范化出世界纪年；缺少年份或仍是第 1 年时返回 null。 */
export const 规范化世界纪年 = (raw: unknown): 世界纪年结构 | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const src = raw as Record<string, unknown>;
    const 开局年份 = 取有界整数(src.开局年份 ?? src.当前年份 ?? src.年份, 开局年份下限, 999999);
    if (开局年份 <= 0) return null;
    const 开局月份 = 取有界整数(src.开局月份 ?? src.当前月份 ?? src.月份, 1, 12);
    const 开局日 = 取有界整数(src.开局日 ?? src.当前日 ?? src.日, 1, 31);
    return {
        纪年名: 取文本(src.纪年名 ?? src.纪年名称 ?? src.历法) || '纪年',
        年号: 取文本(src.年号 ?? src.当前年号),
        开局年份,
        开局月份,
        开局日,
        纪年说明: 取文本(src.纪年说明 ?? src.说明 ?? src.历史沿革)
    };
};

/** 把纪年信息写成一句玩家可读的说明（空字段自动跳过）。 */
export const 格式化世界纪年 = (era: 世界纪年结构 | null | undefined): string => {
    if (!era) return '';
    const parts: string[] = [];
    if (era.年号) parts.push(`${era.年号}${era.开局年份}年`);
    else parts.push(`${era.纪年名}${era.开局年份}年`);
    if (era.开局月份 > 0 && era.开局日 > 0) parts.push(`${era.开局月份}月${era.开局日}日`);
    return parts.join('·');
};

/**
 * 用世界纪年合成一个标准开局时间串（`YYYY:MM:DD:HH:MM`）。
 * 月份 / 日缺省时回落到 1 月 1 日；时分沿用参考时间（通常是占位时间）的时分。
 * 返回 null 表示纪年不可用。
 */
export const 由世界纪年合成开局时间 = (
    era: 世界纪年结构 | null | undefined,
    referenceTime?: string
): string | null => {
    if (!era || !(era.开局年份 >= 开局年份下限)) return null;
    const ref = normalizeCanonicalGameTime(referenceTime || '') || 默认开局占位时间;
    const [, , , hour = '06', minute = '00'] = ref.split(':');
    const month = String(era.开局月份 > 0 ? era.开局月份 : 1).padStart(2, '0');
    const day = String(era.开局日 > 0 ? era.开局日 : 1).padStart(2, '0');
    return `${era.开局年份}:${month}:${day}:${hour}:${minute}`;
};

/** 判断一个开局时间是否仍是「玩家未自定义」的占位值：只认默认串本身，玩家自定义的第 1 年日期不算占位。 */
export const 是否占位开局时间 = (value?: unknown): boolean => {
    const canonical = normalizeCanonicalGameTime(typeof value === 'string' ? value : '');
    if (!canonical) return true;
    return canonical === 默认开局占位时间;
};

/**
 * 决定开局应使用的纪年时间：
 * - 玩家已自定义开局时间（非占位）→ 原样保留，纪年只作为文字说明；
 * - 仍是占位时间且纪年可用 → 用纪年年份（含月日）替换，时分沿用占位时间的时分。
 */
export const 应用世界纪年到开局时间 = (
    currentTime: string | undefined,
    era: 世界纪年结构 | null | undefined
): string | undefined => {
    if (!era) return currentTime;
    const current = normalizeCanonicalGameTime(currentTime || '');
    if (current && !是否占位开局时间(current)) return current;
    return 由世界纪年合成开局时间(era, current || 默认开局占位时间) || current || undefined;
};
