const 判定固定名称列表 = [
    '(?:NSFW)?判定',
    '先机',
    '瞄准',
    '接战',
    '对撞',
    '对抗',
    '防御',
    '化解',
    '伤害',
    '态势',
    '反击',
    '反馈',
    '消耗',
    '洞察',
    '衰退'
];

const 判定固定名称正则 = new RegExp(`^(?:${判定固定名称列表.join('|')})$`);
const 判定固定前缀正则 = new RegExp(`^(?:【\\s*(?:${判定固定名称列表.join('|')})\\s*】|\\[\\s*(?:${判定固定名称列表.join('|')})\\s*\\])`);
const 判定自定义分类前缀正则 = /^(【\s*[^】｜\n\r]{1,16}\s*】|\[\s*[^\]｜\n\r]{1,16}\s*\])/;
const 判定值难度特征正则 = /判定值\s*[+\-]?\d+(?:\.\d+)?\s*\/\s*难度\s*[+\-]?\d+(?:\.\d+)?/;
const 判定结果特征正则 = /(?:^|[｜\s])结果\s*=/;
// 与 dialogueLogNormalizer 的「不完整判定残片」过滤同口径：判定类发送者若文本里连
// 判定值 / 结果字段 / 字段分隔符都没有，就只是被拆坏的标题残片，不能降级成旁白渲染。
const 完整判定内容特征正则 = /判定值|结果\s*[=:：]|[｜|]/;
const 判定结果词列表 = ['大成功', '大失败', '极成功', '极失败', '成功', '失败', '胜利', '落败', '锁定', '偏离', '致残', '重创', '肢残', '骨折', '破防', '截脉', '格挡', '僵持'];
const 判定结果字段正则 = new RegExp(`结果\\s*=\\s*(?:${判定结果词列表.join('|')})`, 'g');
const 判定大成功默认阈值 = 20;
const 判定大失败默认阈值 = -20;
const 判定战斗结果正则 = /^(胜利|落败|锁定|偏离|致残|重创|肢残|骨折|破防|截脉|格挡|僵持)$/;

