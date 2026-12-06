import type { 提示词结构 } from '../../models/system';
import * as dbService from '../../services/dbService';
import { 设置键 } from '../../utils/settingsSchema';
import { 同步内置提示词到最新 } from '../../utils/builtinPromptSync';

// 玩家浏览器里保存的提示词池，以及回档、开局基线里携带的提示词池，都可能停在旧版本的内置原文上。
// 统一经这里换成最新内置原文后再进入内存；从数据库读出的那份有变化时顺手写回。
export const 同步提示词池内置原文 = async (
    pool: 提示词结构[],
    options?: { persist?: boolean }
): Promise<提示词结构[]> => {
    const source = Array.isArray(pool) ? pool : [];
    if (source.length === 0) return source;
    const { pool: synced } = 同步内置提示词到最新(source);
    if (synced !== source && options?.persist !== false) {
        try {
            await dbService.保存设置(设置键.提示词池, synced);
        } catch (error) {
            console.error('保存升级后的内置提示词失败', error);
        }
    }
    return synced;
};
