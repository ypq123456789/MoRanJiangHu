import type { GameResponse } from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import {
    请求模型工具轮次,
    错误疑似不支持工具调用,
    type 通用消息,
    type 通用Token用量
} from '../../services/ai/chatCompletionClient';
import {
    parseStoryRawText,
    StoryResponseParseError
} from '../../services/ai/storyResponseParser';
import type { StoryResponseResult } from '../../services/ai/storyTasks';
import {
    构建Agent内置工具定义,
    创建Agent工具沙箱上下文,
    执行Agent工具调用,
    type AgentSandboxContext,
    type AgentSandboxSimulateFn
} from './agentTools';
import type { 响应命令处理状态, 响应命令处理依赖 } from './responseCommandProcessor';

export class AgentToolsUnsupportedError extends Error {
    readonly agentToolsUnsupported = true;
    constructor(message: string) {
        super(message);
        this.name = 'AgentToolsUnsupportedError';
    }
}

export interface AgentLoopStepProgress {
    step: number;
    maxSteps: number;
    statusText: string;
    toolSummaries: string[];
    usage?: 通用Token用量;
    rawUsage?: Record<string, unknown>;
}

export interface 执行AgentLoop参数 {
    apiConfig: 当前可用接口结构;
    orderedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string; prefix?: boolean }>;
    initialState: 响应命令处理状态;
    depsOrSimulator: 响应命令处理依赖 | AgentSandboxSimulateFn;
    maxIterations?: number;
    stream?: boolean;
    signal?: AbortSignal;
    knownSpeakers?: string[];
    validateTagCompleteness?: boolean;
    enableTagRepair?: boolean;
    requireActionOptionsTag?: boolean;
    validateDialogueFormat?: boolean;
    retryGuidancePrompt?: string;
    estimatedPromptTokens?: number;
    onStepProgress?: (info: AgentLoopStepProgress) => void;
    onStreamDraftDelta?: (visibleText: string) => void;
    onTokenUsageUpdate?: (usage: {
        promptTokens: number;
        cachedTokens: number;
        cacheHitRate: number;
        estimatedPromptTokens?: number;
        contextLimitTokens?: number;
    }) => void;
}

export interface 执行AgentLoop结果 {
    storyResult: StoryResponseResult;
    sandbox: AgentSandboxContext;
    iterations: number;
    usedCommitTool: boolean;
    lastUsage?: 通用Token用量;
}

/**
 * 为 OpenAI tool_calls 多轮对话准备首轮消息链：
 * - 去掉结尾仅用于续写的 `prefix: true` 助手消息；
 * - 若结尾依然是 assistant（如 COT 伪装历史），调整到最后一条 user 之前或追加触发指令，
 *   确保末尾以 `user` 结束，使各类兼容模型稳定触发工具调用。
 */
export const 准备Agent首轮消息 = (
    orderedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string; prefix?: boolean }>,
    retryGuidancePrompt?: string
): 通用消息[] => {
    const cleaned: 通用消息[] = [];
    for (const msg of orderedMessages) {
        const content = String(msg?.content || '');
        if (!content.trim()) continue;
        if (msg.prefix === true && msg.role === 'assistant') continue;
        cleaned.push({ role: msg.role, content });
    }

    // 如果末尾是 assistant（例如开启了 COT 伪装注入），把它前移到最后一条 user 之前，
    // 保持最前面大片静态 system 前缀字节级稳定，同时保证以 user 结尾触发 tool_calls。
    if (cleaned.length >= 2 && cleaned[cleaned.length - 1].role === 'assistant') {
        const lastAssistant = cleaned[cleaned.length - 1];
        const prev = cleaned[cleaned.length - 2];
        if (prev.role === 'user') {
            cleaned.splice(cleaned.length - 2, 2, lastAssistant, prev);
        } else {
            cleaned.push({ role: 'user', content: '请开始推演本回合，按需调用工具校验变量并提交正文。' });
        }
    } else if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== 'user') {
        cleaned.push({ role: 'user', content: '请开始推演本回合，按需调用工具校验变量并提交正文。' });
    }

    const extraGuide = String(retryGuidancePrompt || '').trim();
    if (extraGuide) {
        const tail = cleaned[cleaned.length - 1];
        if (tail && tail.role === 'user') {
            cleaned[cleaned.length - 1] = {
                ...tail,
                content: `${tail.content}\n\n${extraGuide}`
            };
        }
    }

    return cleaned;
};

