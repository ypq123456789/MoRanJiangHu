type CommandBlockInspection =
    | { kind: 'complete'; content: string; recoveredUnclosed?: true }
    | { kind: 'absent' | 'unclosed' | 'unexpectedClose' | 'malformed' | 'ambiguous' | 'nestedProtocol' };

// 专用 Subtext 标记必须优先匹配；普通 HTML 注释（包括未闭合至结尾）作为一个不透明区块扫描。
const replyTokenPattern = /<!--\s*(begin|end)_of_Subtext_think\s*-->|<\s*(\/?)\s*(命令|thinking|think|正文|说明|校准说明|校准报告)(?=\s|>|\/|$)\s*(>?)|(<!--[\s\S]*?(?:-->|$))/giu;
const leadingPlainComment = /^(?:\s*<!--(?!\s*(?:begin|end)_of_Subtext_think\s*-->)[\s\S]*?(?:-->|$))+/iu;
const leadingIgnoredBlock = /^(?:<\s*(thinking|think)\s*>[\s\S]*?<\s*\/\s*\1\s*>|<!--\s*begin_of_Subtext_think\s*-->[\s\S]*?<!--\s*end_of_Subtext_think\s*-->|<!--(?!\s*(?:begin|end)_of_Subtext_think\s*-->)[\s\S]*?-->)\s*/iu;

