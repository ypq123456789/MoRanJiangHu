import { 开局变量补写反馈标记, 开局变量补写条件协议 } from '../../prompts/runtime/variableModel';
import type { GameResponse, TavernCommand } from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { calculateVariableReviewCapacity, type ReviewModelCapacity } from '../../utils/variableReviewBudget';
import * as textAIService from '../../services/ai/text';
import { 文本接口支持限制补写输出, type 文本补全续接快照 } from '../../services/ai/chatCompletionClient';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import { readVariableCommandValue } from './variableCommandValidation';
import { createOpeningVariableRepairTarget, openingVariableReplyWasInterrupted, parseOpeningVariableRepairBatch, type OpeningVariableCommandEntry,
    type OpeningVariableRepairIssue, type OpeningVariableRepairTarget } from './openingVariableRepair';
import type { VariableCommandRejectionCode } from './variableCommandValidation';
import type { 变量模型校准结果 } from './variableModelWorkflow';

export type 开局变量补写摘要 = {
    retainedCount: number;
    index: number;
    usedCompact: boolean;
    targetCount: number;
    repairedCount?: number;
    omittedCount?: number;
};
export type 重试开局变量补写 = () => Promise<变量模型校准结果>;
export type 开局变量补写控制 = {
    assertCurrent: () => void;
    onPrepared: (retry: 重试开局变量补写) => void;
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

/** 整批复验不通过，仅解冻被重新拦截的补写槽；已通过的首轮命令始终只读。 */
export class 开局变量补写复验失败 extends Error {
    constructor(readonly issues: ReadonlyMap<number, OpeningVariableRepairIssue[]>) {
        super('开局变量补写未通过复验。');
    }
}

const 补写输出上限 = 4096;
const 精简上下文字符上限 = 16000;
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
        `只补写第 ${items.map(item => item.index + 1).join('、')} 条。已通过的命令保持原样，不要再次输出或覆盖。`,
        '下列原因是程序检查得到的诊断；只修正这些问题。正文、人物身份、已通过的操作和既有数组索引均不得改写。',
        JSON.stringify(rows),
        '按补写协议为每个序号返回一项。能安全修正就修正；证据不足或程序保护禁止执行时，只撤去该失败项。', language
    ].filter(Boolean).join('\n');
};

