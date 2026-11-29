import type { 聊天记录结构 } from '../types';

export const 获取最新AI消息 = (history: 聊天记录结构[] | undefined | null): 聊天记录结构 | null => {
    const source = Array.isArray(history) ? history : [];
    for (let index = source.length - 1; index >= 0; index -= 1) {
        const item = source[index];
        if (item?.role === 'assistant') return item;
    }
    return null;
};

export const 是否纯失败占位AI消息 = (item: 聊天记录结构 | undefined | null): boolean => (
    Boolean(
        item
        && item.role === 'assistant'
        && !item.structuredResponse
        && !(typeof item.rawJson === 'string' && item.rawJson.trim())
        && /^(?:【(?:生成失败|开局生成失败|开局剧情重生成失败)】|\[(?:开局生成失败|开局剧情重生成失败)\])/.test((item.content || '').trimStart())
    )
);

export const 最新AI消息可继续变量生成 = (history: 聊天记录结构[] | undefined | null): boolean => {
    const list = Array.isArray(history) ? history : [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
        const item = list[i];
        if (item?.role !== 'assistant') continue;
        if (是否纯失败占位AI消息(item)) continue;
        if (item.structuredResponse) return true;
        return typeof item.rawJson === 'string' && item.rawJson.trim().length > 0;
    }
    return false;
};

export const 恢复原文疑似带结构标签 = (rawText: string | undefined | null): boolean => (
    /<\s*(?:thinking|think|正文|短期记忆|命令|行动选项|judge)(?:\s|>)/i.test(String(rawText || ''))
);
