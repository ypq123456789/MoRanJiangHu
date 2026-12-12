import type { 响应命令处理状态 } from './responseCommandProcessor';
import { isVariableReviewExcludedField, variableReviewRoots } from './variableReviewSnapshot';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';

// 与变量生成使用相同业务域，不向剧情、规划、记忆或历史记录写入。
export const 可修改变量域 = variableReviewRoots;
export type VariableEditRoot = typeof 可修改变量域[number];
export type VariableEditChange = { path: string; before: unknown; after: unknown };

export class 变量修改未应用 extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'VariableEditNotApplied';
    }
}

const 是对象 = (value: unknown): value is Record<string, unknown> => (
    value !== null && typeof value === 'object' && !Array.isArray(value)
);

export const 变量值相同 = (before: unknown, after: unknown): boolean => {
    if (Object.is(before, after)) return true;
    if (Array.isArray(before) && Array.isArray(after)) {
        return before.length === after.length && before.every((value, i) => 变量值相同(value, after[i]));
    }
    if (是对象(before) && 是对象(after)) {
        const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
        return [...keys].every(key => 变量值相同(before[key], after[key]));
    }
    return false;
};

// 规范化可以补旧档默认字段、整理技能或库存。只提交命令实际触及的值和由本次变化引起
// 的联动差异（例如降低精力上限引起当前精力收敛），不顺带修整未受影响的旧变量。
export const 合并定向规范化变化 = <T,>(before: T, edited: T, normalizedBefore: T, normalizedAfter: T): T => {
    const merge = (old: unknown, raw: unknown, a: unknown, b: unknown): unknown => {
        if (变量值相同(old, raw) && 变量值相同(a, b)) return old;
        if (是对象(old) && 是对象(raw) && 是对象(a) && 是对象(b)) {
            return Object.fromEntries([...new Set([...Object.keys(old), ...Object.keys(raw), ...Object.keys(b)])]
                .map(key => [key, merge(old[key], raw[key], a[key], b[key])])
                .filter(([, value]) => value !== undefined));
        }
        if (Array.isArray(old) && Array.isArray(raw) && Array.isArray(a) && Array.isArray(b)
            && old.length === raw.length && a.length === b.length && old.length === b.length) {
            return b.map((value, i) => merge(old[i], raw[i], a[i], value));
        }
        return b;
    };
    return merge(before, edited, normalizedBefore, normalizedAfter) as T;
};

const 条目标识 = (value: unknown): unknown => (
    是对象(value) ? (value.ID || value.id || value.唯一标识 || value.姓名 || value.名称 || value.标题) : value
);

export const 提取实际变量改动 = (before: 响应命令处理状态, after: 响应命令处理状态): VariableEditChange[] => {
    const changes: VariableEditChange[] = [];
    const walk = (a: unknown, b: unknown, path: string) => {
        if (Object.is(a, b)) return;
        if (是对象(a) && 是对象(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
                if (!isVariableReviewExcludedField(key)) walk(a[key], b[key], `${path}.${key}`);
            }
            return;
        }
        if (Array.isArray(a) && Array.isArray(b)) {
            // 按物品/NPC 等条目的标识对齐，删除一项不会把后面的索引移动误报为修改。
            const beforeIds = a.map(条目标识);
            const afterIds = b.map(条目标识);
            const identifiable = (ids: unknown[]) => ids.every(id => id != null) && new Set(ids).size === ids.length;
            if (identifiable(beforeIds) && identifiable(afterIds)) {
                const beforeIndex = new Map(beforeIds.map((id, i) => [id, i]));
                const afterIndex = new Map(afterIds.map((id, i) => [id, i]));
                const sharedBefore = beforeIds.filter(id => afterIndex.has(id));
                const sharedAfter = afterIds.filter(id => beforeIndex.has(id));
                if (sharedBefore.every((id, i) => id === sharedAfter[i])) {
                    beforeIds.forEach((id, i) => walk(a[i], b[afterIndex.get(id) ?? -1], `${path}[${afterIndex.get(id) ?? i}]`));
                    afterIds.forEach((id, i) => { if (!beforeIndex.has(id)) walk(undefined, b[i], `${path}[${i}]`); });
                    return;
                }
            }
            if (a.length === b.length && beforeIds.every((id, i) => id === afterIds[i])) {
                a.forEach((item, i) => walk(item, b[i], `${path}[${i}]`));
                return;
            }
        }
        if (!变量值相同(a, b)) changes.push({ path, before: a, after: b });
    };
    for (const root of 可修改变量域) walk(before[root], after[root], root);
    return changes;
};

export type VariableUndoPatch = (current: 响应命令处理状态) => 响应命令处理状态;

type RestoreValue = (current: unknown) => unknown;
const 复制撤销值 = <T,>(value: T): T => value === null || typeof value !== 'object' ? value
    : typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
const 读取自有值 = (value: Record<string, unknown>, key: string): unknown => Object.hasOwn(value, key) ? value[key] : undefined;

