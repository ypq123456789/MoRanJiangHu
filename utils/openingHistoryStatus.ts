import type { 聊天记录结构 } from '../types';

const 是开局等待提示 = (item?: 聊天记录结构) => item?.role === 'system'
    && (item.content === '系统: 正在生成数据，请稍候...' || item.content === '系统: 正在生成开场内容...');

export const 是开局终止说明 = (item?: 聊天记录结构) => item?.role === 'system'
    && /^\[(?:开局生成失败|开局生成已取消|开局剧情重生成失败|快速重开失败)\]/.test(item.content);

/** 旧版普通回合也使用「生成失败」文案。只在相邻的开局状态能证明来源时移除其助手草稿。 */
export const 清理开局临时历史 = (history: 聊天记录结构[]): 聊天记录结构[] => history.filter((item, index) => {
    if (是开局等待提示(item) || 是开局终止说明(item)) return false;
    if (item?.role !== 'assistant') return true;
    if (item.structuredResponse) {
        return !(item.content === 'Opening Parse Failed'
            && Array.isArray(item.structuredResponse.logs)
            && item.structuredResponse.logs.some(log => typeof log?.text === 'string' && log.text.startsWith('【开局解析失败】')));
    }
    if (item.rawJson || typeof item.content !== 'string') return true;
    if (是开局终止说明(history[index + 1]) && item.content.startsWith('【生成失败】')) return false;
    return !(是开局等待提示(history[index - 1])
        && (!item.content || /^【(?:生成中|等待中|自动重试中|生成失败)】/.test(item.content)));
});

export const 写入开局失败提示 = (
    history: 聊天记录结构[], error: string, guidance: string
): 聊天记录结构[] => {
    const timestamp = Date.now();
    return [
        ...清理开局临时历史(history),
        { role: 'assistant', content: `【生成失败】${error}`, timestamp },
        { role: 'system', content: guidance, timestamp: timestamp + 1 }
    ];
};