/** 将正文或日志中被误输出为字面转义的 \\n / \\r\\n（且非英文路径标识符前缀）还原为真实换行，并把紧贴在句末标点后的【判定】换行拆出。 */
export const 规范化正文协议字面换行 = (value: unknown): string => {
    const source = String(value ?? '').replace(/\r\n/g, '\n');
    if (!source) return '';
    return source
        .replace(/(?:\\r\\n|\\n)(?=\s*【|[^A-Za-z0-9_]|$)/g, '\n')
        .replace(/([。！？!?…；;”’"'』」）)])[ \t]*(?=【\s*(?:NSFW)?判定\s*】)/g, '$1\n');
};

export const 提取判定日志前缀 = (value: unknown): string => {
    const text = String(value || '').trim();
    if (!text) return '';
    if (判定固定名称正则.test(text)) return text;
    const fixedMatch = text.match(判定固定前缀正则);
    if (fixedMatch?.[0]) return fixedMatch[0];

    const customMatch = text.match(判定自定义分类前缀正则);
    if (!customMatch?.[0]) return '';
    if (!判定值难度特征正则.test(text) || !判定结果特征正则.test(text)) return '';
    return customMatch[0];
};

export const 是否判定日志文本 = (value: unknown): boolean => Boolean(提取判定日志前缀(value));

export const 根据差额校正判定结果 = (rawResult: string, delta: number | null): string => {
    if (delta === null || !Number.isFinite(delta)) return rawResult;
    const normalized = String(rawResult || '').trim();
    if (判定战斗结果正则.test(normalized)) return normalized;
    if (delta < 0) return delta <= 判定大失败默认阈值 ? '大失败' : '失败';
    return delta >= 判定大成功默认阈值 ? '大成功' : '成功';
};

export const 拆分判定日志与后续正文 = (value: unknown): { judgmentText: string; trailingBody: string } | null => {
    const text = 规范化正文协议字面换行(value).trim();
    if (!text || !是否判定日志文本(text)) return null;

    判定结果字段正则.lastIndex = 0;
    let match: RegExpExecArray | null = null;
    while ((match = 判定结果字段正则.exec(text)) !== null) {
        const resultEnd = match.index + match[0].length;
        const rest = text.slice(resultEnd);
        const trimmedRest = rest.trimStart();
        if (!trimmedRest || trimmedRest.startsWith('｜') || trimmedRest.startsWith('|')) continue;

        const trailingBody = rest.replace(/^[\s　。！？!?；;，,、:：-]+/, '').trim();
        if (!trailingBody) continue;
        return {
            judgmentText: text.slice(0, resultEnd).trim(),
            trailingBody
        };
    }

    return null;
};

/** 递归拆分一条判定文本及其后续粘连的正文/连续判定行。 */
export const 拆分判定链与后续旁白 = (
    line: string
): Array<{ sender: string; text: string }> => {
    const text = 规范化正文协议字面换行(line).trim();
    if (!text) return [];
    const prefix = 提取判定日志前缀(text);
    if (!prefix) return [{ sender: '旁白', text }];

    const split = 拆分判定日志与后续正文(text);
    if (!split) return [{ sender: prefix, text }];

    const items: Array<{ sender: string; text: string }> = [
        { sender: prefix, text: split.judgmentText }
    ];
    for (const subLine of split.trailingBody.split('\n')) {
        const trimmed = subLine.trim();
        if (!trimmed) continue;
        items.push(...拆分判定链与后续旁白(trimmed));
    }
    return items;
};

/** 将单条日志（尤其是夹杂了 \\n【判定】 或中段【判定】行的旁白日志）拆分成多条独立日志。 */
export const 拆分正文内嵌入判定日志 = <T extends { sender?: string; text?: string }>(log: T): T[] => {
    const rawSender = String(log?.sender || '旁白').trim() || '旁白';
    const source = 规范化正文协议字面换行(log?.text);
    if (!source.trim()) return [];

    const senderIsJudgment = 是否判定日志文本(rawSender);
    const hasInlineJudgmentLine = source.split('\n').some(line => Boolean(提取判定日志前缀(line)));
    if (!hasInlineJudgmentLine && !senderIsJudgment) {
        return [{ ...log, sender: rawSender, text: source.trim() }];
    }
    // 判定类发送者但没有内联判定标题行：本轮新加的拆行逻辑不能把这类日志降级成旁白，
    // 否则「【洞察】+标题残片」会被合并进前一条旁白渲染出来（CI 回归根因）。
    // 有完整判定字段 → 原样保留为判定日志；没有 → 残片，直接丢弃，与下游过滤口径一致。
    if (senderIsJudgment && !hasInlineJudgmentLine) {
        return 完整判定内容特征正则.test(source)
            ? [{ ...log, sender: rawSender, text: source.trim() }]
            : [];
    }

    const result: T[] = [];
    let bufferSender = 是否判定日志文本(rawSender) ? '旁白' : rawSender;
    let bufferLines: string[] = [];

    const flushBuffer = () => {
        const joined = bufferLines.join('\n').trim();
        if (joined) {
            result.push({ ...log, sender: bufferSender, text: joined });
        }
        bufferLines = [];
    };

    for (const rawLine of source.split('\n')) {
        const trimmed = rawLine.trim();
        if (!trimmed) {
            if (bufferLines.length > 0) bufferLines.push('');
            continue;
        }
        if (提取判定日志前缀(trimmed)) {
            flushBuffer();
            const segments = 拆分判定链与后续旁白(trimmed);
            for (const segment of segments) {
                if (segment.sender === '旁白') {
                    bufferSender = '旁白';
                    bufferLines.push(segment.text);
                } else {
                    flushBuffer();
                    result.push({ ...log, sender: segment.sender, text: segment.text });
                }
            }
            continue;
        }
        bufferLines.push(rawLine.trimEnd());
    }
    flushBuffer();

    return result;
};