const 构建精简上下文 = (items: readonly OpeningVariableRepairTarget[], response: GameResponse, retainedCount: number): string => {
    const anchors = new Set(items.flatMap(({ command }) => [command.key.split('.').at(-1) || '',
        取文本(command.value?.标题), 取文本(command.value?.姓名), 取文本(command.value?.发布人)]).filter(text => text.length >= 2));
    const lines = [
        ...(Array.isArray(response.logs) ? response.logs.map(log => `${取文本(log?.sender)}：${取文本(log?.text)}`) : []),
        ...取文本(response.t_var_plan).split(/\r?\n/).filter(Boolean)
    ];
    const excerpts: string[] = [];
    for (const line of lines) {
        const match = [...anchors].map(anchor => line.indexOf(anchor)).filter(index => index >= 0);
        if (match.length) {
            const hit = Math.min(...match);
            excerpts.push(line.slice(Math.max(0, hit - 100), hit + 460));
        }
        if (excerpts.length >= 7) break;
    }
    return `【与本组失败项有关的开局依据】\n${JSON.stringify({
        已保留且不再生成的命令数: retainedCount,
        相关正文或变量规划: excerpts.length ? excerpts : lines.slice(0, 4).map(line => line.slice(0, 450))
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

const 是否续接上下文被拒绝 = (error: unknown): boolean => {
    const info = error as { status?: unknown; code?: unknown; detail?: unknown; message?: unknown } | null;
    if (info?.status === 413) return true;
    return (info?.status === undefined || info.status === 400 || info.status === 422)
        && /\bcontext_length_exceeded\b|(?:context length|context window|input tokens).{0,80}(?:exceed|limit|too long)|(?:messages?|input).{0,30}(?:too (?:long|large))|(?:unsupported|invalid|alternate|alternat(?:ion|ing)).{0,40}(?:role|message order)|(?:roles?|messages?).{0,80}(?:must alternate|alternation|consecutive assistant)|上下文.{0,20}(?:超限|过长|超出)|请求体.{0,20}(?:超出|过大|超过)/i
            .test([info?.code, info?.message, info?.detail].filter(value => typeof value === 'string').join(' '));
};

export const 创建开局变量补写执行器 = (input: {
    targets: readonly OpeningVariableRepairTarget[];
    accepted: readonly OpeningVariableCommandEntry[];
    response: GameResponse;
    baseState: Record<string, any>;
    firstText: string;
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
    const maxTokens = Math.min(补写输出上限, Number.isFinite(api.maxTokens) && api.maxTokens! > 0
        ? Math.max(256, Math.floor(api.maxTokens!)) : 补写输出上限);
    const metadata = control.getModelCapacity?.(api);
    const 能放入上下文 = (messages: Array<{ role?: string; content?: string }>): boolean => {
        try {
            return calculateVariableReviewCapacity({ messages, model: api.model, maxOutputTokens: maxTokens, metadata, cacheTokenEstimates: false }).withinBudget;
        } catch {
            return false;
        }
    };
    let preferCompact = !prefix;
    let usedCompact = false;
    let batchLimit = 每组默认条数;
    const 准备请求 = (batch: OpeningVariableRepairTarget[]) => {
        const feedback = 构建反馈(batch, input.baseState, input.languageDirective);
        if (!preferCompact && prefix && 能放入上下文([
            ...prefix.messages, { role: 'assistant', content: firstText }, { role: 'user', content: feedback }
        ])) return { feedback, compactContext: '', continuation: { prefix, rawText: firstText } };
        const compactContext = 构建精简上下文(batch, input.response, accepted.length);
        const prompt = `${feedback}\n\n${compactContext}`;
        return prompt.length + 开局变量补写条件协议.length <= 精简上下文字符上限 && 能放入上下文([
            { role: 'system', content: 开局变量补写条件协议 }, { role: 'user', content: prompt }
        ]) ? { feedback, compactContext, continuation: undefined } : null;
    };
    const 仍在当前开局 = () => { control.assertCurrent(); signal?.throwIfAborted(); };
    return async () => {
        仍在当前开局();
        if (!文本接口支持限制补写输出(api)) throw new 开局变量补写失败('该接口无法限制补写输出，已保留本次缓存，未重发完整初始化。');
        let pending = [...targets.values()].filter(item => !repairs.has(item.index));
        while (pending.length) {
            let batch = pending.slice(0, batchLimit);
            let request = 准备请求(batch);
            while (!request && batch.length > 1) {
                batch = batch.slice(0, Math.ceil(batch.length / 2));
                request = 准备请求(batch);
            }
            if (!request) throw new 开局变量补写失败('补写必要上下文超过模型预算，已保留缓存，未重新请求整批。');
            const compact = !request.continuation;
            usedCompact ||= compact;
            control.onProgress({ retainedCount: accepted.length, index: batch[0].index, usedCompact: compact, targetCount: batch.length });
            const options = request;
            let result: Awaited<ReturnType<typeof textAIService.generateOpeningVariableCommandRepair>>;
            try {
                result = await 限时补写(localSignal => textAIService.generateOpeningVariableCommandRepair({ ...options, maxTokens, signal: localSignal }, api), signal, input.timeoutMs);
            } catch (error) {
                仍在当前开局();
                if (error instanceof 补写等待超时) throw new 开局变量补写失败('开局变量补写超时，已保留本次缓存。');
                if (是否续接上下文被拒绝(error)) {
                    if (!compact) preferCompact = true;
                    if (batch.length > 1) batchLimit = Math.max(1, Math.floor(batch.length / 2));
                    throw new 开局变量补写失败(batch.length > 1
                        ? '接口拒绝当前请求大小，重试将缩小批次补写。'
                        : '接口拒绝单条补写请求且无法继续拆分，已保留本次缓存。');
                }
                throw new 开局变量补写失败('开局变量补写请求失败，已保留本次缓存。');
            }
            仍在当前开局();
            if (result.end?.usage) {
                const { promptTokens, cachedTokens, completionTokens } = result.end.usage;
                try { recordDiagnosticLog('info', ['开局变量补写用量', { usedCompact: compact, promptTokens, cachedTokens, completionTokens }]); } catch { /* 诊断日志失败不丢弃补写结果 */ }
            }
            if (openingVariableReplyWasInterrupted(result.end)) {
                if (batch.length > 1) batchLimit = Math.max(1, Math.floor(batch.length / 2));
                throw new 开局变量补写失败('开局变量补写输出不完整，重试只补未通过的部分。');
            }
            try {
                for (const [index, commands] of parseOpeningVariableRepairBatch(result.rawText, batch, protectedCommands)) repairs.set(index, commands);
            } catch {
                throw new 开局变量补写失败('开局变量补写的序号、格式或写入范围不符，未并入状态。');
            }
            pending = pending.slice(batch.length);
        }
        try {
            const omittedCount = [...repairs.values()].filter(commands => commands.length === 0).length;
            return input.merge(repairs, { retainedCount: accepted.length, index: input.targets[0].index, usedCompact,
                targetCount: targets.size, repairedCount: targets.size - omittedCount, omittedCount });
        } catch (error) {
            if (error instanceof 开局变量补写复验失败 && error.issues.size && [...error.issues.keys()].every(index => repairs.has(index))) {
                for (const [index, issues] of error.issues) {
                    const entry = targets.get(index)!;
                    repairs.delete(index);
                    targets.set(index, createOpeningVariableRepairTarget({ entry, issues: [...entry.issues, ...issues],
                        baseState: input.baseState, storyCommands, accepted }));
                }
            } else {
                // 如果修改诱发了原先已通过项的连带问题，撤下补写试稿，绝不重生成或改写原通过项。
                repairs.clear();
            }
            throw new 开局变量补写失败('开局变量补写未通过整批复验，未写入状态；重试仍只处理原失败项。');
        }
    };
};