// 不用展示用的路径反向执行命令：删除/插入数组条目后，展示索引不一定仍指向原条目。
// 逐字段记录前后值；只有目标仍等于这次修改的结果时才还原，保留其它后来的变动。
const 构建值撤销 = (before: unknown, after: unknown, path: string): RestoreValue | undefined => {
    if (Object.is(before, after)) return;
    const conflict = () => new 变量修改未应用(`「${path}」在修改后又发生变化，为免覆盖新的结果，本次未撤销。`);
    if (是对象(before) && 是对象(after)) {
        const fields = new Map<string, RestoreValue>();
        for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
            if (isVariableReviewExcludedField(key)) continue;
            const patch = 构建值撤销(读取自有值(before, key), 读取自有值(after, key), `${path}.${key}`);
            if (patch) fields.set(key, patch);
        }
        if (!fields.size) return;
        return live => {
            if (!是对象(live)) throw conflict();
            const values = new Map(Object.entries(live));
            for (const [key, patch] of fields) {
                const value = patch(values.get(key));
                if (value === undefined) values.delete(key);
                else values.set(key, value);
            }
            return Object.fromEntries(values);
        };
    }
    if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
        const ids = after.map(条目标识);
        if (ids.every((id, i) => (typeof id === 'string' || typeof id === 'number') && Object.is(id, 条目标识(before[i])))
            && new Set(ids).size === ids.length) {
            const entries = after.map((item, i) => 构建值撤销(before[i], item, `${path}[${i}]`));
            if (!entries.some(Boolean)) return;
            return live => {
                if (!Array.isArray(live) || live.length !== ids.length || ids.some((id, i) => !Object.is(id, 条目标识(live[i])))) {
                    throw conflict();
                }
                return live.map((item, i) => entries[i] ? entries[i](item) : item);
            };
        }
    }
    if (Array.isArray(before) && Array.isArray(after) && after.length > before.length) {
        const beforeIds = before.map(条目标识);
        const added = after.filter(item => !beforeIds.includes(条目标识(item)));
        const addedIds = added.map(条目标识);
        if (added.length === after.length - before.length
            && addedIds.every(id => typeof id === 'string' || typeof id === 'number')
            && new Set(addedIds).size === addedIds.length) {
            const expectedAdded = added.map(item => 复制撤销值(item));
            return live => {
                if (!Array.isArray(live)) throw conflict();
                const remaining = [...live];
                for (let i = 0; i < addedIds.length; i++) {
                    const at = remaining.findIndex(item => Object.is(条目标识(item), addedIds[i]));
                    if (at < 0 || !变量值相同(remaining[at], expectedAdded[i])) throw conflict();
                    remaining.splice(at, 1);
                }
                return remaining;
            };
        }
    }
    if (变量值相同(before, after)) return;
    // 列表结构变化或条目不具备稳定标识时，把列表作为一个整体，拒绝猜测新的索引。
    const oldValue = 复制撤销值(before);
    const expected = 复制撤销值(after);
    return live => {
        if (!变量值相同(live, expected)) throw conflict();
        return 复制撤销值(oldValue);
    };
};

export const 构建变量撤销补丁 = (before: 响应命令处理状态, after: 响应命令处理状态): VariableUndoPatch => {
    const roots = 可修改变量域.flatMap(root => {
        const restore = 构建值撤销(before[root], after[root], root);
        return restore ? [{ root, restore }] : [];
    });
    return current => ({ ...current, ...Object.fromEntries(roots.map(({ root, restore }) => [root, restore(current[root])])) });
};

// 程序侧最小改动护栏：模型常顺带推进时间/生理状态（实测「银两+1」附带改时辰、精力、
// 饱腹、口渴共 6-7 项）。这类字段除非玩家要求里明确提及，否则直接剔除对应命令，
// 不让整次修改失败；其余命令照常应用。联动收敛（如改上限引起当前值收敛）不在命令层，
// 由规范化合并处理，不受影响。
const 受保护字段组: Array<{ 路径: RegExp; 要求关键词: RegExp }> = [
    { 路径: /^(gameState\.)?环境\.时间($|\.)/, 要求关键词: /时间|时辰|日期|年月日|几点|天亮|天黑|清晨|夜晚|中午|傍晚|凌晨|黄昏|子时|丑时|寅时|卯时|辰时|巳时|午时|未时|申时|酉时|戌时|亥时|時間|時辰|清晨|夜晚|黃昏/ },
    { 路径: /^(gameState\.)?角色\.(当前精力|最大精力)($|\.)/, 要求关键词: /精力|疲劳|疲惫|体力|困倦|精神|疲勞|疲憊|體力|睏倦/ },
    { 路径: /^(gameState\.)?角色\.(当前饱腹|最大饱腹)($|\.)/, 要求关键词: /饱腹|饥饿|饿|吃饱|肚子|飽腹|飢餓|餓|吃飽/ },
    { 路径: /^(gameState\.)?角色\.(当前口渴|最大口渴)($|\.)/, 要求关键词: /口渴|渴|喝水|水分/ }
];

// 否定限制优先：「精力不要改/别动时间」不是授权，反而是明确拦截。
const 否定限制 = (request: string, 关键词: RegExp): boolean => {
    const segments = request.split(/[，,；;。！!？?、\n]/);
    return segments.some(seg => 关键词.test(seg) && /不要|别|勿|禁止|不许|不得|保持不变|不动|不改|別|勿動/.test(seg));
};

export const 过滤无关变量修改命令 = <T extends { key: string }>(
    request: string,
    commands: T[]
): { commands: T[]; rejectedPaths: string[] } => {
    const kept: T[] = [];
    const rejectedPaths: string[] = [];
    for (const command of commands) {
        const rawKey = String(command?.key || '').trim();
        const key = normalizeStateCommandKey(rawKey);
        const hit = 受保护字段组.find(group => group.路径.test(key));
        if (hit && (否定限制(request, hit.要求关键词) || !hit.要求关键词.test(request))) {
            rejectedPaths.push(rawKey);
            continue;
        }
        kept.push(command);
    }
    return { commands: kept, rejectedPaths };
};
