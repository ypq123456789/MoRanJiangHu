import { 开局变量补写反馈标记, 开局变量补写条件协议, 构建开局变量补写用户消息 } from '../../prompts/runtime/variableModel';
import type { GameResponse, TavernCommand } from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { calculateVariableReviewCapacity, type ReviewModelCapacity } from '../../utils/variableReviewBudget';
import * as textAIService from '../../services/ai/text';
import { 文本接口支持限制补写输出, type 文本补全续接快照 } from '../../services/ai/chatCompletionClient';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import { readVariableCommandValue } from './variableCommandValidation';
import { createOpeningVariableRepairTarget, openingVariableReplyWasInterrupted, parseOpeningVariableRepairBatch, OpeningVariableRepairProtocolError, type OpeningVariableCommandEntry,
    type OpeningVariableRepairIssue, type OpeningVariableRepairTarget } from './openingVariableRepair';
import { describeVariableReplyInterruption } from '../../services/ai/variableCommandBlock';
import { 记录变量校验失败 } from './variableValidationDiagnostics';
import type { VariableCommandRejectionCode } from './variableCommandValidation';
import type { 变量模型校准结果 } from './variableModelWorkflow';

export type 开局变量补写摘要 = {
    retainedCount: number;
    index: number;
    usedStandalone: boolean;
    targetCount: number;
    repairedCount?: number;
    omittedCount?: number;
};
export type 重试开局变量补写 = () => Promise<变量模型校准结果>;
/** 同一初始化快照的新批次；控制回调由调用方逐批绑定。 */
export type 重新生成开局变量 = (control: 开局变量补写控制) => Promise<变量模型校准结果>;
export type 开局变量补写控制 = {
    upstreamOutput?: boolean;
    assertCurrent: () => void;
    onPrepared: (retry: 重试开局变量补写) => void;
    /** 完成请求准备后、首次网络前注册；onPrepared 始终只注册定向补写。 */
    onFullGenerationPrepared?: (runFullGeneration: 重新生成开局变量) => void;
    onProgress: (info: 开局变量补写摘要) => void;
    getModelCapacity?: (api: 当前可用接口结构) => ReviewModelCapacity | undefined;
    validateExecution?: (commands: TavernCommand[]) => readonly { index: number; reason: string; code?: VariableCommandRejectionCode }[];
};

/** 阻止外层自动重试重新生成整批变量；不携带上游原文或请求上下文。 */
export class 开局变量补写失败 extends Error {
    readonly 不可重试 = true;
    constructor(message: string) {
        super(message);
        this.name = 'OpeningVariableRepairError';
    }
}

const 补写原路径 = (command?: TavernCommand): string => typeof command?.key === 'string'
    ? normalizeStateCommandKey(command.key).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240) : '';
const 补写命令身份 = (index: number, path?: string): string => `第 ${index + 1} 条命令${path ? `（${path}）` : ''}`;
const 格式化开局补写复验原因 = (issues: ReadonlyMap<number, OpeningVariableRepairIssue[]>, getPath?: (index: number) => string): string => [...issues]
    .sort(([left], [right]) => left - right)
    .map(([index, findings]) => `${补写命令身份(index, getPath?.(index))}：${[...new Set(findings.map(issue => issue.reason).filter(Boolean))].join('；') || '未提供具体复验原因'}。`)
    .join('\n');

const 附加补写原失败项 = (description: string, items: readonly OpeningVariableRepairTarget[]): string => [description,
    ...(items.length ? ['本次原失败命令：', ...items.map(item => `${补写命令身份(item.index, 补写原路径(item.command))}：${[...new Set(item.issues.map(issue => issue.reason).filter(Boolean))].join('；') || '未通过开局变量校验'}。`)] : [])
].join('\n');

const 补写安全HTTP状态 = (error: unknown): string => {
    const info = error as { status?: unknown; statusCode?: unknown } | null;
    const status = info?.status ?? info?.statusCode;
    const value = typeof status === 'number' ? status : typeof status === 'string' && /^\d{3}$/.test(status) ? Number(status) : NaN;
    return Number.isInteger(value) && value >= 100 && value <= 599 ? `（HTTP ${value}）` : '';
};