// 纯 JSON（包括定向补写协议）中的字符串可能引用标签，但它没有外层命令区块。
const isBareJsonReply = (text: string): boolean => {
    let start = text.trimStart();
    for (let match = leadingIgnoredBlock.exec(start); match; match = leadingIgnoredBlock.exec(start)) {
        start = start.slice(match[0].length);
    }
    start = start.replace(/^```(?:json|text|plaintext|markdown)?[^\S\r\n]*\r?\n\s*/iu, '');
    return /^[{\[]/u.test(start) && !/^\[#?\d+\]\s*\S/u.test(start);
};

/** 变量解析与日志共用普通注释边界，避免把 GLM 注释里的示例当成模型指令。 */
export const stripVariableOuterHtmlComments = (rawText: string): string => {
    if (!rawText.includes('<!--')) return rawText;
    const source = rawText.replace(leadingPlainComment, '');
    // JSON 内的注释样字符串是数据，不修改它们。
    if (isBareJsonReply(source)) return source;
    let insideCommand = false;
    let offset = 0;
    const parts: string[] = [];
    for (const token of source.matchAll(replyTokenPattern)) {
        if (token[5] && !insideCommand) {
            const precedingLine = source.slice(Math.max(source.lastIndexOf('\n', token.index - 1), source.lastIndexOf('\r', token.index - 1)) + 1, token.index);
            // 无标签单行命令的 value 也可能合法包含 HTML 文字，保留该行原文供现有解析器处理。
            if (/^\s*(?:\[#?\d+\]\s*|\d+\s*[.、)]\s*)?(?:set|add|sub|push|delete)\s+[^\s=：:]+\s*[=＝：:]/iu.test(precedingLine)) continue;
            parts.push(source.slice(offset, token.index), '\n');
            offset = token.index + token[0].length;
        } else if (token[3] === '命令' && token[4]) {
            insideCommand = token[2] !== '/';
        }
    }
    return parts.length ? parts.join('') + source.slice(offset) : source;
};

/**
 * 截取外层命令标签内部，不重排原始文本。
 * 唯一容错：单个命令块在回复结尾缺 </命令>（弱模型漏写闭合标签）时自动补闭合，
 * 把开头标签之后到结尾的内容作为命令块继续解析，后续命令格式/路径校验照常拦截残行；
 * 嵌套协议、多区块、块内再开新块等边界不明的情形仍严格判定。
 * 是否真被截断（输出上限/断流）由调用方的结束状态检查负责，不在此放行。
 */
export const inspectVariableCommandBlock = (rawText: string): CommandBlockInspection => {
    if (typeof rawText !== 'string' || !rawText || isBareJsonReply(rawText)) return { kind: 'absent' };
    const tokens = [...rawText.matchAll(replyTokenPattern)];
    // 兼容接口隐去开头 <thinking>、仅返回思考结束标签的模式。前缀不是可记录的命令。
    let implicitThinkingEnd = -1;
    let afterImplicitThinking = 0;
    let thinkingDepth = 0;
    for (const token of tokens) {
        if (!token[4] || !/^think(?:ing)?$/iu.test(token[3])) continue;
        if (!token[2]) thinkingDepth++;
        else if (thinkingDepth) thinkingDepth--;
        else {
            implicitThinkingEnd = token.index;
            afterImplicitThinking = token.index + token[0].length;
        }
    }
    if (afterImplicitThinking && isBareJsonReply(rawText.slice(afterImplicitThinking))) return { kind: 'absent' };
    const hidden: string[] = [];
    let start: number | undefined;
    let content: string | undefined;
    let pairs = 0;
    let nestedProtocol = false;
    for (const token of tokens) {
        if (token.index <= implicitThinkingEnd) continue;
        if (token[5]) {
            if (start !== undefined) nestedProtocol = true;
            continue;
        }
        const tag = token[1] ? 'subtext' : token[3].toLowerCase();
        if (tag !== '命令') {
            const isClose = token[1] ? token[1].toLowerCase() === 'end' : token[2] === '/';
            if (start !== undefined) nestedProtocol = true;
            else if (isClose) {
                if (hidden.at(-1) === tag) hidden.pop();
            } else {
                hidden.push(tag);
            }
            continue;
        }
        if (hidden.length) continue;
        if (!token[4]) {
            // 结尾只剩半截闭合标签（如 </命令 缺 >）：与缺闭合标签同等容错，内容截止到残片之前。
            if (start !== undefined && token[2] === '/' && !nestedProtocol && pairs === 0) {
                return { kind: 'complete', content: rawText.slice(start, token.index), recoveredUnclosed: true };
            }
            return { kind: start === undefined ? 'malformed' : 'unclosed' };
        }
        if (!token[2]) {
            if (start !== undefined) return { kind: 'unclosed' };
            start = token.index + token[0].length;
        } else {
            if (start === undefined) return { kind: 'unexpectedClose' };
            if (++pairs === 1) content = rawText.slice(start, token.index);
            start = undefined;
        }
    }
    if (start !== undefined) {
        if (nestedProtocol) return { kind: 'nestedProtocol' };
        // 已有完整区块后又开新块未闭合：多区块边界不明，保持严格。
        if (pairs > 0) return { kind: 'unclosed' };
        return { kind: 'complete', content: rawText.slice(start), recoveredUnclosed: true };
    }
    if (nestedProtocol) return { kind: 'nestedProtocol' };
    if (pairs > 1) return { kind: 'ambiguous' };
    return content === undefined ? { kind: 'absent' } : { kind: 'complete', content };
};

export const describeVariableCommandBlockIssue = (kind: Exclude<CommandBlockInspection['kind'], 'complete' | 'absent'>): string => {
    switch (kind) {
        case 'unclosed': return '<命令> 标签未正常闭合，缺少与之配对的 </命令>。';
        case 'unexpectedClose': return '发现没有对应开头的 </命令> 标签，命令区块边界不完整。';
        case 'malformed': return '<命令> 或 </命令> 标签写法不完整，无法确认命令区块边界。';
        case 'ambiguous': return 'AI 返回了多个 <命令> 区块，无法确定应使用哪一段。';
        case 'nestedProtocol': return '<命令> 区块内混入了注释、思考、说明或正文标签，无法安全分离命令。';
    }
};

/** 只引用固定的分类说明，避免把供应商自由文本带入日志。 */
export const describeVariableReplyInterruption = (end?: { sawDone?: boolean; finishReason?: string }): string | undefined => {
    const reason = end?.finishReason?.trim().toLowerCase().replace(/^finish_reason_/u, '') || '';
    if (/^(?:length|max_tokens|max_output_tokens|max_output_length|truncated)$/u.test(reason)) return 'AI 输出达到长度上限或被截断。';
    if (/^(?:content_filter|safety|recitation|prohibited_content|blocklist|spii|image_prohibited_content)$/u.test(reason)) return 'AI 接口报告输出被内容过滤或安全规则拦截。';
    if (end?.sawDone === false) return 'AI 流式响应没有收到结束标记，连接可能提前中断。';
    if (/^(?:incomplete|malformed_function_call|cancelled|canceled|interrupted|error|failed|insufficient_system_resource)$/u.test(reason)) return 'AI 接口报告生成未正常完成，本次输出不完整。';
    return undefined;
};
