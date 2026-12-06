import type { 提示词结构 } from '../models/system';
import { 默认提示词 } from '../prompts';
import { 内置提示词历史指纹 } from '../data/builtinPromptLegacyHashes';
import { 计算内容指纹 } from './contentFingerprint';

// 提示词池会整份保存在玩家浏览器里，启动时优先读取保存的那份，所以只改代码里的内置原文，
// 老玩家是收不到更新的。这里把“从没被玩家改过”的内置提示词换成最新原文：
// 内容与当前内置一致，或与上次同步时记录的指纹一致，或命中 git 历史上任何一个内置版本，都算没改过。
// 玩家自己改过内容的提示词保持原样；玩家删掉的内置提示词也不补回（有的流程会按设置主动移除）。
export const 同步内置提示词到最新 = (pool: 提示词结构[]): { pool: 提示词结构[]; upgraded: string[] } => {
    if (!Array.isArray(pool) || pool.length === 0) return { pool, upgraded: [] };
    const builtinMap = new Map(默认提示词.map(item => [item.id, item]));
    const upgraded: string[] = [];
    let changed = false;
    const next = pool.map((item) => {
        const builtin = item ? builtinMap.get(item.id) : undefined;
        if (!builtin || !item || typeof item.内容 !== 'string') return item;
        const current = 计算内容指纹(builtin.内容);
        const stored = 计算内容指纹(item.内容);
        if (stored === current) {
            if (item.内置指纹 === current) return item;
            changed = true;
            return { ...item, 内置指纹: current };
        }
        const untouched = item.内置指纹 === stored || (内置提示词历史指纹[item.id] || []).includes(stored);
        if (!untouched) return item;
        upgraded.push(item.id);
        changed = true;
        return { ...item, 内容: builtin.内容, 内置指纹: current };
    });
    return changed ? { pool: next, upgraded } : { pool, upgraded };
};
