export interface 剧透文本片段 {
    text: string;
    isSpoiler: boolean;
}

const 显式剧透标签正则 = /\[剧透\]([\s\S]*?)\[\/剧透\]/g;
// 仅兼容旧档或未按标签输出时 AI 自带的元信息括号（明确写了“主角尚不知/尚未察觉”等），
// 不再硬编码“暗桩/卧底/实为”等业务词，避免剧情已揭露后仍误打码。
const 括号未知元标注正则 = /（[^（）\n]*(?:主角尚不知|主角未知|尚未得知|尚不知情|尚未察觉|未曾察觉|未知晓|尚未暴露)[^（）\n]*）|\([^()\n]*(?:主角尚不知|主角未知|尚未得知|尚不知情|尚未察觉|未曾察觉|未知晓|尚未暴露)[^()\n]*\)/g;

export const 含有剧透文本 = (value: unknown): boolean => {
    if (typeof value !== 'string' || !value) return false;
    显式剧透标签正则.lastIndex = 0;
    括号未知元标注正则.lastIndex = 0;
    return 显式剧透标签正则.test(value) || 括号未知元标注正则.test(value);
};

const 拆分旧式括号未知元标注 = (text: string): 剧透文本片段[] => {
    if (!text) return [];
    括号未知元标注正则.lastIndex = 0;
    const segments: 剧透文本片段[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null = 括号未知元标注正则.exec(text);
    while (match) {
        if (match.index > lastIndex) {
            segments.push({ text: text.slice(lastIndex, match.index), isSpoiler: false });
        }
        segments.push({ text: match[0], isSpoiler: true });
        lastIndex = match.index + match[0].length;
        match = 括号未知元标注正则.exec(text);
    }
    if (segments.length === 0) return [{ text, isSpoiler: false }];
    if (lastIndex < text.length) {
        segments.push({ text: text.slice(lastIndex), isSpoiler: false });
    }
    return segments;
};

/**
 * 将包含剧透标注的文本拆分为普通片段与打码片段：
 * 1. 优先识别 AI 按契约输出的 `[剧透]...[/剧透]` 标签（移除标签外壳，内部内容打码）；
 * 2. 兼容旧档/未带标签时括号内明确标注“主角尚不知/尚未察觉”的元信息。
 */
export const 拆分剧透文本片段 = (value: unknown): 剧透文本片段[] => {
    const text = typeof value === 'string' ? value : '';
    if (!text) return [];

    显式剧透标签正则.lastIndex = 0;
    const segments: 剧透文本片段[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null = 显式剧透标签正则.exec(text);

    while (match) {
        if (match.index > lastIndex) {
            segments.push(...拆分旧式括号未知元标注(text.slice(lastIndex, match.index)));
        }
        if (match[1]) {
            segments.push({ text: match[1], isSpoiler: true });
        }
        lastIndex = match.index + match[0].length;
        match = 显式剧透标签正则.exec(text);
    }

    if (lastIndex === 0) {
        return 拆分旧式括号未知元标注(text);
    }
    if (lastIndex < text.length) {
        segments.push(...拆分旧式括号未知元标注(text.slice(lastIndex)));
    }
    return segments;
};