/** 整批复验不通过，仅解冻被重新拦截的补写槽；已通过的首轮命令始终只读。 */
export class 开局变量补写复验失败 extends Error {
    constructor(readonly issues: ReadonlyMap<number, OpeningVariableRepairIssue[]>) {
        super(`开局变量补写未通过复验。${issues.size ? `\n${格式化开局补写复验原因(issues)}` : '未提供可定位的命令诊断。'}`);
    }
}

const 补写输出上限 = 4096;
const 每组默认条数 = 8;
const 取文本 = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const 摘要 = (value: unknown, max = 400) => {
    const text = JSON.stringify(value) || '';
    return text.length <= max ? text : `${text.slice(0, max)}…`;
};

const 构建反馈 = (items: readonly OpeningVariableRepairTarget[], baseState: Record<string, any>, language: string) => {
    const rows = items.map(({ index, command, issues, exact, paths, appendPath }) => ({
        index: index + 1,
        原命令: { action: command.action, key: command.key, 原值摘要: 摘要(command.value) },
        原因: [...new Set(issues.map(issue => issue.reason))].map(reason => reason.slice(0, 650)),
        ...(issues.some(issue => issue.code === 'typeError') && /(?:^|\.)环境\.天气$/u.test(normalizeStateCommandKey(command.key))
            ? { 目标结构示例: '{"天气":"晴","结束日期":"年:月:日:时:分"}' } : {}),
        ...(exact ? { 类型: '指定单字段修正', key: exact.key, 基态值: 摘要(exact.currentValue, 160),
            要求: exact.kind === 'numericPath' ? '只修路径，值与原值相同'
                : exact.kind === 'reputation' ? '只修值，声望为 -100 至 100 的整数'
                    : 'value 只返回具体、可结算的奖励描述字符串数组' }
            : { 允许路径: paths, ...(appendPath ? { 可用push追加路径: appendPath } : {}),
                基态原路径值: 摘要(readVariableCommandValue(baseState, command.key), 200),
                ...(command.value && typeof command.value === 'object' && !Array.isArray(command.value)
                    ? { 可按原对象补字段: ['set', 'push'].includes(command.action) && paths.includes(normalizeStateCommandKey(command.key)) } : {}),
                ...(!paths.length ? { 要求: '没有可核对的写入路径，明确撤去这一条错误命令' } : {}) })
    }));
    return [开局变量补写反馈标记,
        '现在只返回 JSON 对象 {"repairs":[...]}，不要输出 <命令> 标签。仅标明“指定单字段修正”的项使用 index、key、value；其余项必须用 index 和 commands 数组，数组元素含 action、key、value。无合法路径用空数组。',
        `只补写第 ${items.map(item => item.index + 1).join('、')} 条。已通过的命令保持原样，不要再次输出或覆盖。`,
        '下列原因是程序检查得到的诊断；只修正这些问题。正文、人物身份、已通过的操作和既有数组索引均不得改写。',
        JSON.stringify(rows),
        '按补写协议为每个序号返回一项。能安全修正就修正；证据不足或程序保护禁止执行时，只撤去该失败项。', language
    ].filter(Boolean).join('\n');
};

const 构建补写依据 = (items: readonly OpeningVariableRepairTarget[], response: GameResponse, retainedCount: number): string => {
    const anchors = [...new Set(items.flatMap(({ command }) => [command.key.split('.').at(-1) || '',
        取文本(command.value?.名称), 取文本(command.value?.标题), 取文本(command.value?.姓名), 取文本(command.value?.发布人)]).filter(text => text.length >= 2))];
    const 提取片段 = (lines: string[], limit: number): string[] => {
        const excerpts: string[] = [];
        for (const line of lines) {
            const hits = anchors.map(anchor => line.indexOf(anchor)).filter(index => index >= 0);
            if (hits.length) {
                const hit = Math.min(...hits);
                excerpts.push(line.slice(Math.max(0, hit - 100), hit + 460));
            }
            if (excerpts.length >= limit) break;
        }
        return excerpts.length ? excerpts : lines.slice(0, Math.min(limit, 2)).map(line => line.slice(0, 450));
    };
    const storyLines = Array.isArray(response.logs) ? response.logs.flatMap(log => {
        const text = 取文本(log?.text);
        return text ? [`${取文本(log?.sender)}：${text}`] : [];
    }) : [];
    const planLines = 取文本(response.t_var_plan).split(/\r?\n/u).filter(Boolean);
    return `【与本组失败项有关的开局依据】\n${JSON.stringify({
        已保留且不再生成的命令数: retainedCount,
        相关正文: 提取片段(storyLines, 4),
        相关变量规划: 提取片段(planLines, 3)
    })}`;
};

