import { normalizeStateCommandKey } from './stateHelpers';

/**
 * 开局建档硬字段保护
 *
 * 玩家在开局向导里设定的硬字段（姓名/年龄/性别/出生日期/称号/六维）已经由
 * 系统直接落地进角色基态，AI 在开局变量生成阶段只需要「知道」这些值，
 * 不需要、也不允许再用变量命令重写一遍。弱模型（公益站小模型等）重写时
 * 经常无视建档：名字无中生有、年龄改成未成年、六维乱改，格式却合法，
 * 校验查不出来，错误值就此落库并污染后续每一回合的提示词。
 *
 * 设计原则（与 protagonistNameGuard 一致）：
 * - 只在开局变量阶段启用（调用方负责传参限定），正常回合年龄随时间推进、
 *   称号随剧情变化都不受影响；
 * - 玩家留空/未设定的字段允许 AI 补全，只保护玩家实际给出的值；
 * - 外貌/性格不在此列：允许 AI 润色扩写（提示词要求不得与建档矛盾）；
 * - 只做丢弃/回填，不报错、不重试，避免一条命令拖垮整批开局变量。
 */

export const 开局建档硬字段 = [
    '年龄', '性别', '出生日期', '称号',
    '力量', '敏捷', '体质', '根骨', '悟性', '福源'
] as const;

const 未设定文本 = new Set(['', '未设定', '未提供', '未知', '不详', '无', 'none']);

/** 基态值是否值得保护：玩家实际给出的非空文本 / 正数。 */
const 是否可保护的建档值 = (value: unknown): boolean => {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0;
    if (typeof value === 'string') return !未设定文本.has(value.trim().toLowerCase());
    return false;
};

/** 提取当前角色基态中可保护的硬字段（字段名 → 玩家设定值）。 */
export const 提取开局建档硬字段 = (role: unknown): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    if (!role || typeof role !== 'object') return result;
    for (const field of 开局建档硬字段) {
        const value = (role as any)[field];
        if (是否可保护的建档值(value)) result[field] = value;
    }
    return result;
};

const 值相等 = (a: unknown, b: unknown): boolean => {
    if (typeof a === 'number' || typeof b === 'number') {
        const na = Number(a);
        const nb = Number(b);
        return Number.isFinite(na) && Number.isFinite(nb) && na === nb;
    }
    return String(a ?? '').trim() === String(b ?? '').trim();
};

/**
 * 净化一条可能改写开局建档硬字段的变量命令。
 *
 * - `set/add/delete 角色.<硬字段>`（含子路径）：基态有玩家设定值时，
 *   改成不同值或删除一律丢弃；写回相同值保留（无害）。
 * - `set/add 角色`（整对象）：把硬字段回填为玩家设定值，其余字段照常。
 *
 * 返回 `null` 表示丢弃该命令。
 */
export const 净化开局建档硬字段命令 = (cmd: any, currentRole: unknown): any | null => {
    if (!cmd || typeof cmd !== 'object') return cmd;
    const protectedFields = 提取开局建档硬字段(currentRole);
    if (!Object.keys(protectedFields).length) return cmd;
    const action = typeof cmd.action === 'string' && cmd.action ? cmd.action : 'set';
    const normalizedKey = normalizeStateCommandKey(typeof cmd.key === 'string' ? cmd.key : '')
        .replace(/^gameState\./, '');

    if (normalizedKey === '角色' && (action === 'set' || action === 'add')) {
        const nextValue = cmd.value;
        if (!nextValue || typeof nextValue !== 'object' || Array.isArray(nextValue)) return cmd;
        const needsRestore = Object.entries(protectedFields)
            .some(([field, value]) => !值相等((nextValue as any)[field], value));
        if (!needsRestore) return cmd;
        return { ...cmd, value: { ...(nextValue as any), ...protectedFields } };
    }

    const match = normalizedKey.match(/^角色\.([^.[\]]+)(?:[.[]|$)/);
    if (!match) return cmd;
    const field = match[1];
    if (!(field in protectedFields)) return cmd;
    if (action === 'delete') return null;
    if (action !== 'set' && action !== 'add') return cmd;
    // 子路径写入（如 角色.年龄.xxx）对标量硬字段没有合法语义，一律丢弃
    if (normalizedKey !== `角色.${field}`) return null;
    return 值相等(cmd.value, protectedFields[field]) ? cmd : null;
};