const 从提交沙箱构建StoryResult = (
    sandbox: AgentSandboxContext,
    lastUsage?: 通用Token用量
): StoryResponseResult => {
    const committed = sandbox.committedTurn!;
    const bodyLines = committed.logs.map((entry) => `【${entry.sender || '旁白'}】${entry.text}`).join('\n');
    const optionLines = committed.actionOptions.length > 0
        ? `\n<行动选项>\n${committed.actionOptions.join('\n')}\n</行动选项>`
        : '';
    const traceSummary = sandbox.toolTrace.length > 0
        ? `\n<!-- AgentTools: ${sandbox.toolTrace.map((t) => `${t.name}(${t.ok ? 'ok' : 'err'}:${t.summary})`).join('; ')} -->`
        : '';

    const rawText = [
        `<正文>\n${bodyLines}\n</正文>`,
        `<短期记忆>\n${committed.shortMemory || '无'}\n</短期记忆>`,
        optionLines,
        traceSummary
    ].filter(Boolean).join('\n');

    const response: GameResponse = {
        logs: committed.logs,
        tavern_commands: [...sandbox.accumulatedCommands],
        shortTerm: committed.shortMemory || '无',
        action_options: committed.actionOptions
    } as GameResponse;

    return {
        response,
        rawText,
        tokenUsage: lastUsage
    };
};

const 规范化模型回退文本响应 = (
    rawContent: string,
    sandbox: AgentSandboxContext,
    options: {
        knownSpeakers?: string[];
        validateTagCompleteness?: boolean;
        enableTagRepair?: boolean;
        requireActionOptionsTag?: boolean;
        validateDialogueFormat?: boolean;
    },
    lastUsage?: 通用Token用量
): StoryResponseResult => {
    const trimmed = String(rawContent || '').trim();
    if (!trimmed) {
        throw new StoryResponseParseError('Agent 引擎未返回任何正文内容', '', '空响应');
    }

    const candidateText = /<正文>/i.test(trimmed)
        ? trimmed
        : `<正文>\n${trimmed}\n</正文>\n<短期记忆>本回合已完成。</短期记忆>`;

    const parsed = parseStoryRawText(candidateText, {
        validateTagCompleteness: options.validateTagCompleteness,
        enableTagRepair: options.enableTagRepair !== false,
        requireActionOptionsTag: options.requireActionOptionsTag,
        validateDialogueFormat: options.validateDialogueFormat,
        knownSpeakers: options.knownSpeakers
    });

    const parsedCommands = Array.isArray(parsed.tavern_commands) ? parsed.tavern_commands : [];
    const mergedCommands = sandbox.accumulatedCommands.length > 0
        ? [...sandbox.accumulatedCommands, ...parsedCommands]
        : parsedCommands;

    return {
        response: {
            ...parsed,
            tavern_commands: mergedCommands
        },
        rawText: candidateText,
        tokenUsage: lastUsage
    };
};