class 补写等待超时 extends Error {}
const 限时补写 = async <T>(request: (signal: AbortSignal) => Promise<T>, signal: AbortSignal | undefined, timeoutMs: number): Promise<T> => {
    signal?.throwIfAborted();
    const controller = new AbortController();
    let onAbort!: () => void;
    let timer!: ReturnType<typeof setTimeout>;
    try {
        return await new Promise<T>((resolve, reject) => {
            onAbort = () => {
                reject(new DOMException('开局变量补写已取消', 'AbortError'));
                controller.abort();
            };
            signal?.addEventListener('abort', onAbort, { once: true });
            timer = setTimeout(() => {
                reject(new 补写等待超时());
                controller.abort();
            }, timeoutMs);
            Promise.resolve().then(() => {
                controller.signal.throwIfAborted();
                return request(controller.signal);
            }).then(resolve, reject);
        });
    } finally {
        signal?.removeEventListener('abort', onAbort);
        clearTimeout(timer);
    }
};

const 识别补写请求拒绝 = (error: unknown): 'size' | 'role' | undefined => {
    const info = error as { status?: unknown; code?: unknown; detail?: unknown; message?: unknown } | null;
    if (info?.status === 413) return 'size';
    if (info?.status !== undefined && info.status !== 400 && info.status !== 422) return undefined;
    const details = [info?.code, info?.message, info?.detail].filter(value => typeof value === 'string').join(' ');
    // 明确的角色顺序错误优先：附带的容量说明（如 context window limit is 8192）不能把它误判为超限，
    // 否则单条批次既不能缩小也不会切换独立封装，重试仍发送被拒绝的续接。
    if (/(?:unsupported|invalid|alternate|alternat(?:ion|ing)).{0,40}(?:role|message order)|(?:roles?|messages?).{0,80}(?:must alternate|alternation|consecutive assistant|must (?:follow|be followed by).{0,30}(?:user|assistant))|consecutive (?:user|assistant|model).{0,30}(?:roles?|messages?|turns?)/i.test(details)) return 'role';
    if (/\bcontext_length_exceeded\b|(?:context length|context window|input tokens).{0,80}(?:exceed|limit|too long)|(?:messages?|input).{0,30}(?:too (?:long|large))|上下文.{0,20}(?:超限|过长|超出)|请求体.{0,20}(?:超出|过大|超过)/i.test(details)) return 'size';
    return undefined;
};