export const 执行AgentLoop主剧情回合 = async (
    params: 执行AgentLoop参数
): Promise<执行AgentLoop结果> => {
    const maxIterations = Math.max(2, Math.min(10, Number(params.maxIterations) || 6));
    const tools = 构建Agent内置工具定义();
    const sandbox = 创建Agent工具沙箱上下文(params.initialState, params.depsOrSimulator);
    const messages = 准备Agent首轮消息(params.orderedMessages, params.retryGuidancePrompt);

    let lastUsage: 通用Token用量 | undefined;
    let totalAccumulatedIterations = 0;

    const reportUsage = (usage?: 通用Token用量) => {
        if (!usage) return;
        lastUsage = usage;
        params.onTokenUsageUpdate?.({
            promptTokens: usage.promptTokens || params.estimatedPromptTokens || 0,
            cachedTokens: usage.cachedTokens || 0,
            cacheHitRate: usage.cacheHitRate || 0,
            estimatedPromptTokens: params.estimatedPromptTokens,
            contextLimitTokens: 256000
        });
    };

    for (let step = 1; step <= maxIterations; step += 1) {
        totalAccumulatedIterations = step;
        params.onStepProgress?.({
            step,
            maxSteps: maxIterations,
            statusText: `[Agent 第 ${step}/${maxIterations} 步] 正在思考与规划工具调用...`,
            toolSummaries: sandbox.toolTrace.map((t) => `${t.name}:${t.summary}`)
        });

        let roundRes;
        try {
            roundRes = await 请求模型工具轮次(params.apiConfig, messages, {
                tools,
                toolChoice: 'auto',
                stream: Boolean(params.stream),
                signal: params.signal,
                onDelta: (_delta, accumulated) => {
                    // 仅当包含纯文本或接近正文时推给草稿预览，防止原始 JSON 碎片闪烁
                    if (accumulated && accumulated.includes('<正文>')) {
                        params.onStreamDraftDelta?.(accumulated);
                    }
                }
            });
        } catch (err: any) {
            if (错误疑似不支持工具调用(err)) {
                throw new AgentToolsUnsupportedError(err?.message || '当前模型接口不支持 OpenAI tool_calls');
            }
            throw err;
        }

        reportUsage(roundRes.usage);

        // 若本轮模型没有发起 tool_calls，说明它直接输出了最终回答
        if (!Array.isArray(roundRes.toolCalls) || roundRes.toolCalls.length === 0) {
            params.onStepProgress?.({
                step,
                maxSteps: maxIterations,
                statusText: `[Agent 第 ${step}/${maxIterations} 步] 直接收口输出正文（未继续调工具）`,
                toolSummaries: [],
                usage: roundRes.usage,
                rawUsage: roundRes.rawUsage
            });
            if (sandbox.committedTurn) {
                return {
                    storyResult: 从提交沙箱构建StoryResult(sandbox, lastUsage),
                    sandbox,
                    iterations: step,
                    usedCommitTool: true,
                    lastUsage
                };
            }
            const storyResult = 规范化模型回退文本响应(roundRes.content, sandbox, {
                knownSpeakers: params.knownSpeakers,
                validateTagCompleteness: params.validateTagCompleteness,
                enableTagRepair: params.enableTagRepair,
                requireActionOptionsTag: params.requireActionOptionsTag,
                validateDialogueFormat: params.validateDialogueFormat
            }, lastUsage);
            return {
                storyResult,
                sandbox,
                iterations: step,
                usedCommitTool: false,
                lastUsage
            };
        }

        // 严格只向末尾追加 assistant(tool_calls) 与 tool 消息，绝不修改前缀以维持 Prefix Cache 命中率
        messages.push({
            role: 'assistant',
            content: roundRes.content || '',
            tool_calls: roundRes.toolCalls
        });

        const stepSummaries: string[] = [];
        for (const call of roundRes.toolCalls) {
            const toolResult = 执行Agent工具调用(call, sandbox);
            stepSummaries.push(`${call.function?.name || 'unknown'}(${toolResult.ok ? '成功' : '需修正'})`);
            messages.push({
                role: 'tool',
                tool_call_id: call.id,
                name: call.function?.name || 'unknown',
                content: toolResult.content
            });
        }

        params.onStepProgress?.({
            step,
            maxSteps: maxIterations,
            statusText: `[Agent 第 ${step}/${maxIterations} 步] ${stepSummaries.join('、')}`,
            toolSummaries: stepSummaries,
            usage: roundRes.usage,
            rawUsage: roundRes.rawUsage
        });

        if (sandbox.committedTurn) {
            return {
                storyResult: 从提交沙箱构建StoryResult(sandbox, lastUsage),
                sandbox,
                iterations: step,
                usedCommitTool: true,
                lastUsage
            };
        }
    }

    // 步数耗尽收口：只开放 commit_story_turn 或直接输出正文，不再允许查询工具
    const commitOnlyTool = tools.filter((t) => t.function.name === 'commit_story_turn');
    messages.push({
        role: 'user',
        content: '工具调用步数已达上限，禁止继续查询。请立即调用 `commit_story_turn` 提交最终正文、短期记忆与行动选项（或直接输出 `<正文>` 标签）。'
    });
    params.onStepProgress?.({
        step: maxIterations,
        maxSteps: maxIterations,
        statusText: '[Agent 收口轮] 正在整合沙箱结果并提交最终剧情...',
        toolSummaries: []
    });

    const finalRound = await 请求模型工具轮次(params.apiConfig, messages, {
        tools: commitOnlyTool,
        toolChoice: 'auto',
        stream: Boolean(params.stream),
        signal: params.signal,
        onDelta: (_delta, accumulated) => {
            if (accumulated) params.onStreamDraftDelta?.(accumulated);
        }
    });
    reportUsage(finalRound.usage);

    if (Array.isArray(finalRound.toolCalls) && finalRound.toolCalls.length > 0) {
        for (const call of finalRound.toolCalls) {
            执行Agent工具调用(call, sandbox);
        }
        if (sandbox.committedTurn) {
            return {
                storyResult: 从提交沙箱构建StoryResult(sandbox, lastUsage),
                sandbox,
                iterations: totalAccumulatedIterations + 1,
                usedCommitTool: true,
                lastUsage
            };
        }
    }

    const fallbackStoryResult = 规范化模型回退文本响应(finalRound.content, sandbox, {
        knownSpeakers: params.knownSpeakers,
        validateTagCompleteness: params.validateTagCompleteness,
        enableTagRepair: params.enableTagRepair,
        requireActionOptionsTag: params.requireActionOptionsTag,
        validateDialogueFormat: params.validateDialogueFormat
    }, lastUsage);

    return {
        storyResult: fallbackStoryResult,
        sandbox,
        iterations: totalAccumulatedIterations + 1,
        usedCommitTool: false,
        lastUsage
    };
};