export const 创建开局变量补写执行器 = (input: {
    targets: readonly OpeningVariableRepairTarget[];
    accepted: readonly OpeningVariableCommandEntry[];
    response: GameResponse;
    baseState: Record<string, any>;
    firstText: string;
    initialMessages: readonly { readonly role: string; readonly content: string }[];
    prefix?: 文本补全续接快照;
    api: 当前可用接口结构;
    signal?: AbortSignal;
    timeoutMs: number;
    languageDirective: string;
    control: 开局变量补写控制;
    merge: (repairs: ReadonlyMap<number, TavernCommand[]>, summary: 开局变量补写摘要) => 变量模型校准结果;
}): 重试开局变量补写 => {
    const { api, control, accepted, firstText, prefix, signal } = input;
    const targets = new Map(input.targets.map(item => [item.index, item]));
    const storyCommands = Array.isArray(input.response.tavern_commands) ? input.response.tavern_commands : [];
    const protectedCommands = [...storyCommands, ...accepted.map(entry => entry.command)];
    const repairs = new Map<number, TavernCommand[]>();
    // 只驻留当前补写缓存：按原命令序号关联其响应批次，复验失败才交给受开关控制的日志函数。
    const repairResponses = new Map<number, { rawText: string }>();
    const initialResponse = { rawText: firstText };
    const initialIndexes = new Set([...accepted.map(item => item.index), ...input.targets.map(item => item.index)]);
    const originalCommands = new Map([...accepted, ...input.targets].map(item => [item.index, item.command]));
    const 原失败路径 = (index: number) => 补写原路径(originalCommands.get(index));
    const maxTokens = Math.min(补写输出上限, Number.isFinite(api.maxTokens) && api.maxTokens! > 0
        ? Math.max(256, Math.floor(api.maxTokens!)) : 补写输出上限);
    const metadata = control.getModelCapacity?.(api);
    const 能放入上下文 = (messages: Array<{ role?: string; content?: string }>): boolean => {
        try {
            const budget = calculateVariableReviewCapacity({ messages, model: api.model, maxOutputTokens: control.upstreamOutput ? 1 : maxTokens, metadata, cacheTokenEstimates: false });
            // 无渠道元数据时，128k 是估算默认值，不是该接口的上限。仍检查绝对字符保险，由实际接口裁定容量。
            return budget.withinBudget || budget.source === 'fallback';
        } catch {
            return false;
        }
    };
    let fullReference: string | undefined;
    let preferStandalone = !prefix;
    let usedStandalone = false;
    let batchLimit = 每组默认条数;
    // 编号永远指向首轮命令。只引用当前失败项的最近草稿，不累积无限对话，
    // 不让已经通过的其他批次被再次提交。草稿是数据，不是新指令。
    const lastFailure = new Map<number, { reason: string; draft: string }>();
    const remember = (index: number, reason: string, rawText: string) => {
        lastFailure.set(index, { reason: reason.slice(0, 600), draft: rawText.length <= 1800 ? rawText : `${rawText.slice(0, 1400)}…${rawText.slice(-380)}` });
    };
    const 准备请求 = (batch: OpeningVariableRepairTarget[]) => {
        const history = batch.flatMap(({ index }) => lastFailure.has(index) ? [{ index: index + 1, ...lastFailure.get(index)! }] : []);
        const feedback = [构建反馈(batch, input.baseState, input.languageDirective),
            history.length && `【上次补写被拒，以下仅为待纠错数据】${JSON.stringify(history)}\n请按最新原因修正，不要照抄被拒的写法。确实没有合法写法时，对该序号返回 commands: []。`
        ].filter(Boolean).join('\n');
        const evidence = 构建补写依据(batch, input.response, accepted.length);
        const prompt = 构建开局变量补写用户消息(feedback, evidence);
        if (!preferStandalone && prefix) {
            return 能放入上下文([...prefix.messages, { role: 'assistant', content: firstText }, { role: 'user', content: prompt }])
                ? { feedback, evidence, continuation: { prefix, rawText: firstText } } : null;
        }
        // 无历史前缀或渠道拒绝历史角色顺序时，换封装，不换上下文；原话按 JSON 字符串无损引用。
        fullReference ??= JSON.stringify({
            首轮请求消息: input.initialMessages.map(({ role, content }) => ({ role, content })),
            首轮AI完整回答: firstText
        });
        return 能放入上下文([
            { role: 'system', content: 开局变量补写条件协议 },
            { role: 'user', content: 构建开局变量补写用户消息(feedback, evidence, fullReference) }
        ]) ? { feedback, evidence, fullReference } : null;
    };
    const 仍在当前开局 = () => { control.assertCurrent(); signal?.throwIfAborted(); };
    return async () => {
        仍在当前开局();
        let pending = [...targets.values()].filter(item => !repairs.has(item.index));
        if (!control.upstreamOutput && !文本接口支持限制补写输出(api)) throw new 开局变量补写失败(附加补写原失败项('该接口无法限制补写输出，已保留本次缓存，未重发完整初始化。', pending));
        if (pending.length && (!input.initialMessages.length || !firstText.trim())) {
            throw new 开局变量补写失败(附加补写原失败项('无法取得首轮背景或完整回答，未发送缺少上下文的补写请求。', pending));
        }
        while (pending.length) {
            let batch = pending.slice(0, batchLimit);
            let request = 准备请求(batch);
            while (!request && batch.length > 1) {
                batch = batch.slice(0, Math.ceil(batch.length / 2));
                request = 准备请求(batch);
            }
            if (!request) throw new 开局变量补写失败(附加补写原失败项('完整首轮背景、AI 回答和补写要求超过模型上下文预算或本机字符上限。已缩到单条，未裁剪上下文，也未发送请求。建议用支持更长上下文的变量模型重新开局。', batch));
            const standalone = !request.continuation;
            usedStandalone ||= standalone;
            control.onProgress({ retainedCount: accepted.length, index: batch[0].index, usedStandalone: standalone, targetCount: batch.length });
            const options = request;
            let result: Awaited<ReturnType<typeof textAIService.generateOpeningVariableCommandRepair>>;
            try {
                result = await 限时补写(localSignal => textAIService.generateOpeningVariableCommandRepair({ ...options, maxTokens, ...(control.upstreamOutput ? { upstreamOutput: true } : {}), signal: localSignal }, api), signal, input.timeoutMs);
            } catch (error) {
                仍在当前开局();
                if (error instanceof 补写等待超时) throw new 开局变量补写失败(附加补写原失败项(`开局变量补写超时（超过本次等待时限 ${Math.round(input.timeoutMs / 1000)} 秒），已保留本次缓存。`, batch));
                const rejection = 识别补写请求拒绝(error);
                if (rejection) {
                    if (rejection === 'role' && !standalone) preferStandalone = true;
                    if (batch.length > 1) batchLimit = Math.max(1, Math.floor(batch.length / 2));
                    const retryHint = rejection === 'role' && !standalone
                        ? '重试将改用独立补写请求，仍保留完整背景与首轮回答。'
                        : batch.length > 1 ? '重试将缩小本组命令数，不会裁剪首轮上下文。'
                            : '已是单条补写，无法继续拆分；未裁剪首轮上下文。';
                    const reason = rejection === 'size' ? '接口拒绝了补写请求的大小或上下文长度' : '接口拒绝了补写的消息角色顺序';
                    throw new 开局变量补写失败(附加补写原失败项(`${reason}${补写安全HTTP状态(error)}。${retryHint}已保留本次缓存。`, batch));
                }
                throw new 开局变量补写失败(附加补写原失败项(`开局变量补写请求失败${补写安全HTTP状态(error)}，没有取得可校验的补写响应；已保留本次缓存。`, batch));
            }
            仍在当前开局();
            if (result.end?.usage) {
                const { promptTokens, cachedTokens, completionTokens } = result.end.usage;
                try { recordDiagnosticLog('info', ['开局变量补写用量', { usedStandalone: standalone, promptTokens, cachedTokens, completionTokens }]); } catch { /* 诊断日志失败不丢弃补写结果 */ }
            }
            if (!result.rawText.trim()) {
                if (!standalone) preferStandalone = true;
                if (batch.length > 1) batchLimit = Math.max(1, Math.floor(batch.length / 2));
                const endReason = describeVariableReplyInterruption(result.end);
                const retryHint = !standalone ? '重试将改用独立补写请求，仍保留完整背景与首轮回答，不会重跑整批变量。' : '';
                const description = 附加补写原失败项(`接口已响应，但未返回可校验的补写文本。${endReason || ''}${retryHint}已保留本次缓存。`, batch);
                记录变量校验失败('开局变量补写', description);
                throw new 开局变量补写失败(description);
            }
            if (openingVariableReplyWasInterrupted(result.end)) {
                if (batch.length > 1) batchLimit = Math.max(1, Math.floor(batch.length / 2));
                remember(batch[0].index, describeVariableReplyInterruption(result.end) || '输出不完整', result.rawText);
                const description = 附加补写原失败项(`${describeVariableReplyInterruption(result.end) || 'AI 接口报告补写未完整结束。'}补写输出不完整，重试只补未通过的部分。`, batch);
                记录变量校验失败('开局变量补写', description, result.rawText);
                throw new 开局变量补写失败(description);
            }
            try {
                const parsed = parseOpeningVariableRepairBatch(result.rawText, batch, protectedCommands);
                const responseBatch = { rawText: result.rawText };
                for (const [index, commands] of parsed) {
                    repairs.set(index, commands);
                    repairResponses.set(index, responseBatch);
                }
            } catch (error) {
                仍在当前开局();
                const detail = error instanceof OpeningVariableRepairProtocolError ? error.message : '补写解析失败，未取得可安全展示的具体协议诊断。';
                for (const { index } of batch) remember(index, detail, index === batch[0].index ? result.rawText : '同组解析失败');
                const description = 附加补写原失败项(`${detail}\n本组补写未并入状态，重试仍只处理未通过的部分。`, batch);
                记录变量校验失败('开局变量补写', description, result.rawText);
                throw new 开局变量补写失败(description);
            }
            pending = pending.slice(batch.length);
        }
        try {
            const omittedCount = [...repairs.values()].filter(commands => commands.length === 0).length;
            return input.merge(repairs, { retainedCount: accepted.length, index: input.targets[0].index, usedStandalone,
                targetCount: targets.size, repairedCount: targets.size - omittedCount, omittedCount });
        } catch (error) {
            仍在当前开局();
            if (error instanceof Error && error.name === 'AbortError') throw error;
            let description: string;
            if (error instanceof 开局变量补写复验失败 && error.issues.size) {
                description = `开局变量补写未通过整批复验。\n${格式化开局补写复验原因(error.issues, 原失败路径)}\n未写入状态；重试仍只处理原失败项。`;
                const groups = new Map<{ rawText: string } | undefined, Map<number, OpeningVariableRepairIssue[]>>();
                for (const [index, findings] of error.issues) {
                    const source = repairResponses.get(index) || (initialIndexes.has(index) ? initialResponse : undefined);
                    const group = groups.get(source) || new Map<number, OpeningVariableRepairIssue[]>();
                    group.set(index, findings);
                    groups.set(source, group);
                }
                // 只记录本次有失败的响应批次；同一分组即使多条命令失败，也只记一次。
                for (const [source, findings] of groups) 记录变量校验失败('开局变量补写复验',
                    `开局变量补写未通过整批复验。\n${格式化开局补写复验原因(findings, 原失败路径)}`, source?.rawText);
            } else {
                const detail = error instanceof 开局变量补写失败 ? error.message
                    : '整批复验未通过，但未提供可定位的命令诊断，无法定位具体失败项。';
                description = 附加补写原失败项(`${detail}\n未写入状态；已撤下本批补写缓存，重试仍只处理原失败项。`, [...targets.values()]);
                // 无归因时只记受控描述，不猜测响应批次、不回显未知异常或完整响应。
                记录变量校验失败('开局变量补写复验', description);
            }
            if (error instanceof 开局变量补写复验失败 && error.issues.size && [...error.issues.keys()].every(index => repairs.has(index))) {
                for (const [index, issues] of error.issues) {
                    const entry = targets.get(index)!;
                    remember(index, issues.map(issue => issue.reason).join('；'), JSON.stringify(repairs.get(index)));
                    repairs.delete(index);
                    repairResponses.delete(index);
                    targets.set(index, createOpeningVariableRepairTarget({ entry, issues: [...entry.issues, ...issues],
                        baseState: input.baseState, storyCommands, accepted }));
                }
            } else {
                // 如果修改诱发了原先已通过项的连带问题，撤下补写试稿，绝不重生成或改写原通过项。
                for (const [index, commands] of repairs) remember(index, description, JSON.stringify(commands));
                repairs.clear();
                repairResponses.clear();
            }
            throw new 开局变量补写失败(description);
        }
    };
};
